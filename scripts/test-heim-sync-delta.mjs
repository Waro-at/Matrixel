import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HeimSyncTresorEngine } from '../server/sync/HeimSyncTresorEngine.ts';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mx-sync-torture-'));
try {
  // TEST 1: Bootstrap von Alt-Daten OHNE server_seq (wie 146 Chats am 1-TB-Pi)
  fs.writeFileSync(
    path.join(tmpDir, 'conversations.json'),
    JSON.stringify([
      { id: 'chat-alt-1', owner_id: 'room:waro-heimat', title: 'Alt 1', updated_at: 1000 },
      { id: 'chat-privat-1', owner_id: 'room:waro-heimat--walter', title: 'Privat', updated_at: 2000 },
    ])
  );
  fs.writeFileSync(
    path.join(tmpDir, 'messages.json'),
    JSON.stringify([
      { id: 'm-1', owner_id: 'room:waro-heimat', conversation_id: 'chat-alt-1', content: 'Hallo' },
    ])
  );

  const engine = new HeimSyncTresorEngine(tmpDir);
  const delta0 = engine.holeDeltaSeit('room:waro-heimat', 0);
  assert.equal(delta0.conversations.length, 1, 'Alt-Chat im Hausraum muss server_seq erhalten');
  assert.equal(delta0.messages.length, 1, 'Alt-Nachricht im Hausraum muss server_seq erhalten');
  assert.equal(delta0.currentSeq, 2, 'Hausraum muss bei Sequenz 2 stehen');

  // TEST 2: Strikte Raum-Isolation (Hausraum vs. Walters Privatraum)
  const deltaPrivat = engine.holeDeltaSeit('room:waro-heimat--walter', 0);
  assert.equal(deltaPrivat.conversations.length, 1);
  assert.equal(deltaPrivat.conversations[0].id, 'chat-privat-1');
  assert.equal(deltaPrivat.messages.length, 0);

  // TEST 3: Rückwärtskompatibilität für alte APK (/rest/v1/ Speichern & Löschen)
  engine.speichernOderAktualisieren('messages', {
    id: 'm-apk-alt',
    owner_id: 'room:waro-heimat',
    conversation_id: 'chat-alt-1',
    created_at: 50, // verstellte Uhrzeit weit in der Vergangenheit!
    content: 'Vom alten Handy',
  });
  const deltaSeit2 = engine.holeDeltaSeit('room:waro-heimat', 2);
  assert.equal(deltaSeit2.messages.length, 1, 'Trotz falscher Client-Uhrzeit per server_seq gefunden!');
  assert.equal(deltaSeit2.messages[0].id, 'm-apk-alt');
  assert.equal(deltaSeit2.currentSeq, 3);

  // Altes Gerät löscht m-apk-alt -> muss echten Tombstone mit server_seq=4 erzeugen!
  engine.loeschen('messages', [
    { field: 'owner_id', op: 'eq', value: 'room:waro-heimat' },
    { field: 'id', op: 'eq', value: 'm-apk-alt' },
  ]);
  const deltaSeit3 = engine.holeDeltaSeit('room:waro-heimat', 3);
  assert.equal(deltaSeit3.tombstones.length, 1, 'Tombstone muss bei Löschung entstehen');
  assert.equal(deltaSeit3.tombstones[0].id, 'm-apk-alt');
  assert.equal(deltaSeit3.currentSeq, 4);

  // TEST 4: Neues Atom-Push-Paket + Neustart-Persistenz
  const pushRes = engine.verarbeitePushPaket({
    ownerId: 'room:waro-heimat',
    upsertedConversations: [{ id: 'chat-neu', title: 'Neu' }],
    upsertedMessages: [{ id: 'm-neu-1', conversation_id: 'chat-neu', content: 'Test' }],
    deletions: [{ table: 'messages', id: 'm-1', conversation_id: 'chat-alt-1' }],
  });
  assert.equal(pushRes.currentSeq, 7);

  const engineReloaded = new HeimSyncTresorEngine(tmpDir);
  const deltaReload = engineReloaded.holeDeltaSeit('room:waro-heimat', 4);
  assert.equal(deltaReload.conversations.length, 1);
  assert.equal(deltaReload.messages.length, 1);
  assert.equal(deltaReload.tombstones.length, 1);
  assert.equal(deltaReload.tombstones[0].id, 'm-1');

  // TEST 5: 30-Tage-Tombstone-Ablauf -> fullResyncRequired für uraltes Offline-Gerät
  const purged = engineReloaded.bereinigeTombstonesFuerTest(Date.now() + 40 * 86400_000, 30 * 86400_000);
  assert.equal(purged, 2);
  const ancientClientDelta = engineReloaded.holeDeltaSeit('room:waro-heimat', 1);
  assert.equal(ancientClientDelta.fullResyncRequired, true, 'Uralter Client muss fullResyncRequired gemeldet bekommen');

  console.log('✅ FOLTER-TEST #1 BESTANDEN: Alle 6 Server-Delta-, Raum-, Uhren- & Tombstone-Prüfungen GRÜN!');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

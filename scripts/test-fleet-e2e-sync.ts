import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { HeimSyncTresorEngine, type HeimSyncTabelle } from '../server/sync/HeimSyncTresorEngine.ts';
import { ChatRepository } from '../src/core/sync/ChatRepository.ts';
import { HeimSyncDeltaTransport } from '../src/core/sync/HeimSyncDeltaTransport.ts';
import { MatrixelSyncOrchestrator } from '../src/core/sync/MatrixelSyncOrchestrator.ts';
import { SyncKeyRing, SYNC_E2EE_PREFIX } from '../src/core/sync/SyncKeyRing.ts';
import type {
  ILocalVaultPort,
  LocalVaultBootstrapResult,
  SyncJournalState,
} from '../src/core/sync/SyncTypes.ts';
import type { Conversation } from '../src/types/chat.ts';

class MemoryDeviceVault implements ILocalVaultPort {
  public chats = new Map<string, Conversation>();
  public activeId: string | null = null;
  public journal: SyncJournalState = { cursorsByOwner: {}, outbox: [], tombstones: [] };

  async loadBootstrap(): Promise<LocalVaultBootstrapResult | null> {
    return {
      conversations: Array.from(this.chats.values()).map((c) => ({
        ...c,
        messages: [],
        _messagesLoaded: false,
      })),
      activeConvId: this.activeId,
    };
  }
  async loadChatMessages(convId: string): Promise<Conversation | null> {
    const c = this.chats.get(convId);
    return c ? structuredClone(c) : null;
  }
  async saveConversationsSnapshot(convs: Conversation[], activeId: string | null): Promise<void> {
    this.activeId = activeId;
    for (const c of convs) {
      const prev = this.chats.get(c.id);
      if (c._messagesLoaded === false && prev && prev.messages.length > 0) {
        this.chats.set(c.id, { ...prev, ...c, messages: prev.messages, _messagesLoaded: true });
      } else {
        this.chats.set(c.id, structuredClone(c));
      }
    }
  }
  async deleteConversationFromVault(convId: string): Promise<void> {
    this.chats.delete(convId);
  }
  async loadSyncJournal(): Promise<SyncJournalState> {
    return structuredClone(this.journal);
  }
  async saveSyncJournal(s: SyncJournalState): Promise<void> {
    this.journal = structuredClone(s);
  }
}

const tmpPiDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mx-pi-fleet-'));
const piEngine = new HeimSyncTresorEngine(tmpPiDir);

const app = express();
app.use(express.json({ limit: '5mb' }));
app.get('/api/home-sync/delta', (req, res) => {
  res.json(
    piEngine.holeDeltaSeit(
      String(req.query.owner_id || ''),
      Number(req.query.since_seq ?? 0),
      Number(req.query.limit ?? 1500)
    )
  );
});
app.post('/api/home-sync/push', (req, res) => {
  const out = piEngine.verarbeitePushPaket(req.body);
  res.json({ ok: true, currentSeq: out.currentSeq });
});
app.post('/rest/v1/:table', (req, res) => {
  const table = req.params.table as HeimSyncTabelle;
  res.status(201).json(piEngine.speichernOderAktualisieren(table, req.body));
});

const server = http.createServer(app);
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const addr = server.address() as { port: number };
const piTailscaleUrl = `http://127.0.0.1:${addr.port}`;

try {
  // 1. WALTERS PC: Hat Haus-Key UND persönlichen Walter-Key gleichzeitig geladen
  const walterVault = new MemoryDeviceVault();
  const walterKeys = new SyncKeyRing();
  walterKeys.configure({
    enabled: true,
    housePassphrase: 'haus-tirol-schluessel',
    personalByUser: { walter: 'walter-geheim-tresor' },
  });
  const walterRepo = new ChatRepository(walterVault);
  await walterRepo.boot(null, 'waro-heimat');
  const walterSync = new MatrixelSyncOrchestrator(
    walterRepo,
    walterKeys,
    new HeimSyncDeltaTransport({ primaryUrl: piTailscaleUrl, apiKey: 'test-key' })
  );

  // Walter schreibt 1 gemeinsamen Haus-Chat + 1 privaten Chat
  await walterRepo.upsertLocalConversation({
    id: 'chat-haus-1',
    title: 'Wochenend-Ausflug',
    syncOwnerUid: 'room:waro-heimat',
    updatedAt: 1000,
    profileId: 'gemini-cloud',
    messageCount: 1,
    messages: [{ id: 'm-h1', role: 'user', content: 'Gehen wir auf die Alm?', createdAt: 1000 }],
  });
  await walterRepo.upsertLocalConversation({
    id: 'chat-walter-geheim',
    title: 'Überraschung für Romana',
    syncOwnerUid: 'room:waro-heimat--walter',
    updatedAt: 2000,
    profileId: 'openrouter-cloud',
    messageCount: 1,
    messages: [{ id: 'm-w1', role: 'user', content: 'Streng geheimer Geschenkplan', createdAt: 2000 }],
  });

  await walterSync.syncNow(walterSync.berechneBerechtigteOwnerUids('waro-heimat', 'walter'));

  // Prüfen: Auf der Pi-Festplatte darf KEIN Wort Klartext stehen (100% E2EE)!
  const rawPiDisk = fs.readFileSync(path.join(tmpPiDir, 'messages.json'), 'utf-8');
  assert.ok(!rawPiDisk.includes('Gehen wir auf die Alm'), 'Pi-SSD darf keinen Klartext enthalten!');
  assert.ok(!rawPiDisk.includes('Geschenkplan'), 'Pi-SSD darf keinen Privat-Klartext enthalten!');
  assert.ok(rawPiDisk.includes(SYNC_E2EE_PREFIX), 'Pi-SSD muss e2ee:v1:-Chiffretext speichern');

  // 2. ROMANAS TABLET (unterwegs: WLAN-URL tot -> automatischer Failover auf Tailscale!)
  const romanaVault = new MemoryDeviceVault();
  const romanaKeys = new SyncKeyRing();
  romanaKeys.configure({
    enabled: true,
    housePassphrase: 'haus-tirol-schluessel',
    personalByUser: { romana: 'romana-atelier-schluessel' },
  });
  const romanaRepo = new ChatRepository(romanaVault);
  await romanaRepo.boot(null, 'waro-heimat');
  const romanaSync = new MatrixelSyncOrchestrator(
    romanaRepo,
    romanaKeys,
    new HeimSyncDeltaTransport({
      primaryUrl: 'http://127.0.0.1:9', // Totes Heim-WLAN unterwegs!
      fallbackUrl: piTailscaleUrl,      // Tailscale-Fallback springt sofort ein!
      timeoutMs: 1200,
    })
  );

  await romanaSync.syncNow(romanaSync.berechneBerechtigteOwnerUids('waro-heimat', 'romana'));
  const romanaConvs = romanaRepo.getConversationsSnapshot();
  assert.equal(romanaConvs.length, 1, 'Romana sieht exakt den Haus-Chat, nicht Walters Privatraum');
  await romanaRepo.activateConversation('chat-haus-1');
  const romanaHaus = romanaRepo.getConversationsSnapshot().find((c) => c.id === 'chat-haus-1')!;
  assert.equal(romanaHaus.title, 'Wochenend-Ausflug');
  assert.equal(romanaHaus.messages[0].content, 'Gehen wir auf die Alm?');

  // Romana antwortet auf dem Tablet
  await romanaRepo.upsertLocalConversation(
    {
      ...romanaHaus,
      updatedAt: 3000,
      messages: [
        ...romanaHaus.messages,
        { id: 'm-h2-tablet', role: 'user', content: 'Ja, gern mit Skizzenbuch!', createdAt: 3000 },
      ],
    },
    ['m-h2-tablet']
  );
  await romanaSync.syncNow(romanaSync.berechneBerechtigteOwnerUids('waro-heimat', 'romana'));

  // 3. ALTES HANDY (noch nicht aktualisierte APK schreibt über alte /rest/v1/messages Route!)
  const encOldPhoneMsg = await walterKeys.encryptTextForScope('Bin auch dabei (vom alten Handy)!', 'shared');
  await fetch(`${piTailscaleUrl}/rest/v1/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: 'm-h3-old-apk',
      conversation_id: 'chat-haus-1',
      owner_id: 'room:waro-heimat',
      role: 'user',
      content: encOldPhoneMsg,
      timestamp: 3500,
      data: { type: 'chat', sortOrder: 3500 },
    }),
  });

  // 4. WALTERS PC macht F5-Neustart + Delta-Sync -> BEIDE Räume + Tablet + Alt-APK gleichzeitig im Klartext!
  const walterRepoAfterF5 = new ChatRepository(walterVault);
  await walterRepoAfterF5.boot('chat-walter-geheim', 'waro-heimat');
  const walterSyncAfterF5 = new MatrixelSyncOrchestrator(
    walterRepoAfterF5,
    walterKeys,
    new HeimSyncDeltaTransport({ primaryUrl: piTailscaleUrl })
  );
  await walterSyncAfterF5.syncNow(
    walterSyncAfterF5.berechneBerechtigteOwnerUids('waro-heimat', 'walter')
  );

  const privChat = walterRepoAfterF5
    .getConversationsSnapshot()
    .find((c) => c.id === 'chat-walter-geheim')!;
  assert.equal(privChat.messages[0].content, 'Streng geheimer Geschenkplan', 'Privat-Chat nach F5 sofort offen');

  await walterRepoAfterF5.activateConversation('chat-haus-1');
  const hausChat = walterRepoAfterF5
    .getConversationsSnapshot()
    .find((c) => c.id === 'chat-haus-1')!;
  assert.equal(hausChat.messages.length, 3, 'Haus-Chat hat PC + Romanas Tablet + Alt-APK vereint!');
  assert.equal(hausChat.messages[1].content, 'Ja, gern mit Skizzenbuch!');
  assert.equal(hausChat.messages[2].content, 'Bin auch dabei (vom alten Handy)!');

  console.log('✅ FOLTER-TEST #3 BESTANDEN: 4-Geräte-Flotte (PC + 1-TB-Pi + Tablet-Tailscale-Failover + Alt-APK + 2-Schlüssel-E2EE) 100 % GRÜN!');
} finally {
  server.close();
  fs.rmSync(tmpPiDir, { recursive: true, force: true });
}

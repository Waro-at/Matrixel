import assert from 'node:assert/strict';
const E2EE_LOCKED_PLACEHOLDER = '🔒 [E2EE-verschlüsselt – bitte E2EE-Passwort prüfen]';
import { ChatRepository } from '../src/core/sync/ChatRepository.ts';
import type {
  Conversation,
  ChatMessage,
} from '../src/types/chat.ts';
import type {
  ILocalVaultPort,
  LocalVaultBootstrapResult,
  SyncJournalState,
} from '../src/core/sync/SyncTypes.ts';

/**
 * Simuliert exakt das Verhalten von Vault v2 auf PC-SSD & Android-IndexedDB:
 * loadBootstrap liefert im Katalog messages: [] und _messagesLoaded: false!
 */
class SimulatedDiskVault implements ILocalVaultPort {
  public diskChats = new Map<string, Conversation>();
  public activeConvId: string | null = null;
  public journal: SyncJournalState = { cursorsByOwner: {}, outbox: [], tombstones: [] };

  async loadBootstrap(_preferredActiveId?: string | null): Promise<LocalVaultBootstrapResult | null> {
    const catalogStubs = Array.from(this.diskChats.values()).map((c) => ({
      ...c,
      messages: [], // Exakt wie der echte Index-Katalog beim F5-Start!
      _messagesLoaded: false,
    }));
    return { conversations: catalogStubs, activeConvId: this.activeConvId };
  }

  async loadChatMessages(convId: string): Promise<Conversation | null> {
    const found = this.diskChats.get(convId);
    return found ? structuredClone(found) : null;
  }

  async saveConversationsSnapshot(conversations: Conversation[], activeConvId: string | null): Promise<void> {
    this.activeConvId = activeConvId;
    for (const c of conversations) {
      const existing = this.diskChats.get(c.id);
      // Exakt wie Vault-v2-Guard: Schlafender Stub überschreibt niemals volle Datei auf Platte!
      if (c._messagesLoaded === false && existing && existing.messages.length > 0) {
        this.diskChats.set(c.id, { ...existing, ...c, messages: existing.messages, _messagesLoaded: true });
      } else {
        this.diskChats.set(c.id, structuredClone(c));
      }
    }
  }

  async deleteConversationFromVault(convId: string): Promise<void> {
    this.diskChats.delete(convId);
  }

  async loadSyncJournal(): Promise<SyncJournalState> {
    return structuredClone(this.journal);
  }

  async saveSyncJournal(state: SyncJournalState): Promise<void> {
    this.journal = structuredClone(state);
  }
}

async function runTortureSuite() {
  const vault = new SimulatedDiskVault();

  // --- SZENARIO 1: Walters exakter 438-Nachrichten-Fall ("Design", syncOwnerUid: undefined) + Raumwechsel + F5 ---
  const msgs438: ChatMessage[] = Array.from({ length: 438 }, (_, i) => ({
    id: `m-${i + 1}`,
    role: i % 2 === 0 ? 'user' : 'assistant',
    content: `Wichtige Nachricht #${i + 1}`,
    createdAt: 1797775000000 + i * 1000,
    msgIndex: i + 1,
  }));

  vault.diskChats.set('chat-1797775185671', {
    id: 'chat-1797775185671',
    title: 'Design',
    updatedAt: 1797778252165,
    profileId: 'openrouter-cloud',
    messageCount: 438,
    messages: msgs438,
  });
  vault.activeConvId = 'chat-1797775185671';

  // F5-Neustart!
  const repoAfterF5 = new ChatRepository(vault);
  await repoAfterF5.boot('chat-1797775185671', 'waro-heimat');

  // Jetzt meldet der andere Raum ("room:waro-heimat--walter") ein komplett LEERES Server-Delta + einen fremden Raum-Chat!
  await repoAfterF5.applyRemoteDelta({
    ownerId: 'room:waro-heimat--walter',
    sinceSeq: 0,
    nextSeq: 5,
    currentSeq: 5,
    hasMore: false,
    fullResyncRequired: false,
    headers: [
      {
        id: 'chat-anderer-raum',
        title: 'Privatnotiz',
        roomScope: 'personal:walter',
        syncOwnerUid: 'room:waro-heimat--walter',
        updatedAt: 1797779000000,
        profileId: 'gemini-cloud',
        messageCount: 0,
      },
    ],
    messagesByConv: new Map(),
    tombstones: [],
  });

  const designAfterRoomSwitch = repoAfterF5
    .getConversationsSnapshot()
    .find((c) => c.id === 'chat-1797775185671');
  assert.ok(designAfterRoomSwitch, 'Chat Design muss vorhanden bleiben');
  assert.equal(designAfterRoomSwitch.messages.length, 438, 'ALLE 438 lokalen Nachrichten müssen sofort geladen sein!');
  assert.equal(designAfterRoomSwitch._messagesLoaded, true);

  // --- SZENARIO 2: Noch ein F5-Reload UND Header-Only-Update vom Hausraum ---
  const repoSecondF5 = new ChatRepository(vault);
  await repoSecondF5.boot('chat-1797775185671', 'waro-heimat');
  await repoSecondF5.applyRemoteDelta({
    ownerId: 'room:waro-heimat',
    sinceSeq: 0,
    nextSeq: 10,
    currentSeq: 10,
    hasMore: false,
    fullResyncRequired: false,
    headers: [
      {
        id: 'chat-1797775185671',
        title: E2EE_LOCKED_PLACEHOLDER, // Selbst ein kaputter E2EE-Platzhalter darf Klartext nicht zerstören!
        roomScope: 'shared',
        syncOwnerUid: 'room:waro-heimat',
        updatedAt: 1797799999999,
        profileId: 'openrouter-cloud',
        messageCount: 438,
      },
    ],
    messagesByConv: new Map(),
    tombstones: [],
  });

  const designAfterHeaderSync = repoSecondF5
    .getConversationsSnapshot()
    .find((c) => c.id === 'chat-1797775185671')!;
  assert.equal(designAfterHeaderSync.title, 'Design', 'E2EE-Platzhalter darf lokalen Klartext-Titel nicht überschreiben');
  assert.equal(designAfterHeaderSync.messages.length, 438, 'Header-Sync darf niemals Nachrichten leeren!');

  // --- SZENARIO 3: Offline-Tablet (Uhr 5 Min zurück!) + PC schreiben gleichzeitig + F5 vor Versand ---
  const localMsg439: ChatMessage = {
    id: 'm-pc-439',
    role: 'user',
    content: 'Vom PC geschrieben kurz vor F5',
    createdAt: 1797800005000,
  };
  await repoSecondF5.upsertLocalConversation(
    {
      ...designAfterHeaderSync,
      updatedAt: 1797800005000,
      messages: [...designAfterHeaderSync.messages, localMsg439],
    },
    ['m-pc-439']
  );

  // Sofort F5 BEVOR das Netzwerk senden konnte -> Outbox muss überleben!
  const repoThirdF5 = new ChatRepository(vault);
  await repoThirdF5.boot('chat-1797775185671', 'waro-heimat');
  assert.equal(repoThirdF5.outbox.gibFuerOwner('room:waro-heimat').length, 2, 'Outbox (Header + Message) muss F5 überleben!');

  // Gleichzeitig kommt vom Handy/Tablet eine Nachricht mit 5 Minuten Nachgang auf der Handy-Uhr herein:
  await repoThirdF5.applyRemoteDelta({
    ownerId: 'room:waro-heimat',
    sinceSeq: 10,
    nextSeq: 11,
    currentSeq: 11,
    hasMore: false,
    fullResyncRequired: false,
    headers: [],
    messagesByConv: new Map([
      [
        'chat-1797775185671',
        [
          {
            id: 'm-tablet-parallel',
            role: 'user',
            content: 'Von Romanas Tablet trotz verstellter Uhr',
            createdAt: 1797799700000,
          },
        ],
      ],
    ]),
    tombstones: [],
  });

  const mergedBoth = repoThirdF5
    .getConversationsSnapshot()
    .find((c) => c.id === 'chat-1797775185671')!;
  assert.equal(mergedBoth.messages.length, 440, '438 + PC-Nachricht + Tablet-Nachricht = 440 (0 Verlust!)');

  // --- SZENARIO 4: Expliziter Tombstone löscht gezielt NUR 1 Nachricht ---
  await repoThirdF5.applyRemoteDelta({
    ownerId: 'room:waro-heimat',
    sinceSeq: 11,
    nextSeq: 12,
    currentSeq: 12,
    hasMore: false,
    fullResyncRequired: false,
    headers: [],
    messagesByConv: new Map(),
    tombstones: [
      {
        id: 'm-tablet-parallel',
        ownerId: 'room:waro-heimat',
        table: 'messages',
        conversationId: 'chat-1797775185671',
        deletedAt: 1797800100000,
        serverSeq: 12,
      },
    ],
  });

  const afterTombstone = repoThirdF5
    .getConversationsSnapshot()
    .find((c) => c.id === 'chat-1797775185671')!;
  assert.equal(afterTombstone.messages.length, 439, 'Tombstone entfernt exakt 1 Nachricht, die anderen 439 bleiben unberührt');

  console.log('✅ FOLTER-TEST #2 BESTANDEN: 438-Msg-F5, Raumwechsel, E2EE-Schutz, Offline-Handy/PC-Merge, Outbox-F5 & Tombstones 100 % GRÜN!');
}

await runTortureSuite();

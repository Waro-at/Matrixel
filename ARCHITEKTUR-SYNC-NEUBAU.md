# ARCHITEKTUR-SYNC-NEUBAU: Local-Vault-First & Monotoner Delta-Sync

Verbindliche Referenz-Architektur für die gesamte Matrixel-Flotte:
- **PC & Linux-Schreibtisch (Web / AppImage):** Primärer Speicher = Lokaler SSD-Tresor (`/api/local-vault/v2/`)
- **Handy & Tablet (Android-APK / PWA):** Primärer Speicher = `IndexedDbVaultAdapter` (kein 5-MB-Limit)
- **1-TB-Raspberry-Pi (`192.168.0.145` / Tailscale `100.122.208.56`):** 24/7-E2EE-Drehscheibe (`HeimSyncTresorEngine` + `HeimSyncSequenzJournal`)
- **Matrixel Native OS (C++20 / Qt6):** `MxSqliteVault` über identisches Delta-Protokoll (`since_seq`)

## 1. Eiserne Grundgesetze
1. **Single Source of Truth im Client (`ChatRepository`):**
   - Die UI liest ausschließlich reaktive Snapshots aus `ChatRepository`.
   - `ConvHeader` (Metadaten im RAM) und `ConvBody` (`messages[]`, LRU-Cache + lokaler Vault) sind physisch getrennt.
   - Kein Metadaten-Sync kann jemals `messages[]` leeren oder `_messagesLoaded` verfälschen.
   - `localStorage['matrixel.conversations']` ("ultraLight"-Skelett) entfällt ersatzlos.
2. **Lokal hat immer Vorrang (`Local-Vault-First`):**
   - Beim Start (`F5`) und beim Öffnen eines Chats lädt `ChatRepository` immer zuerst deterministisch aus dem lokalen Tresor (PC-SSD bzw. APK-IndexedDB), bevor Netzwerk-Deltas gemergt werden.
3. **Verbindlicher `roomScope` + Mehr-Schlüssel-Bund (`SyncKeyRing`):**
   - Jeder Chat trägt ab Geburt/Abspaltung seinen `roomScope`: `'shared'` (`🏠 Gemeinsam`), `'personal:<userId>'` (`🔒 Mein Raum`) oder `'local-only'`.
   - `SyncKeyRing` hält Haus-Schlüssel und persönlichen Schlüssel gleichzeitig im RAM bereit; Raumwechsel überschreibt niemals globale Krypto-Schlüssel.
4. **Persistente `SyncOutboxQueue`:**
   - Jede lokale Änderung landet sofort im lokalen Tresor + in der persistenten Outbox (`UPSERT_HEADER`, `UPSERT_MESSAGES`, `DELETE_TOMBSTONE`) und überlebt `F5`, App-Schließen und Funklöcher.
5. **Monotone Server-Sequenz (`server_seq`) + 30-Tage-Tombstones:**
   - Der Heim-Sync-Server vergibt pro `owner_id` (Raum) streng monoton steigende `server_seq`-Nummern – unabhängig von verstellten Geräte-Uhren.
   - Gelöscht wird ausschließlich über explizite Tombstones (`Add-Wins`), niemals weil ein Datensatz in einer Antwort fehlt.
   - Alte `/rest/v1/`-Routen bleiben für noch nicht aktualisierte APKs aktiv und pflegen `server_seq` + Tombstones automatisch mit.

#include "MxCoreSchemaV3.hpp"
#include "MxCoreCalendarMemorySchema.hpp"

#include <sstream>

namespace mx::core {

void MxCoreSchemaV3::ensureColumn(MxSqlDb& db, std::string_view table, std::string_view col, std::string_view ddlSuffix) {
    if (!db.columnExists(table, col)) {
        std::string sql = "ALTER TABLE \"" + std::string(table) + "\" ADD COLUMN \"" +
                          std::string(col) + "\" " + std::string(ddlSuffix) + ";";
        db.exec(sql);
    }
}

std::string MxCoreSchemaV3::makeOutboxTriggerPair(std::string_view table,
                                                  std::string_view pkCol,
                                                  int depLevel,
                                                  std::string_view ownerUserExpr,
                                                  std::string_view extraUpdateGuard) {
    std::ostringstream ss;
    const std::string guard =
        "COALESCE((SELECT int_val FROM sync_runtime_flags WHERE flag_key = 'applying_remote'), 0) = 0";

    ss << "CREATE TRIGGER IF NOT EXISTS trg_v4_rev_" << table
       << " AFTER UPDATE ON " << table
       << " WHEN " << guard << " AND NEW.row_rev <= OLD.row_rev"
       << (extraUpdateGuard.empty() ? "" : (" AND (" + std::string(extraUpdateGuard) + ")"))
       << " BEGIN "
       << "UPDATE " << table << " SET row_rev = OLD.row_rev + 1 WHERE " << pkCol << " = NEW." << pkCol << "; "
       << "END;\n";

    ss << "DROP TRIGGER IF EXISTS trg_v3_outbox_ins_" << table << ";\n"
       << "DROP TRIGGER IF EXISTS trg_v4_outbox_ins_" << table << ";\n"
       << "CREATE TRIGGER trg_v4_outbox_ins_" << table
       << " AFTER INSERT ON " << table
       << " WHEN " << guard << " BEGIN "
       << "INSERT INTO sync_outbox_v3(owner_user_id, dep_level, table_name, record_id, queued_at_ms) "
       << "VALUES (COALESCE((" << ownerUserExpr << "), 'walter'), " << depLevel << ", '" << table
       << "', NEW." << pkCol << ", COALESCE(NEW.updated_at_ms, 0)) "
       << "ON CONFLICT(owner_user_id, table_name, record_id) DO UPDATE SET "
       << "dep_level = excluded.dep_level, queued_at_ms = excluded.queued_at_ms; "
       << "END;\n";

    ss << "DROP TRIGGER IF EXISTS trg_v3_outbox_upd_" << table << ";\n"
       << "DROP TRIGGER IF EXISTS trg_v4_outbox_upd_" << table << ";\n"
       << "CREATE TRIGGER trg_v4_outbox_upd_" << table
       << " AFTER UPDATE ON " << table
       << " WHEN " << guard
       << (extraUpdateGuard.empty() ? "" : (" AND (" + std::string(extraUpdateGuard) + ")"))
       << " BEGIN "
       << "INSERT INTO sync_outbox_v3(owner_user_id, dep_level, table_name, record_id, queued_at_ms) "
       << "VALUES (COALESCE((" << ownerUserExpr << "), 'walter'), " << depLevel << ", '" << table
       << "', NEW." << pkCol << ", COALESCE(NEW.updated_at_ms, 0)) "
       << "ON CONFLICT(owner_user_id, table_name, record_id) DO UPDATE SET "
       << "dep_level = excluded.dep_level, queued_at_ms = excluded.queued_at_ms; "
       << "END;\n";

    return ss.str();
}

const std::vector<SyncTableSpec>& MxCoreSchemaV3::syncTableSpecs() {
    static const std::vector<SyncTableSpec> kSpecs = {
        // STUFE 0: Einzige Wurzel = Matrixel-Benutzer (0 Raeume!)
        {"users",               "user_id",       0, {"last_pulled_seq", "sync_enabled"}},
        // STUFE 1: Kontakte, WhatsApp-Einladungen, direkte Objekt-Freigaben, Ordner, Listen & Kalender
        {"contacts",            "contact_id",    1, {}},
        {"invites",             "invite_id",     1, {}},
        {"shared_grants",       "grant_id",      1, {}},
        {"folders",             "folder_id",     1, {}},
        {"board_categories",    "category_id",   1, {}},
        {"calendars",           "calendar_id",   1, {}},
        // STUFE 2: Haupt-Objekte (Chats, Aufgaben, Notizen, Wissenskarten & Kalender-Termine)
        {"chats",               "chat_id",       2, {"server_seq"}},
        {"todo_items",          "todo_id",       2, {}},
        {"pin_notes",           "note_id",       2, {}},
        {"memory_cards",        "card_id",       2, {}},
        {"calendar_events",     "event_id",      2, {}},
        // STUFE 3: Termin-Verknuepfungen (Romana-Dreieck), Serien-Ausnahmen, Erinnerungen & Komp-Bloecke
        {"calendar_item_links", "link_id",       3, {}},
        {"calendar_exceptions", "exception_id",  3, {}},
        {"calendar_reminders",  "reminder_id",   3, {}},
        {"komp_blocks",         "komp_block_id", 3, {}},
        // STUFE 4: Nachrichten-Bloecke
        {"message_blocks",      "block_id",      4, {}},
        // STUFE 5: Einzel-Nachrichten, Kausal-Status & Medien-Anhaenge
        {"user_messages",       "message_id",    5, {}},
        {"ai_messages",         "message_id",    5, {}},
        {"status_reports",      "report_id",     5, {}},
        {"media_attachments",   "attachment_id", 5, {}}
    };
    return kSpecs;
}

const SyncTableSpec* MxCoreSchemaV3::findSpec(std::string_view tableName) {
    for (const auto& s : syncTableSpecs()) {
        if (tableName == s.tableName) return &s;
    }
    return nullptr;
}

bool MxCoreSchemaV3::setApplyingRemoteFlag(MxSqlDb& db, bool applying) {
    auto st = db.prepare(
        "INSERT INTO sync_runtime_flags(flag_key, int_val) VALUES ('applying_remote', ?1) "
        "ON CONFLICT(flag_key) DO UPDATE SET int_val = excluded.int_val;");
    if (!st.valid()) return false;
    st.bindInt(1, applying ? 1 : 0);
    return st.stepDone();
}

bool MxCoreSchemaV3::applyClientSchema(MxSqlDb& db) {
    if (!db.isOpen()) return false;
    db.exec("PRAGMA journal_mode=WAL;");
    db.exec("PRAGMA synchronous=NORMAL;");
    db.exec("PRAGMA foreign_keys=ON;");

    const char* coreDdl = R"SQL(
        CREATE TABLE IF NOT EXISTS sync_runtime_flags (
            flag_key TEXT PRIMARY KEY,
            int_val  INTEGER NOT NULL DEFAULT 0
        );
        INSERT OR IGNORE INTO sync_runtime_flags(flag_key, int_val) VALUES ('applying_remote', 0);

        -- STUFE 0: Matrixel-Benutzer (einzige Wurzel, 0 Raeume!)
        CREATE TABLE IF NOT EXISTS users (
            user_id         TEXT PRIMARY KEY,
            handle          TEXT NOT NULL DEFAULT '',
            display_name    TEXT NOT NULL,
            avatar_emoji    TEXT NOT NULL DEFAULT '👤',
            role            TEXT NOT NULL DEFAULT 'member',
            public_key_b64  TEXT NOT NULL DEFAULT '',
            last_pulled_seq INTEGER NOT NULL DEFAULT 0,
            sync_enabled    INTEGER NOT NULL DEFAULT 1,
            created_at_ms   INTEGER NOT NULL,
            updated_at_ms   INTEGER NOT NULL,
            deleted_at_ms   INTEGER,
            row_rev         INTEGER NOT NULL DEFAULT 1
        );

        -- STUFE 1: Direkte Kontakte & WhatsApp-Einladungen (pending | accepted | declined)
        CREATE TABLE IF NOT EXISTS contacts (
            contact_id      TEXT PRIMARY KEY,
            owner_user_id   TEXT NOT NULL DEFAULT 'walter' REFERENCES users(user_id) ON DELETE CASCADE,
            peer_user_id    TEXT NOT NULL,
            display_name    TEXT NOT NULL DEFAULT '',
            avatar_emoji    TEXT NOT NULL DEFAULT '👤',
            public_key_b64  TEXT NOT NULL DEFAULT '',
            trust_state     TEXT NOT NULL DEFAULT 'verified',
            created_at_ms   INTEGER NOT NULL,
            updated_at_ms   INTEGER NOT NULL,
            deleted_at_ms   INTEGER,
            row_rev         INTEGER NOT NULL DEFAULT 1,
            UNIQUE(owner_user_id, peer_user_id)
        );

        CREATE TABLE IF NOT EXISTS invites (
            invite_id          TEXT PRIMARY KEY,
            owner_user_id      TEXT NOT NULL DEFAULT 'walter' REFERENCES users(user_id) ON DELETE CASCADE,
            from_user_id       TEXT NOT NULL,
            from_display_name  TEXT NOT NULL DEFAULT '',
            target_user_id     TEXT NOT NULL,
            entity_kind        TEXT NOT NULL DEFAULT 'contact', -- 'contact' | 'chat' | 'category' | 'calendar'
            entity_id          TEXT NOT NULL DEFAULT '',
            entity_title       TEXT NOT NULL DEFAULT '',
            permission_role    TEXT NOT NULL DEFAULT 'editor',
            wrapped_item_key   TEXT NOT NULL DEFAULT '',
            invite_state       TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'accepted' | 'declined'
            created_at_ms      INTEGER NOT NULL,
            updated_at_ms      INTEGER NOT NULL,
            deleted_at_ms      INTEGER,
            row_rev            INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX IF NOT EXISTS idx_invites_target ON invites(target_user_id, invite_state, created_at_ms DESC);

        CREATE TABLE IF NOT EXISTS shared_grants (
            grant_id          TEXT PRIMARY KEY,
            owner_user_id     TEXT NOT NULL DEFAULT 'walter' REFERENCES users(user_id) ON DELETE CASCADE,
            peer_user_id      TEXT NOT NULL,
            entity_kind       TEXT NOT NULL, -- 'chat' | 'category' | 'calendar'
            entity_id         TEXT NOT NULL,
            permission_role   TEXT NOT NULL DEFAULT 'editor',
            wrapped_item_key  TEXT NOT NULL DEFAULT '',
            created_at_ms     INTEGER NOT NULL,
            updated_at_ms     INTEGER NOT NULL,
            deleted_at_ms     INTEGER,
            row_rev           INTEGER NOT NULL DEFAULT 1,
            UNIQUE(owner_user_id, peer_user_id, entity_kind, entity_id)
        );

        CREATE TABLE IF NOT EXISTS folders (
            folder_id        TEXT PRIMARY KEY,
            owner_user_id    TEXT NOT NULL DEFAULT 'walter' REFERENCES users(user_id) ON DELETE CASCADE,
            name             TEXT NOT NULL,
            sort_order       INTEGER NOT NULL DEFAULT 0,
            expanded         INTEGER NOT NULL DEFAULT 1,
            default_model_id TEXT NOT NULL DEFAULT '',
            system_prompt    TEXT NOT NULL DEFAULT '',
            created_at_ms    INTEGER NOT NULL,
            updated_at_ms    INTEGER NOT NULL,
            deleted_at_ms    INTEGER,
            row_rev          INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX IF NOT EXISTS idx_folders_owner_order ON folders(owner_user_id, deleted_at_ms, sort_order ASC, name ASC);

        CREATE TABLE IF NOT EXISTS board_categories (
            category_id        TEXT PRIMARY KEY,
            owner_user_id      TEXT NOT NULL DEFAULT 'walter' REFERENCES users(user_id) ON DELETE CASCADE,
            name               TEXT NOT NULL,
            icon               TEXT NOT NULL DEFAULT '📋',
            color              TEXT NOT NULL DEFAULT '',
            ai_visible         INTEGER NOT NULL DEFAULT 1,
            sort_order         INTEGER NOT NULL DEFAULT 0,
            created_by_user_id TEXT REFERENCES users(user_id) ON DELETE SET NULL,
            created_at_ms      INTEGER NOT NULL,
            updated_at_ms      INTEGER NOT NULL,
            deleted_at_ms      INTEGER,
            row_rev            INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX IF NOT EXISTS idx_board_categories_owner ON board_categories(owner_user_id, deleted_at_ms, sort_order ASC);

        -- STUFE 2: Chats, Aufgaben (To-Dos) & Pinwand-Notizen
        CREATE TABLE IF NOT EXISTS chats (
            chat_id            TEXT PRIMARY KEY,
            owner_user_id      TEXT NOT NULL DEFAULT 'walter' REFERENCES users(user_id) ON DELETE CASCADE,
            folder_id          TEXT REFERENCES folders(folder_id) ON DELETE SET NULL,
            folder_name        TEXT NOT NULL DEFAULT '',
            title              TEXT NOT NULL,
            model_id           TEXT NOT NULL DEFAULT '',
            topic_description  TEXT NOT NULL DEFAULT '',
            is_trash_chat      INTEGER NOT NULL DEFAULT 0,
            pinned             INTEGER NOT NULL DEFAULT 0,
            sort_rank          INTEGER NOT NULL DEFAULT 999999,
            next_block_seq     INTEGER NOT NULL DEFAULT 1,
            server_seq         INTEGER NOT NULL DEFAULT 0,
            last_preview       TEXT NOT NULL DEFAULT '',
            meta_json          TEXT NOT NULL DEFAULT '{}',
            created_by_user_id TEXT REFERENCES users(user_id) ON DELETE SET NULL,
            created_at_ms      INTEGER NOT NULL,
            updated_at_ms      INTEGER NOT NULL,
            archived_at_ms     INTEGER,
            deleted_at_ms      INTEGER,
            row_rev            INTEGER NOT NULL DEFAULT 1
        );

        CREATE TABLE IF NOT EXISTS todo_items (
            todo_id            TEXT PRIMARY KEY,
            category_id        TEXT NOT NULL REFERENCES board_categories(category_id) ON DELETE CASCADE,
            title              TEXT NOT NULL,
            description        TEXT NOT NULL DEFAULT '',
            done               INTEGER NOT NULL DEFAULT 0,
            important          INTEGER NOT NULL DEFAULT 0,
            ai_created         INTEGER NOT NULL DEFAULT 0,
            sort_order         INTEGER NOT NULL DEFAULT 0,
            due_at_ms          INTEGER,
            tags_json          TEXT NOT NULL DEFAULT '[]',
            author_id          TEXT NOT NULL DEFAULT '',
            author_label       TEXT NOT NULL DEFAULT '',
            completed_by_label TEXT NOT NULL DEFAULT '',
            created_at_ms      INTEGER NOT NULL,
            updated_at_ms      INTEGER NOT NULL,
            deleted_at_ms      INTEGER,
            row_rev            INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX IF NOT EXISTS idx_todo_items_cat ON todo_items(category_id, deleted_at_ms, done ASC, important DESC, sort_order ASC);

        CREATE TABLE IF NOT EXISTS pin_notes (
            note_id       TEXT PRIMARY KEY,
            category_id   TEXT NOT NULL REFERENCES board_categories(category_id) ON DELETE CASCADE,
            title         TEXT NOT NULL DEFAULT '',
            content       TEXT NOT NULL DEFAULT '',
            color         TEXT NOT NULL DEFAULT 'amber',
            pinned        INTEGER NOT NULL DEFAULT 0,
            important     INTEGER NOT NULL DEFAULT 0,
            ai_created    INTEGER NOT NULL DEFAULT 0,
            sort_order    INTEGER NOT NULL DEFAULT 0,
            tags_json     TEXT NOT NULL DEFAULT '[]',
            author_id     TEXT NOT NULL DEFAULT '',
            author_label  TEXT NOT NULL DEFAULT '',
            created_at_ms INTEGER NOT NULL,
            updated_at_ms INTEGER NOT NULL,
            deleted_at_ms INTEGER,
            row_rev       INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX IF NOT EXISTS idx_pin_notes_cat ON pin_notes(category_id, deleted_at_ms, pinned DESC, sort_order ASC);

        -- STUFE 3: Gedaechtnis-Verdichtung
        CREATE TABLE IF NOT EXISTS komp_blocks (
            komp_block_id TEXT PRIMARY KEY,
            chat_id       TEXT NOT NULL REFERENCES chats(chat_id) ON DELETE CASCADE,
            level         INTEGER NOT NULL DEFAULT 1,
            summary_text  TEXT NOT NULL,
            span_start_ms INTEGER NOT NULL,
            span_end_ms   INTEGER NOT NULL,
            needs_refresh INTEGER NOT NULL DEFAULT 0,
            created_at_ms INTEGER NOT NULL,
            updated_at_ms INTEGER NOT NULL,
            deleted_at_ms INTEGER,
            row_rev       INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX IF NOT EXISTS idx_komp_blocks_chronology ON komp_blocks(chat_id, deleted_at_ms, span_start_ms ASC, span_end_ms ASC);

        -- STUFE 4: Nachrichten-Bloecke
        CREATE TABLE IF NOT EXISTS message_blocks (
            block_id           TEXT PRIMARY KEY,
            chat_id            TEXT NOT NULL REFERENCES chats(chat_id) ON DELETE CASCADE,
            komp_block_id      TEXT REFERENCES komp_blocks(komp_block_id) ON DELETE SET NULL,
            origin_chat_id     TEXT REFERENCES chats(chat_id) ON DELETE SET NULL,
            block_timestamp_ms INTEGER NOT NULL,
            block_seq          INTEGER NOT NULL,
            time_state         INTEGER NOT NULL DEFAULT 2,
            mono_ms            INTEGER,
            boot_id            TEXT,
            topic_tag          TEXT,
            created_at_ms      INTEGER NOT NULL DEFAULT 0,
            updated_at_ms      INTEGER NOT NULL,
            deleted_at_ms      INTEGER,
            row_rev            INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX IF NOT EXISTS idx_message_blocks_chronology ON message_blocks(chat_id, deleted_at_ms, block_timestamp_ms ASC, block_seq ASC);
        CREATE INDEX IF NOT EXISTS idx_message_blocks_komp ON message_blocks(komp_block_id);

        -- STUFE 5: Einzel-Nachrichten, Status-Berichte & Medien-Anhaenge
        CREATE TABLE IF NOT EXISTS user_messages (
            message_id       TEXT PRIMARY KEY,
            block_id         TEXT NOT NULL REFERENCES message_blocks(block_id) ON DELETE CASCADE,
            author_id        TEXT NOT NULL DEFAULT '',
            author_label     TEXT NOT NULL DEFAULT '',
            input_mode       TEXT NOT NULL DEFAULT 'text',
            content          TEXT NOT NULL,
            attachments_json TEXT,
            meta_json        TEXT,
            created_at_ms    INTEGER NOT NULL,
            updated_at_ms    INTEGER NOT NULL,
            deleted_at_ms    INTEGER,
            row_rev          INTEGER NOT NULL DEFAULT 1
        );
        CREATE UNIQUE INDEX IF NOT EXISTS idx_user_messages_one_active ON user_messages(block_id) WHERE deleted_at_ms IS NULL;

        CREATE TABLE IF NOT EXISTS ai_messages (
            message_id        TEXT PRIMARY KEY,
            block_id          TEXT NOT NULL REFERENCES message_blocks(block_id) ON DELETE CASCADE,
            seq_in_block      INTEGER NOT NULL DEFAULT 0,
            model_id          TEXT NOT NULL DEFAULT '',
            provider          TEXT NOT NULL DEFAULT '',
            content           TEXT NOT NULL,
            reasoning         TEXT,
            duration_ms       INTEGER NOT NULL DEFAULT 0,
            prompt_tokens     INTEGER NOT NULL DEFAULT 0,
            completion_tokens INTEGER NOT NULL DEFAULT 0,
            tool_calls_json   TEXT,
            attachments_json  TEXT,
            meta_json         TEXT,
            created_at_ms     INTEGER NOT NULL,
            updated_at_ms     INTEGER NOT NULL,
            deleted_at_ms     INTEGER,
            row_rev           INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX IF NOT EXISTS idx_ai_messages_block ON ai_messages(block_id, deleted_at_ms, seq_in_block ASC, created_at_ms ASC);

        CREATE TABLE IF NOT EXISTS status_reports (
            report_id      TEXT PRIMARY KEY,
            block_id       TEXT NOT NULL REFERENCES message_blocks(block_id) ON DELETE CASCADE,
            ref_message_id TEXT,
            seq_in_block   INTEGER NOT NULL DEFAULT 0,
            report_kind    TEXT NOT NULL DEFAULT 'notice',
            placement      TEXT NOT NULL DEFAULT 'after',
            content        TEXT NOT NULL,
            meta_json      TEXT,
            created_at_ms  INTEGER NOT NULL,
            updated_at_ms  INTEGER NOT NULL,
            deleted_at_ms  INTEGER,
            row_rev        INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX IF NOT EXISTS idx_status_reports_block ON status_reports(block_id, deleted_at_ms, seq_in_block ASC, created_at_ms ASC);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_status_one_model_switch_per_ref
            ON status_reports(block_id, COALESCE(ref_message_id, ''))
            WHERE report_kind = 'model_switch' AND deleted_at_ms IS NULL;

        CREATE TABLE IF NOT EXISTS media_attachments (
            attachment_id TEXT PRIMARY KEY,
            owner_kind    TEXT NOT NULL,
            owner_id      TEXT NOT NULL,
            file_name     TEXT NOT NULL DEFAULT '',
            mime_type     TEXT NOT NULL DEFAULT 'image/webp',
            byte_size     INTEGER NOT NULL DEFAULT 0,
            sha256_hex    TEXT NOT NULL DEFAULT '',
            data_b64      TEXT NOT NULL DEFAULT '',
            rel_path      TEXT NOT NULL DEFAULT '',
            sort_order    INTEGER NOT NULL DEFAULT 0,
            created_at_ms INTEGER NOT NULL,
            updated_at_ms INTEGER NOT NULL,
            deleted_at_ms INTEGER,
            row_rev       INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX IF NOT EXISTS idx_media_attachments_owner ON media_attachments(owner_kind, owner_id, deleted_at_ms, sort_order ASC);

        -- Lokale Sync-Steuertabellen (pro Benutzer, 0 Raeume!)
        CREATE TABLE IF NOT EXISTS sync_outbox_v3 (
            outbox_seq    INTEGER PRIMARY KEY AUTOINCREMENT,
            owner_user_id TEXT NOT NULL,
            dep_level     INTEGER NOT NULL,
            table_name    TEXT NOT NULL,
            record_id     TEXT NOT NULL,
            queued_at_ms  INTEGER NOT NULL DEFAULT 0,
            UNIQUE(owner_user_id, table_name, record_id) ON CONFLICT REPLACE
        );
        CREATE INDEX IF NOT EXISTS idx_sync_outbox_v3_order ON sync_outbox_v3(owner_user_id, dep_level ASC, outbox_seq ASC);

        CREATE TABLE IF NOT EXISTS sync_pull_windows (
            owner_user_id TEXT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
            since_seq     INTEGER NOT NULL DEFAULT 0,
            target_seq    INTEGER NOT NULL DEFAULT 0,
            offset_pos    INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS os_settings (key TEXT PRIMARY KEY, val TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS vault_kv (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at_ms INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS chat_folders (
            name TEXT PRIMARY KEY, sort_order INTEGER NOT NULL DEFAULT 0,
            expanded INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL DEFAULT 0,
            default_model_id TEXT NOT NULL DEFAULT '', system_prompt TEXT NOT NULL DEFAULT ''
        );
        CREATE TABLE IF NOT EXISTS block_move_batches (
            batch_id TEXT PRIMARY KEY, folder_name TEXT NOT NULL, operation_mode TEXT NOT NULL,
            description TEXT NOT NULL, created_at_ms INTEGER NOT NULL, undone_at_ms INTEGER
        );
        CREATE TABLE IF NOT EXISTS block_move_items (
            batch_id TEXT NOT NULL REFERENCES block_move_batches(batch_id) ON DELETE CASCADE,
            block_id TEXT NOT NULL REFERENCES message_blocks(block_id) ON DELETE CASCADE,
            from_chat_id TEXT NOT NULL, to_chat_id TEXT NOT NULL, prev_komp_block_id TEXT,
            PRIMARY KEY (batch_id, block_id)
        );
        CREATE TABLE IF NOT EXISTS chat_audit_log (
            log_id INTEGER PRIMARY KEY AUTOINCREMENT, created_at_ms INTEGER NOT NULL,
            actor TEXT NOT NULL, action TEXT NOT NULL, chat_id TEXT NOT NULL DEFAULT '',
            target_id TEXT NOT NULL DEFAULT '', detail_json TEXT NOT NULL DEFAULT '{}'
        );
    )SQL";

    if (!db.exec(coreDdl)) return false;

    ensureColumn(db, "users", "last_pulled_seq", "INTEGER NOT NULL DEFAULT 0");
    ensureColumn(db, "users", "sync_enabled", "INTEGER NOT NULL DEFAULT 1");
    ensureColumn(db, "chats", "owner_user_id", "TEXT NOT NULL DEFAULT 'walter'");
    ensureColumn(db, "chats", "folder_id", "TEXT REFERENCES folders(folder_id) ON DELETE SET NULL");
    ensureColumn(db, "chats", "created_by_user_id", "TEXT REFERENCES users(user_id) ON DELETE SET NULL");
    ensureColumn(db, "chats", "row_rev", "INTEGER NOT NULL DEFAULT 1");
    ensureColumn(db, "komp_blocks", "row_rev", "INTEGER NOT NULL DEFAULT 1");
    ensureColumn(db, "message_blocks", "origin_chat_id", "TEXT REFERENCES chats(chat_id) ON DELETE SET NULL");
    ensureColumn(db, "message_blocks", "created_at_ms", "INTEGER NOT NULL DEFAULT 0");
    ensureColumn(db, "message_blocks", "row_rev", "INTEGER NOT NULL DEFAULT 1");
    ensureColumn(db, "user_messages", "row_rev", "INTEGER NOT NULL DEFAULT 1");
    ensureColumn(db, "ai_messages", "row_rev", "INTEGER NOT NULL DEFAULT 1");
    ensureColumn(db, "status_reports", "row_rev", "INTEGER NOT NULL DEFAULT 1");

    db.exec("CREATE INDEX IF NOT EXISTS idx_chats_owner_folder ON chats(owner_user_id, folder_id, deleted_at_ms, archived_at_ms, pinned DESC, sort_rank ASC, updated_at_ms DESC);");
    db.exec("CREATE INDEX IF NOT EXISTS idx_chats_folder_order ON chats(folder_name, deleted_at_ms, archived_at_ms, pinned DESC, sort_rank ASC, updated_at_ms DESC);");

    const char* integrityTriggers = R"SQL(
        CREATE TRIGGER IF NOT EXISTS trg_folders_sync_chat_folder_name
        AFTER UPDATE OF name, deleted_at_ms ON folders BEGIN
            UPDATE chats
               SET folder_name = CASE WHEN NEW.deleted_at_ms IS NOT NULL THEN '' ELSE NEW.name END,
                   folder_id   = CASE WHEN NEW.deleted_at_ms IS NOT NULL THEN NULL ELSE folder_id END
             WHERE folder_id = NEW.folder_id;
        END;

        CREATE TRIGGER IF NOT EXISTS trg_auto_hide_empty_block_after_user
        AFTER UPDATE OF deleted_at_ms ON user_messages WHEN NEW.deleted_at_ms IS NOT NULL BEGIN
            UPDATE message_blocks SET deleted_at_ms = NEW.deleted_at_ms, updated_at_ms = NEW.deleted_at_ms
             WHERE block_id = NEW.block_id AND deleted_at_ms IS NULL
               AND NOT EXISTS (SELECT 1 FROM user_messages WHERE block_id = NEW.block_id AND deleted_at_ms IS NULL)
               AND NOT EXISTS (SELECT 1 FROM ai_messages WHERE block_id = NEW.block_id AND deleted_at_ms IS NULL);
        END;

        CREATE TRIGGER IF NOT EXISTS trg_auto_hide_empty_block_after_ai
        AFTER UPDATE OF deleted_at_ms ON ai_messages WHEN NEW.deleted_at_ms IS NOT NULL BEGIN
            UPDATE message_blocks SET deleted_at_ms = NEW.deleted_at_ms, updated_at_ms = NEW.deleted_at_ms
             WHERE block_id = NEW.block_id AND deleted_at_ms IS NULL
               AND NOT EXISTS (SELECT 1 FROM user_messages WHERE block_id = NEW.block_id AND deleted_at_ms IS NULL)
               AND NOT EXISTS (SELECT 1 FROM ai_messages WHERE block_id = NEW.block_id AND deleted_at_ms IS NULL);
        END;
    )SQL";
    if (!db.exec(integrityTriggers)) return false;

    std::string trigSql;
    trigSql += makeOutboxTriggerPair("users", "user_id", 0, "SELECT NEW.user_id",
                                     "NEW.display_name != OLD.display_name OR NEW.public_key_b64 != OLD.public_key_b64 OR COALESCE(NEW.deleted_at_ms,-1) != COALESCE(OLD.deleted_at_ms,-1)");
    trigSql += makeOutboxTriggerPair("contacts", "contact_id", 1, "SELECT NEW.owner_user_id");
    trigSql += makeOutboxTriggerPair("invites", "invite_id", 1, "SELECT NEW.owner_user_id");
    trigSql += makeOutboxTriggerPair("shared_grants", "grant_id", 1, "SELECT NEW.owner_user_id");
    trigSql += makeOutboxTriggerPair("folders", "folder_id", 1, "SELECT NEW.owner_user_id");
    trigSql += makeOutboxTriggerPair("board_categories", "category_id", 1, "SELECT NEW.owner_user_id");
    trigSql += makeOutboxTriggerPair("chats", "chat_id", 2, "SELECT NEW.owner_user_id",
                                     "NEW.server_seq = OLD.server_seq");
    trigSql += makeOutboxTriggerPair("todo_items", "todo_id", 2,
                                     "SELECT owner_user_id FROM board_categories WHERE category_id = NEW.category_id");
    trigSql += makeOutboxTriggerPair("pin_notes", "note_id", 2,
                                     "SELECT owner_user_id FROM board_categories WHERE category_id = NEW.category_id");
    trigSql += makeOutboxTriggerPair("komp_blocks", "komp_block_id", 3,
                                     "SELECT owner_user_id FROM chats WHERE chat_id = NEW.chat_id");
    trigSql += makeOutboxTriggerPair("message_blocks", "block_id", 4,
                                     "SELECT owner_user_id FROM chats WHERE chat_id = NEW.chat_id");
    trigSql += makeOutboxTriggerPair("user_messages", "message_id", 5,
                                     "SELECT c.owner_user_id FROM message_blocks mb JOIN chats c ON c.chat_id = mb.chat_id WHERE mb.block_id = NEW.block_id");
    trigSql += makeOutboxTriggerPair("ai_messages", "message_id", 5,
                                     "SELECT c.owner_user_id FROM message_blocks mb JOIN chats c ON c.chat_id = mb.chat_id WHERE mb.block_id = NEW.block_id");
    trigSql += makeOutboxTriggerPair("status_reports", "report_id", 5,
                                     "SELECT c.owner_user_id FROM message_blocks mb JOIN chats c ON c.chat_id = mb.chat_id WHERE mb.block_id = NEW.block_id");
    trigSql += makeOutboxTriggerPair(
        "media_attachments", "attachment_id", 5,
        "SELECT CASE NEW.owner_kind "
        "WHEN 'todo' THEN (SELECT bc.owner_user_id FROM todo_items t JOIN board_categories bc ON bc.category_id = t.category_id WHERE t.todo_id = NEW.owner_id) "
        "WHEN 'note' THEN (SELECT bc.owner_user_id FROM pin_notes n JOIN board_categories bc ON bc.category_id = n.category_id WHERE n.note_id = NEW.owner_id) "
        "WHEN 'user_message' THEN (SELECT c.owner_user_id FROM user_messages um JOIN message_blocks mb ON mb.block_id = um.block_id JOIN chats c ON c.chat_id = mb.chat_id WHERE um.message_id = NEW.owner_id) "
        "WHEN 'ai_message' THEN (SELECT c.owner_user_id FROM ai_messages am JOIN message_blocks mb ON mb.block_id = am.block_id JOIN chats c ON c.chat_id = mb.chat_id WHERE am.message_id = NEW.owner_id) "
        "WHEN 'event' THEN (SELECT e.owner_user_id FROM calendar_events e WHERE e.event_id = NEW.owner_id) "
        "WHEN 'memory_card' THEN (SELECT m.owner_user_id FROM memory_cards m WHERE m.card_id = NEW.owner_id) "
        "ELSE 'walter' END");

    if (!db.exec(trigSql)) return false;
    return MxCoreCalendarMemorySchema::applySchemaAndTriggers(db);
}

} // namespace mx::core

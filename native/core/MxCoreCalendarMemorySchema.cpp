#include "MxCoreCalendarMemorySchema.hpp"
#include "MxCoreSchemaV3.hpp"

namespace mx::core {

bool MxCoreCalendarMemorySchema::applySchemaAndTriggers(MxSqlDb& db) {
    MxCoreSchemaV3::ensureColumn(db, "todo_items", "due_date",           "TEXT NOT NULL DEFAULT ''");
    MxCoreSchemaV3::ensureColumn(db, "todo_items", "scheduled_date",     "TEXT NOT NULL DEFAULT ''");
    MxCoreSchemaV3::ensureColumn(db, "todo_items", "scheduled_start_ms", "INTEGER");
    MxCoreSchemaV3::ensureColumn(db, "todo_items", "scheduled_end_ms",   "INTEGER");
    MxCoreSchemaV3::ensureColumn(db, "todo_items", "scheduled_all_day",  "INTEGER NOT NULL DEFAULT 0");
    MxCoreSchemaV3::ensureColumn(db, "todo_items", "rollover_policy",    "TEXT NOT NULL DEFAULT 'carry_forward'");
    MxCoreSchemaV3::ensureColumn(db, "todo_items", "bucket_period",      "TEXT NOT NULL DEFAULT ''");
    MxCoreSchemaV3::ensureColumn(db, "todo_items", "reminder_at_ms",     "INTEGER");

    MxCoreSchemaV3::ensureColumn(db, "pin_notes",  "journal_date",       "TEXT NOT NULL DEFAULT ''");
    MxCoreSchemaV3::ensureColumn(db, "pin_notes",  "pinned_to_calendar", "INTEGER NOT NULL DEFAULT 0");

    const char* ddl = R"SQL(
        -- STUFE 1: Kalender-Buecher pro Benutzer (Persoenlich, Gesundheit, Familie, Geburtstage ...)
        CREATE TABLE IF NOT EXISTS calendars (
            calendar_id          TEXT PRIMARY KEY,
            owner_user_id        TEXT NOT NULL DEFAULT 'walter' REFERENCES users(user_id) ON DELETE CASCADE,
            title                TEXT NOT NULL,
            color                TEXT NOT NULL DEFAULT '#38bdf8',
            icon                 TEXT NOT NULL DEFAULT 'calendar',
            sort_order           INTEGER NOT NULL DEFAULT 0,
            is_visible           INTEGER NOT NULL DEFAULT 1,
            is_default           INTEGER NOT NULL DEFAULT 0,
            default_reminder_min INTEGER NOT NULL DEFAULT 30,
            ai_visible           INTEGER NOT NULL DEFAULT 1,
            ics_source           TEXT NOT NULL DEFAULT '',
            created_by_user_id   TEXT REFERENCES users(user_id) ON DELETE SET NULL,
            created_at_ms        INTEGER NOT NULL DEFAULT 0,
            updated_at_ms        INTEGER NOT NULL DEFAULT 0,
            deleted_at_ms        INTEGER,
            row_rev              INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX IF NOT EXISTS idx_calendars_owner ON calendars(owner_user_id, sort_order);

        -- STUFE 2: Ueber-Gedaechtnis-Wissenskarten (100% offline-fest in SQLite)
        CREATE TABLE IF NOT EXISTS memory_cards (
            card_id              TEXT PRIMARY KEY,
            owner_user_id        TEXT NOT NULL DEFAULT 'walter' REFERENCES users(user_id) ON DELETE CASCADE,
            title                TEXT NOT NULL,
            category             TEXT NOT NULL DEFAULT 'allgemein',
            short_essence        TEXT NOT NULL DEFAULT '',
            content              TEXT NOT NULL DEFAULT '',
            tags_json            TEXT NOT NULL DEFAULT '[]',
            locked               INTEGER NOT NULL DEFAULT 0,
            ai_visible           INTEGER NOT NULL DEFAULT 1,
            source_chat_id       TEXT NOT NULL DEFAULT '',
            sort_order           INTEGER NOT NULL DEFAULT 0,
            created_by_user_id   TEXT REFERENCES users(user_id) ON DELETE SET NULL,
            created_at_ms        INTEGER NOT NULL DEFAULT 0,
            updated_at_ms        INTEGER NOT NULL DEFAULT 0,
            deleted_at_ms        INTEGER,
            row_rev              INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX IF NOT EXISTS idx_memory_cards_owner_cat ON memory_cards(owner_user_id, category, updated_at_ms DESC);

        -- STUFE 2: Kalender-Termine (Termin-Mappen, Serien, Geburtstage mit Alter, Schnell-Checkliste)
        CREATE TABLE IF NOT EXISTS calendar_events (
            event_id             TEXT PRIMARY KEY,
            owner_user_id        TEXT NOT NULL DEFAULT 'walter' REFERENCES users(user_id) ON DELETE CASCADE,
            calendar_id          TEXT REFERENCES calendars(calendar_id) ON DELETE SET NULL,
            title                TEXT NOT NULL,
            description          TEXT NOT NULL DEFAULT '',
            location             TEXT NOT NULL DEFAULT '',
            url_or_phone         TEXT NOT NULL DEFAULT '',
            event_kind           TEXT NOT NULL DEFAULT 'appointment',
            status               TEXT NOT NULL DEFAULT 'confirmed',
            priority             INTEGER NOT NULL DEFAULT 0,
            color_override       TEXT NOT NULL DEFAULT '',
            start_at_ms          INTEGER NOT NULL DEFAULT 0,
            end_at_ms            INTEGER NOT NULL DEFAULT 0,
            all_day              INTEGER NOT NULL DEFAULT 0,
            start_date           TEXT NOT NULL DEFAULT '',
            end_date             TEXT NOT NULL DEFAULT '',
            timezone             TEXT NOT NULL DEFAULT 'Europe/Vienna',
            rrule                TEXT NOT NULL DEFAULT '',
            recurrence_until_ms  INTEGER,
            birth_year           INTEGER,
            checklist_json       TEXT NOT NULL DEFAULT '[]',
            ai_visible           INTEGER NOT NULL DEFAULT 1,
            created_by_user_id   TEXT REFERENCES users(user_id) ON DELETE SET NULL,
            created_at_ms        INTEGER NOT NULL DEFAULT 0,
            updated_at_ms        INTEGER NOT NULL DEFAULT 0,
            deleted_at_ms        INTEGER,
            row_rev              INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX IF NOT EXISTS idx_cal_events_time ON calendar_events(owner_user_id, start_at_ms, end_at_ms);
        CREATE INDEX IF NOT EXISTS idx_cal_events_date ON calendar_events(owner_user_id, start_date, end_date);
        CREATE INDEX IF NOT EXISTS idx_cal_events_cal  ON calendar_events(calendar_id);

        -- STUFE 3: Das lebendige Dreieck (n:m-Bruecke Termin <-> Todo / Notiz / Chat / Skizze / Wissenskarte)
        CREATE TABLE IF NOT EXISTS calendar_item_links (
            link_id              TEXT PRIMARY KEY,
            owner_user_id        TEXT NOT NULL DEFAULT 'walter' REFERENCES users(user_id) ON DELETE CASCADE,
            event_id             TEXT NOT NULL REFERENCES calendar_events(event_id) ON DELETE CASCADE,
            occurrence_date      TEXT NOT NULL DEFAULT '',
            target_kind          TEXT NOT NULL,
            target_id            TEXT NOT NULL,
            link_role            TEXT NOT NULL DEFAULT 'related',
            offset_days          INTEGER NOT NULL DEFAULT 0,
            sort_order           INTEGER NOT NULL DEFAULT 0,
            created_at_ms        INTEGER NOT NULL DEFAULT 0,
            updated_at_ms        INTEGER NOT NULL DEFAULT 0,
            deleted_at_ms        INTEGER,
            row_rev              INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX IF NOT EXISTS idx_cal_links_event  ON calendar_item_links(event_id, sort_order);
        CREATE INDEX IF NOT EXISTS idx_cal_links_target ON calendar_item_links(target_kind, target_id);

        -- STUFE 3: Einzel-Ausnahmen bei Serienterminen
        CREATE TABLE IF NOT EXISTS calendar_exceptions (
            exception_id         TEXT PRIMARY KEY,
            owner_user_id        TEXT NOT NULL DEFAULT 'walter' REFERENCES users(user_id) ON DELETE CASCADE,
            event_id             TEXT NOT NULL REFERENCES calendar_events(event_id) ON DELETE CASCADE,
            occurrence_date      TEXT NOT NULL,
            original_start_ms    INTEGER NOT NULL DEFAULT 0,
            is_cancelled         INTEGER NOT NULL DEFAULT 0,
            override_start_ms    INTEGER,
            override_end_ms      INTEGER,
            override_all_day     INTEGER,
            override_title       TEXT NOT NULL DEFAULT '',
            override_location    TEXT NOT NULL DEFAULT '',
            override_description TEXT NOT NULL DEFAULT '',
            override_checklist   TEXT NOT NULL DEFAULT '',
            created_at_ms        INTEGER NOT NULL DEFAULT 0,
            updated_at_ms        INTEGER NOT NULL DEFAULT 0,
            deleted_at_ms        INTEGER,
            row_rev              INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX IF NOT EXISTS idx_cal_exc_event ON calendar_exceptions(event_id, occurrence_date);

        -- STUFE 3: Erinnerungen inkl. Wunsch-Uhrzeit bei Ganztagesterminen
        CREATE TABLE IF NOT EXISTS calendar_reminders (
            reminder_id          TEXT PRIMARY KEY,
            owner_user_id        TEXT NOT NULL DEFAULT 'walter' REFERENCES users(user_id) ON DELETE CASCADE,
            event_id             TEXT NOT NULL REFERENCES calendar_events(event_id) ON DELETE CASCADE,
            offset_minutes       INTEGER NOT NULL DEFAULT 30,
            at_time_of_day       TEXT NOT NULL DEFAULT '',
            channel              TEXT NOT NULL DEFAULT 'os_popup',
            label                TEXT NOT NULL DEFAULT '',
            snoozed_until_ms     INTEGER,
            acknowledged_at_ms   INTEGER,
            created_at_ms        INTEGER NOT NULL DEFAULT 0,
            updated_at_ms        INTEGER NOT NULL DEFAULT 0,
            deleted_at_ms        INTEGER,
            row_rev              INTEGER NOT NULL DEFAULT 1
        );
        CREATE INDEX IF NOT EXISTS idx_cal_rem_event ON calendar_reminders(event_id);

        CREATE INDEX IF NOT EXISTS idx_todo_sched_date ON todo_items(scheduled_date);
        CREATE INDEX IF NOT EXISTS idx_todo_due_date   ON todo_items(due_date);
        CREATE INDEX IF NOT EXISTS idx_pin_journal     ON pin_notes(journal_date);
    )SQL";
    if (!db.exec(ddl)) return false;

    std::string trigSql;
    trigSql += MxCoreSchemaV3::makeOutboxTriggerPair("calendars",           "calendar_id",  1, "SELECT NEW.owner_user_id");
    trigSql += MxCoreSchemaV3::makeOutboxTriggerPair("memory_cards",        "card_id",      2, "SELECT NEW.owner_user_id");
    trigSql += MxCoreSchemaV3::makeOutboxTriggerPair("calendar_events",     "event_id",     2, "SELECT NEW.owner_user_id");
    trigSql += MxCoreSchemaV3::makeOutboxTriggerPair("calendar_item_links", "link_id",      3, "SELECT NEW.owner_user_id");
    trigSql += MxCoreSchemaV3::makeOutboxTriggerPair("calendar_exceptions", "exception_id", 3, "SELECT NEW.owner_user_id");
    trigSql += MxCoreSchemaV3::makeOutboxTriggerPair("calendar_reminders",  "reminder_id",  3, "SELECT NEW.owner_user_id");

    return db.exec(trigSql);
}

} // namespace mx::core

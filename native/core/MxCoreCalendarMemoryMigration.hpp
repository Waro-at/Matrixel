#pragma once

#include "MxSqlite3Api.hpp"
#include <string>

namespace mx::core {

/**
 * MxCoreCalendarMemoryMigration
 * Idempotente Einmal-Migration fuer Option B:
 * 1. Standard-Kalenderbuecher in 'private' & 'family' anlegen
 * 2. Alle Ueber-Gedaechtnis-Karten aus ueber-gedaechtnis-db.json nach memory_cards uebernehmen
 * 3. Vorhandene Termine aus .os-state/state.json nach calendar_events uebernehmen
 * 4. Neue Zeilen in sync_outbox_v3 fuer den 1-TB-Pi-Erst-Sync einreihen
 */
class MxCoreCalendarMemoryMigration {
public:
    static bool migrateExtrasIfNeeded(MxSqlDb& db,
                                      const std::string& systemDir,
                                      const std::string& activeUserId);
};

} // namespace mx::core

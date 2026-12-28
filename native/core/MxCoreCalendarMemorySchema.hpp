#pragma once

#include "MxSqlite3Api.hpp"

namespace mx::core {

/**
 * MxCoreCalendarMemorySchema (Option B + Romana-Kalender-Fundament)
 *
 * Erweitert das Stufe-0..5-SQL-Schema um:
 * - Kalender-Zeitblock- & Tagesblatt-Spalten auf todo_items & pin_notes
 * - Stufe 1: calendars (Kalender-Buecher pro Raum inkl. KI-Schloss)
 * - Stufe 2: memory_cards (Ueber-Gedaechtnis-Wissenskarten)
 * - Stufe 2: calendar_events (Termine, Serien, Geburtstage mit Alter, Schnell-Checkliste)
 * - Stufe 3: calendar_item_links (n:m-Bruecke Termin <-> Aufgabe / Notiz / Chat / Skizze)
 * - Stufe 3: calendar_exceptions (Einzel-Ausnahmen bei Serienterminen)
 * - Stufe 3: calendar_reminders (Erinnerungen inkl. Wunsch-Uhrzeit bei Ganztagesterminen)
 */
class MxCoreCalendarMemorySchema {
public:
    static bool applySchemaAndTriggers(MxSqlDb& db);
};

} // namespace mx::core

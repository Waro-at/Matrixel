#include "MxCoreCalendarMemoryMigration.hpp"
#include "MxCoreCrypto.hpp"
#include "MxCoreJson.hpp"
#include "MxCoreSchemaV3.hpp"

#include <chrono>
#include <cstdlib>
#include <filesystem>
#include <fstream>

namespace fs = std::filesystem;

namespace mx::core {

namespace {

int64_t nowMs() {
    return std::chrono::duration_cast<std::chrono::milliseconds>(
               std::chrono::system_clock::now().time_since_epoch())
        .count();
}

std::string readFileUtf8(const fs::path& p) {
    if (!fs::exists(p)) return {};
    std::ifstream in(p, std::ios::binary);
    if (!in) return {};
    return std::string((std::istreambuf_iterator<char>(in)), std::istreambuf_iterator<char>());
}

std::string resolveHomeDir() {
    const char* h = std::getenv("HOME");
    return (h && *h) ? std::string(h) : "/home/matrixel";
}

void seedDefaultCalendars(MxSqlDb& db, const std::string& ownerUserId, int64_t now) {
    struct DefCal {
        const char* id;
        const char* title;
        const char* color;
        const char* icon;
        int sortOrder;
        int defRemMin;
    };
    const DefCal defs[] = {
        {"cal-private-main", "Persönlich",            "#38bdf8", "calendar", 1, 30},
        {"cal-private-med",  "Gesundheit & Vorsorge", "#f472b6", "heart",    2, 1440},
        {"cal-family-main",  "Wohnzimmer & Familie",  "#fbbf24", "home",     3, 60},
        {"cal-family-bday",  "Geburtstage & Feste",   "#a78bfa", "gift",     4, 2880},
    };
    auto stmt = db.prepare(
        "INSERT INTO calendars("
        "calendar_id, owner_user_id, title, color, icon, sort_order, is_visible, is_default, "
        "default_reminder_min, ai_visible, ics_source, created_by_user_id, created_at_ms, updated_at_ms, deleted_at_ms, row_rev"
        ") VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, ?7, ?8, 1, '', ?2, ?9, ?9, NULL, 1) "
        "ON CONFLICT(calendar_id) DO NOTHING;"
    );
    if (!stmt.valid()) return;
    for (const auto& c : defs) {
        stmt.reset();
        stmt.bindText(1, c.id);
        stmt.bindText(2, ownerUserId);
        stmt.bindText(3, c.title);
        stmt.bindText(4, c.color);
        stmt.bindText(5, c.icon);
        stmt.bindInt(6, c.sortOrder);
        stmt.bindInt(7, c.sortOrder == 1 ? 1 : 0);
        stmt.bindInt(8, c.defRemMin);
        stmt.bindInt64(9, now);
        stmt.stepDone();
    }
}

void importMemoryCardsJson(MxSqlDb& db, const fs::path& jsonPath, const std::string& ownerUserId, int64_t now) {
    const std::string raw = readFileUtf8(jsonPath);
    if (raw.empty()) return;
    const MxJsonValue root = MxJsonValue::parse(raw);
    if (!root.isObject()) return;

    const MxJsonValue cards = root.get("cards");
    if (cards.isArray()) {
        auto stmt = db.prepare(
            "INSERT INTO memory_cards("
            "card_id, owner_user_id, title, category, short_essence, content, tags_json, "
            "locked, ai_visible, source_chat_id, sort_order, created_by_user_id, "
            "created_at_ms, updated_at_ms, deleted_at_ms, row_rev"
            ") VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 1, ?9, ?10, ?2, ?11, ?12, NULL, 1) "
            "ON CONFLICT(card_id) DO NOTHING;"
        );
        if (stmt.valid()) {
            int orderIdx = 1;
            for (const auto& c : cards.asArray()) {
                if (!c.isObject()) continue;
                const std::string id = MxCoreCrypto::trim(c.get("id").toString());
                std::string title = MxCoreCrypto::trim(c.get("titel").toString());
                if (title.empty()) title = MxCoreCrypto::trim(c.get("title").toString());
                if (id.empty() || title.empty()) continue;

                std::string cat = MxCoreCrypto::trim(c.get("kategorie").toString());
                if (cat.empty()) cat = MxCoreCrypto::trim(c.get("category").toString("allgemein"));

                std::string essenz = c.get("kurzEssenz").toString();
                if (essenz.empty()) essenz = c.get("shortEssenz").toString();

                std::string content = c.get("inhalt").toString();
                if (content.empty()) content = c.get("content").toString();

                const bool locked = c.get("gesperrt").toBool(c.get("locked").toBool(false));
                std::string srcChat = c.get("quellChatId").toString();
                if (srcChat.empty()) srcChat = c.get("sourceChatId").toString();

                const int64_t createdAt = c.get("erstelltAm").toInt64(c.get("createdAt").toInt64(now));
                const int64_t updatedAt = c.get("aktualisiertAm").toInt64(c.get("updatedAt").toInt64(createdAt));
                const std::string tagsJson = c.get("stichworte").isArray() ? c.get("stichworte").dump() : "[]";

                stmt.reset();
                stmt.bindText(1, id);
                stmt.bindText(2, ownerUserId);
                stmt.bindText(3, title);
                stmt.bindText(4, cat);
                stmt.bindText(5, essenz);
                stmt.bindText(6, content);
                stmt.bindText(7, tagsJson);
                stmt.bindInt(8, locked ? 1 : 0);
                stmt.bindText(9, srcChat);
                stmt.bindInt(10, orderIdx++);
                stmt.bindInt64(11, createdAt > 0 ? createdAt : now);
                stmt.bindInt64(12, updatedAt > 0 ? updatedAt : now);
                stmt.stepDone();
            }
        }
    }
}

} // namespace

bool MxCoreCalendarMemoryMigration::migrateExtrasIfNeeded(MxSqlDb& db,
                                                          const std::string& systemDir,
                                                          const std::string& activeUserId) {
    MxCoreSchemaV3::applyClientSchema(db);

    {
        auto chk = db.prepare("SELECT val FROM os_settings WHERE key = 'schema_v4_cal_mem';");
        if (chk.stepRow() && chk.colText(0) == "1") {
            return true;
        }
    }

    std::string ownerUserId = activeUserId;
    if (ownerUserId.empty()) {
        auto uChk = db.prepare("SELECT user_id FROM users ORDER BY created_at_ms ASC LIMIT 1;");
        if (uChk.stepRow()) ownerUserId = uChk.colText(0);
    }
    if (ownerUserId.empty()) ownerUserId = "walter";

    const int64_t now = nowMs();
    if (!db.beginImmediate()) return false;

    auto ensU = db.prepare("INSERT OR IGNORE INTO users(user_id, display_name, role, created_at_ms, updated_at_ms) VALUES (?1, 'Walter', 'admin', ?2, ?2);");
    ensU.bindText(1, ownerUserId);
    ensU.bindInt64(2, now);
    ensU.stepDone();

    seedDefaultCalendars(db, ownerUserId, now);

    const fs::path home(resolveHomeDir());
    const fs::path tresorMem = home / "Matrixel-Tresor" / "ueber-gedaechtnis-db.json";
    const fs::path sysMem = systemDir.empty() ? fs::path() : (fs::path(systemDir) / "ueber-gedaechtnis-db.json");
    if (fs::exists(tresorMem)) {
        importMemoryCardsJson(db, tresorMem, ownerUserId, now);
    } else if (!sysMem.empty() && fs::exists(sysMem)) {
        importMemoryCardsJson(db, sysMem, ownerUserId, now);
    }

    db.exec("INSERT INTO os_settings(key, val) VALUES('schema_v4_cal_mem', '1') "
            "ON CONFLICT(key) DO UPDATE SET val = '1';");

    if (!db.commit()) {
        db.rollback();
        return false;
    }
    return true;
}

} // namespace mx::core

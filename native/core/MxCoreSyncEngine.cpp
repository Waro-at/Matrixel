#include "MxCoreSyncEngine.hpp"
#include "MxCoreCrypto.hpp"
#include "MxCoreJson.hpp"
#include "MxCoreSchemaV3.hpp"

#include <algorithm>
#include <unordered_map>

namespace mx::core {

namespace {

struct ColMeta {
    std::string name;
    bool isNumeric = false;
    bool isReal = false;
    bool notNull = false;
};

bool isLocalOnlyCol(const SyncTableSpec& spec, std::string_view col) {
    for (const char* loc : spec.localOnlyColumns) {
        if (col == loc) return true;
    }
    return false;
}

bool isNullableFkCol(std::string_view col) {
    return col == "folder_id" || col == "created_by_user_id" || col == "komp_block_id" ||
           col == "origin_chat_id" || col == "ref_message_id" || col == "calendar_id";
}

std::vector<ColMeta> loadTableColumns(MxSqlDb& db, std::string_view tableName) {
    std::vector<ColMeta> cols;
    auto st = db.prepare("PRAGMA table_info(\"" + std::string(tableName) + "\");");
    while (st.stepRow()) {
        ColMeta cm;
        cm.name = st.colText(1);
        const std::string t = st.colText(2);
        cm.isReal = (t.find("REAL") != std::string::npos || t.find("FLOA") != std::string::npos || t.find("DOUB") != std::string::npos);
        cm.isNumeric = cm.isReal || (t.find("INT") != std::string::npos);
        cm.notNull = (st.colInt(3) != 0);
        cols.push_back(std::move(cm));
    }
    return cols;
}

bool serializeRow(MxSqlDb& db,
                  const SyncTableSpec& spec,
                  std::string_view recordId,
                  MxJsonValue& outObj,
                  int64_t& outRev,
                  int64_t& outUpdatedMs,
                  int64_t& outDeletedMs,
                  bool& outHasDeleted) {
    auto st = db.prepare("SELECT * FROM \"" + std::string(spec.tableName) +
                         "\" WHERE \"" + std::string(spec.pkColumn) + "\" = ?1 LIMIT 1;");
    st.bindText(1, recordId);
    if (!st.stepRow()) return false;

    outObj = MxJsonValue::makeObject();
    outRev = 1;
    outUpdatedMs = MxCoreCrypto::nowMs();
    outDeletedMs = 0;
    outHasDeleted = false;

    const int n = st.colCount();
    for (int i = 0; i < n; ++i) {
        const std::string cname = st.colName(i);
        if (isLocalOnlyCol(spec, cname)) continue;

        if (st.colIsNull(i)) {
            outObj.set(cname, nullptr);
            continue;
        }
        switch (st.colType(i)) {
            case SqlColType::Integer: {
                const int64_t v = st.colInt64(i);
                outObj.set(cname, v);
                if (cname == "row_rev") outRev = std::max<int64_t>(1, v);
                else if (cname == "updated_at_ms") outUpdatedMs = v;
                else if (cname == "deleted_at_ms" && v > 0) {
                    outDeletedMs = v;
                    outHasDeleted = true;
                }
                break;
            }
            case SqlColType::Float:
                outObj.set(cname, st.colDouble(i));
                break;
            default:
                outObj.set(cname, st.colText(i));
                break;
        }
    }
    return true;
}

bool upsertRowFromJson(MxSqlDb& db,
                       const SyncTableSpec& spec,
                       const std::vector<ColMeta>& tableCols,
                       std::string_view userId,
                       const MxJsonValue& rowObj,
                       bool& outApplied,
                       bool& outStale) {
    outApplied = false;
    outStale = false;
    if (!rowObj.isObject()) return false;

    const std::string pkVal = MxCoreCrypto::trim(rowObj.get(spec.pkColumn).toString());
    if (pkVal.empty()) return false;

    const int64_t incRev = std::max<int64_t>(1, rowObj.get("row_rev").toInt64(1));
    const int64_t incUpd = rowObj.get("updated_at_ms").toInt64(0);

    {
        auto chk = db.prepare("SELECT row_rev, updated_at_ms FROM \"" + std::string(spec.tableName) +
                              "\" WHERE \"" + std::string(spec.pkColumn) + "\" = ?1;");
        chk.bindText(1, pkVal);
        if (chk.stepRow()) {
            const int64_t curRev = chk.colInt64(0);
            const int64_t curUpd = chk.colInt64(1);
            if (incRev < curRev || (incRev == curRev && incUpd < curUpd)) {
                outStale = true;
                return true;
            }
        }
    }

    std::vector<const ColMeta*> bindCols;
    for (const auto& cm : tableCols) {
        if (isLocalOnlyCol(spec, cm.name)) continue;
        if (rowObj.contains(cm.name) || cm.name == spec.pkColumn || cm.name == "owner_user_id") {
            bindCols.push_back(&cm);
        }
    }
    if (bindCols.empty()) return false;

    std::string colList;
    std::string valPlaceholders;
    std::string updateList;
    for (size_t i = 0; i < bindCols.size(); ++i) {
        if (i > 0) {
            colList += ", ";
            valPlaceholders += ", ";
        }
        colList += "\"" + bindCols[i]->name + "\"";
        valPlaceholders += "?" + std::to_string(i + 1);
        if (bindCols[i]->name != spec.pkColumn) {
            if (!updateList.empty()) updateList += ", ";
            updateList += "\"" + bindCols[i]->name + "\" = excluded.\"" + bindCols[i]->name + "\"";
        }
    }

    std::string sql = "INSERT INTO \"" + std::string(spec.tableName) + "\" (" + colList + ") VALUES (" +
                      valPlaceholders + ") ON CONFLICT(\"" + std::string(spec.pkColumn) + "\") DO UPDATE SET " +
                      updateList + ";";
    auto st = db.prepare(sql);
    if (!st.valid()) return false;

    for (size_t i = 0; i < bindCols.size(); ++i) {
        const int idx = static_cast<int>(i + 1);
        const ColMeta& cm = *bindCols[i];
        const MxJsonValue& v = rowObj.get(cm.name);

        if (cm.name == "owner_user_id") {
            const std::string uid = MxCoreCrypto::trim(v.toString());
            st.bindText(idx, uid.empty() ? userId : uid);
            continue;
        }
        if (v.isNull()) {
            if (cm.notNull) {
                if (cm.isNumeric) st.bindInt64(idx, 0);
                else st.bindText(idx, "");
            } else {
                st.bindNull(idx);
            }
            continue;
        }
        if (cm.isReal) {
            st.bindDouble(idx, v.toDouble(0.0));
        } else if (cm.isNumeric) {
            st.bindInt64(idx, v.toInt64(0));
        } else {
            const std::string s = v.toString();
            if (!cm.notNull && isNullableFkCol(cm.name) && MxCoreCrypto::trim(s).empty()) {
                st.bindNull(idx);
            } else {
                st.bindText(idx, s);
            }
        }
    }

    if (!st.stepDone()) return false;
    outApplied = true;
    return true;
}

void sanitizeOptionalForeignKeysBeforeCommit(MxSqlDb& db) {
    db.exec("UPDATE board_categories SET created_by_user_id = NULL WHERE created_by_user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users u WHERE u.user_id = board_categories.created_by_user_id);");
    db.exec("UPDATE chats SET created_by_user_id = NULL WHERE created_by_user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users u WHERE u.user_id = chats.created_by_user_id);");
    db.exec("UPDATE chats SET folder_id = NULL WHERE folder_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM folders f WHERE f.folder_id = chats.folder_id);");
    db.exec("UPDATE calendars SET created_by_user_id = NULL WHERE created_by_user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users u WHERE u.user_id = calendars.created_by_user_id);");
    db.exec("UPDATE memory_cards SET created_by_user_id = NULL WHERE created_by_user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users u WHERE u.user_id = memory_cards.created_by_user_id);");
    db.exec("UPDATE calendar_events SET created_by_user_id = NULL WHERE created_by_user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users u WHERE u.user_id = calendar_events.created_by_user_id);");
    db.exec("UPDATE calendar_events SET calendar_id = NULL WHERE calendar_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM calendars c WHERE c.calendar_id = calendar_events.calendar_id);");
    db.exec("UPDATE message_blocks SET komp_block_id = NULL WHERE komp_block_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM komp_blocks kb WHERE kb.komp_block_id = message_blocks.komp_block_id);");
    db.exec("UPDATE message_blocks SET origin_chat_id = NULL WHERE origin_chat_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM chats c WHERE c.chat_id = message_blocks.origin_chat_id);");
    db.exec("INSERT INTO chat_folders(name, sort_order, expanded, created_at, default_model_id, system_prompt) "
            "SELECT name, sort_order, expanded, created_at_ms, default_model_id, system_prompt FROM folders WHERE deleted_at_ms IS NULL "
            "ON CONFLICT(name) DO UPDATE SET sort_order=excluded.sort_order, expanded=excluded.expanded, "
            "default_model_id=excluded.default_model_id, system_prompt=excluded.system_prompt;");
}

} // namespace

int64_t MxCoreSyncEngine::pendingOutboxCount(MxSqlDb& db, std::string_view userId) {
    if (!db.isOpen()) return 0;
    if (userId.empty()) {
        auto st = db.prepare("SELECT COUNT(*) FROM sync_outbox_v3;");
        return st.stepRow() ? st.colInt64(0) : 0;
    }
    auto st = db.prepare("SELECT COUNT(*) FROM sync_outbox_v3 WHERE owner_user_id = ?1;");
    st.bindText(1, userId);
    return st.stepRow() ? st.colInt64(0) : 0;
}

PushBatchResult MxCoreSyncEngine::buildPushBatch(MxSqlDb& db,
                                                 std::string_view userId,
                                                 std::string_view passphrase,
                                                 int64_t limit) {
    PushBatchResult res;
    res.userId = std::string(userId);

    if (!db.isOpen() || userId.empty() || passphrase.empty()) {
        res.error = "DB/Benutzer/Schluessel fuer Push unvollstaendig.";
        return res;
    }

    const int64_t clampedLimit = std::clamp<int64_t>(limit, 1, 500);
    auto q = db.prepare(
        "SELECT outbox_seq, dep_level, table_name, record_id "
        "FROM sync_outbox_v3 WHERE owner_user_id = ?1 "
        "ORDER BY dep_level ASC, outbox_seq ASC LIMIT ?2;");
    q.bindText(1, userId);
    q.bindInt64(2, clampedLimit);

    MxJsonValue records = MxJsonValue::makeArray();
    int64_t maxSeq = 0;
    std::vector<int64_t> orphanSeqs;

    while (q.stepRow()) {
        const int64_t seq = q.colInt64(0);
        const int dep = q.colInt(1);
        const std::string tbl = q.colText(2);
        const std::string rid = q.colText(3);
        maxSeq = std::max(maxSeq, seq);

        const SyncTableSpec* spec = MxCoreSchemaV3::findSpec(tbl);
        if (!spec) {
            orphanSeqs.push_back(seq);
            continue;
        }

        MxJsonValue rowObj;
        int64_t rev = 1, updMs = 0, delMs = 0;
        bool hasDel = false;
        if (!serializeRow(db, *spec, rid, rowObj, rev, updMs, delMs, hasDel)) {
            orphanSeqs.push_back(seq);
            continue;
        }

        const std::string plain = rowObj.dump();
        const std::string cipher = MxCoreCrypto::encryptText(plain, passphrase);
        if (cipher.empty()) {
            res.error = "E2EE-Verschluesselung fehlgeschlagen.";
            return res;
        }

        MxJsonValue item = MxJsonValue::makeObject();
        item.set("tableName", tbl);
        item.set("recordId", rid);
        item.set("depLevel", dep);
        item.set("rowRev", rev);
        item.set("updatedAtMs", updMs);
        if (hasDel) item.set("deletedAtMs", delMs);
        else item.set("deletedAtMs", nullptr);
        item.set("cipherPayload", cipher);
        records.push(std::move(item));
    }

    if (!orphanSeqs.empty()) {
        auto del = db.prepare("DELETE FROM sync_outbox_v3 WHERE outbox_seq = ?1;");
        for (int64_t oseq : orphanSeqs) {
            del.reset();
            del.bindInt64(1, oseq);
            del.stepDone();
        }
    }

    res.recordCount = static_cast<int64_t>(records.asArray().size());
    res.maxOutboxSeq = maxSeq;
    MxJsonValue pkg = MxJsonValue::makeObject();
    pkg.set("ok", true);
    pkg.set("userId", res.userId);
    pkg.set("maxOutboxSeq", maxSeq);
    pkg.set("count", res.recordCount);
    pkg.set("records", std::move(records));
    res.payloadJson = pkg.dump();
    res.ok = true;
    return res;
}

bool MxCoreSyncEngine::ackPushBatch(MxSqlDb& db, std::string_view userId, int64_t maxOutboxSeq) {
    if (!db.isOpen() || userId.empty() || maxOutboxSeq <= 0) return false;
    auto st = db.prepare("DELETE FROM sync_outbox_v3 WHERE owner_user_id = ?1 AND outbox_seq <= ?2;");
    st.bindText(1, userId);
    st.bindInt64(2, maxOutboxSeq);
    return st.stepDone();
}

PullWindowState MxCoreSyncEngine::currentPullWindow(MxSqlDb& db, std::string_view userId) {
    PullWindowState w;
    if (!db.isOpen() || userId.empty()) return w;

    auto stWin = db.prepare("SELECT since_seq, target_seq, offset_pos FROM sync_pull_windows WHERE owner_user_id = ?1;");
    stWin.bindText(1, userId);
    if (stWin.stepRow()) {
        w.sinceSeq = stWin.colInt64(0);
        w.targetSeq = stWin.colInt64(1);
        w.offsetPos = stWin.colInt64(2);
        return w;
    }

    auto stUser = db.prepare("SELECT last_pulled_seq FROM users WHERE user_id = ?1;");
    stUser.bindText(1, userId);
    if (stUser.stepRow()) {
        w.sinceSeq = stUser.colInt64(0);
    }
    return w;
}

PullApplyResult MxCoreSyncEngine::applyPullSnapshotPage(MxSqlDb& db,
                                                        std::string_view userId,
                                                        std::string_view pageResponseJson,
                                                        const std::vector<std::string>& passphraseCandidates) {
    PullApplyResult res;
    if (!db.isOpen() || userId.empty()) {
        res.error = "DB oder userId leer.";
        return res;
    }

    bool parseOk = false;
    const MxJsonValue page = MxJsonValue::parse(pageResponseJson, &parseOk);
    if (!parseOk || !page.get("ok").toBool(false) || !page.get("records").isArray()) {
        res.error = "Ungueltige Pull-Antwort vom Hub.";
        return res;
    }

    const int64_t sinceSeq = page.get("sinceSeq").toInt64(0);
    const int64_t targetSeq = page.get("targetSeq").toInt64(0);
    const int64_t nextOffset = page.get("nextOffset").toInt64(0);
    const bool hasMore = page.get("hasMore").toBool(false);
    const auto& records = page.get("records").asArray();

    std::unordered_map<std::string, std::vector<ColMeta>> colCache;
    for (const auto& spec : MxCoreSchemaV3::syncTableSpecs()) {
        colCache[spec.tableName] = loadTableColumns(db, spec.tableName);
    }

    db.exec("PRAGMA foreign_keys=OFF;");
    if (!db.beginImmediate()) {
        db.exec("PRAGMA foreign_keys=ON;");
        res.error = db.lastError();
        return res;
    }
    MxCoreSchemaV3::setApplyingRemoteFlag(db, true);

    {
        auto ensUser = db.prepare(
            "INSERT OR IGNORE INTO users(user_id, display_name, created_at_ms, updated_at_ms) VALUES (?1, ?1, ?2, ?2);");
        ensUser.bindText(1, userId);
        ensUser.bindInt64(2, MxCoreCrypto::nowMs());
        ensUser.stepDone();
    }

    for (const auto& item : records) {
        const std::string tbl = MxCoreCrypto::trim(item.get("tableName").toString());
        const std::string cipher = item.get("cipherPayload").toString();
        const SyncTableSpec* spec = MxCoreSchemaV3::findSpec(tbl);
        if (!spec || cipher.empty()) continue;

        bool decOk = false;
        const std::string plain = MxCoreCrypto::decryptWithCandidates(cipher, passphraseCandidates, &decOk);
        if (!decOk) {
            ++res.decryptErrorCount;
            continue;
        }

        bool rowJsonOk = false;
        const MxJsonValue rowObj = MxJsonValue::parse(plain, &rowJsonOk);
        if (!rowJsonOk || !rowObj.isObject()) {
            ++res.decryptErrorCount;
            continue;
        }

        bool applied = false, stale = false;
        if (upsertRowFromJson(db, *spec, colCache[tbl], userId, rowObj, applied, stale)) {
            if (applied) ++res.appliedCount;
            if (stale) ++res.skippedStaleCount;
        }
    }

    sanitizeOptionalForeignKeysBeforeCommit(db);

    if (hasMore) {
        auto wUp = db.prepare(
            "INSERT INTO sync_pull_windows(owner_user_id, since_seq, target_seq, offset_pos) VALUES (?1, ?2, ?3, ?4) "
            "ON CONFLICT(owner_user_id) DO UPDATE SET since_seq=excluded.since_seq, target_seq=excluded.target_seq, offset_pos=excluded.offset_pos;");
        wUp.bindText(1, userId);
        wUp.bindInt64(2, sinceSeq);
        wUp.bindInt64(3, targetSeq);
        wUp.bindInt64(4, nextOffset);
        wUp.stepDone();
        res.windowCompleted = false;
        res.newLastPulledSeq = sinceSeq;
    } else {
        auto wDel = db.prepare("DELETE FROM sync_pull_windows WHERE owner_user_id = ?1;");
        wDel.bindText(1, userId);
        wDel.stepDone();

        if (targetSeq > sinceSeq) {
            auto uUp = db.prepare("UPDATE users SET last_pulled_seq = MAX(last_pulled_seq, ?1) WHERE user_id = ?2;");
            uUp.bindInt64(1, targetSeq);
            uUp.bindText(2, userId);
            uUp.stepDone();
        }
        res.windowCompleted = true;
        res.newLastPulledSeq = std::max(sinceSeq, targetSeq);
    }

    MxCoreSchemaV3::setApplyingRemoteFlag(db, false);
    db.commit();
    db.exec("PRAGMA foreign_keys=ON;");

    res.ok = true;
    return res;
}

bool MxCoreSyncEngine::grantEntityAccess(MxSqlDb& db,
                                         std::string_view ownerUserId,
                                         std::string_view peerUserId,
                                         std::string_view entityKind,
                                         std::string_view entityId,
                                         std::string_view permissionRole,
                                         std::string_view wrappedItemKey) {
    if (!db.isOpen() || ownerUserId.empty() || peerUserId.empty() || entityKind.empty() || entityId.empty()) {
        return false;
    }
    const int64_t now = MxCoreCrypto::nowMs();
    const std::string gid = "grant-" + MxCoreCrypto::randomUuidV4().substr(0, 12);
    auto st = db.prepare(
        "INSERT INTO shared_grants(grant_id, owner_user_id, peer_user_id, entity_kind, entity_id, "
        "permission_role, wrapped_item_key, created_at_ms, updated_at_ms, deleted_at_ms) "
        "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8, NULL) "
        "ON CONFLICT(owner_user_id, peer_user_id, entity_kind, entity_id) DO UPDATE SET "
        "permission_role=excluded.permission_role, wrapped_item_key=excluded.wrapped_item_key, "
        "deleted_at_ms=NULL, updated_at_ms=excluded.updated_at_ms;");
    st.bindText(1, gid);
    st.bindText(2, ownerUserId);
    st.bindText(3, peerUserId);
    st.bindText(4, entityKind);
    st.bindText(5, entityId);
    st.bindText(6, permissionRole.empty() ? "editor" : permissionRole);
    st.bindText(7, wrappedItemKey);
    st.bindInt64(8, now);
    return st.stepDone();
}

int64_t MxCoreSyncEngine::enqueueFullUserSnapshot(MxSqlDb& db, std::string_view userId) {
    if (!db.isOpen() || userId.empty()) return 0;
    const int64_t now = MxCoreCrypto::nowMs();
    const std::string uid(userId);
    if (!db.beginImmediate()) return 0;

    auto q = [&](int dep, const char* tbl, const char* selectSql) {
        std::string sql =
            "INSERT INTO sync_outbox_v3(owner_user_id, dep_level, table_name, queued_at_ms, record_id) "
            "SELECT ?1, " + std::to_string(dep) + ", '" + tbl + "', ?2, " + selectSql + " "
            "ON CONFLICT(owner_user_id, table_name, record_id) DO UPDATE SET "
            "dep_level = excluded.dep_level, queued_at_ms = excluded.queued_at_ms;";
        auto st = db.prepare(sql);
        st.bindText(1, uid);
        st.bindInt64(2, now);
        st.stepDone();
    };

    q(0, "users",               "user_id FROM users WHERE user_id = ?1");
    q(1, "contacts",            "contact_id FROM contacts WHERE owner_user_id = ?1");
    q(1, "invites",             "invite_id FROM invites WHERE owner_user_id = ?1");
    q(1, "shared_grants",       "grant_id FROM shared_grants WHERE owner_user_id = ?1");
    q(1, "folders",             "folder_id FROM folders WHERE owner_user_id = ?1");
    q(1, "board_categories",    "category_id FROM board_categories WHERE owner_user_id = ?1");
    q(1, "calendars",           "calendar_id FROM calendars WHERE owner_user_id = ?1");
    q(2, "chats",               "chat_id FROM chats WHERE owner_user_id = ?1");
    q(2, "todo_items",          "t.todo_id FROM todo_items t JOIN board_categories bc ON bc.category_id = t.category_id WHERE bc.owner_user_id = ?1");
    q(2, "pin_notes",           "n.note_id FROM pin_notes n JOIN board_categories bc ON bc.category_id = n.category_id WHERE bc.owner_user_id = ?1");
    q(2, "memory_cards",        "card_id FROM memory_cards WHERE owner_user_id = ?1");
    q(2, "calendar_events",     "event_id FROM calendar_events WHERE owner_user_id = ?1");
    q(3, "calendar_item_links", "link_id FROM calendar_item_links WHERE owner_user_id = ?1");
    q(3, "calendar_exceptions", "exception_id FROM calendar_exceptions WHERE owner_user_id = ?1");
    q(3, "calendar_reminders",  "reminder_id FROM calendar_reminders WHERE owner_user_id = ?1");
    q(3, "komp_blocks",         "kb.komp_block_id FROM komp_blocks kb JOIN chats c ON c.chat_id = kb.chat_id WHERE c.owner_user_id = ?1");
    q(4, "message_blocks",      "mb.block_id FROM message_blocks mb JOIN chats c ON c.chat_id = mb.chat_id WHERE c.owner_user_id = ?1");
    q(5, "user_messages",       "um.message_id FROM user_messages um JOIN message_blocks mb ON mb.block_id = um.block_id JOIN chats c ON c.chat_id = mb.chat_id WHERE c.owner_user_id = ?1");
    q(5, "ai_messages",         "am.message_id FROM ai_messages am JOIN message_blocks mb ON mb.block_id = am.block_id JOIN chats c ON c.chat_id = mb.chat_id WHERE c.owner_user_id = ?1");
    q(5, "status_reports",      "sr.report_id FROM status_reports sr JOIN message_blocks mb ON mb.block_id = sr.block_id JOIN chats c ON c.chat_id = mb.chat_id WHERE c.owner_user_id = ?1");
    q(5, "media_attachments",
      "ma.attachment_id FROM media_attachments ma WHERE "
      "(ma.owner_kind='todo' AND EXISTS(SELECT 1 FROM todo_items t JOIN board_categories bc ON bc.category_id=t.category_id WHERE t.todo_id=ma.owner_id AND bc.owner_user_id=?1)) OR "
      "(ma.owner_kind='note' AND EXISTS(SELECT 1 FROM pin_notes n JOIN board_categories bc ON bc.category_id=n.category_id WHERE n.note_id=ma.owner_id AND bc.owner_user_id=?1)) OR "
      "(ma.owner_kind='user_message' AND EXISTS(SELECT 1 FROM user_messages um JOIN message_blocks mb ON mb.block_id=um.block_id JOIN chats c ON c.chat_id=mb.chat_id WHERE um.message_id=ma.owner_id AND c.owner_user_id=?1)) OR "
      "(ma.owner_kind='ai_message' AND EXISTS(SELECT 1 FROM ai_messages am JOIN message_blocks mb ON mb.block_id=am.block_id JOIN chats c ON c.chat_id=mb.chat_id WHERE am.message_id=ma.owner_id AND c.owner_user_id=?1)) OR "
      "(ma.owner_kind='event' AND EXISTS(SELECT 1 FROM calendar_events e WHERE e.event_id=ma.owner_id AND e.owner_user_id=?1)) OR "
      "(ma.owner_kind='memory_card' AND EXISTS(SELECT 1 FROM memory_cards m WHERE m.card_id=ma.owner_id AND m.owner_user_id=?1))");

    db.commit();
    return pendingOutboxCount(db, uid);
}

} // namespace mx::core

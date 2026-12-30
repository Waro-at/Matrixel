#include "MxCoreMobileVault.hpp"
#include "MxCoreJson.hpp"
#include "MxCoreSyncEngine.hpp"
#include "MxCoreCrypto.hpp"

#include <chrono>
#include <set>
#include <vector>

namespace mx::core {
namespace {
MxJsonValue makeBoardErr(const std::string& msg) {
    MxJsonValue r = MxJsonValue::makeObject();
    r.set("ok", false);
    r.set("error", msg);
    return r;
}
} // namespace

std::string MxCoreMobileVault::upsertBoardJson(const std::string& boardJson, const std::string& ownerUserId) {
    std::lock_guard<std::mutex> lock(m_mutex);
    if (!m_db.isOpen()) return makeBoardErr("vault_not_open").dump();

    const MxJsonValue doc = MxJsonValue::parse(boardJson);
    const MxJsonValue& catsArr = doc.isObject() ? doc.get("categories") : doc;
    if (!catsArr.isArray()) return makeBoardErr("categories_not_array").dump();

    const std::string uid = MxCoreCrypto::trim(ownerUserId.empty() ? m_activeUserId : ownerUserId);
    ensureUserUnlocked(uid, uid);
    const int64_t now = MxCoreCrypto::nowMs();

    if (!m_db.beginImmediate()) return makeBoardErr("begin_tx_failed").dump();

    auto insCat = m_db.prepare(
        "INSERT INTO board_categories(category_id, owner_user_id, name, icon, ai_visible, sort_order, created_at_ms, updated_at_ms, deleted_at_ms, row_rev) "
        "VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7, NULL, 1) "
        "ON CONFLICT(category_id) DO UPDATE SET "
        "name = excluded.name, icon = excluded.icon, ai_visible = excluded.ai_visible, sort_order = excluded.sort_order, "
        "updated_at_ms = excluded.updated_at_ms, deleted_at_ms = NULL, row_rev = board_categories.row_rev + 1;");

    auto insTodo = m_db.prepare(
        "INSERT INTO todo_items(todo_id, category_id, title, description, done, important, ai_created, sort_order, due_at_ms, tags_json, created_at_ms, updated_at_ms, deleted_at_ms, row_rev) "
        "VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, NULL, 1) "
        "ON CONFLICT(todo_id) DO UPDATE SET "
        "category_id = excluded.category_id, title = excluded.title, description = excluded.description, "
        "done = excluded.done, important = excluded.important, sort_order = excluded.sort_order, "
        "due_at_ms = excluded.due_at_ms, tags_json = excluded.tags_json, updated_at_ms = excluded.updated_at_ms, "
        "deleted_at_ms = NULL, row_rev = todo_items.row_rev + 1;");

    auto insNote = m_db.prepare(
        "INSERT INTO pin_notes(note_id, category_id, title, content, color, pinned, important, ai_created, sort_order, created_at_ms, updated_at_ms, deleted_at_ms, row_rev) "
        "VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, NULL, 1) "
        "ON CONFLICT(note_id) DO UPDATE SET "
        "category_id = excluded.category_id, title = excluded.title, content = excluded.content, "
        "color = excluded.color, pinned = excluded.pinned, important = excluded.important, sort_order = excluded.sort_order, "
        "updated_at_ms = excluded.updated_at_ms, deleted_at_ms = NULL, row_rev = pin_notes.row_rev + 1;");

    std::set<std::string> activeCatIds;
    std::set<std::string> activeTodoIds;
    std::set<std::string> activeNoteIds;

    int64_t catOrder = 0;
    for (const auto& cat : catsArr.asArray()) {
        if (!cat.isObject()) continue;
        const std::string cid = MxCoreCrypto::trim(cat.get("id").toString());
        if (cid.empty()) continue;
        activeCatIds.insert(cid);

        insCat.reset();
        insCat.bindText(1, cid);
        insCat.bindText(2, uid);
        insCat.bindText(3, cat.get("name").toString("Liste"));
        insCat.bindText(4, cat.get("icon").toString("📋"));
        insCat.bindInt64(5, cat.get("aiVisible").toBool(true) ? 1 : 0);
        insCat.bindInt64(6, catOrder++);
        insCat.bindInt64(7, cat.get("updatedAt").toInt64(now));
        insCat.stepDone();

        if (cat.get("todos").isArray()) {
            int64_t tOrder = 0;
            for (const auto& t : cat.get("todos").asArray()) {
                if (!t.isObject()) continue;
                const std::string tid = MxCoreCrypto::trim(t.get("id").toString());
                if (tid.empty()) continue;
                activeTodoIds.insert(tid);
                const int64_t tCreated = t.get("createdAt").toInt64(now);
                const int64_t tUpdated = t.get("updatedAt").toInt64(tCreated);
                insTodo.reset();
                insTodo.bindText(1, tid);
                insTodo.bindText(2, cid);
                insTodo.bindText(3, t.get("text").toString());
                insTodo.bindText(4, t.get("description").toString());
                insTodo.bindInt64(5, t.get("done").toBool(false) ? 1 : 0);
                insTodo.bindInt64(6, t.get("important").toBool(false) ? 1 : 0);
                insTodo.bindInt64(7, t.get("aiCreated").toBool(false) ? 1 : 0);
                insTodo.bindInt64(8, t.get("sortOrder").toInt64(tOrder++));
                if (t.contains("dueAt") && t.get("dueAt").toInt64(0) > 0) {
                    insTodo.bindInt64(9, t.get("dueAt").toInt64(0));
                } else {
                    insTodo.bindNull(9);
                }
                insTodo.bindText(10, t.get("tags").isArray() ? t.get("tags").dump() : "[]");
                insTodo.bindInt64(11, tCreated);
                insTodo.bindInt64(12, tUpdated);
                insTodo.stepDone();
            }
        }

        if (cat.get("notes").isArray()) {
            int64_t nOrder = 0;
            for (const auto& n : cat.get("notes").asArray()) {
                if (!n.isObject()) continue;
                const std::string nid = MxCoreCrypto::trim(n.get("id").toString());
                if (nid.empty()) continue;
                activeNoteIds.insert(nid);
                const int64_t nUpdated = n.get("updatedAt").toInt64(now);
                insNote.reset();
                insNote.bindText(1, nid);
                insNote.bindText(2, cid);
                insNote.bindText(3, n.get("title").toString());
                insNote.bindText(4, n.get("content").toString());
                insNote.bindText(5, n.get("color").toString("default"));
                insNote.bindInt64(6, n.get("pinned").toBool(false) ? 1 : 0);
                insNote.bindInt64(7, n.get("important").toBool(false) ? 1 : 0);
                insNote.bindInt64(8, n.get("aiCreated").toBool(false) ? 1 : 0);
                insNote.bindInt64(9, n.get("sortOrder").toInt64(nOrder++));
                insNote.bindInt64(10, nUpdated);
                insNote.bindInt64(11, nUpdated);
                insNote.stepDone();
            }
        }
    }

    auto softDeleteMissing = [&](const char* selectSql, const char* updateSql, const std::set<std::string>& keep) {
        std::vector<std::string> toDel;
        {
            auto q = m_db.prepare(selectSql);
            while (q.stepRow()) {
                const std::string id = q.colText(0);
                if (keep.find(id) == keep.end()) toDel.push_back(id);
            }
        }
        auto u = m_db.prepare(updateSql);
        for (const auto& id : toDel) {
            u.reset();
            u.bindText(1, id);
            u.bindInt64(2, now);
            u.stepDone();
        }
    };

    softDeleteMissing(
        "SELECT todo_id FROM todo_items WHERE deleted_at_ms IS NULL;",
        "UPDATE todo_items SET deleted_at_ms = ?2, updated_at_ms = ?2, row_rev = row_rev + 1 WHERE todo_id = ?1;",
        activeTodoIds);
    softDeleteMissing(
        "SELECT note_id FROM pin_notes WHERE deleted_at_ms IS NULL;",
        "UPDATE pin_notes SET deleted_at_ms = ?2, updated_at_ms = ?2, row_rev = row_rev + 1 WHERE note_id = ?1;",
        activeNoteIds);
    softDeleteMissing(
        "SELECT category_id FROM board_categories WHERE deleted_at_ms IS NULL;",
        "UPDATE board_categories SET deleted_at_ms = ?2, updated_at_ms = ?2, row_rev = row_rev + 1 WHERE category_id = ?1;",
        activeCatIds);

    if (!m_db.commit()) {
        m_db.rollback();
        return makeBoardErr("commit_failed").dump();
    }

    MxJsonValue res = MxJsonValue::makeObject();
    res.set("ok", true);
    res.set("updatedAt", now);
    return res.dump();
}

std::string MxCoreMobileVault::buildPushBatchJson(const std::string& userId,
                                                  const std::string& passphrase,
                                                  int64_t limit) {
    std::lock_guard<std::mutex> lock(m_mutex);
    if (!m_db.isOpen()) return makeBoardErr("vault_not_open").dump();
    const std::string uid = userId.empty() ? m_activeUserId : userId;
    const auto b = MxCoreSyncEngine::buildPushBatch(m_db, uid, passphrase, limit);
    if (!b.ok) return makeBoardErr(b.error).dump();
    return b.payloadJson;
}

std::string MxCoreMobileVault::ackPushBatchJson(const std::string& userId, int64_t maxOutboxSeq) {
    std::lock_guard<std::mutex> lock(m_mutex);
    if (!m_db.isOpen()) return makeBoardErr("vault_not_open").dump();
    const std::string uid = userId.empty() ? m_activeUserId : userId;
    const bool ok = MxCoreSyncEngine::ackPushBatch(m_db, uid, maxOutboxSeq);
    MxJsonValue res = MxJsonValue::makeObject();
    res.set("ok", ok);
    return res.dump();
}

std::string MxCoreMobileVault::currentPullWindowJson(const std::string& userId) {
    std::lock_guard<std::mutex> lock(m_mutex);
    if (!m_db.isOpen()) return makeBoardErr("vault_not_open").dump();
    const std::string uid = userId.empty() ? m_activeUserId : userId;
    const auto w = MxCoreSyncEngine::currentPullWindow(m_db, uid);
    MxJsonValue res = MxJsonValue::makeObject();
    res.set("ok", true);
    res.set("sinceSeq", w.sinceSeq);
    res.set("targetSeq", w.targetSeq);
    res.set("offsetPos", w.offsetPos);
    return res.dump();
}

std::string MxCoreMobileVault::applyPullPageJson(const std::string& userId,
                                                 const std::string& pageResponseJson,
                                                 const std::string& keysJsonArray) {
    std::lock_guard<std::mutex> lock(m_mutex);
    if (!m_db.isOpen()) return makeBoardErr("vault_not_open").dump();
    const std::string uid = userId.empty() ? m_activeUserId : userId;

    std::vector<std::string> keys;
    const MxJsonValue parsed = MxJsonValue::parse(keysJsonArray);
    if (parsed.isArray()) {
        for (const auto& k : parsed.asArray()) {
            if (!k.toString().empty()) keys.push_back(k.toString());
        }
    } else if (!keysJsonArray.empty()) {
        keys.push_back(keysJsonArray);
    }

    const auto st = MxCoreSyncEngine::applyPullSnapshotPage(m_db, uid, pageResponseJson, keys);
    MxJsonValue res = MxJsonValue::makeObject();
    res.set("ok", st.ok);
    res.set("applied", st.appliedCount);
    res.set("skippedStaleCount", st.skippedStaleCount);
    res.set("decryptErrorCount", st.decryptErrorCount);
    res.set("windowCompleted", st.windowCompleted);
    res.set("newLastPulledSeq", st.newLastPulledSeq);
    if (!st.error.empty()) res.set("error", st.error);
    return res.dump();
}

} // namespace mx::core

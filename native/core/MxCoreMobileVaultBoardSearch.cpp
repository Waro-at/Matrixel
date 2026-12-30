#include "MxCoreMobileVault.hpp"
#include "MxCoreCrypto.hpp"
#include "MxCoreJson.hpp"

#include <algorithm>
#include <cctype>
#include <vector>

namespace mx::core {

namespace {

std::string toLowerAscii2(std::string_view sv) {
    std::string out;
    out.reserve(sv.size());
    for (unsigned char c : sv) {
        out.push_back(static_cast<char>(std::tolower(c)));
    }
    return out;
}

MxJsonValue makeErr2(std::string_view msg) {
    MxJsonValue o = MxJsonValue::makeObject();
    o.set("ok", false);
    o.set("error", std::string(msg));
    return o;
}

} // namespace

std::string MxCoreMobileVault::searchChatsJson(const std::string& query) {
    std::lock_guard<std::mutex> lock(m_mutex);
    if (!m_db.isOpen()) return makeErr2("vault_not_open").dump();

    const std::string qLower = toLowerAscii2(MxCoreCrypto::trim(query));
    MxJsonValue matchingArr = MxJsonValue::makeArray();
    MxJsonValue hitsByChat = MxJsonValue::makeObject();
    if (qLower.empty()) {
        MxJsonValue res = MxJsonValue::makeObject();
        res.set("ok", true);
        res.set("matchingIds", std::move(matchingArr));
        res.set("hitsByChat", std::move(hitsByChat));
        return res.dump();
    }

    const std::string likePat = "%" + qLower + "%";
    std::vector<std::string> matchOrder;
    auto addMatch = [&](const std::string& cid) {
        if (std::find(matchOrder.begin(), matchOrder.end(), cid) == matchOrder.end()) {
            matchOrder.push_back(cid);
        }
    };

    {
        auto tq = m_db.prepare(
            "SELECT chat_id FROM chats WHERE deleted_at_ms IS NULL "
            "AND chat_id NOT IN ('__mx_notes_todo_board_v2__', 'matrixel_notes_todo_board_v2') "
            "AND LOWER(title) LIKE ?1 LIMIT 200;");
        tq.bindText(1, likePat);
        while (tq.stepRow()) addMatch(tq.colText(0));
    }

    auto mq = m_db.prepare(
        "SELECT mb.chat_id, 'user' AS role, um.message_id, um.content, mb.block_timestamp_ms, mb.block_seq, 0 AS sub_seq "
        "FROM user_messages um JOIN message_blocks mb ON mb.block_id = um.block_id JOIN chats c ON c.chat_id = mb.chat_id "
        "WHERE c.deleted_at_ms IS NULL AND mb.deleted_at_ms IS NULL AND um.deleted_at_ms IS NULL AND LOWER(um.content) LIKE ?1 "
        "UNION ALL "
        "SELECT mb.chat_id, 'assistant' AS role, am.message_id, am.content, mb.block_timestamp_ms, mb.block_seq, (am.seq_in_block + 1) AS sub_seq "
        "FROM ai_messages am JOIN message_blocks mb ON mb.block_id = am.block_id JOIN chats c ON c.chat_id = mb.chat_id "
        "WHERE c.deleted_at_ms IS NULL AND mb.deleted_at_ms IS NULL AND am.deleted_at_ms IS NULL AND LOWER(am.content) LIKE ?1 "
        "ORDER BY block_timestamp_ms DESC, block_seq DESC, sub_seq ASC LIMIT 400;");
    mq.bindText(1, likePat);

    while (mq.stepRow()) {
        const std::string cid = mq.colText(0);
        addMatch(cid);
        MxJsonValue list = hitsByChat.contains(cid) ? hitsByChat.get(cid) : MxJsonValue::makeArray();
        if (list.asArray().size() >= 10) continue;

        const std::string text = mq.colText(3);
        const std::string lowerTxt = toLowerAscii2(text);
        const size_t pos = lowerTxt.find(qLower);
        const size_t s = (pos != std::string::npos && pos > 24) ? (pos - 24) : 0;
        const size_t e = (pos != std::string::npos) ? std::min(text.size(), pos + qLower.size() + 48)
                                                    : std::min<size_t>(text.size(), 72);
        std::string snippet = (s > 0 ? "..." : "") + text.substr(s, e - s) + (e < text.size() ? "..." : "");

        MxJsonValue hit = MxJsonValue::makeObject();
        hit.set("msgId", mq.colText(2));
        hit.set("msgIndex", static_cast<int64_t>(list.asArray().size()));
        hit.set("role", mq.colText(1));
        hit.set("snippet", std::move(snippet));
        list.push(std::move(hit));
        hitsByChat.set(cid, std::move(list));
    }

    for (const auto& cid : matchOrder) {
        matchingArr.push(cid);
    }

    MxJsonValue res = MxJsonValue::makeObject();
    res.set("ok", true);
    res.set("matchingIds", std::move(matchingArr));
    res.set("hitsByChat", std::move(hitsByChat));
    return res.dump();
}

std::string MxCoreMobileVault::readBoardJson(const std::string& userId) {
    std::lock_guard<std::mutex> lock(m_mutex);
    if (!m_db.isOpen()) return makeErr2("vault_not_open").dump();

    (void)userId;
    auto cq = m_db.prepare(
        "SELECT category_id, name, icon, ai_visible, updated_at_ms "
        "FROM board_categories WHERE deleted_at_ms IS NULL "
        "ORDER BY sort_order ASC, name COLLATE NOCASE ASC;");

    auto tq = m_db.prepare(
        "SELECT todo_id, title, description, done, important, ai_created, sort_order, "
        "due_at_ms, tags_json, created_at_ms, updated_at_ms "
        "FROM todo_items WHERE category_id = ?1 AND deleted_at_ms IS NULL "
        "ORDER BY sort_order ASC, created_at_ms ASC;");

    auto nq = m_db.prepare(
        "SELECT note_id, title, content, color, pinned, important, ai_created, sort_order, updated_at_ms "
        "FROM pin_notes WHERE category_id = ?1 AND deleted_at_ms IS NULL "
        "ORDER BY pinned DESC, sort_order ASC, updated_at_ms DESC;");

    MxJsonValue categories = MxJsonValue::makeArray();
    int64_t maxUpdated = 0;

    while (cq.stepRow()) {
        const std::string catId = cq.colText(0);
        const int64_t catUpd = cq.colInt64(4);
        if (catUpd > maxUpdated) maxUpdated = catUpd;

        MxJsonValue todos = MxJsonValue::makeArray();
        tq.reset();
        tq.bindText(1, catId);
        while (tq.stepRow()) {
            MxJsonValue t = MxJsonValue::makeObject();
            t.set("id", tq.colText(0));
            t.set("text", tq.colText(1));
            const std::string desc = tq.colText(2);
            if (!desc.empty()) t.set("description", desc);
            t.set("done", tq.colInt64(3) != 0);
            t.set("important", tq.colInt64(4) != 0);
            if (tq.colInt64(5) != 0) t.set("aiCreated", true);
            t.set("sortOrder", tq.colInt64(6));
            if (!tq.colIsNull(7) && tq.colInt64(7) > 0) t.set("dueAt", tq.colInt64(7));
            const MxJsonValue tags = MxJsonValue::parse(tq.colText(8));
            if (tags.isArray() && !tags.asArray().empty()) t.set("tags", tags);
            t.set("createdAt", tq.colInt64(9));
            const int64_t tUpd = tq.colInt64(10);
            t.set("updatedAt", tUpd);
            if (tUpd > maxUpdated) maxUpdated = tUpd;
            todos.push(std::move(t));
        }

        MxJsonValue notes = MxJsonValue::makeArray();
        nq.reset();
        nq.bindText(1, catId);
        while (nq.stepRow()) {
            MxJsonValue n = MxJsonValue::makeObject();
            n.set("id", nq.colText(0));
            n.set("title", nq.colText(1));
            n.set("content", nq.colText(2));
            n.set("color", nq.colText(3).empty() ? "default" : nq.colText(3));
            n.set("pinned", nq.colInt64(4) != 0);
            if (nq.colInt64(5) != 0) n.set("important", true);
            if (nq.colInt64(6) != 0) n.set("aiCreated", true);
            n.set("sortOrder", nq.colInt64(7));
            const int64_t nUpd = nq.colInt64(8);
            n.set("updatedAt", nUpd);
            if (nUpd > maxUpdated) maxUpdated = nUpd;
            notes.push(std::move(n));
        }

        MxJsonValue cat = MxJsonValue::makeObject();
        cat.set("id", catId);
        cat.set("name", cq.colText(1));
        cat.set("icon", cq.colText(2).empty() ? "📋" : cq.colText(2));
        cat.set("aiVisible", cq.colInt64(3) != 0);
        cat.set("updatedAt", catUpd);
        cat.set("todos", std::move(todos));
        cat.set("notes", std::move(notes));
        categories.push(std::move(cat));
    }

    MxJsonValue res = MxJsonValue::makeObject();
    res.set("ok", true);
    res.set("categories", std::move(categories));
    res.set("updatedAt", maxUpdated);
    return res.dump();
}

} // namespace mx::core

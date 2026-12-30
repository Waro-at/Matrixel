#include "MxCoreMobileVault.hpp"
#include "MxCoreCrypto.hpp"
#include "MxCoreJson.hpp"
#include "MxCoreSchemaV3.hpp"
#include "MxCoreSyncEngine.hpp"

#include <algorithm>
#include <cctype>
#include <filesystem>

namespace mx::core {

namespace {


MxJsonValue makeErrorObj(std::string_view msg) {
    MxJsonValue o = MxJsonValue::makeObject();
    o.set("ok", false);
    o.set("error", std::string(msg));
    return o;
}

void mergeJsonObjectInto(MxJsonValue& target, const std::string& rawJson) {
    if (rawJson.empty() || rawJson == "{}") return;
    const MxJsonValue parsed = MxJsonValue::parse(rawJson);
    if (!parsed.isObject()) return;
    for (const auto& [k, v] : parsed.asObject()) {
        target.set(k, v);
    }
}

MxJsonValue hydrateChatMemoryFromKomp(MxSqlDb& db, const std::string& chatId, const MxJsonValue& metaObj) {
    auto q = db.prepare(
        "SELECT komp_block_id, level, summary_text, span_start_ms, span_end_ms, updated_at_ms "
        "FROM komp_blocks WHERE chat_id = ?1 AND deleted_at_ms IS NULL "
        "ORDER BY span_start_ms ASC, span_end_ms ASC;");
    q.bindText(1, chatId);

    MxJsonValue blocks = MxJsonValue::makeArray();
    std::string combinedSummary;
    int64_t latestTs = 0;
    while (q.stepRow()) {
        MxJsonValue b = MxJsonValue::makeObject();
        const std::string kid = q.colText(0);
        const std::string sum = q.colText(2);
        const int64_t upd = q.colInt64(5);
        b.set("id", kid);
        b.set("level", q.colInt64(1));
        b.set("summary", sum);
        b.set("spanStartMs", q.colInt64(3));
        b.set("spanEndMs", q.colInt64(4));
        b.set("updatedAt", upd);
        blocks.push(std::move(b));
        if (!sum.empty()) {
            if (!combinedSummary.empty()) combinedSummary += "\n\n";
            combinedSummary += sum;
        }
        if (upd > latestTs) latestTs = upd;
    }
    if (blocks.asArray().empty()) {
        return metaObj.contains("memory") ? metaObj.get("memory") : MxJsonValue();
    }
    MxJsonValue mem = metaObj.get("memory").isObject() ? metaObj.get("memory") : MxJsonValue::makeObject();
    mem.set("summary", combinedSummary);
    mem.set("kompBlocks", std::move(blocks));
    if (latestTs > 0) mem.set("updatedAt", latestTs);
    return mem;
}

MxJsonValue buildChatBaseObject(MxSqlDb& db,
                                const std::string& chatId,
                                const std::string& title,
                                const std::string& modelId,
                                const std::string& folderName,
                                int64_t pinned,
                                int64_t isTrash,
                                int64_t createdAt,
                                int64_t updatedAt,
                                bool hasArchived,
                                int64_t archivedAt,
                                int64_t msgCount,
                                const std::string& lastPreview,
                                const std::string& metaJson) {
    MxJsonValue obj = MxJsonValue::makeObject();
    mergeJsonObjectInto(obj, metaJson);

    const MxJsonValue mem = hydrateChatMemoryFromKomp(db, chatId, obj);
    if (mem.isObject()) {
        obj.set("memory", mem);
    }

    obj.set("id", chatId);
    obj.set("title", title.empty() ? "Chat" : title);
    if (!modelId.empty() && !obj.contains("profileId")) {
        obj.set("profileId", modelId);
    }
    if (!folderName.empty()) {
        obj.set("category", folderName);
        obj.set("folder", folderName);
    } else {
        obj.set("category", nullptr);
        obj.set("folder", nullptr);
    }
    obj.set("pinned", pinned != 0);
    obj.set("archived", hasArchived);
    if (hasArchived) {
        obj.set("archivedAt", archivedAt);
    }
    obj.set("isTrashChat", isTrash != 0);
    obj.set("createdAt", createdAt);
    obj.set("updatedAt", updatedAt);
    obj.set("messageCount", msgCount);
    obj.set("lastMessagePreview", lastPreview);
    return obj;
}

} // namespace

bool MxCoreMobileVault::open(const std::string& dbPath,
                             const std::string& activeUserId,
                             const std::string& displayName,
                             std::string* errorOut) {
    std::lock_guard<std::mutex> lock(m_mutex);
    if (dbPath.empty()) {
        if (errorOut) *errorOut = "empty_db_path";
        return false;
    }
    std::error_code ec;
    const auto parent = std::filesystem::path(dbPath).parent_path();
    if (!parent.empty()) {
        std::filesystem::create_directories(parent, ec);
    }
    if (m_db.isOpen() && m_dbPath == dbPath) {
        if (!activeUserId.empty()) {
            m_activeUserId = activeUserId;
            ensureUserUnlocked(m_activeUserId, displayName);
        }
        return true;
    }
    m_db.close();
    if (!m_db.open(dbPath)) {
        if (errorOut) *errorOut = "sqlite_open_failed: " + m_db.lastError();
        return false;
    }
    if (!MxCoreSchemaV3::applyClientSchema(m_db)) {
        if (errorOut) *errorOut = "apply_schema_failed: " + m_db.lastError();
        m_db.close();
        return false;
    }
    m_dbPath = dbPath;
    m_activeUserId = activeUserId.empty() ? "walter" : activeUserId;
    ensureUserUnlocked(m_activeUserId, displayName);
    m_db.exec("INSERT INTO os_settings(key, val) VALUES('schema_v4_roomfree', '1') "
              "ON CONFLICT(key) DO UPDATE SET val = '1';");
    return true;
}

bool MxCoreMobileVault::isOpen() const {
    std::lock_guard<std::mutex> lock(m_mutex);
    return m_db.isOpen();
}

std::string MxCoreMobileVault::dbPath() const {
    std::lock_guard<std::mutex> lock(m_mutex);
    return m_dbPath;
}

std::string MxCoreMobileVault::getStatusJson(const std::string& userId, const std::string& passphrase) {
    std::lock_guard<std::mutex> lock(m_mutex);
    if (!m_db.isOpen()) return makeErrorObj("vault_not_open").dump();

    const std::string uid = userId.empty() ? m_activeUserId : userId;
    int64_t lastPulledSeq = 0;
    {
        auto q = m_db.prepare("SELECT last_pulled_seq FROM users WHERE user_id = ?1;");
        q.bindText(1, uid);
        if (q.stepRow()) lastPulledSeq = q.colInt64(0);
    }
    int64_t chatCount = 0;
    {
        auto q = m_db.prepare(
            "SELECT COUNT(*) FROM chats WHERE deleted_at_ms IS NULL "
            "AND chat_id NOT IN ('__mx_notes_todo_board_v2__', 'matrixel_notes_todo_board_v2');");
        if (q.stepRow()) chatCount = q.colInt64(0);
    }
    int64_t todoCount = 0;
    {
        auto q = m_db.prepare("SELECT COUNT(*) FROM todo_items WHERE deleted_at_ms IS NULL;");
        if (q.stepRow()) todoCount = q.colInt64(0);
    }

    MxJsonValue res = MxJsonValue::makeObject();
    res.set("ok", true);
    res.set("userId", uid);
    res.set("dbPath", m_dbPath);
    res.set("lastPulledSeq", lastPulledSeq);
    res.set("pendingOutbox", MxCoreSyncEngine::pendingOutboxCount(m_db, uid));
    res.set("chatCount", chatCount);
    res.set("todoCount", todoCount);
    if (!passphrase.empty()) {
        res.set("keyCheckId", MxCoreCrypto::computeKeyCheckId(passphrase));
    }
    return res.dump();
}

std::string MxCoreMobileVault::readCatalogJson(const std::string& userId) {
    std::lock_guard<std::mutex> lock(m_mutex);
    if (!m_db.isOpen()) return makeErrorObj("vault_not_open").dump();

    const std::string uid = userId.empty() ? m_activeUserId : userId;
    auto q = m_db.prepare(
        "SELECT c.chat_id, c.title, c.model_id, c.folder_name, c.pinned, c.is_trash_chat, "
        "c.created_at_ms, c.updated_at_ms, c.archived_at_ms, c.last_preview, c.meta_json, "
        "("
        "  (SELECT COUNT(*) FROM user_messages um JOIN message_blocks mb ON mb.block_id = um.block_id "
        "   WHERE mb.chat_id = c.chat_id AND mb.deleted_at_ms IS NULL AND um.deleted_at_ms IS NULL) + "
        "  (SELECT COUNT(*) FROM ai_messages am JOIN message_blocks mb ON mb.block_id = am.block_id "
        "   WHERE mb.chat_id = c.chat_id AND mb.deleted_at_ms IS NULL AND am.deleted_at_ms IS NULL)"
        ") AS msg_cnt "
        "FROM chats c "
        "WHERE c.deleted_at_ms IS NULL "
        "  AND c.chat_id NOT IN ('__mx_notes_todo_board_v2__', 'matrixel_notes_todo_board_v2') "
        "ORDER BY c.pinned DESC, c.sort_rank ASC, c.updated_at_ms DESC;");

    MxJsonValue convs = MxJsonValue::makeArray();
    while (q.stepRow()) {
        const std::string cid = q.colText(0);
        const bool hasArch = !q.colIsNull(8);
        MxJsonValue c = buildChatBaseObject(
            m_db, cid, q.colText(1), q.colText(2), q.colText(3),
            q.colInt64(4), q.colInt64(5), q.colInt64(6), q.colInt64(7),
            hasArch, hasArch ? q.colInt64(8) : 0, q.colInt64(11),
            q.colText(9), q.colText(10));
        c.set("messages", MxJsonValue::makeArray());
        c.set("_messagesLoaded", false);
        convs.push(std::move(c));
    }

    std::string activeConvId;
    {
        auto aq = m_db.prepare("SELECT val FROM os_settings WHERE key = ?1;");
        aq.bindText(1, "active_chat_id_" + uid);
        if (aq.stepRow()) activeConvId = aq.colText(0);
    }

    MxJsonValue res = MxJsonValue::makeObject();
    res.set("ok", true);
    res.set("conversations", std::move(convs));
    if (!activeConvId.empty()) res.set("activeConvId", activeConvId);
    else res.set("activeConvId", nullptr);
    res.set("savedAt", MxCoreCrypto::nowMs());
    return res.dump();
}

std::string MxCoreMobileVault::readSingleChatJson(const std::string& chatId, int64_t tailBlocks) {
    std::lock_guard<std::mutex> lock(m_mutex);
    if (!m_db.isOpen()) return makeErrorObj("vault_not_open").dump();
    if (chatId.empty()) return makeErrorObj("empty_chat_id").dump();

    auto cq = m_db.prepare(
        "SELECT chat_id, title, model_id, folder_name, pinned, is_trash_chat, "
        "created_at_ms, updated_at_ms, archived_at_ms, last_preview, meta_json "
        "FROM chats WHERE chat_id = ?1 AND deleted_at_ms IS NULL;");
    cq.bindText(1, chatId);
    if (!cq.stepRow()) return makeErrorObj("chat_not_found").dump();

    const bool hasArch = !cq.colIsNull(8);
    const std::string title = cq.colText(1);
    const std::string modelId = cq.colText(2);
    const std::string folderName = cq.colText(3);
    const int64_t pinned = cq.colInt64(4);
    const int64_t isTrash = cq.colInt64(5);
    const int64_t createdAt = cq.colInt64(6);
    const int64_t updatedAt = cq.colInt64(7);
    const int64_t archAt = hasArch ? cq.colInt64(8) : 0;
    const std::string preview = cq.colText(9);
    const std::string metaJson = cq.colText(10);

    int64_t totalMsgs = 0;
    {
        auto tq = m_db.prepare(
            "SELECT "
            "  (SELECT COUNT(*) FROM user_messages um JOIN message_blocks mb ON mb.block_id = um.block_id "
            "   WHERE mb.chat_id = ?1 AND mb.deleted_at_ms IS NULL AND um.deleted_at_ms IS NULL) + "
            "  (SELECT COUNT(*) FROM ai_messages am JOIN message_blocks mb ON mb.block_id = am.block_id "
            "   WHERE mb.chat_id = ?1 AND mb.deleted_at_ms IS NULL AND am.deleted_at_ms IS NULL);");
        tq.bindText(1, chatId);
        if (tq.stepRow()) totalMsgs = tq.colInt64(0);
    }

    const int64_t lim = (tailBlocks > 0) ? tailBlocks : 10000;
    auto bq = m_db.prepare(
        "SELECT block_id, block_timestamp_ms, block_seq, komp_block_id FROM ("
        "  SELECT block_id, block_timestamp_ms, block_seq, komp_block_id "
        "  FROM message_blocks WHERE chat_id = ?1 AND deleted_at_ms IS NULL "
        "  ORDER BY block_timestamp_ms DESC, block_seq DESC LIMIT ?2"
        ") ORDER BY block_timestamp_ms ASC, block_seq ASC;");
    bq.bindText(1, chatId);
    bq.bindInt64(2, lim);

    struct BlkRow {
        std::string id;
        int64_t ts = 0;
        int64_t seq = 0;
        bool compressed = false;
    };
    std::vector<BlkRow> blocks;
    while (bq.stepRow()) {
        blocks.push_back({bq.colText(0), bq.colInt64(1), bq.colInt64(2), !bq.colIsNull(3) && !bq.colText(3).empty()});
    }

    int64_t olderMsgCount = 0;
    if (!blocks.empty()) {
        auto oq = m_db.prepare(
            "SELECT "
            "  (SELECT COUNT(*) FROM user_messages um JOIN message_blocks mb ON mb.block_id = um.block_id "
            "   WHERE mb.chat_id = ?1 AND mb.deleted_at_ms IS NULL AND um.deleted_at_ms IS NULL "
            "     AND (mb.block_timestamp_ms < ?2 OR (mb.block_timestamp_ms = ?2 AND mb.block_seq < ?3))) + "
            "  (SELECT COUNT(*) FROM ai_messages am JOIN message_blocks mb ON mb.block_id = am.block_id "
            "   WHERE mb.chat_id = ?1 AND mb.deleted_at_ms IS NULL AND am.deleted_at_ms IS NULL "
            "     AND (mb.block_timestamp_ms < ?2 OR (mb.block_timestamp_ms = ?2 AND mb.block_seq < ?3)));");
        oq.bindText(1, chatId);
        oq.bindInt64(2, blocks.front().ts);
        oq.bindInt64(3, blocks.front().seq);
        if (oq.stepRow()) olderMsgCount = oq.colInt64(0);
    }

    auto uq = m_db.prepare(
        "SELECT message_id, content, attachments_json, meta_json, created_at_ms "
        "FROM user_messages WHERE block_id = ?1 AND deleted_at_ms IS NULL LIMIT 1;");
    auto aq = m_db.prepare(
        "SELECT message_id, model_id, provider, content, reasoning, duration_ms, "
        "prompt_tokens, completion_tokens, tool_calls_json, attachments_json, meta_json, created_at_ms "
        "FROM ai_messages WHERE block_id = ?1 AND deleted_at_ms IS NULL "
        "ORDER BY seq_in_block ASC, created_at_ms ASC;");
    auto sq = m_db.prepare(
        "SELECT report_id, placement, content, meta_json, created_at_ms "
        "FROM status_reports WHERE block_id = ?1 AND deleted_at_ms IS NULL "
        "ORDER BY seq_in_block ASC, created_at_ms ASC;");

    MxJsonValue messages = MxJsonValue::makeArray();
    int64_t runningIdx = olderMsgCount;
    int64_t lastCompressedIdx = -1;

    for (const auto& blk : blocks) {
        std::vector<MxJsonValue> afterNotices;
        sq.reset();
        sq.bindText(1, blk.id);
        while (sq.stepRow()) {
            MxJsonValue sm = MxJsonValue::makeObject();
            mergeJsonObjectInto(sm, sq.colText(3));
            sm.set("id", sq.colText(0));
            sm.set("role", "assistant");
            sm.set("type", "system_notice");
            sm.set("content", sq.colText(2));
            sm.set("createdAt", sq.colInt64(4));
            if (sq.colText(1) == "before") {
                messages.push(std::move(sm));
            } else {
                afterNotices.push_back(std::move(sm));
            }
        }

        uq.reset();
        uq.bindText(1, blk.id);
        if (uq.stepRow()) {
            ++runningIdx;
            MxJsonValue um = MxJsonValue::makeObject();
            mergeJsonObjectInto(um, uq.colText(3));
            um.set("id", uq.colText(0));
            um.set("blockId", blk.id);
            um.set("role", "user");
            um.set("content", uq.colText(1));
            um.set("createdAt", uq.colInt64(4));
            um.set("msgIndex", runningIdx);
            const std::string attTxt = uq.colText(2);
            if (!attTxt.empty() && attTxt != "[]") {
                const MxJsonValue att = MxJsonValue::parse(attTxt);
                if (att.isArray() && !att.asArray().empty()) um.set("attachments", att);
            }
            if (blk.compressed) lastCompressedIdx = static_cast<int64_t>(messages.asArray().size());
            messages.push(std::move(um));
        }

        aq.reset();
        aq.bindText(1, blk.id);
        while (aq.stepRow()) {
            ++runningIdx;
            MxJsonValue am = MxJsonValue::makeObject();
            mergeJsonObjectInto(am, aq.colText(10));
            am.set("id", aq.colText(0));
            am.set("blockId", blk.id);
            am.set("role", "assistant");
            const std::string mid = aq.colText(1);
            const std::string prov = aq.colText(2);
            if (!mid.empty()) am.set("model", mid);
            if (!prov.empty()) am.set("provider", prov);
            am.set("content", aq.colText(3));
            if (!aq.colIsNull(4) && !aq.colText(4).empty()) {
                am.set("thinking", aq.colText(4));
            }
            const int64_t dur = aq.colInt64(5);
            if (dur > 0) am.set("durationMs", dur);
            const int64_t pt = aq.colInt64(6);
            const int64_t ct = aq.colInt64(7);
            if (pt > 0 || ct > 0) {
                MxJsonValue usage = MxJsonValue::makeObject();
                usage.set("promptTokens", pt);
                usage.set("completionTokens", ct);
                usage.set("totalTokens", pt + ct);
                am.set("usage", std::move(usage));
            }
            const std::string tcTxt = aq.colText(8);
            if (!tcTxt.empty() && tcTxt != "[]") {
                const MxJsonValue tc = MxJsonValue::parse(tcTxt);
                if (tc.isArray() && !tc.asArray().empty()) am.set("toolCalls", tc);
            }
            const std::string attTxt = aq.colText(9);
            if (!attTxt.empty() && attTxt != "[]") {
                const MxJsonValue att = MxJsonValue::parse(attTxt);
                if (att.isArray() && !att.asArray().empty()) am.set("attachments", att);
            }
            am.set("createdAt", aq.colInt64(11));
            am.set("msgIndex", runningIdx);
            if (blk.compressed) lastCompressedIdx = static_cast<int64_t>(messages.asArray().size());
            messages.push(std::move(am));
        }

        for (auto& aft : afterNotices) {
            messages.push(std::move(aft));
        }
    }

    MxJsonValue conv = buildChatBaseObject(
        m_db, chatId, title, modelId, folderName, pinned, isTrash,
        createdAt, updatedAt, hasArch, archAt, totalMsgs, preview, metaJson);
    if (lastCompressedIdx >= 0) {
        conv.set("lastCompressedIndex", lastCompressedIdx);
    }
    conv.set("messages", std::move(messages));
    conv.set("_messagesLoaded", true);
    conv.set("_hasOlderBlocks", olderMsgCount > 0);

    MxJsonValue res = MxJsonValue::makeObject();
    res.set("ok", true);
    res.set("conversation", std::move(conv));
    return res.dump();
}

} // namespace mx::core

#include "MxCoreMobileVault.hpp"
#include "MxCoreCrypto.hpp"
#include "MxCoreJson.hpp"
#include "MxCoreSyncEngine.hpp"

#include <fstream>
#include <set>
#include <sstream>
#include <sys/stat.h>

namespace mx::core {

namespace {

MxJsonValue makeWriteErr(std::string_view msg) {
    MxJsonValue o = MxJsonValue::makeObject();
    o.set("ok", false);
    o.set("error", std::string(msg));
    return o;
}

std::string readTextFile(const std::string& path) {
    if (path.empty()) return {};
    std::ifstream f(path, std::ios::in | std::ios::binary);
    if (!f) return {};
    std::ostringstream ss;
    ss << f.rdbuf();
    return ss.str();
}

std::string loadOrGeneratePubKey(const std::string& keyFilePath, const std::string& userId) {
    if (!keyFilePath.empty()) {
        const std::string raw = readTextFile(keyFilePath);
        if (!raw.empty()) {
            const MxJsonValue j = MxJsonValue::parse(raw);
            const std::string pub = MxCoreCrypto::trim(j.get("publicKeyB64").toString());
            const std::string priv = MxCoreCrypto::trim(j.get("privateKeyB64").toString());
            if (!pub.empty() && !priv.empty()) return pub;
        }
    }
    const auto kp = MxCoreCrypto::generateX25519KeyPair();
    if (!keyFilePath.empty() && !kp.publicKeyB64.empty() && !kp.privateKeyB64.empty()) {
        MxJsonValue j = MxJsonValue::makeObject();
        j.set("userId", userId);
        j.set("publicKeyB64", kp.publicKeyB64);
        j.set("privateKeyB64", kp.privateKeyB64);
        j.set("createdAtMs", MxCoreCrypto::nowMs());
        std::ofstream f(keyFilePath, std::ios::out | std::ios::binary | std::ios::trunc);
        if (f) {
            const std::string dumped = j.dump();
            f.write(dumped.data(), static_cast<std::streamsize>(dumped.size()));
            f.close();
            ::chmod(keyFilePath.c_str(), 0600);
        }
    }
    return kp.publicKeyB64;
}

std::string stripKnownChatKeysToMetaJson(const MxJsonValue& conv) {
    if (!conv.isObject()) return "{}";
    static const std::set<std::string> kSkip = {
        "id", "title", "category", "folder", "pinned", "archived", "archivedAt",
        "isTrashChat", "createdAt", "updatedAt", "messageCount", "lastMessagePreview",
        "messages", "_messagesLoaded", "_hasOlderBlocks"
    };
    MxJsonValue meta = MxJsonValue::makeObject();
    for (const auto& [k, v] : conv.asObject()) {
        if (kSkip.find(k) == kSkip.end()) {
            meta.set(k, v);
        }
    }
    return meta.dump();
}

std::string stripKnownMsgKeysToMetaJson(const MxJsonValue& msg) {
    if (!msg.isObject()) return "{}";
    static const std::set<std::string> kSkip = {
        "id", "blockId", "role", "type", "content", "createdAt", "msgIndex",
        "attachments", "thinking", "model", "provider", "durationMs", "usage", "toolCalls"
    };
    MxJsonValue meta = MxJsonValue::makeObject();
    for (const auto& [k, v] : msg.asObject()) {
        if (kSkip.find(k) == kSkip.end()) {
            meta.set(k, v);
        }
    }
    return meta.dump();
}

} // namespace

bool MxCoreMobileVault::ensureUserUnlocked(const std::string& userId,
                                           const std::string& displayName,
                                           const std::string& pubKeyB64) {
    if (!m_db.isOpen()) return false;
    const std::string uid = MxCoreCrypto::trim(userId.empty() ? m_activeUserId : userId);
    if (uid.empty()) return false;
    const std::string dname = MxCoreCrypto::trim(displayName).empty() ? uid : MxCoreCrypto::trim(displayName);
    const int64_t now = MxCoreCrypto::nowMs();

    auto stmt = m_db.prepare(
        "INSERT INTO users(user_id, handle, display_name, avatar_emoji, role, public_key_b64, "
        "last_pulled_seq, sync_enabled, created_at_ms, updated_at_ms, deleted_at_ms, row_rev) "
        "VALUES(?1, ?1, ?2, '👤', 'admin', ?3, 0, 1, ?4, ?4, NULL, 1) "
        "ON CONFLICT(user_id) DO UPDATE SET "
        "display_name = CASE WHEN users.display_name = '' OR users.display_name = users.user_id THEN excluded.display_name ELSE users.display_name END, "
        "public_key_b64 = CASE WHEN excluded.public_key_b64 != '' THEN excluded.public_key_b64 ELSE users.public_key_b64 END, "
        "deleted_at_ms = NULL;");
    stmt.bindText(1, uid);
    stmt.bindText(2, dname);
    stmt.bindText(3, pubKeyB64);
    stmt.bindInt64(4, now);
    return stmt.stepDone();
}

std::string MxCoreMobileVault::ensureUserContextJson(const std::string& userId,
                                                     const std::string& displayName,
                                                     const std::string& keyPairFilePath) {
    std::lock_guard<std::mutex> lock(m_mutex);
    if (!m_db.isOpen()) return makeWriteErr("vault_not_open").dump();

    const std::string uid = MxCoreCrypto::trim(userId.empty() ? m_activeUserId : userId);
    m_activeUserId = uid;
    const std::string pubKey = loadOrGeneratePubKey(keyPairFilePath, uid);
    const bool ok = ensureUserUnlocked(uid, displayName, pubKey);

    std::string storedPub = pubKey;
    {
        auto q = m_db.prepare("SELECT public_key_b64 FROM users WHERE user_id = ?1;");
        q.bindText(1, uid);
        if (q.stepRow() && !q.colText(0).empty()) storedPub = q.colText(0);
    }

    MxJsonValue res = MxJsonValue::makeObject();
    res.set("ok", ok);
    res.set("userId", uid);
    res.set("publicKeyB64", storedPub);
    return res.dump();
}

std::string MxCoreMobileVault::upsertConversationsJson(const std::string& payloadJson,
                                                       const std::string& defaultUserId) {
    std::lock_guard<std::mutex> lock(m_mutex);
    if (!m_db.isOpen()) return makeWriteErr("vault_not_open").dump();

    const MxJsonValue doc = MxJsonValue::parse(payloadJson);
    if (!doc.isObject()) return makeWriteErr("invalid_json").dump();

    const std::string uid = MxCoreCrypto::trim(defaultUserId.empty() ? m_activeUserId : defaultUserId);
    ensureUserUnlocked(uid, uid);
    const int64_t now = MxCoreCrypto::nowMs();

    if (!m_db.beginImmediate()) return makeWriteErr("begin_tx_failed").dump();

    if (doc.contains("activeConvId") && doc.get("activeConvId").isString()) {
        const std::string actId = doc.get("activeConvId").toString();
        auto sq = m_db.prepare(
            "INSERT INTO os_settings(key, val) VALUES(?1, ?2) "
            "ON CONFLICT(key) DO UPDATE SET val = excluded.val;");
        sq.bindText(1, "active_chat_id_" + uid);
        sq.bindText(2, actId);
        sq.stepDone();
    }

    if (doc.get("deletedIds").isArray()) {
        auto dq = m_db.prepare(
            "UPDATE chats SET deleted_at_ms = ?2, updated_at_ms = ?2, row_rev = row_rev + 1 "
            "WHERE chat_id = ?1 AND deleted_at_ms IS NULL;");
        for (const auto& idVal : doc.get("deletedIds").asArray()) {
            const std::string cid = MxCoreCrypto::trim(idVal.toString());
            if (cid.empty()) continue;
            dq.reset();
            dq.bindText(1, cid);
            dq.bindInt64(2, now);
            dq.stepDone();
        }
    }

    if (doc.get("purgedIds").isArray()) {
        auto pq = m_db.prepare("DELETE FROM chats WHERE chat_id = ?1;");
        for (const auto& idVal : doc.get("purgedIds").asArray()) {
            const std::string cid = MxCoreCrypto::trim(idVal.toString());
            if (cid.empty()) continue;
            pq.reset();
            pq.bindText(1, cid);
            pq.stepDone();
        }
    }

    int64_t upsertedChats = 0;
    if (doc.get("conversations").isArray()) {
        auto insChat = m_db.prepare(
            "INSERT INTO chats(chat_id, owner_user_id, folder_name, title, model_id, is_trash_chat, "
            "pinned, last_preview, meta_json, created_at_ms, updated_at_ms, archived_at_ms, deleted_at_ms, row_rev) "
            "VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, NULL, 1) "
            "ON CONFLICT(chat_id) DO UPDATE SET "
            "folder_name = excluded.folder_name, "
            "title = excluded.title, "
            "model_id = CASE WHEN excluded.model_id != '' THEN excluded.model_id ELSE chats.model_id END, "
            "is_trash_chat = excluded.is_trash_chat, "
            "pinned = excluded.pinned, "
            "last_preview = CASE WHEN excluded.last_preview != '' THEN excluded.last_preview ELSE chats.last_preview END, "
            "meta_json = excluded.meta_json, "
            "updated_at_ms = excluded.updated_at_ms, "
            "archived_at_ms = excluded.archived_at_ms, "
            "deleted_at_ms = NULL, "
            "row_rev = chats.row_rev + 1;");

        auto insBlk = m_db.prepare(
            "INSERT INTO message_blocks(block_id, chat_id, block_timestamp_ms, block_seq, time_state, created_at_ms, updated_at_ms, deleted_at_ms, row_rev) "
            "VALUES(?1, ?2, ?3, ?4, 2, ?3, ?5, NULL, 1) "
            "ON CONFLICT(block_id) DO UPDATE SET "
            "updated_at_ms = CASE WHEN message_blocks.deleted_at_ms IS NOT NULL THEN excluded.updated_at_ms ELSE message_blocks.updated_at_ms END, "
            "deleted_at_ms = NULL;");

        auto insUser = m_db.prepare(
            "INSERT INTO user_messages(message_id, block_id, author_id, content, attachments_json, meta_json, created_at_ms, updated_at_ms, deleted_at_ms, row_rev) "
            "VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL, 1) "
            "ON CONFLICT(message_id) DO UPDATE SET "
            "content = excluded.content, attachments_json = excluded.attachments_json, meta_json = excluded.meta_json, "
            "updated_at_ms = CASE WHEN user_messages.content != excluded.content THEN excluded.updated_at_ms ELSE user_messages.updated_at_ms END, "
            "deleted_at_ms = NULL, "
            "row_rev = CASE WHEN user_messages.content != excluded.content THEN user_messages.row_rev + 1 ELSE user_messages.row_rev END;");

        auto insAi = m_db.prepare(
            "INSERT INTO ai_messages(message_id, block_id, seq_in_block, model_id, provider, content, reasoning, "
            "duration_ms, prompt_tokens, completion_tokens, tool_calls_json, attachments_json, meta_json, created_at_ms, updated_at_ms, deleted_at_ms, row_rev) "
            "VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, NULL, 1) "
            "ON CONFLICT(message_id) DO UPDATE SET "
            "content = excluded.content, reasoning = excluded.reasoning, duration_ms = excluded.duration_ms, "
            "prompt_tokens = excluded.prompt_tokens, completion_tokens = excluded.completion_tokens, "
            "tool_calls_json = excluded.tool_calls_json, attachments_json = excluded.attachments_json, meta_json = excluded.meta_json, "
            "updated_at_ms = CASE WHEN ai_messages.content != excluded.content THEN excluded.updated_at_ms ELSE ai_messages.updated_at_ms END, "
            "deleted_at_ms = NULL, "
            "row_rev = CASE WHEN ai_messages.content != excluded.content THEN ai_messages.row_rev + 1 ELSE ai_messages.row_rev END;");

        auto insStatus = m_db.prepare(
            "INSERT INTO status_reports(report_id, block_id, seq_in_block, report_kind, placement, content, meta_json, created_at_ms, updated_at_ms, deleted_at_ms, row_rev) "
            "VALUES(?1, ?2, ?3, 'notice', 'after', ?4, ?5, ?6, ?6, NULL, 1) "
            "ON CONFLICT(report_id) DO UPDATE SET content = excluded.content, deleted_at_ms = NULL;");

        for (const auto& c : doc.get("conversations").asArray()) {
            if (!c.isObject()) continue;
            const std::string cid = MxCoreCrypto::trim(c.get("id").toString());
            if (cid.empty()) continue;

            const std::string folder = !c.get("category").toString().empty()
                ? c.get("category").toString()
                : c.get("folder").toString();
            const std::string title = c.get("title").toString().empty() ? "Chat" : c.get("title").toString();
            const std::string modelId = c.get("profileId").toString();
            const int64_t isTrash = c.get("isTrashChat").toBool(false) ? 1 : 0;
            const int64_t pinned = c.get("pinned").toBool(false) ? 1 : 0;
            const int64_t createdAt = c.get("createdAt").toInt64(now);
            const int64_t updatedAt = c.get("updatedAt").toInt64(now);
            const bool archived = c.get("archived").toBool(false);
            const int64_t archAt = archived ? c.get("archivedAt").toInt64(now) : 0;

            std::string preview = c.get("lastMessagePreview").toString();
            const bool msgsLoaded = !c.contains("_messagesLoaded") || c.get("_messagesLoaded").toBool(true);
            const auto& msgsArr = c.get("messages");
            if (msgsArr.isArray() && !msgsArr.asArray().empty()) {
                for (auto it = msgsArr.asArray().rbegin(); it != msgsArr.asArray().rend(); ++it) {
                    if (it->get("type").toString() == "system_notice") continue;
                    const std::string txt = MxCoreCrypto::trim(it->get("content").toString());
                    if (!txt.empty()) {
                        preview = txt.substr(0, 140);
                        break;
                    }
                }
            }

            insChat.reset();
            insChat.bindText(1, cid);
            insChat.bindText(2, uid);
            insChat.bindText(3, folder);
            insChat.bindText(4, title);
            insChat.bindText(5, modelId);
            insChat.bindInt64(6, isTrash);
            insChat.bindInt64(7, pinned);
            insChat.bindText(8, preview);
            insChat.bindText(9, stripKnownChatKeysToMetaJson(c));
            insChat.bindInt64(10, createdAt);
            insChat.bindInt64(11, updatedAt);
            if (archived) insChat.bindInt64(12, archAt);
            else insChat.bindNull(12);
            insChat.stepDone();
            ++upsertedChats;

            // Katalog-Stubs (_messagesLoaded === false & messages leer) duerfen niemals Bloecke anruehren!
            if (!msgsLoaded && (!msgsArr.isArray() || msgsArr.asArray().empty())) {
                continue;
            }
            if (!msgsArr.isArray()) continue;

            std::string curBlockId;
            int64_t blockSeq = 0;
            int64_t aiSeqInBlock = 0;
            int64_t statusSeqInBlock = 0;

            for (const auto& m : msgsArr.asArray()) {
                if (!m.isObject()) continue;
                const std::string mid = MxCoreCrypto::trim(m.get("id").toString());
                if (mid.empty()) continue;
                const std::string role = m.get("role").toString("user");
                const std::string mtype = m.get("type").toString();
                const int64_t mCreated = m.get("createdAt").toInt64(now);

                if (role == "user" || curBlockId.empty()) {
                    ++blockSeq;
                    curBlockId = !m.get("blockId").toString().empty()
                        ? m.get("blockId").toString()
                        : ("blk_" + mid);
                    aiSeqInBlock = 0;
                    statusSeqInBlock = 0;

                    insBlk.reset();
                    insBlk.bindText(1, curBlockId);
                    insBlk.bindText(2, cid);
                    insBlk.bindInt64(3, mCreated);
                    insBlk.bindInt64(4, blockSeq);
                    insBlk.bindInt64(5, now);
                    insBlk.stepDone();
                }

                if (mtype == "system_notice") {
                    insStatus.reset();
                    insStatus.bindText(1, mid);
                    insStatus.bindText(2, curBlockId);
                    insStatus.bindInt64(3, statusSeqInBlock++);
                    insStatus.bindText(4, m.get("content").toString());
                    insStatus.bindText(5, stripKnownMsgKeysToMetaJson(m));
                    insStatus.bindInt64(6, mCreated);
                    insStatus.stepDone();
                } else if (role == "user") {
                    insUser.reset();
                    insUser.bindText(1, mid);
                    insUser.bindText(2, curBlockId);
                    insUser.bindText(3, uid);
                    insUser.bindText(4, m.get("content").toString());
                    insUser.bindText(5, m.get("attachments").isArray() ? m.get("attachments").dump() : "[]");
                    insUser.bindText(6, stripKnownMsgKeysToMetaJson(m));
                    insUser.bindInt64(7, mCreated);
                    insUser.bindInt64(8, now);
                    insUser.stepDone();
                } else {
                    const MxJsonValue& usage = m.get("usage");
                    insAi.reset();
                    insAi.bindText(1, mid);
                    insAi.bindText(2, curBlockId);
                    insAi.bindInt64(3, aiSeqInBlock++);
                    insAi.bindText(4, m.get("model").toString(modelId));
                    insAi.bindText(5, m.get("provider").toString());
                    insAi.bindText(6, m.get("content").toString());
                    if (m.contains("thinking") && !m.get("thinking").toString().empty()) {
                        insAi.bindText(7, m.get("thinking").toString());
                    } else {
                        insAi.bindNull(7);
                    }
                    insAi.bindInt64(8, m.get("durationMs").toInt64(0));
                    insAi.bindInt64(9, usage.isObject() ? usage.get("promptTokens").toInt64(0) : 0);
                    insAi.bindInt64(10, usage.isObject() ? usage.get("completionTokens").toInt64(0) : 0);
                    insAi.bindText(11, m.get("toolCalls").isArray() ? m.get("toolCalls").dump() : "[]");
                    insAi.bindText(12, m.get("attachments").isArray() ? m.get("attachments").dump() : "[]");
                    insAi.bindText(13, stripKnownMsgKeysToMetaJson(m));
                    insAi.bindInt64(14, mCreated);
                    insAi.bindInt64(15, now);
                    insAi.stepDone();
                }
            }
        }
    }

    if (!m_db.commit()) {
        m_db.rollback();
        return makeWriteErr("commit_failed: " + m_db.lastError()).dump();
    }

    MxJsonValue res = MxJsonValue::makeObject();
    res.set("ok", true);
    res.set("upsertedChats", upsertedChats);
    res.set("savedAt", now);
    return res.dump();
}


} // namespace mx::core

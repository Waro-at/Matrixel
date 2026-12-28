#include "MxCoreBlockMover.hpp"
#include "MxCoreCrypto.hpp"

namespace mx::core {

BlockMoveResult MxCoreBlockMover::moveBlocksToChat(MxSqlDb& db,
                                                   const std::vector<std::string>& blockIds,
                                                   std::string_view targetChatId,
                                                   std::string_view operationMode,
                                                   std::string_view description) {
    BlockMoveResult res;
    res.targetChatId = std::string(targetChatId);

    if (!db.isOpen() || blockIds.empty() || targetChatId.empty()) {
        res.error = "Ungueltige Parameter fuer Block-Verschiebung.";
        return res;
    }

    std::string targetOwnerId = "walter";
    std::string targetFolderName;
    std::string targetTitle;
    {
        auto tc = db.prepare("SELECT owner_user_id, folder_name, title FROM chats WHERE chat_id = ?1 AND deleted_at_ms IS NULL;");
        tc.bindText(1, targetChatId);
        if (!tc.stepRow()) {
            res.error = "Ziel-Chat existiert nicht.";
            return res;
        }
        targetOwnerId = tc.colText(0);
        targetFolderName = tc.colText(1);
        targetTitle = tc.colText(2);
    }

    if (!db.beginImmediate()) {
        res.error = db.lastError();
        return res;
    }

    const int64_t now = MxCoreCrypto::nowMs();
    const std::string batchId = "mv-" + MxCoreCrypto::randomUuidV4();
    const std::string desc = description.empty() ? ("Verschoben nach " + targetTitle) : std::string(description);

    {
        auto insBatch = db.prepare(
            "INSERT INTO block_move_batches(batch_id, folder_name, operation_mode, description, created_at_ms) "
            "VALUES (?1, ?2, ?3, ?4, ?5);");
        insBatch.bindText(1, batchId);
        insBatch.bindText(2, targetFolderName);
        insBatch.bindText(3, operationMode.empty() ? "manual_move" : operationMode);
        insBatch.bindText(4, desc);
        insBatch.bindInt64(5, now);
        if (!insBatch.stepDone()) {
            db.rollback();
            res.error = db.lastError();
            return res;
        }
    }

    auto selBlk = db.prepare(
        "SELECT b.chat_id, b.komp_block_id, b.origin_chat_id, c.title, c.owner_user_id "
        "FROM message_blocks b JOIN chats c ON c.chat_id = b.chat_id "
        "WHERE b.block_id = ?1 AND b.deleted_at_ms IS NULL;");
    auto insItem = db.prepare(
        "INSERT OR REPLACE INTO block_move_items(batch_id, block_id, from_chat_id, to_chat_id, prev_komp_block_id) "
        "VALUES (?1, ?2, ?3, ?4, ?5);");
    auto updBlk = db.prepare(
        "UPDATE message_blocks "
        "SET chat_id = ?1, komp_block_id = NULL, origin_chat_id = ?2, updated_at_ms = ?3, row_rev = row_rev + 1 "
        "WHERE block_id = ?4;");
    auto staleKomp = db.prepare(
        "UPDATE komp_blocks SET needs_refresh = 1, updated_at_ms = ?1, row_rev = row_rev + 1 WHERE komp_block_id = ?2;");
    auto dropSwitch = db.prepare(
        "UPDATE status_reports SET deleted_at_ms = ?1, updated_at_ms = ?1, row_rev = row_rev + 1 "
        "WHERE block_id = ?2 AND report_kind = 'model_switch' AND deleted_at_ms IS NULL;");
    auto firstMsg = db.prepare(
        "SELECT COALESCE("
        "  (SELECT message_id FROM user_messages WHERE block_id = ?1 AND deleted_at_ms IS NULL LIMIT 1),"
        "  (SELECT message_id FROM ai_messages WHERE block_id = ?1 AND deleted_at_ms IS NULL ORDER BY seq_in_block ASC LIMIT 1)"
        ");");
    auto insMoved = db.prepare(
        "INSERT OR REPLACE INTO status_reports(report_id, block_id, ref_message_id, seq_in_block, report_kind, placement, content, meta_json, created_at_ms, updated_at_ms, deleted_at_ms, row_rev) "
        "VALUES (?1, ?2, ?3, -10, 'moved_in', 'before', ?4, ?5, ?6, ?6, NULL, 1);");
    auto touchChat = db.prepare(
        "UPDATE chats SET updated_at_ms = ?1, row_rev = row_rev + 1 WHERE chat_id = ?2;");

    for (const std::string& rawBid : blockIds) {
        const std::string bid = MxCoreCrypto::trim(rawBid);
        if (bid.empty()) continue;

        selBlk.reset();
        selBlk.bindText(1, bid);
        if (!selBlk.stepRow()) continue;

        const std::string fromChatId = selBlk.colText(0);
        if (fromChatId == targetChatId) continue;

        const bool hasPrevKomp = !selBlk.colIsNull(1) && !selBlk.colText(1).empty();
        const std::string prevKompId = hasPrevKomp ? selBlk.colText(1) : "";
        const std::string prevOrigin = (!selBlk.colIsNull(2) && !selBlk.colText(2).empty()) ? selBlk.colText(2) : fromChatId;
        const std::string fromTitle = selBlk.colText(3);
        const std::string fromOwnerId = selBlk.colText(4);

        insItem.reset();
        insItem.bindText(1, batchId);
        insItem.bindText(2, bid);
        insItem.bindText(3, fromChatId);
        insItem.bindText(4, targetChatId);
        if (hasPrevKomp) insItem.bindText(5, prevKompId);
        else insItem.bindNull(5);
        insItem.stepDone();

        dropSwitch.reset();
        dropSwitch.bindInt64(1, now);
        dropSwitch.bindText(2, bid);
        dropSwitch.stepDone();

        updBlk.reset();
        updBlk.bindText(1, targetChatId);
        updBlk.bindText(2, prevOrigin);
        updBlk.bindInt64(3, now);
        updBlk.bindText(4, bid);
        if (!updBlk.stepDone()) {
            db.rollback();
            res.error = db.lastError();
            return res;
        }

        if (hasPrevKomp) {
            staleKomp.reset();
            staleKomp.bindInt64(1, now);
            staleKomp.bindText(2, prevKompId);
            staleKomp.stepDone();
        }

        firstMsg.reset();
        firstMsg.bindText(1, bid);
        const std::string refMsgId = (firstMsg.stepRow() && !firstMsg.colIsNull(0)) ? firstMsg.colText(0) : "";

        insMoved.reset();
        insMoved.bindText(1, "moved-" + batchId + "-" + bid);
        insMoved.bindText(2, bid);
        if (refMsgId.empty()) insMoved.bindNull(3);
        else insMoved.bindText(3, refMsgId);
        insMoved.bindText(4, "📥 Eingefügt aus „" + fromTitle + "“");
        insMoved.bindText(5, "{\"batchId\":\"" + batchId + "\",\"fromChatId\":\"" + fromChatId + "\"}");
        insMoved.bindInt64(6, now);
        insMoved.stepDone();

        if (fromOwnerId != targetOwnerId) {
            auto qChild = [&](std::string_view sql) {
                auto st = db.prepare(sql);
                st.bindText(1, targetOwnerId);
                st.bindInt64(2, now);
                st.bindText(3, bid);
                st.stepDone();
            };
            qChild("INSERT INTO sync_outbox_v3(owner_user_id, dep_level, table_name, record_id, queued_at_ms) "
                   "SELECT ?1, 5, 'user_messages', message_id, ?2 FROM user_messages WHERE block_id = ?3 "
                   "ON CONFLICT(owner_user_id, table_name, record_id) DO UPDATE SET queued_at_ms=excluded.queued_at_ms;");
            qChild("INSERT INTO sync_outbox_v3(owner_user_id, dep_level, table_name, record_id, queued_at_ms) "
                   "SELECT ?1, 5, 'ai_messages', message_id, ?2 FROM ai_messages WHERE block_id = ?3 "
                   "ON CONFLICT(owner_user_id, table_name, record_id) DO UPDATE SET queued_at_ms=excluded.queued_at_ms;");
            qChild("INSERT INTO sync_outbox_v3(owner_user_id, dep_level, table_name, record_id, queued_at_ms) "
                   "SELECT ?1, 5, 'status_reports', report_id, ?2 FROM status_reports WHERE block_id = ?3 "
                   "ON CONFLICT(owner_user_id, table_name, record_id) DO UPDATE SET queued_at_ms=excluded.queued_at_ms;");
        }

        touchChat.reset();
        touchChat.bindInt64(1, now);
        touchChat.bindText(2, fromChatId);
        touchChat.stepDone();

        ++res.movedCount;
    }

    touchChat.reset();
    touchChat.bindInt64(1, now);
    touchChat.bindText(2, targetChatId);
    touchChat.stepDone();

    if (!db.commit()) {
        db.rollback();
        res.error = db.lastError();
        return res;
    }

    res.ok = true;
    res.batchId = batchId;
    return res;
}

bool MxCoreBlockMover::undoMoveBatch(MxSqlDb& db, std::string_view batchId) {
    if (!db.isOpen() || batchId.empty()) return false;
    if (!db.beginImmediate()) return false;

    const int64_t now = MxCoreCrypto::nowMs();
    auto q = db.prepare(
        "SELECT block_id, from_chat_id, to_chat_id, prev_komp_block_id "
        "FROM block_move_items WHERE batch_id = ?1;");
    q.bindText(1, batchId);

    auto updBlk = db.prepare(
        "UPDATE message_blocks SET chat_id = ?1, komp_block_id = ?2, updated_at_ms = ?3, row_rev = row_rev + 1 WHERE block_id = ?4;");
    auto hideMoved = db.prepare(
        "UPDATE status_reports SET deleted_at_ms = ?1, updated_at_ms = ?1, row_rev = row_rev + 1 WHERE report_id = ?2;");
    auto touchChat = db.prepare(
        "UPDATE chats SET updated_at_ms = ?1, row_rev = row_rev + 1 WHERE chat_id = ?2;");

    int restored = 0;
    while (q.stepRow()) {
        const std::string bid = q.colText(0);
        const std::string fromChat = q.colText(1);
        const std::string toChat = q.colText(2);
        const bool hasKomp = !q.colIsNull(3) && !q.colText(3).empty();
        const std::string prevKomp = hasKomp ? q.colText(3) : "";

        updBlk.reset();
        updBlk.bindText(1, fromChat);
        if (hasKomp) updBlk.bindText(2, prevKomp);
        else updBlk.bindNull(2);
        updBlk.bindInt64(3, now);
        updBlk.bindText(4, bid);
        updBlk.stepDone();

        hideMoved.reset();
        hideMoved.bindInt64(1, now);
        hideMoved.bindText(2, "moved-" + std::string(batchId) + "-" + bid);
        hideMoved.stepDone();

        touchChat.reset();
        touchChat.bindInt64(1, now);
        touchChat.bindText(2, fromChat);
        touchChat.stepDone();

        touchChat.reset();
        touchChat.bindInt64(1, now);
        touchChat.bindText(2, toChat);
        touchChat.stepDone();

        ++restored;
    }

    auto markUndone = db.prepare("UPDATE block_move_batches SET undone_at_ms = ?1 WHERE batch_id = ?2;");
    markUndone.bindInt64(1, now);
    markUndone.bindText(2, batchId);
    markUndone.stepDone();

    if (!db.commit()) {
        db.rollback();
        return false;
    }
    return restored > 0;
}

BlockMoveResult MxCoreBlockMover::splitBlocksIntoNewChat(MxSqlDb& db,
                                                         std::string_view sourceChatId,
                                                         const std::vector<std::string>& blockIds,
                                                         std::string_view newChatTitle) {
    BlockMoveResult res;
    if (!db.isOpen() || sourceChatId.empty() || blockIds.empty()) {
        res.error = "Ungueltige Parameter fuer Chat-Abspaltung.";
        return res;
    }

    std::string ownerUserId = "walter", folderId, folderName, modelId;
    {
        auto sc = db.prepare("SELECT owner_user_id, COALESCE(folder_id,''), folder_name, model_id FROM chats WHERE chat_id = ?1;");
        sc.bindText(1, sourceChatId);
        if (sc.stepRow()) {
            ownerUserId = sc.colText(0);
            folderId = sc.colText(1);
            folderName = sc.colText(2);
            modelId = sc.colText(3);
        }
    }

    const int64_t now = MxCoreCrypto::nowMs();
    const std::string newChatId = "chat-" + MxCoreCrypto::randomUuidV4();
    const std::string title = MxCoreCrypto::trim(newChatTitle).empty() ? "Abgespaltener Chat" : MxCoreCrypto::trim(newChatTitle);

    auto ins = db.prepare(
        "INSERT INTO chats(chat_id, owner_user_id, folder_id, folder_name, title, model_id, created_at_ms, updated_at_ms, row_rev) "
        "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7, 1);");
    ins.bindText(1, newChatId);
    ins.bindText(2, ownerUserId);
    if (folderId.empty()) ins.bindNull(3);
    else ins.bindText(3, folderId);
    ins.bindText(4, folderName);
    ins.bindText(5, title);
    ins.bindText(6, modelId);
    ins.bindInt64(7, now);
    if (!ins.stepDone()) {
        res.error = db.lastError();
        return res;
    }

    return moveBlocksToChat(db, blockIds, newChatId, "split_move", "Abgespalten nach " + title);
}

} // namespace mx::core

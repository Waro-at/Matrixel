#pragma once

#include "MxSqlite3Api.hpp"
#include <cstdint>
#include <string>
#include <string_view>
#include <vector>

namespace mx::core {

struct PushBatchResult {
    bool ok = false;
    std::string userId;
    int64_t maxOutboxSeq = 0;
    int64_t recordCount = 0;
    std::string payloadJson;
    std::string error;
};

struct PullApplyResult {
    bool ok = false;
    int64_t appliedCount = 0;
    int64_t skippedStaleCount = 0;
    int64_t decryptErrorCount = 0;
    bool windowCompleted = false;
    int64_t newLastPulledSeq = 0;
    std::string error;
};

struct PullWindowState {
    int64_t sinceSeq = 0;
    int64_t targetSeq = 0;
    int64_t offsetPos = 0;
};

class MxCoreSyncEngine {
public:
    // 1. Lokale Aenderungen eines Benutzers als E2EE-Paket schnueren & nach Erfolg quittieren
    static PushBatchResult buildPushBatch(MxSqlDb& db,
                                          std::string_view userId,
                                          std::string_view passphrase,
                                          int64_t limit = 250);

    static bool ackPushBatch(MxSqlDb& db, std::string_view userId, int64_t maxOutboxSeq);
    static int64_t pendingOutboxCount(MxSqlDb& db, std::string_view userId = {});

    // 2. Konsistenten Stufen-Pull (0..5) atomar & 0-Echo in SQLite einspielen
    static PullWindowState currentPullWindow(MxSqlDb& db, std::string_view userId);

    static PullApplyResult applyPullSnapshotPage(MxSqlDb& db,
                                                 std::string_view userId,
                                                 std::string_view pageResponseJson,
                                                 const std::vector<std::string>& passphraseCandidates);

    // 3. Direkte WhatsApp-Objektfreigabe an einen Kontakt (ohne Raeume!)
    static bool grantEntityAccess(MxSqlDb& db,
                                  std::string_view ownerUserId,
                                  std::string_view peerUserId,
                                  std::string_view entityKind,
                                  std::string_view entityId,
                                  std::string_view permissionRole = "editor",
                                  std::string_view wrappedItemKey = {});

    // 4. Alle vorhandenen Zeilen eines Benutzers einmalig in sync_outbox_v3 einreihen
    static int64_t enqueueFullUserSnapshot(MxSqlDb& db, std::string_view userId);
};

} // namespace mx::core

#pragma once

#include "MxSqlite3Api.hpp"
#include <mutex>
#include <string>
#include <string_view>
#include <vector>

namespace mx::core {

class MxCoreHubStore {
public:
    MxCoreHubStore() = default;
    explicit MxCoreHubStore(const std::string& dbPath);

    bool open(const std::string& dbPath);
    bool isOpen() const noexcept { return m_db.isOpen(); }

    // 1. Zero-Knowledge Benutzer-Sync Push & konsistenter Stufen-Pull (dep_level 0..5)
    std::string pushPacketJson(std::string_view requestBodyJson);
    std::string pullSnapshotPageJson(std::string_view userId,
                                     int64_t sinceSeq,
                                     int64_t targetSeq,
                                     int64_t offset,
                                     int64_t limit);
    std::string getHubStatusJson();

    // 2. Benutzer-Tresorsiegel (Passwort-Tippfehler-Schutz pro user_id)
    std::string upsertSealJson(std::string_view requestBodyJson);
    std::string getSealsJson(const std::vector<std::string>& userIds);

    // 3. Matrixel Benutzerverzeichnis & 1-Klick WhatsApp-Einladungen (pending | accepted | declined)
    std::string upsertHubUserJson(std::string_view userJson);
    std::string listHubUsersJson();
    std::string createInviteJson(std::string_view inviteJson);
    std::string listInvitesForUserJson(std::string_view targetUserId);
    std::string respondInviteJson(std::string_view responseJson);

private:
    bool applyHubSchema();
    int64_t nextUserSeqUnlocked(std::string_view userId);
    int64_t currentUserSeqUnlocked(std::string_view userId);

    std::mutex m_mtx;
    MxSqlDb m_db;
    std::string m_dbPath;
};

} // namespace mx::core

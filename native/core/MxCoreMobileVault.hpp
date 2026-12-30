#pragma once

#include "MxSqlite3Api.hpp"
#include <cstdint>
#include <mutex>
#include <string>
#include <string_view>

namespace mx::core {

/**
 * MxCoreMobileVault — Qt-freier C++20 SQLite-v4 Client-Tresor fuer Mobile (Android NDK / JNI) & Headless-Tests.
 * Kapselt alle Katalog-, Einzel-Chat-, Volltextsuch-, To-Do-Board- und Sync-v3-Operationen
 * threadsicher auf einer lokalen matrixel-chats.sqlite (20 Tabellen, 0 JSON-Vault-Fallback).
 */
class MxCoreMobileVault {
public:
    MxCoreMobileVault() = default;
    ~MxCoreMobileVault() = default;

    MxCoreMobileVault(const MxCoreMobileVault&) = delete;
    MxCoreMobileVault& operator=(const MxCoreMobileVault&) = delete;

    bool open(const std::string& dbPath,
              const std::string& activeUserId,
              const std::string& displayName,
              std::string* errorOut = nullptr);

    bool isOpen() const;
    std::string dbPath() const;

    std::string ensureUserContextJson(const std::string& userId,
                                      const std::string& displayName,
                                      const std::string& keyPairFilePath = {});

    // Read-API (MxCoreMobileVaultRead.cpp)
    std::string getStatusJson(const std::string& userId, const std::string& passphrase = {});
    std::string readCatalogJson(const std::string& userId);
    std::string readSingleChatJson(const std::string& chatId, int64_t tailBlocks = 120);
    std::string searchChatsJson(const std::string& query);
    std::string readBoardJson(const std::string& userId);

    // Write- & Sync-API (MxCoreMobileVaultWrite.cpp)
    std::string upsertConversationsJson(const std::string& payloadJson, const std::string& defaultUserId);
    std::string upsertBoardJson(const std::string& boardJson, const std::string& ownerUserId);

    std::string buildPushBatchJson(const std::string& userId, const std::string& passphrase, int64_t limit = 300);
    std::string ackPushBatchJson(const std::string& userId, int64_t maxOutboxSeq);
    std::string currentPullWindowJson(const std::string& userId);
    std::string applyPullPageJson(const std::string& userId,
                                  const std::string& pageResponseJson,
                                  const std::string& keysJsonArray);

private:
    bool ensureUserUnlocked(const std::string& userId,
                            const std::string& displayName,
                            const std::string& pubKeyB64 = {});

    mutable std::mutex m_mutex;
    MxSqlDb m_db;
    std::string m_dbPath;
    std::string m_activeUserId = "walter";
};

} // namespace mx::core

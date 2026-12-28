#pragma once

#include "MxSqlite3Api.hpp"
#include <cstdint>
#include <string>

namespace mx::core {

struct MigrationV3Config {
    std::string osUsersJsonPath;        // ~/.local/share/matrixel/system/os-users.json
    std::string nativeSettingsJsonPath; // ~/.local/share/matrixel/native-settings.json
    std::string x25519KeyFilePath;      // ~/.local/share/matrixel/user-identity-x25519.json (0600)
    std::string legacyBoardJsonPath;    // ~/Matrixel-Heimat/users/<id>/.os-state/notes-todo-board.json
    std::string activeUserIdHint;       // z.B. "user-admin"
};

struct MigrationV3Stats {
    bool ranMigration = false;
    int usersSeeded = 0;
    int foldersSeeded = 0;
    int categoriesMigrated = 0;
    int todosMigrated = 0;
    int notesMigrated = 0;
    int attachmentsMigrated = 0;
    int ghostFoldersCleaned = 0;
    int fakeChatsCleaned = 0;
    int64_t outboxRowsSeeded = 0;
};

class MxCoreMigrationV3 {
public:
    static bool migrateIfNeeded(MxSqlDb& db,
                                const MigrationV3Config& cfg,
                                MigrationV3Stats* statsOut = nullptr,
                                std::string* errorOut = nullptr);
};

} // namespace mx::core

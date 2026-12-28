#pragma once

#include "MxSqlite3Api.hpp"
#include <string>
#include <string_view>
#include <vector>

namespace mx::core {

struct SyncTableSpec {
    const char* tableName;
    const char* pkColumn;
    int depLevel; // 0..5 (Eltern immer kleiner als Kinder!)
    std::vector<const char*> localOnlyColumns;
};

class MxCoreSchemaV3 {
public:
    static constexpr int kSchemaVersion = 4; // v4: 100% Raum-frei (Users + WhatsApp-Invites + SharedGrants)

    static bool applyClientSchema(MxSqlDb& db);
    static bool setApplyingRemoteFlag(MxSqlDb& db, bool applying);

    static const std::vector<SyncTableSpec>& syncTableSpecs();
    static const SyncTableSpec* findSpec(std::string_view tableName);

    static void ensureColumn(MxSqlDb& db, std::string_view table, std::string_view col, std::string_view ddlSuffix);
    static std::string makeOutboxTriggerPair(std::string_view table,
                                             std::string_view pkCol,
                                             int depLevel,
                                             std::string_view ownerUserExpr,
                                             std::string_view extraUpdateGuard = {});
};

} // namespace mx::core

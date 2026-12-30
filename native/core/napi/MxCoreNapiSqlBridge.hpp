#pragma once

#include <node_api.h>
#include "../MxSqlite3Api.hpp"

#include <mutex>
#include <string>

namespace mx::core::napi {

class MxClientDbRegistry {
public:
    static MxSqlDb* getOrOpen(const std::string& dbPath);
    static void closePath(const std::string& dbPath);
    static std::mutex& mutex();
};

void registerSqlBridgeExports(napi_env env, napi_value exports);

} // namespace mx::core::napi

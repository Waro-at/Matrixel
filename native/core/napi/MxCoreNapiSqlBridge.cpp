#include "MxCoreNapiSqlBridge.hpp"

#include <cmath>
#include <memory>
#include <unordered_map>
#include <vector>

namespace mx::core::napi {

namespace {

std::mutex g_clientDbMtx;
std::unordered_map<std::string, std::unique_ptr<MxSqlDb>> g_clientDbs;

std::vector<napi_value> readArgs(napi_env env, napi_callback_info info, size_t maxCount) {
    size_t argc = maxCount;
    std::vector<napi_value> argv(maxCount);
    napi_get_cb_info(env, info, &argc, argv.data(), nullptr, nullptr);
    argv.resize(argc);
    return argv;
}

std::string readUtf8(napi_env env, napi_value v) {
    size_t len = 0;
    if (napi_get_value_string_utf8(env, v, nullptr, 0, &len) != napi_ok) return {};
    std::string out(len, '\0');
    napi_get_value_string_utf8(env, v, out.data(), len + 1, &len);
    return out;
}

void throwSqlErr(napi_env env, const std::string& msg) {
    napi_throw_error(env, "ERR_MX_SQLITE", msg.empty() ? "SQLite execution failed" : msg.c_str());
}

bool bindJsParams(napi_env env, MxSqlStmt& stmt, napi_value paramsArr) {
    if (!paramsArr) return true;
    bool isArr = false;
    if (napi_is_array(env, paramsArr, &isArr) != napi_ok || !isArr) return true;

    uint32_t len = 0;
    napi_get_array_length(env, paramsArr, &len);
    for (uint32_t i = 0; i < len; ++i) {
        napi_value el = nullptr;
        napi_get_element(env, paramsArr, i, &el);
        napi_valuetype vt = napi_undefined;
        napi_typeof(env, el, &vt);
        const int idx = static_cast<int>(i + 1);

        if (vt == napi_null || vt == napi_undefined) {
            if (!stmt.bindNull(idx)) return false;
        } else if (vt == napi_boolean) {
            bool b = false;
            napi_get_value_bool(env, el, &b);
            if (!stmt.bindInt(idx, b ? 1 : 0)) return false;
        } else if (vt == napi_bigint) {
            int64_t bi = 0;
            bool lossless = true;
            napi_get_value_bigint_int64(env, el, &bi, &lossless);
            if (!stmt.bindInt64(idx, bi)) return false;
        } else if (vt == napi_number) {
            double d = 0.0;
            napi_get_value_double(env, el, &d);
            if (std::isfinite(d) && std::floor(d) == d &&
                d >= -9007199254740991.0 && d <= 9007199254740991.0) {
                if (!stmt.bindInt64(idx, static_cast<int64_t>(d))) return false;
            } else {
                if (!stmt.bindDouble(idx, d)) return false;
            }
        } else if (vt == napi_string) {
            const std::string s = readUtf8(env, el);
            if (!stmt.bindText(idx, s)) return false;
        } else {
            napi_value coerced = nullptr;
            if (napi_coerce_to_string(env, el, &coerced) == napi_ok && coerced) {
                if (!stmt.bindText(idx, readUtf8(env, coerced))) return false;
            } else {
                if (!stmt.bindNull(idx)) return false;
            }
        }
    }
    return true;
}

napi_value buildRowObject(napi_env env, MxSqlStmt& stmt) {
    napi_value row = nullptr;
    napi_create_object(env, &row);
    const int cols = stmt.colCount();
    for (int c = 0; c < cols; ++c) {
        const std::string name = stmt.colName(c);
        napi_value val = nullptr;
        if (stmt.colIsNull(c)) {
            napi_get_null(env, &val);
        } else {
            switch (stmt.colType(c)) {
                case SqlColType::Integer: {
                    const int64_t iv = stmt.colInt64(c);
                    if (iv >= -9007199254740991LL && iv <= 9007199254740991LL) {
                        napi_create_double(env, static_cast<double>(iv), &val);
                    } else {
                        napi_create_bigint_int64(env, iv, &val);
                    }
                    break;
                }
                case SqlColType::Float:
                    napi_create_double(env, stmt.colDouble(c), &val);
                    break;
                default: {
                    const std::string sv = stmt.colText(c);
                    napi_create_string_utf8(env, sv.c_str(), sv.size(), &val);
                    break;
                }
            }
        }
        napi_set_named_property(env, row, name.c_str(), val);
    }
    return row;
}

napi_value fnSqlExec(napi_env env, napi_callback_info info) {
    auto argv = readArgs(env, info, 2);
    if (argv.size() < 2) {
        throwSqlErr(env, "sqlExec expects (dbPath, sql)");
        return nullptr;
    }
    std::lock_guard<std::mutex> lk(MxClientDbRegistry::mutex());
    MxSqlDb* db = MxClientDbRegistry::getOrOpen(readUtf8(env, argv[0]));
    if (!db) {
        throwSqlErr(env, "Failed to open SQLite DB");
        return nullptr;
    }
    if (!db->exec(readUtf8(env, argv[1]))) {
        throwSqlErr(env, db->lastError());
        return nullptr;
    }
    napi_value undef = nullptr;
    napi_get_undefined(env, &undef);
    return undef;
}

napi_value fnSqlRun(napi_env env, napi_callback_info info) {
    auto argv = readArgs(env, info, 3);
    if (argv.size() < 2) {
        throwSqlErr(env, "sqlRun expects (dbPath, sql, params?)");
        return nullptr;
    }
    std::lock_guard<std::mutex> lk(MxClientDbRegistry::mutex());
    MxSqlDb* db = MxClientDbRegistry::getOrOpen(readUtf8(env, argv[0]));
    if (!db) {
        throwSqlErr(env, "Failed to open SQLite DB");
        return nullptr;
    }
    auto stmt = db->prepare(readUtf8(env, argv[1]));
    if (!stmt.valid()) {
        throwSqlErr(env, db->lastError());
        return nullptr;
    }
    if (argv.size() >= 3 && !bindJsParams(env, stmt, argv[2])) {
        throwSqlErr(env, db->lastError());
        return nullptr;
    }
    if (!stmt.stepDone()) {
        throwSqlErr(env, db->lastError());
        return nullptr;
    }
    napi_value out = nullptr;
    napi_create_object(env, &out);
    napi_value ch = nullptr, rid = nullptr;
    napi_create_int32(env, db->changes(), &ch);
    napi_create_double(env, static_cast<double>(db->lastInsertRowId()), &rid);
    napi_set_named_property(env, out, "changes", ch);
    napi_set_named_property(env, out, "lastInsertRowid", rid);
    return out;
}

napi_value fnSqlGet(napi_env env, napi_callback_info info) {
    auto argv = readArgs(env, info, 3);
    if (argv.size() < 2) {
        throwSqlErr(env, "sqlGet expects (dbPath, sql, params?)");
        return nullptr;
    }
    std::lock_guard<std::mutex> lk(MxClientDbRegistry::mutex());
    MxSqlDb* db = MxClientDbRegistry::getOrOpen(readUtf8(env, argv[0]));
    if (!db) {
        throwSqlErr(env, "Failed to open SQLite DB");
        return nullptr;
    }
    auto stmt = db->prepare(readUtf8(env, argv[1]));
    if (!stmt.valid()) {
        throwSqlErr(env, db->lastError());
        return nullptr;
    }
    if (argv.size() >= 3 && !bindJsParams(env, stmt, argv[2])) {
        throwSqlErr(env, db->lastError());
        return nullptr;
    }
    if (stmt.stepRow()) {
        return buildRowObject(env, stmt);
    }
    if (!db->lastError().empty()) {
        throwSqlErr(env, db->lastError());
        return nullptr;
    }
    napi_value undef = nullptr;
    napi_get_undefined(env, &undef);
    return undef;
}

napi_value fnSqlAll(napi_env env, napi_callback_info info) {
    auto argv = readArgs(env, info, 3);
    if (argv.size() < 2) {
        throwSqlErr(env, "sqlAll expects (dbPath, sql, params?)");
        return nullptr;
    }
    std::lock_guard<std::mutex> lk(MxClientDbRegistry::mutex());
    MxSqlDb* db = MxClientDbRegistry::getOrOpen(readUtf8(env, argv[0]));
    if (!db) {
        throwSqlErr(env, "Failed to open SQLite DB");
        return nullptr;
    }
    auto stmt = db->prepare(readUtf8(env, argv[1]));
    if (!stmt.valid()) {
        throwSqlErr(env, db->lastError());
        return nullptr;
    }
    if (argv.size() >= 3 && !bindJsParams(env, stmt, argv[2])) {
        throwSqlErr(env, db->lastError());
        return nullptr;
    }
    napi_value arr = nullptr;
    napi_create_array(env, &arr);
    uint32_t idx = 0;
    while (stmt.stepRow()) {
        napi_set_element(env, arr, idx++, buildRowObject(env, stmt));
    }
    return arr;
}

napi_value fnSqlClose(napi_env env, napi_callback_info info) {
    auto argv = readArgs(env, info, 1);
    if (!argv.empty()) {
        std::lock_guard<std::mutex> lk(MxClientDbRegistry::mutex());
        MxClientDbRegistry::closePath(readUtf8(env, argv[0]));
    }
    napi_value undef = nullptr;
    napi_get_undefined(env, &undef);
    return undef;
}

void setExport(napi_env env, napi_value exports, const char* name, napi_callback cb) {
    napi_value fn = nullptr;
    napi_create_function(env, name, NAPI_AUTO_LENGTH, cb, nullptr, &fn);
    napi_set_named_property(env, exports, name, fn);
}

} // namespace

MxSqlDb* MxClientDbRegistry::getOrOpen(const std::string& dbPath) {
    if (dbPath.empty()) return nullptr;
    auto it = g_clientDbs.find(dbPath);
    if (it != g_clientDbs.end() && it->second && it->second->isOpen()) {
        return it->second.get();
    }
    auto db = std::make_unique<MxSqlDb>();
    if (!db->open(dbPath)) return nullptr;
    auto* ptr = db.get();
    g_clientDbs[dbPath] = std::move(db);
    return ptr;
}

void MxClientDbRegistry::closePath(const std::string& dbPath) {
    auto it = g_clientDbs.find(dbPath);
    if (it != g_clientDbs.end()) {
        if (it->second) it->second->close();
        g_clientDbs.erase(it);
    }
}

std::mutex& MxClientDbRegistry::mutex() {
    return g_clientDbMtx;
}

void registerSqlBridgeExports(napi_env env, napi_value exports) {
    setExport(env, exports, "sqlExec", fnSqlExec);
    setExport(env, exports, "sqlRun", fnSqlRun);
    setExport(env, exports, "sqlGet", fnSqlGet);
    setExport(env, exports, "sqlAll", fnSqlAll);
    setExport(env, exports, "sqlClose", fnSqlClose);
}

} // namespace mx::core::napi

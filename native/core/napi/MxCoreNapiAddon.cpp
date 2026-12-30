#include <node_api.h>
#include "MxCoreNapiSqlBridge.hpp"

#include "../MxCoreBlockMover.hpp"
#include "../MxCoreCrypto.hpp"
#include "../MxCoreHubStore.hpp"
#include "../MxCoreJson.hpp"
#include "../MxCoreMigrationV3.hpp"
#include "../MxCoreSchemaV3.hpp"
#include "../MxCoreSyncEngine.hpp"
#include "../MxCoreSyncLock.hpp"

#include <cstdlib>
#include <filesystem>
#include <mutex>
#include <sstream>
#include <string>
#include <unordered_map>
#include <vector>

namespace {

using namespace mx::core;

std::mutex g_hubMtx;
std::unordered_map<std::string, std::unique_ptr<MxCoreHubStore>> g_hubs;

MxCoreHubStore* getHub(const std::string& dbPath) {
    std::lock_guard<std::mutex> lk(g_hubMtx);
    auto it = g_hubs.find(dbPath);
    if (it != g_hubs.end()) return it->second.get();
    auto store = std::make_unique<MxCoreHubStore>(dbPath);
    if (!store->isOpen()) return nullptr;
    auto* ptr = store.get();
    g_hubs.emplace(dbPath, std::move(store));
    return ptr;
}

std::vector<napi_value> getArgs(napi_env env, napi_callback_info info, size_t maxCount) {
    size_t argc = maxCount;
    std::vector<napi_value> argv(maxCount);
    napi_get_cb_info(env, info, &argc, argv.data(), nullptr, nullptr);
    argv.resize(argc);
    return argv;
}

std::string argString(napi_env env, napi_value v) {
    size_t len = 0;
    if (napi_get_value_string_utf8(env, v, nullptr, 0, &len) != napi_ok) return {};
    std::string out(len, '\0');
    napi_get_value_string_utf8(env, v, out.data(), len + 1, &len);
    return out;
}

int64_t argInt64(napi_env env, napi_value v, int64_t defVal = 0) {
    int64_t out = defVal;
    if (napi_get_value_int64(env, v, &out) == napi_ok) return out;
    double d = 0.0;
    if (napi_get_value_double(env, v, &d) == napi_ok) return static_cast<int64_t>(d);
    return defVal;
}

napi_value makeString(napi_env env, const std::string& s) {
    napi_value out = nullptr;
    napi_create_string_utf8(env, s.c_str(), s.size(), &out);
    return out;
}

std::string errJson(const std::string& msg) {
    MxJsonValue o = MxJsonValue::makeObject();
    o.set("ok", false);
    o.set("error", msg);
    return o.dump();
}

std::vector<std::string> splitCsv(const std::string& csv) {
    std::vector<std::string> out;
    std::stringstream ss(csv);
    std::string item;
    while (std::getline(ss, item, ',')) {
        const std::string t = MxCoreCrypto::trim(item);
        if (!t.empty()) out.push_back(t);
    }
    return out;
}

napi_value fnHubStatus(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 1);
    if (argv.empty()) return makeString(env, errJson("missing_hub_path"));
    auto* hub = getHub(argString(env, argv[0]));
    if (!hub) return makeString(env, errJson("hub_open_failed"));
    return makeString(env, hub->getHubStatusJson());
}

napi_value fnHubPush(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 2);
    if (argv.size() < 2) return makeString(env, errJson("missing_args"));
    auto* hub = getHub(argString(env, argv[0]));
    if (!hub) return makeString(env, errJson("hub_open_failed"));
    return makeString(env, hub->pushPacketJson(argString(env, argv[1])));
}

napi_value fnHubPull(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 6);
    if (argv.size() < 6) return makeString(env, errJson("missing_args"));
    auto* hub = getHub(argString(env, argv[0]));
    if (!hub) return makeString(env, errJson("hub_open_failed"));
    return makeString(env, hub->pullSnapshotPageJson(
        argString(env, argv[1]),
        argInt64(env, argv[2], 0),
        argInt64(env, argv[3], 0),
        argInt64(env, argv[4], 0),
        argInt64(env, argv[5], 500)));
}

napi_value fnHubGetSeals(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 2);
    if (argv.size() < 2) return makeString(env, errJson("missing_args"));
    auto* hub = getHub(argString(env, argv[0]));
    if (!hub) return makeString(env, errJson("hub_open_failed"));
    return makeString(env, hub->getSealsJson(splitCsv(argString(env, argv[1]))));
}

napi_value fnHubUpsertSeal(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 2);
    if (argv.size() < 2) return makeString(env, errJson("missing_args"));
    auto* hub = getHub(argString(env, argv[0]));
    if (!hub) return makeString(env, errJson("hub_open_failed"));
    return makeString(env, hub->upsertSealJson(argString(env, argv[1])));
}

napi_value fnHubUpsertUser(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 2);
    if (argv.size() < 2) return makeString(env, errJson("missing_args"));
    auto* hub = getHub(argString(env, argv[0]));
    if (!hub) return makeString(env, errJson("hub_open_failed"));
    return makeString(env, hub->upsertHubUserJson(argString(env, argv[1])));
}

napi_value fnHubListUsers(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 1);
    if (argv.empty()) return makeString(env, errJson("missing_args"));
    auto* hub = getHub(argString(env, argv[0]));
    if (!hub) return makeString(env, errJson("hub_open_failed"));
    return makeString(env, hub->listHubUsersJson());
}

napi_value fnHubCreateInvite(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 2);
    if (argv.size() < 2) return makeString(env, errJson("missing_args"));
    auto* hub = getHub(argString(env, argv[0]));
    if (!hub) return makeString(env, errJson("hub_open_failed"));
    return makeString(env, hub->createInviteJson(argString(env, argv[1])));
}

napi_value fnHubListInvites(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 2);
    if (argv.size() < 2) return makeString(env, errJson("missing_args"));
    auto* hub = getHub(argString(env, argv[0]));
    if (!hub) return makeString(env, errJson("hub_open_failed"));
    return makeString(env, hub->listInvitesForUserJson(argString(env, argv[1])));
}

napi_value fnHubRespondInvite(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 3);
    if (argv.size() < 2) return makeString(env, errJson("missing_args"));
    auto* hub = getHub(argString(env, argv[0]));
    if (!hub) return makeString(env, errJson("hub_open_failed"));
    std::string payload = argString(env, argv[1]);
    if (argv.size() >= 3 && payload.find('{') == std::string::npos) {
        MxJsonValue o = MxJsonValue::makeObject();
        o.set("inviteId", payload);
        o.set("inviteState", argString(env, argv[2]));
        payload = o.dump();
    }
    return makeString(env, hub->respondInviteJson(payload));
}

napi_value fnClientMigrate(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 4);
    if (argv.empty()) return makeString(env, errJson("missing_db_path"));
    std::lock_guard<std::mutex> clientDbLk(mx::core::napi::MxClientDbRegistry::mutex());
    MxSqlDb* dbPtr = mx::core::napi::MxClientDbRegistry::getOrOpen(argString(env, argv[0]));
    if (!dbPtr) return makeString(env, errJson("client_db_open_failed"));
    MxSqlDb& db = *dbPtr;

    const char* homeEnv = std::getenv("HOME");
    const std::filesystem::path home = (homeEnv && *homeEnv) ? homeEnv : "/home/matrixel";
    std::filesystem::path sysDir = (argv.size() >= 2 && !argString(env, argv[1]).empty())
        ? std::filesystem::path(argString(env, argv[1]))
        : (home / ".local" / "share" / "matrixel" / "system");

    MigrationV3Config cfg;
    cfg.osUsersJsonPath = (sysDir / "os-users.json").string();
    cfg.nativeSettingsJsonPath = (sysDir.parent_path() / "native-settings.json").string();
    cfg.x25519KeyFilePath = (sysDir.parent_path() / "user-identity-x25519.json").string();
    if (argv.size() >= 3) cfg.legacyBoardJsonPath = argString(env, argv[2]);
    cfg.activeUserIdHint = (argv.size() >= 4 && !argString(env, argv[3]).empty()) ? argString(env, argv[3]) : "walter";

    MigrationV3Stats stats;
    std::string err;
    const bool ok = MxCoreMigrationV3::migrateIfNeeded(db, cfg, &stats, &err);
    MxJsonValue res = MxJsonValue::makeObject();
    res.set("ok", ok);
    res.set("ranMigration", stats.ranMigration);
    if (!err.empty()) res.set("error", err);
    return makeString(env, res.dump());
}

napi_value fnClientStatus(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 2);
    if (argv.empty()) return makeString(env, errJson("missing_db_path"));
    std::lock_guard<std::mutex> clientDbLk(mx::core::napi::MxClientDbRegistry::mutex());
    MxSqlDb* dbPtr = mx::core::napi::MxClientDbRegistry::getOrOpen(argString(env, argv[0]));
    if (!dbPtr) return makeString(env, errJson("client_db_open_failed"));
    MxSqlDb& db = *dbPtr;
    const std::string uid = (argv.size() >= 2) ? argString(env, argv[1]) : "";
    MxJsonValue res = MxJsonValue::makeObject();
    res.set("ok", true);
    res.set("pendingOutbox", MxCoreSyncEngine::pendingOutboxCount(db, uid));
    return makeString(env, res.dump());
}

napi_value fnClientEnqueueUser(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 2);
    if (argv.size() < 2) return makeString(env, errJson("missing_args"));
    std::lock_guard<std::mutex> clientDbLk(mx::core::napi::MxClientDbRegistry::mutex());
    MxSqlDb* dbPtr = mx::core::napi::MxClientDbRegistry::getOrOpen(argString(env, argv[0]));
    if (!dbPtr) return makeString(env, errJson("client_db_open_failed"));
    MxSqlDb& db = *dbPtr;
    const int64_t cnt = MxCoreSyncEngine::enqueueFullUserSnapshot(db, argString(env, argv[1]));
    MxJsonValue res = MxJsonValue::makeObject();
    res.set("ok", true);
    res.set("queued", cnt);
    return makeString(env, res.dump());
}

napi_value fnClientBuildPush(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 4);
    if (argv.size() < 3) return makeString(env, errJson("missing_args"));
    std::lock_guard<std::mutex> clientDbLk(mx::core::napi::MxClientDbRegistry::mutex());
    MxSqlDb* dbPtr = mx::core::napi::MxClientDbRegistry::getOrOpen(argString(env, argv[0]));
    if (!dbPtr) return makeString(env, errJson("client_db_open_failed"));
    MxSqlDb& db = *dbPtr;
    const std::string userId = argString(env, argv[1]);
    const std::string pass = argString(env, argv[2]);
    const int64_t lim = (argv.size() >= 4) ? argInt64(env, argv[3], 500) : 500;
    const auto b = MxCoreSyncEngine::buildPushBatch(db, userId, pass, lim);
    if (!b.ok) return makeString(env, errJson(b.error));
    return makeString(env, b.payloadJson);
}

napi_value fnClientAckPush(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 3);
    if (argv.size() < 3) return makeString(env, errJson("missing_args"));
    std::lock_guard<std::mutex> clientDbLk(mx::core::napi::MxClientDbRegistry::mutex());
    MxSqlDb* dbPtr = mx::core::napi::MxClientDbRegistry::getOrOpen(argString(env, argv[0]));
    if (!dbPtr) return makeString(env, errJson("client_db_open_failed"));
    MxSqlDb& db = *dbPtr;
    const std::string userId = argString(env, argv[1]);
    int64_t maxSeq = argInt64(env, argv[2], 0);
    if (maxSeq <= 0) {
        const MxJsonValue j = MxJsonValue::parse(argString(env, argv[2]));
        maxSeq = j.get("maxOutboxSeq").toInt64(0);
    }
    const bool ok = MxCoreSyncEngine::ackPushBatch(db, userId, maxSeq);
    MxJsonValue res = MxJsonValue::makeObject();
    res.set("ok", ok);
    return makeString(env, res.dump());
}

napi_value fnClientPullWindow(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 2);
    if (argv.size() < 2) return makeString(env, errJson("missing_args"));
    std::lock_guard<std::mutex> clientDbLk(mx::core::napi::MxClientDbRegistry::mutex());
    MxSqlDb* dbPtr = mx::core::napi::MxClientDbRegistry::getOrOpen(argString(env, argv[0]));
    if (!dbPtr) return makeString(env, errJson("client_db_open_failed"));
    MxSqlDb& db = *dbPtr;
    const auto w = MxCoreSyncEngine::currentPullWindow(db, argString(env, argv[1]));
    MxJsonValue res = MxJsonValue::makeObject();
    res.set("ok", true);
    res.set("sinceSeq", w.sinceSeq);
    res.set("targetSeq", w.targetSeq);
    res.set("offsetPos", w.offsetPos);
    return makeString(env, res.dump());
}

napi_value fnClientApplyPull(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 4);
    if (argv.size() < 4) return makeString(env, errJson("missing_args"));
    std::lock_guard<std::mutex> clientDbLk(mx::core::napi::MxClientDbRegistry::mutex());
    MxSqlDb* dbPtr = mx::core::napi::MxClientDbRegistry::getOrOpen(argString(env, argv[0]));
    if (!dbPtr) return makeString(env, errJson("client_db_open_failed"));
    MxSqlDb& db = *dbPtr;
    const std::string userId = argString(env, argv[1]);
    std::string a2 = argString(env, argv[2]);
    std::string a3 = argString(env, argv[3]);

    std::string pageJson;
    std::string keyArg;
    const std::string t2 = MxCoreCrypto::trim(a2);
    if (!t2.empty() && t2.front() == '{') {
        pageJson = std::move(a2);
        keyArg = std::move(a3);
    } else {
        keyArg = std::move(a2);
        pageJson = std::move(a3);
    }

    std::vector<std::string> keys;
    const MxJsonValue parsed = MxJsonValue::parse(keyArg);
    if (parsed.isArray()) {
        for (const auto& k : parsed.asArray()) {
            if (!k.toString().empty()) keys.push_back(k.toString());
        }
    } else if (!keyArg.empty()) {
        keys.push_back(keyArg);
    }
    const auto st = MxCoreSyncEngine::applyPullSnapshotPage(db, userId, pageJson, keys);
    MxJsonValue res = MxJsonValue::makeObject();
    res.set("ok", st.ok);
    res.set("applied", st.appliedCount);
    res.set("appliedCount", st.appliedCount);
    res.set("skippedStaleCount", st.skippedStaleCount);
    res.set("decryptErrorCount", st.decryptErrorCount);
    res.set("windowCompleted", st.windowCompleted);
    res.set("newLastPulledSeq", st.newLastPulledSeq);
    if (!st.error.empty()) res.set("error", st.error);
    return makeString(env, res.dump());
}

napi_value fnClientGrantEntity(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 6);
    if (argv.size() < 5) return makeString(env, errJson("missing_args"));
    std::lock_guard<std::mutex> clientDbLk(mx::core::napi::MxClientDbRegistry::mutex());
    MxSqlDb* dbPtr = mx::core::napi::MxClientDbRegistry::getOrOpen(argString(env, argv[0]));
    if (!dbPtr) return makeString(env, errJson("client_db_open_failed"));
    MxSqlDb& db = *dbPtr;
    const bool ok = MxCoreSyncEngine::grantEntityAccess(
        db,
        argString(env, argv[1]),
        argString(env, argv[2]),
        argString(env, argv[3]),
        argString(env, argv[4]),
        argv.size() >= 6 ? argString(env, argv[5]) : "editor");
    MxJsonValue res = MxJsonValue::makeObject();
    res.set("ok", ok);
    return makeString(env, res.dump());
}

napi_value fnClientMoveBlocks(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 4);
    if (argv.size() < 2) return makeString(env, errJson("missing_args"));
    std::lock_guard<std::mutex> clientDbLk(mx::core::napi::MxClientDbRegistry::mutex());
    MxSqlDb* dbPtr = mx::core::napi::MxClientDbRegistry::getOrOpen(argString(env, argv[0]));
    if (!dbPtr) return makeString(env, errJson("client_db_open_failed"));
    MxSqlDb& db = *dbPtr;
    std::vector<std::string> ids;
    std::string targetChatId;
    std::string reason;
    if (argv.size() >= 3) {
        const MxJsonValue arr = MxJsonValue::parse(argString(env, argv[1]));
        if (arr.isArray()) {
            for (const auto& id : arr.asArray()) {
                if (!id.toString().empty()) ids.push_back(id.toString());
            }
        }
        targetChatId = argString(env, argv[2]);
        if (argv.size() >= 4) reason = argString(env, argv[3]);
    } else {
        const MxJsonValue req = MxJsonValue::parse(argString(env, argv[1]));
        if (req.get("blockIds").isArray()) {
            for (const auto& id : req.get("blockIds").asArray()) {
                if (!id.toString().empty()) ids.push_back(id.toString());
            }
        }
        targetChatId = req.get("targetChatId").toString();
        reason = req.get("reasonLabel").toString();
    }
    const auto r = MxCoreBlockMover::moveBlocksToChat(db, ids, targetChatId, "manual_move", reason);
    MxJsonValue out = MxJsonValue::makeObject();
    out.set("ok", r.ok);
    out.set("batchId", r.batchId);
    out.set("movedCount", r.movedCount);
    if (!r.error.empty()) out.set("error", r.error);
    return makeString(env, out.dump());
}

napi_value fnClientUndoMove(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 2);
    if (argv.size() < 2) return makeString(env, errJson("missing_args"));
    std::lock_guard<std::mutex> clientDbLk(mx::core::napi::MxClientDbRegistry::mutex());
    MxSqlDb* dbPtr = mx::core::napi::MxClientDbRegistry::getOrOpen(argString(env, argv[0]));
    if (!dbPtr) return makeString(env, errJson("client_db_open_failed"));
    MxSqlDb& db = *dbPtr;
    const bool ok = MxCoreBlockMover::undoMoveBatch(db, argString(env, argv[1]));
    MxJsonValue out = MxJsonValue::makeObject();
    out.set("ok", ok);
    return makeString(env, out.dump());
}

napi_value fnClientSplitChat(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 4);
    if (argv.size() < 4) return makeString(env, errJson("missing_args"));
    std::lock_guard<std::mutex> clientDbLk(mx::core::napi::MxClientDbRegistry::mutex());
    MxSqlDb* dbPtr = mx::core::napi::MxClientDbRegistry::getOrOpen(argString(env, argv[0]));
    if (!dbPtr) return makeString(env, errJson("client_db_open_failed"));
    MxSqlDb& db = *dbPtr;
    std::vector<std::string> ids;
    const MxJsonValue arr = MxJsonValue::parse(argString(env, argv[2]));
    if (arr.isArray()) {
        for (const auto& id : arr.asArray()) {
            if (!id.toString().empty()) ids.push_back(id.toString());
        }
    }
    const auto r = MxCoreBlockMover::splitBlocksIntoNewChat(db, argString(env, argv[1]), ids, argString(env, argv[3]));
    MxJsonValue out = MxJsonValue::makeObject();
    out.set("ok", r.ok);
    out.set("newChatId", r.targetChatId);
    out.set("batchId", r.batchId);
    out.set("movedCount", r.movedCount);
    if (!r.error.empty()) out.set("error", r.error);
    return makeString(env, out.dump());
}


std::mutex g_runLockMtx;
std::unordered_map<std::string, std::unique_ptr<MxSyncFileLock>> g_runLocks;

napi_value fnSyncIsForeignLeaderActive(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 1);
    if (argv.empty()) return makeString(env, errJson("missing_db_path"));
    const std::string dbPath = argString(env, argv[0]);
    const std::string lockPath = MxSyncFileLock::leaderLockPathForDb(dbPath);
    const bool active = MxSyncFileLock::isLockedByAnotherProcess(lockPath);
    MxJsonValue out = MxJsonValue::makeObject();
    out.set("ok", true);
    out.set("active", active);
    out.set("holder", active ? MxSyncFileLock::readHolderSummary(lockPath) : std::string());
    return makeString(env, out.dump());
}

napi_value fnSyncTryAcquireRunLock(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 2);
    if (argv.empty()) return makeString(env, errJson("missing_db_path"));
    const std::string dbPath = argString(env, argv[0]);
    const std::string ownerTag = argv.size() > 1 ? argString(env, argv[1]) : std::string("matrixel-node-run");
    const std::string lockPath = MxSyncFileLock::runLockPathForDb(dbPath);

    std::lock_guard<std::mutex> lk(g_runLockMtx);
    auto& slot = g_runLocks[dbPath];
    if (!slot) slot = std::make_unique<MxSyncFileLock>();
    const bool acquired = slot->tryAcquire(lockPath, ownerTag);
    MxJsonValue out = MxJsonValue::makeObject();
    out.set("ok", true);
    out.set("acquired", acquired);
    if (!acquired) {
        out.set("holder", MxSyncFileLock::readHolderSummary(lockPath));
    }
    return makeString(env, out.dump());
}

napi_value fnSyncReleaseRunLock(napi_env env, napi_callback_info info) {
    auto argv = getArgs(env, info, 1);
    if (argv.empty()) return makeString(env, errJson("missing_db_path"));
    const std::string dbPath = argString(env, argv[0]);
    {
        std::lock_guard<std::mutex> lk(g_runLockMtx);
        auto it = g_runLocks.find(dbPath);
        if (it != g_runLocks.end() && it->second) {
            it->second->release();
            g_runLocks.erase(it);
        }
    }
    MxJsonValue out = MxJsonValue::makeObject();
    out.set("ok", true);
    return makeString(env, out.dump());
}

void exportFn(napi_env env, napi_value exports, const char* name, napi_callback cb) {
    napi_value fn = nullptr;
    napi_create_function(env, name, NAPI_AUTO_LENGTH, cb, nullptr, &fn);
    napi_set_named_property(env, exports, name, fn);
}

napi_value initModule(napi_env env, napi_value exports) {
    exportFn(env, exports, "hubStatus", fnHubStatus);
    exportFn(env, exports, "hubPush", fnHubPush);
    exportFn(env, exports, "hubPull", fnHubPull);
    exportFn(env, exports, "hubGetSeal", fnHubGetSeals);
    exportFn(env, exports, "hubGetSeals", fnHubGetSeals);
    exportFn(env, exports, "hubSetSeal", fnHubUpsertSeal);
    exportFn(env, exports, "hubUpsertSeal", fnHubUpsertSeal);
    exportFn(env, exports, "hubUpsertUser", fnHubUpsertUser);
    exportFn(env, exports, "hubListUsers", fnHubListUsers);
    exportFn(env, exports, "hubPostInvite", fnHubCreateInvite);
    exportFn(env, exports, "hubCreateInvite", fnHubCreateInvite);
    exportFn(env, exports, "hubListInvites", fnHubListInvites);
    exportFn(env, exports, "hubAckInvite", fnHubRespondInvite);
    exportFn(env, exports, "hubRespondInvite", fnHubRespondInvite);

    exportFn(env, exports, "clientMigrate", fnClientMigrate);
    exportFn(env, exports, "clientStatus", fnClientStatus);
    exportFn(env, exports, "clientEnqueueUser", fnClientEnqueueUser);
    exportFn(env, exports, "clientBuildPush", fnClientBuildPush);
    exportFn(env, exports, "clientAckPush", fnClientAckPush);
    exportFn(env, exports, "clientPullWindow", fnClientPullWindow);
    exportFn(env, exports, "clientApplyPull", fnClientApplyPull);
    exportFn(env, exports, "clientGrantEntity", fnClientGrantEntity);
    exportFn(env, exports, "clientMoveBlocks", fnClientMoveBlocks);
    exportFn(env, exports, "clientUndoMove", fnClientUndoMove);
    exportFn(env, exports, "clientSplitChat", fnClientSplitChat);
    exportFn(env, exports, "syncIsForeignLeaderActive", fnSyncIsForeignLeaderActive);
    exportFn(env, exports, "syncTryAcquireRunLock", fnSyncTryAcquireRunLock);
    exportFn(env, exports, "syncReleaseRunLock", fnSyncReleaseRunLock);
    mx::core::napi::registerSqlBridgeExports(env, exports);
    return exports;
}

} // namespace

NAPI_MODULE(NODE_GYP_MODULE_NAME, initModule)

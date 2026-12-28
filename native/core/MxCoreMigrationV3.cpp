#include "MxCoreMigrationV3.hpp"
#include "MxCoreCalendarMemoryMigration.hpp"
#include "MxCoreCrypto.hpp"
#include "MxCoreJson.hpp"
#include "MxCoreSchemaV3.hpp"
#include "MxCoreSyncEngine.hpp"

#include <filesystem>
#include <fstream>
#include <sstream>
#include <sys/stat.h>

namespace mx::core {

namespace {

std::string readFileUtf8(const std::string& path) {
    if (path.empty()) return {};
    std::ifstream f(path, std::ios::in | std::ios::binary);
    if (!f) return {};
    std::ostringstream ss;
    ss << f.rdbuf();
    return ss.str();
}

bool writePrivateFile0600(const std::string& path, const std::string& content) {
    if (path.empty()) return false;
    std::ofstream f(path, std::ios::out | std::ios::binary | std::ios::trunc);
    if (!f) return false;
    f.write(content.data(), static_cast<std::streamsize>(content.size()));
    f.close();
    ::chmod(path.c_str(), 0600);
    return true;
}

std::string ensureLocalUserPublicKey(const std::string& keyPath, const std::string& userId) {
    const std::string existingTxt = readFileUtf8(keyPath);
    if (!existingTxt.empty()) {
        MxJsonValue j = MxJsonValue::parse(existingTxt);
        const std::string pub = MxCoreCrypto::trim(j.get("publicKeyB64").toString());
        const std::string priv = MxCoreCrypto::trim(j.get("privateKeyB64").toString());
        if (!pub.empty() && !priv.empty()) return pub;
    }
    const auto kp = MxCoreCrypto::generateX25519KeyPair();
    if (kp.publicKeyB64.empty() || kp.privateKeyB64.empty()) return {};
    if (!keyPath.empty()) {
        MxJsonValue out = MxJsonValue::makeObject();
        out.set("userId", userId);
        out.set("publicKeyB64", kp.publicKeyB64);
        out.set("privateKeyB64", kp.privateKeyB64);
        out.set("createdAtMs", MxCoreCrypto::nowMs());
        writePrivateFile0600(keyPath, out.dump());
    }
    return kp.publicKeyB64;
}

} // namespace

bool MxCoreMigrationV3::migrateIfNeeded(MxSqlDb& db,
                                        const MigrationV3Config& cfg,
                                        MigrationV3Stats* statsOut,
                                        std::string* errorOut) {
    MigrationV3Stats stats;
    if (!MxCoreSchemaV3::applyClientSchema(db)) {
        if (errorOut) *errorOut = "applyClientSchema: " + db.lastError();
        return false;
    }

    std::string activeUserId = cfg.activeUserIdHint.empty() ? "walter" : cfg.activeUserIdHint;
    const MxJsonValue usersDoc = MxJsonValue::parse(readFileUtf8(cfg.osUsersJsonPath));
    if (usersDoc.isObject()) {
        const std::string aid = MxCoreCrypto::trim(usersDoc.get("activeUserId").toString());
        if (!aid.empty()) activeUserId = aid;
    }

    {
        auto chk = db.prepare("SELECT val FROM os_settings WHERE key = 'schema_v4_roomfree';");
        if (chk.stepRow() && chk.colText(0) == "1") {
            const std::string sysDir = std::filesystem::path(cfg.osUsersJsonPath).parent_path().string();
            MxCoreCalendarMemoryMigration::migrateExtrasIfNeeded(db, sysDir, activeUserId);
            if (statsOut) *statsOut = stats;
            return true;
        }
    }

    const int64_t now = MxCoreCrypto::nowMs();
    const std::string activePubKey = ensureLocalUserPublicKey(cfg.x25519KeyFilePath, activeUserId);

    if (!db.beginImmediate()) {
        if (errorOut) *errorOut = "beginImmediate: " + db.lastError();
        return false;
    }

    auto insUser = db.prepare(
        "INSERT INTO users(user_id, handle, display_name, avatar_emoji, role, public_key_b64, "
        "last_pulled_seq, sync_enabled, created_at_ms, updated_at_ms, deleted_at_ms, row_rev) "
        "VALUES(?1, ?2, ?3, ?4, ?5, ?6, 0, 1, ?7, ?7, NULL, 1) "
        "ON CONFLICT(user_id) DO UPDATE SET "
        "display_name=excluded.display_name, "
        "public_key_b64=CASE WHEN excluded.public_key_b64 != '' THEN excluded.public_key_b64 ELSE users.public_key_b64 END, "
        "updated_at_ms=excluded.updated_at_ms;");

    if (usersDoc.isObject() && usersDoc.get("users").isArray()) {
        for (const auto& u : usersDoc.get("users").asArray()) {
            if (!u.isObject()) continue;
            const std::string uid = MxCoreCrypto::trim(u.get("id").toString());
            if (uid.empty()) continue;
            const std::string handle = MxCoreCrypto::trim(u.get("username").toString());
            const std::string dname = MxCoreCrypto::trim(u.get("displayName").toString());
            const std::string emoji = MxCoreCrypto::trim(u.get("avatarEmoji").toString());
            const std::string role = MxCoreCrypto::trim(u.get("role").toString());
            insUser.reset();
            insUser.bindText(1, uid);
            insUser.bindText(2, handle.empty() ? uid : handle);
            insUser.bindText(3, dname.empty() ? uid : dname);
            insUser.bindText(4, emoji.empty() ? "👤" : emoji);
            insUser.bindText(5, role.empty() ? "member" : role);
            insUser.bindText(6, (uid == activeUserId) ? activePubKey : "");
            insUser.bindInt64(7, now);
            if (insUser.stepDone()) ++stats.usersSeeded;
        }
    }
    if (stats.usersSeeded == 0) {
        insUser.reset();
        insUser.bindText(1, activeUserId);
        insUser.bindText(2, activeUserId);
        insUser.bindText(3, "Walter");
        insUser.bindText(4, "🦊");
        insUser.bindText(5, "admin");
        insUser.bindText(6, activePubKey);
        insUser.bindInt64(7, now);
        insUser.stepDone();
        stats.usersSeeded = 1;
    }

    db.exec("INSERT INTO os_settings(key, val) VALUES('schema_v4_roomfree', '1') "
            "ON CONFLICT(key) DO UPDATE SET val = '1';");

    if (!db.commit()) {
        db.rollback();
        if (errorOut) *errorOut = db.lastError();
        return false;
    }

    const std::string sysDir = std::filesystem::path(cfg.osUsersJsonPath).parent_path().string();
    MxCoreCalendarMemoryMigration::migrateExtrasIfNeeded(db, sysDir, activeUserId);

    stats.ranMigration = true;
    if (statsOut) *statsOut = stats;
    return true;
}

} // namespace mx::core

#include "MxCoreHubStore.hpp"
#include "MxCoreCrypto.hpp"
#include "MxCoreJson.hpp"

#include <algorithm>

namespace mx::core {

MxCoreHubStore::MxCoreHubStore(const std::string& dbPath) {
    open(dbPath);
}

bool MxCoreHubStore::open(const std::string& dbPath) {
    std::lock_guard<std::mutex> lk(m_mtx);
    m_dbPath = dbPath;
    if (!m_db.open(dbPath)) return false;
    return applyHubSchema();
}

bool MxCoreHubStore::applyHubSchema() {
    m_db.exec("PRAGMA journal_mode=WAL;");
    m_db.exec("PRAGMA synchronous=NORMAL;");
    const char* ddl = R"SQL(
        CREATE TABLE IF NOT EXISTS user_seq_counters (
            user_id  TEXT PRIMARY KEY,
            last_seq INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS user_records (
            user_id        TEXT NOT NULL,
            table_name     TEXT NOT NULL,
            record_id      TEXT NOT NULL,
            dep_level      INTEGER NOT NULL,
            row_rev        INTEGER NOT NULL DEFAULT 1,
            deleted_at_ms  INTEGER,
            server_seq     INTEGER NOT NULL,
            updated_at_ms  INTEGER NOT NULL,
            cipher_payload TEXT NOT NULL,
            PRIMARY KEY (user_id, table_name, record_id)
        );
        CREATE INDEX IF NOT EXISTS idx_user_records_window
            ON user_records(user_id, server_seq ASC, dep_level ASC);
        CREATE INDEX IF NOT EXISTS idx_user_records_dep_seq
            ON user_records(user_id, dep_level ASC, server_seq ASC);

        CREATE TABLE IF NOT EXISTS user_seals (
            user_id       TEXT PRIMARY KEY,
            key_id        TEXT NOT NULL,
            canary_cipher TEXT NOT NULL,
            updated_at_ms INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS hub_users (
            user_id        TEXT PRIMARY KEY,
            handle         TEXT NOT NULL DEFAULT '',
            display_name   TEXT NOT NULL,
            avatar_emoji   TEXT NOT NULL DEFAULT '👤',
            role           TEXT NOT NULL DEFAULT 'member',
            public_key_b64 TEXT NOT NULL DEFAULT '',
            updated_at_ms  INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS hub_invites (
            invite_id          TEXT PRIMARY KEY,
            target_user_id     TEXT NOT NULL,
            from_user_id       TEXT NOT NULL,
            from_display_name  TEXT NOT NULL DEFAULT '',
            entity_kind        TEXT NOT NULL DEFAULT 'contact',
            entity_id          TEXT NOT NULL DEFAULT '',
            entity_title       TEXT NOT NULL DEFAULT '',
            permission_role    TEXT NOT NULL DEFAULT 'editor',
            wrapped_item_key   TEXT NOT NULL DEFAULT '',
            invite_state       TEXT NOT NULL DEFAULT 'pending',
            created_at_ms      INTEGER NOT NULL,
            updated_at_ms      INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_hub_invites_target
            ON hub_invites(target_user_id, invite_state, created_at_ms DESC);
    )SQL";
    return m_db.exec(ddl);
}

int64_t MxCoreHubStore::currentUserSeqUnlocked(std::string_view userId) {
    auto st = m_db.prepare("SELECT last_seq FROM user_seq_counters WHERE user_id = ?1;");
    st.bindText(1, userId);
    return st.stepRow() ? st.colInt64(0) : 0;
}

int64_t MxCoreHubStore::nextUserSeqUnlocked(std::string_view userId) {
    auto st = m_db.prepare(
        "INSERT INTO user_seq_counters(user_id, last_seq) VALUES (?1, 1) "
        "ON CONFLICT(user_id) DO UPDATE SET last_seq = user_seq_counters.last_seq + 1 "
        "RETURNING last_seq;");
    st.bindText(1, userId);
    if (st.stepRow()) return st.colInt64(0);
    auto ins = m_db.prepare("INSERT OR IGNORE INTO user_seq_counters(user_id, last_seq) VALUES (?1, 0);");
    ins.bindText(1, userId);
    ins.stepDone();
    auto u = m_db.prepare("UPDATE user_seq_counters SET last_seq = last_seq + 1 WHERE user_id = ?1;");
    u.bindText(1, userId);
    u.stepDone();
    return currentUserSeqUnlocked(userId);
}

std::string MxCoreHubStore::pushPacketJson(std::string_view requestBodyJson) {
    std::lock_guard<std::mutex> lk(m_mtx);
    MxJsonValue res = MxJsonValue::makeObject();
    if (!m_db.isOpen()) {
        res.set("ok", false);
        res.set("message", "Hub-DB nicht geoeffnet.");
        return res.dump();
    }

    bool parseOk = false;
    const MxJsonValue body = MxJsonValue::parse(requestBodyJson, &parseOk);
    const std::string userId = MxCoreCrypto::trim(body.get("userId").toString());
    if (!parseOk || userId.empty() || !body.get("records").isArray()) {
        res.set("ok", false);
        res.set("message", "Ungueltiges Push-Paket (userId/records fehlt).");
        return res.dump();
    }

    const auto& records = body.get("records").asArray();
    if (!m_db.beginImmediate()) {
        res.set("ok", false);
        res.set("message", m_db.lastError());
        return res.dump();
    }

    auto selExisting = m_db.prepare(
        "SELECT row_rev, updated_at_ms FROM user_records WHERE user_id=?1 AND table_name=?2 AND record_id=?3;");
    auto upsertRec = m_db.prepare(
        "INSERT INTO user_records(user_id, table_name, record_id, dep_level, row_rev, deleted_at_ms, server_seq, updated_at_ms, cipher_payload) "
        "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9) "
        "ON CONFLICT(user_id, table_name, record_id) DO UPDATE SET "
        "dep_level=excluded.dep_level, row_rev=excluded.row_rev, deleted_at_ms=excluded.deleted_at_ms, "
        "server_seq=excluded.server_seq, updated_at_ms=excluded.updated_at_ms, cipher_payload=excluded.cipher_payload;");

    int64_t written = 0;
    int64_t skippedStale = 0;
    const int64_t now = MxCoreCrypto::nowMs();

    for (const auto& r : records) {
        const std::string tbl = MxCoreCrypto::trim(r.get("tableName").toString());
        const std::string rid = MxCoreCrypto::trim(r.get("recordId").toString());
        const std::string cipher = r.get("cipherPayload").toString();
        if (tbl.empty() || rid.empty() || !MxCoreCrypto::isEncryptedText(cipher)) {
            continue;
        }
        const int depLevel = static_cast<int>(r.get("depLevel").toInt64(5));
        const int64_t rowRev = std::max<int64_t>(1, r.get("rowRev").toInt64(1));
        const int64_t updMs = r.get("updatedAtMs").toInt64(now);
        const bool hasDel = !r.get("deletedAtMs").isNull() && r.get("deletedAtMs").toInt64(0) > 0;
        const int64_t delMs = hasDel ? r.get("deletedAtMs").toInt64(0) : 0;

        selExisting.reset();
        selExisting.bindText(1, userId);
        selExisting.bindText(2, tbl);
        selExisting.bindText(3, rid);
        if (selExisting.stepRow()) {
            const int64_t curRev = selExisting.colInt64(0);
            const int64_t curUpd = selExisting.colInt64(1);
            if (rowRev < curRev || (rowRev == curRev && updMs < curUpd)) {
                ++skippedStale;
                continue;
            }
        }

        const int64_t seq = nextUserSeqUnlocked(userId);
        upsertRec.reset();
        upsertRec.bindText(1, userId);
        upsertRec.bindText(2, tbl);
        upsertRec.bindText(3, rid);
        upsertRec.bindInt(4, depLevel);
        upsertRec.bindInt64(5, rowRev);
        if (hasDel) upsertRec.bindInt64(6, delMs);
        else upsertRec.bindNull(6);
        upsertRec.bindInt64(7, seq);
        upsertRec.bindInt64(8, updMs);
        upsertRec.bindText(9, cipher);
        if (upsertRec.stepDone()) ++written;
    }

    m_db.commit();
    res.set("ok", true);
    res.set("userId", userId);
    res.set("written", written);
    res.set("skippedStale", skippedStale);
    res.set("headSeq", currentUserSeqUnlocked(userId));
    return res.dump();
}

std::string MxCoreHubStore::pullSnapshotPageJson(std::string_view userId,
                                                 int64_t sinceSeq,
                                                 int64_t targetSeq,
                                                 int64_t offset,
                                                 int64_t limit) {
    std::lock_guard<std::mutex> lk(m_mtx);
    MxJsonValue res = MxJsonValue::makeObject();
    const std::string uid = MxCoreCrypto::trim(userId);
    if (!m_db.isOpen() || uid.empty()) {
        res.set("ok", false);
        res.set("message", "Ungueltige Pull-Anfrage.");
        return res.dump();
    }

    const int64_t headSeq = currentUserSeqUnlocked(uid);
    const int64_t effectiveTarget = (targetSeq > 0) ? std::min(targetSeq, headSeq) : headSeq;
    const int64_t clampedOffset = std::max<int64_t>(0, offset);
    const int64_t clampedLimit = std::clamp<int64_t>(limit, 1, 1000);

    MxJsonValue arr = MxJsonValue::makeArray();
    bool hasMore = false;

    if (effectiveTarget > sinceSeq) {
        auto q = m_db.prepare(
            "SELECT table_name, record_id, dep_level, row_rev, deleted_at_ms, server_seq, updated_at_ms, cipher_payload "
            "FROM user_records "
            "WHERE user_id = ?1 AND server_seq > ?2 AND server_seq <= ?3 "
            "ORDER BY dep_level ASC, server_seq ASC "
            "LIMIT ?4 OFFSET ?5;");
        q.bindText(1, uid);
        q.bindInt64(2, sinceSeq);
        q.bindInt64(3, effectiveTarget);
        q.bindInt64(4, clampedLimit + 1);
        q.bindInt64(5, clampedOffset);

        int64_t count = 0;
        while (q.stepRow()) {
            if (count >= clampedLimit) {
                hasMore = true;
                break;
            }
            MxJsonValue item = MxJsonValue::makeObject();
            item.set("tableName", q.colText(0));
            item.set("recordId", q.colText(1));
            item.set("depLevel", q.colInt64(2));
            item.set("rowRev", q.colInt64(3));
            if (q.colIsNull(4)) item.set("deletedAtMs", nullptr);
            else item.set("deletedAtMs", q.colInt64(4));
            item.set("serverSeq", q.colInt64(5));
            item.set("updatedAtMs", q.colInt64(6));
            item.set("cipherPayload", q.colText(7));
            arr.push(std::move(item));
            ++count;
        }
    }

    res.set("ok", true);
    res.set("userId", uid);
    res.set("sinceSeq", sinceSeq);
    res.set("targetSeq", effectiveTarget);
    res.set("headSeq", headSeq);
    res.set("nextOffset", hasMore ? (clampedOffset + clampedLimit) : 0);
    res.set("hasMore", hasMore);
    res.set("records", std::move(arr));
    return res.dump();
}

std::string MxCoreHubStore::getHubStatusJson() {
    std::lock_guard<std::mutex> lk(m_mtx);
    MxJsonValue res = MxJsonValue::makeObject();
    res.set("ok", m_db.isOpen());
    res.set("schemaVersion", 4);

    MxJsonValue usersArr = MxJsonValue::makeArray();
    int64_t totalRecords = 0;
    auto st = m_db.prepare(
        "SELECT c.user_id, c.last_seq, "
        "(SELECT COUNT(*) FROM user_records r WHERE r.user_id = c.user_id) AS cnt, "
        "COALESCE((SELECT s.key_id FROM user_seals s WHERE s.user_id = c.user_id), '') AS kid "
        "FROM user_seq_counters c ORDER BY c.user_id ASC;");
    while (st.stepRow()) {
        MxJsonValue u = MxJsonValue::makeObject();
        const int64_t cnt = st.colInt64(2);
        totalRecords += cnt;
        u.set("userId", st.colText(0));
        u.set("lastSeq", st.colInt64(1));
        u.set("recordCount", cnt);
        u.set("keyId", st.colText(3));
        usersArr.push(std::move(u));
    }
    res.set("totalRecords", totalRecords);
    res.set("users", std::move(usersArr));
    return res.dump();
}

std::string MxCoreHubStore::upsertSealJson(std::string_view requestBodyJson) {
    std::lock_guard<std::mutex> lk(m_mtx);
    MxJsonValue res = MxJsonValue::makeObject();
    bool ok = false;
    const MxJsonValue b = MxJsonValue::parse(requestBodyJson, &ok);
    const std::string userId = MxCoreCrypto::trim(b.get("userId").toString());
    const std::string keyId = MxCoreCrypto::trim(b.get("keyId").toString());
    const std::string canary = MxCoreCrypto::trim(b.get("canaryCipher").toString());
    const bool force = b.get("forceOverwrite").toBool(false);

    if (!ok || userId.empty() || keyId.empty() || !MxCoreCrypto::isEncryptedText(canary)) {
        res.set("ok", false);
        res.set("message", "Ungueltiges Benutzersiegel.");
        return res.dump();
    }

    auto chk = m_db.prepare("SELECT key_id FROM user_seals WHERE user_id = ?1;");
    chk.bindText(1, userId);
    if (chk.stepRow()) {
        const std::string existing = chk.colText(0);
        if (!existing.empty() && existing != keyId && !force) {
            res.set("ok", false);
            res.set("conflict", true);
            res.set("error", "SEAL_MISMATCH");
            res.set("existingKeyId", existing);
            return res.dump();
        }
    }

    auto ins = m_db.prepare(
        "INSERT INTO user_seals(user_id, key_id, canary_cipher, updated_at_ms) VALUES (?1, ?2, ?3, ?4) "
        "ON CONFLICT(user_id) DO UPDATE SET key_id=excluded.key_id, canary_cipher=excluded.canary_cipher, updated_at_ms=excluded.updated_at_ms;");
    ins.bindText(1, userId);
    ins.bindText(2, keyId);
    ins.bindText(3, canary);
    ins.bindInt64(4, MxCoreCrypto::nowMs());
    res.set("ok", ins.stepDone());
    res.set("userId", userId);
    res.set("keyId", keyId);
    return res.dump();
}

std::string MxCoreHubStore::getSealsJson(const std::vector<std::string>& userIds) {
    std::lock_guard<std::mutex> lk(m_mtx);
    MxJsonValue sealsObj = MxJsonValue::makeObject();
    auto st = m_db.prepare("SELECT key_id, canary_cipher, updated_at_ms FROM user_seals WHERE user_id = ?1;");
    for (const auto& raw : userIds) {
        const std::string uid = MxCoreCrypto::trim(raw);
        if (uid.empty()) continue;
        st.reset();
        st.bindText(1, uid);
        MxJsonValue entry = MxJsonValue::makeObject();
        if (st.stepRow()) {
            entry.set("sealed", true);
            entry.set("keyId", st.colText(0));
            entry.set("canaryCipher", st.colText(1));
            entry.set("updatedAtMs", st.colInt64(2));
        } else {
            entry.set("sealed", false);
            entry.set("keyId", "");
            entry.set("canaryCipher", "");
        }
        sealsObj.set(uid, std::move(entry));
    }
    MxJsonValue res = MxJsonValue::makeObject();
    res.set("ok", true);
    res.set("seals", std::move(sealsObj));
    return res.dump();
}

std::string MxCoreHubStore::upsertHubUserJson(std::string_view userJson) {
    std::lock_guard<std::mutex> lk(m_mtx);
    bool ok = false;
    const MxJsonValue b = MxJsonValue::parse(userJson, &ok);
    const std::string uid = MxCoreCrypto::trim(b.get("userId").toString());
    const std::string name = MxCoreCrypto::trim(b.get("displayName").toString());
    MxJsonValue res = MxJsonValue::makeObject();
    if (!ok || uid.empty() || name.empty()) {
        res.set("ok", false);
        return res.dump();
    }
    auto st = m_db.prepare(
        "INSERT INTO hub_users(user_id, handle, display_name, avatar_emoji, role, public_key_b64, updated_at_ms) "
        "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) "
        "ON CONFLICT(user_id) DO UPDATE SET handle=excluded.handle, display_name=excluded.display_name, "
        "avatar_emoji=excluded.avatar_emoji, role=excluded.role, public_key_b64=excluded.public_key_b64, updated_at_ms=excluded.updated_at_ms;");
    st.bindText(1, uid);
    st.bindText(2, MxCoreCrypto::trim(b.get("handle").toString()));
    st.bindText(3, name);
    st.bindText(4, b.get("avatarEmoji").toString().empty() ? "👤" : b.get("avatarEmoji").toString());
    st.bindText(5, b.get("role").toString().empty() ? "member" : b.get("role").toString());
    st.bindText(6, MxCoreCrypto::trim(b.get("publicKeyB64").toString()));
    st.bindInt64(7, MxCoreCrypto::nowMs());
    res.set("ok", st.stepDone());
    return res.dump();
}

std::string MxCoreHubStore::listHubUsersJson() {
    std::lock_guard<std::mutex> lk(m_mtx);
    MxJsonValue arr = MxJsonValue::makeArray();
    auto st = m_db.prepare(
        "SELECT user_id, handle, display_name, avatar_emoji, role, public_key_b64, updated_at_ms "
        "FROM hub_users ORDER BY display_name ASC;");
    while (st.stepRow()) {
        MxJsonValue u = MxJsonValue::makeObject();
        u.set("userId", st.colText(0));
        u.set("handle", st.colText(1));
        u.set("displayName", st.colText(2));
        u.set("avatarEmoji", st.colText(3));
        u.set("role", st.colText(4));
        u.set("publicKeyB64", st.colText(5));
        u.set("updatedAtMs", st.colInt64(6));
        arr.push(std::move(u));
    }
    MxJsonValue res = MxJsonValue::makeObject();
    res.set("ok", true);
    res.set("users", std::move(arr));
    return res.dump();
}

std::string MxCoreHubStore::createInviteJson(std::string_view inviteJson) {
    std::lock_guard<std::mutex> lk(m_mtx);
    bool ok = false;
    const MxJsonValue b = MxJsonValue::parse(inviteJson, &ok);
    const std::string targetUid = MxCoreCrypto::trim(b.get("targetUserId").toString());
    const std::string fromUid = MxCoreCrypto::trim(b.get("fromUserId").toString());
    MxJsonValue res = MxJsonValue::makeObject();
    if (!ok || targetUid.empty() || fromUid.empty()) {
        res.set("ok", false);
        res.set("message", "Ungueltige Einladung (targetUserId/fromUserId fehlt).");
        return res.dump();
    }
    std::string inviteId = MxCoreCrypto::trim(b.get("inviteId").toString());
    if (inviteId.empty()) inviteId = MxCoreCrypto::randomUuidV4();
    const int64_t now = MxCoreCrypto::nowMs();

    auto st = m_db.prepare(
        "INSERT INTO hub_invites(invite_id, target_user_id, from_user_id, from_display_name, "
        "entity_kind, entity_id, entity_title, permission_role, wrapped_item_key, invite_state, created_at_ms, updated_at_ms) "
        "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'pending', ?10, ?10) "
        "ON CONFLICT(invite_id) DO UPDATE SET invite_state='pending', wrapped_item_key=excluded.wrapped_item_key, updated_at_ms=excluded.updated_at_ms;");
    st.bindText(1, inviteId);
    st.bindText(2, targetUid);
    st.bindText(3, fromUid);
    st.bindText(4, b.get("fromDisplayName").toString());
    st.bindText(5, b.get("entityKind").toString().empty() ? "contact" : b.get("entityKind").toString());
    st.bindText(6, b.get("entityId").toString());
    st.bindText(7, b.get("entityTitle").toString());
    st.bindText(8, b.get("permissionRole").toString().empty() ? "editor" : b.get("permissionRole").toString());
    st.bindText(9, b.get("wrappedItemKey").toString());
    st.bindInt64(10, now);

    res.set("ok", st.stepDone());
    res.set("inviteId", inviteId);
    return res.dump();
}

std::string MxCoreHubStore::listInvitesForUserJson(std::string_view targetUserId) {
    std::lock_guard<std::mutex> lk(m_mtx);
    MxJsonValue arr = MxJsonValue::makeArray();
    auto st = m_db.prepare(
        "SELECT invite_id, target_user_id, from_user_id, from_display_name, entity_kind, entity_id, "
        "entity_title, permission_role, wrapped_item_key, invite_state, created_at_ms "
        "FROM hub_invites WHERE target_user_id=?1 AND invite_state='pending' ORDER BY created_at_ms DESC;");
    st.bindText(1, MxCoreCrypto::trim(targetUserId));
    while (st.stepRow()) {
        MxJsonValue inv = MxJsonValue::makeObject();
        inv.set("inviteId", st.colText(0));
        inv.set("targetUserId", st.colText(1));
        inv.set("fromUserId", st.colText(2));
        inv.set("fromDisplayName", st.colText(3));
        inv.set("entityKind", st.colText(4));
        inv.set("entityId", st.colText(5));
        inv.set("entityTitle", st.colText(6));
        inv.set("permissionRole", st.colText(7));
        inv.set("wrappedItemKey", st.colText(8));
        inv.set("inviteState", st.colText(9));
        inv.set("createdAtMs", st.colInt64(10));
        arr.push(std::move(inv));
    }
    MxJsonValue res = MxJsonValue::makeObject();
    res.set("ok", true);
    res.set("invites", std::move(arr));
    return res.dump();
}

std::string MxCoreHubStore::respondInviteJson(std::string_view responseJson) {
    std::lock_guard<std::mutex> lk(m_mtx);
    bool ok = false;
    const MxJsonValue b = MxJsonValue::parse(responseJson, &ok);
    const std::string inviteId = MxCoreCrypto::trim(b.get("inviteId").toString());
    std::string state = MxCoreCrypto::trim(b.get("inviteState").toString());
    if (state.empty()) {
        state = b.get("accept").toBool(true) ? "accepted" : "declined";
    }
    if (state != "accepted" && state != "declined") state = "accepted";

    MxJsonValue res = MxJsonValue::makeObject();
    if (!ok || inviteId.empty()) {
        res.set("ok", false);
        return res.dump();
    }
    auto st = m_db.prepare("UPDATE hub_invites SET invite_state=?1, updated_at_ms=?2 WHERE invite_id=?3;");
    st.bindText(1, state);
    st.bindInt64(2, MxCoreCrypto::nowMs());
    st.bindText(3, inviteId);
    res.set("ok", st.stepDone());
    res.set("inviteState", state);
    return res.dump();
}

} // namespace mx::core

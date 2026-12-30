#include "MxSqlite3Api.hpp"

#if defined(MX_STATIC_SQLITE3) || defined(MX_SQLITE_STATIC_LINK)
#include "third_party/sqlite3/sqlite3.h"
#else
#include <dlfcn.h>
#endif
#include <cstring>
#include <utility>

namespace mx::core {

namespace {

constexpr int kSqliteOk = 0;
constexpr int kSqliteRow = 100;
constexpr int kSqliteDone = 101;
constexpr int kOpenReadWrite = 0x00000002;
constexpr int kOpenCreate = 0x00000004;
constexpr int kOpenUri = 0x00000040;
constexpr int kOpenFullMutex = 0x00010000;

using SqliteDestructor = void (*)(void*);

struct SqliteDynApi {
    void* handle = nullptr;
    int (*open_v2)(const char*, void**, int, const char*) = nullptr;
    int (*close_v2)(void*) = nullptr;
    int (*busy_timeout)(void*, int) = nullptr;
    int (*exec)(void*, const char*, int (*)(void*, int, char**, char**), void*, char**) = nullptr;
    void (*free_mem)(void*) = nullptr;
    const char* (*errmsg)(void*) = nullptr;
    int (*changes)(void*) = nullptr;
    int64_t (*last_insert_rowid)(void*) = nullptr;

    int (*prepare_v2)(void*, const char*, int, void**, const char**) = nullptr;
    int (*step)(void*) = nullptr;
    int (*reset)(void*) = nullptr;
    int (*clear_bindings)(void*) = nullptr;
    int (*finalize)(void*) = nullptr;

    int (*bind_int)(void*, int, int) = nullptr;
    int (*bind_int64)(void*, int, int64_t) = nullptr;
    int (*bind_double)(void*, int, double) = nullptr;
    int (*bind_text)(void*, int, const char*, int, SqliteDestructor) = nullptr;
    int (*bind_blob)(void*, int, const void*, int, SqliteDestructor) = nullptr;
    int (*bind_null)(void*, int) = nullptr;

    int (*column_count)(void*) = nullptr;
    const char* (*column_name)(void*, int) = nullptr;
    int (*column_type)(void*, int) = nullptr;
    int (*column_int)(void*, int) = nullptr;
    int64_t (*column_int64)(void*, int) = nullptr;
    double (*column_double)(void*, int) = nullptr;
    const unsigned char* (*column_text)(void*, int) = nullptr;
    const void* (*column_blob)(void*, int) = nullptr;
    int (*column_bytes)(void*, int) = nullptr;
    bool ready = false;
};

const SqliteDynApi& sqliteApi() {
    static SqliteDynApi api = []() {
        SqliteDynApi a;
#if defined(MX_STATIC_SQLITE3) || defined(MX_SQLITE_STATIC_LINK)
        a.open_v2 = reinterpret_cast<decltype(a.open_v2)>(&sqlite3_open_v2);
        a.close_v2 = reinterpret_cast<decltype(a.close_v2)>(&sqlite3_close_v2);
        a.busy_timeout = reinterpret_cast<decltype(a.busy_timeout)>(&sqlite3_busy_timeout);
        a.exec = reinterpret_cast<decltype(a.exec)>(&sqlite3_exec);
        a.free_mem = reinterpret_cast<decltype(a.free_mem)>(&sqlite3_free);
        a.errmsg = reinterpret_cast<decltype(a.errmsg)>(&sqlite3_errmsg);
        a.changes = reinterpret_cast<decltype(a.changes)>(&sqlite3_changes);
        a.last_insert_rowid = reinterpret_cast<decltype(a.last_insert_rowid)>(&sqlite3_last_insert_rowid);
        a.prepare_v2 = reinterpret_cast<decltype(a.prepare_v2)>(&sqlite3_prepare_v2);
        a.step = reinterpret_cast<decltype(a.step)>(&sqlite3_step);
        a.reset = reinterpret_cast<decltype(a.reset)>(&sqlite3_reset);
        a.clear_bindings = reinterpret_cast<decltype(a.clear_bindings)>(&sqlite3_clear_bindings);
        a.finalize = reinterpret_cast<decltype(a.finalize)>(&sqlite3_finalize);
        a.bind_int = reinterpret_cast<decltype(a.bind_int)>(&sqlite3_bind_int);
        a.bind_int64 = reinterpret_cast<decltype(a.bind_int64)>(&sqlite3_bind_int64);
        a.bind_double = reinterpret_cast<decltype(a.bind_double)>(&sqlite3_bind_double);
        a.bind_text = reinterpret_cast<decltype(a.bind_text)>(&sqlite3_bind_text);
        a.bind_blob = reinterpret_cast<decltype(a.bind_blob)>(&sqlite3_bind_blob);
        a.bind_null = reinterpret_cast<decltype(a.bind_null)>(&sqlite3_bind_null);
        a.column_count = reinterpret_cast<decltype(a.column_count)>(&sqlite3_column_count);
        a.column_name = reinterpret_cast<decltype(a.column_name)>(&sqlite3_column_name);
        a.column_type = reinterpret_cast<decltype(a.column_type)>(&sqlite3_column_type);
        a.column_int = reinterpret_cast<decltype(a.column_int)>(&sqlite3_column_int);
        a.column_int64 = reinterpret_cast<decltype(a.column_int64)>(&sqlite3_column_int64);
        a.column_double = reinterpret_cast<decltype(a.column_double)>(&sqlite3_column_double);
        a.column_text = reinterpret_cast<decltype(a.column_text)>(&sqlite3_column_text);
        a.column_blob = reinterpret_cast<decltype(a.column_blob)>(&sqlite3_column_blob);
        a.column_bytes = reinterpret_cast<decltype(a.column_bytes)>(&sqlite3_column_bytes);
        a.ready = true;
        return a;
#else
        void* symSource = RTLD_DEFAULT;
        if (!dlsym(RTLD_DEFAULT, "sqlite3_open_v2") || !dlsym(RTLD_DEFAULT, "sqlite3_prepare_v2")) {
            const char* candidates[] = {"libsqlite3.so.0", "libsqlite3.so"};
            for (const char* name : candidates) {
                a.handle = dlopen(name, RTLD_LAZY | RTLD_LOCAL);
                if (a.handle) break;
            }
            if (!a.handle) return a;
            symSource = a.handle;
        }

        auto sym = [&](const char* fn) -> void* { return dlsym(symSource, fn); };
        a.open_v2 = reinterpret_cast<decltype(a.open_v2)>(sym("sqlite3_open_v2"));
        a.close_v2 = reinterpret_cast<decltype(a.close_v2)>(sym("sqlite3_close_v2"));
        a.busy_timeout = reinterpret_cast<decltype(a.busy_timeout)>(sym("sqlite3_busy_timeout"));
        a.exec = reinterpret_cast<decltype(a.exec)>(sym("sqlite3_exec"));
        a.free_mem = reinterpret_cast<decltype(a.free_mem)>(sym("sqlite3_free"));
        a.errmsg = reinterpret_cast<decltype(a.errmsg)>(sym("sqlite3_errmsg"));
        a.changes = reinterpret_cast<decltype(a.changes)>(sym("sqlite3_changes"));
        a.last_insert_rowid = reinterpret_cast<decltype(a.last_insert_rowid)>(sym("sqlite3_last_insert_rowid"));

        a.prepare_v2 = reinterpret_cast<decltype(a.prepare_v2)>(sym("sqlite3_prepare_v2"));
        a.step = reinterpret_cast<decltype(a.step)>(sym("sqlite3_step"));
        a.reset = reinterpret_cast<decltype(a.reset)>(sym("sqlite3_reset"));
        a.clear_bindings = reinterpret_cast<decltype(a.clear_bindings)>(sym("sqlite3_clear_bindings"));
        a.finalize = reinterpret_cast<decltype(a.finalize)>(sym("sqlite3_finalize"));

        a.bind_int = reinterpret_cast<decltype(a.bind_int)>(sym("sqlite3_bind_int"));
        a.bind_int64 = reinterpret_cast<decltype(a.bind_int64)>(sym("sqlite3_bind_int64"));
        a.bind_double = reinterpret_cast<decltype(a.bind_double)>(sym("sqlite3_bind_double"));
        a.bind_text = reinterpret_cast<decltype(a.bind_text)>(sym("sqlite3_bind_text"));
        a.bind_blob = reinterpret_cast<decltype(a.bind_blob)>(sym("sqlite3_bind_blob"));
        a.bind_null = reinterpret_cast<decltype(a.bind_null)>(sym("sqlite3_bind_null"));

        a.column_count = reinterpret_cast<decltype(a.column_count)>(sym("sqlite3_column_count"));
        a.column_name = reinterpret_cast<decltype(a.column_name)>(sym("sqlite3_column_name"));
        a.column_type = reinterpret_cast<decltype(a.column_type)>(sym("sqlite3_column_type"));
        a.column_int = reinterpret_cast<decltype(a.column_int)>(sym("sqlite3_column_int"));
        a.column_int64 = reinterpret_cast<decltype(a.column_int64)>(sym("sqlite3_column_int64"));
        a.column_double = reinterpret_cast<decltype(a.column_double)>(sym("sqlite3_column_double"));
        a.column_text = reinterpret_cast<decltype(a.column_text)>(sym("sqlite3_column_text"));
        a.column_blob = reinterpret_cast<decltype(a.column_blob)>(sym("sqlite3_column_blob"));
        a.column_bytes = reinterpret_cast<decltype(a.column_bytes)>(sym("sqlite3_column_bytes"));

        a.ready = a.open_v2 && a.close_v2 && a.busy_timeout && a.exec && a.free_mem && a.errmsg &&
                  a.changes && a.last_insert_rowid && a.prepare_v2 && a.step && a.reset &&
                  a.clear_bindings && a.finalize && a.bind_int && a.bind_int64 && a.bind_double &&
                  a.bind_text && a.bind_blob && a.bind_null && a.column_count && a.column_name &&
                  a.column_type && a.column_int && a.column_int64 && a.column_double &&
                  a.column_text && a.column_blob && a.column_bytes;
        return a;
#endif
    }();
    return api;
}

} // namespace

bool MxSqlDb::isRuntimeAvailable() {
    return sqliteApi().ready;
}

MxSqlDb::MxSqlDb(const std::string& path) {
    open(path);
}

MxSqlDb::~MxSqlDb() {
    close();
}

MxSqlDb::MxSqlDb(MxSqlDb&& other) noexcept
    : m_db(std::exchange(other.m_db, nullptr))
    , m_lastError(std::move(other.m_lastError)) {}

MxSqlDb& MxSqlDb::operator=(MxSqlDb&& other) noexcept {
    if (this != &other) {
        close();
        m_db = std::exchange(other.m_db, nullptr);
        m_lastError = std::move(other.m_lastError);
    }
    return *this;
}

bool MxSqlDb::open(const std::string& path) {
    close();
    const auto& api = sqliteApi();
    if (!api.ready) {
        m_lastError = "libsqlite3.so.0 nicht verfuegbar.";
        return false;
    }
    void* raw = nullptr;
    const int rc = api.open_v2(path.c_str(), &raw, kOpenReadWrite | kOpenCreate | kOpenUri | kOpenFullMutex, nullptr);
    if (rc != kSqliteOk || !raw) {
        if (raw) {
            m_db = raw;
            captureError();
            api.close_v2(raw);
            m_db = nullptr;
        } else {
            m_lastError = "sqlite3_open_v2 fehlgeschlagen.";
        }
        return false;
    }
    m_db = raw;
    api.busy_timeout(m_db, 8000);
    exec("PRAGMA journal_mode=WAL;");
    exec("PRAGMA synchronous=NORMAL;");
    exec("PRAGMA foreign_keys=ON;");
    return true;
}

void MxSqlDb::close() {
    if (m_db) {
        sqliteApi().close_v2(m_db);
        m_db = nullptr;
    }
}

void MxSqlDb::captureError() {
    if (m_db && sqliteApi().errmsg) {
        const char* e = sqliteApi().errmsg(m_db);
        m_lastError = e ? e : "";
    }
}

bool MxSqlDb::exec(std::string_view sql) {
    if (!m_db) return false;
    std::string owned(sql);
    char* errMsg = nullptr;
    const int rc = sqliteApi().exec(m_db, owned.c_str(), nullptr, nullptr, &errMsg);
    if (rc != kSqliteOk) {
        m_lastError = errMsg ? errMsg : "sqlite3_exec Fehler";
        if (errMsg) sqliteApi().free_mem(errMsg);
        return false;
    }
    if (errMsg) sqliteApi().free_mem(errMsg);
    m_lastError.clear();
    return true;
}

MxSqlStmt MxSqlDb::prepare(std::string_view sql) {
    if (!m_db) return {};
    void* stmt = nullptr;
    const int rc = sqliteApi().prepare_v2(m_db, sql.data(), static_cast<int>(sql.size()), &stmt, nullptr);
    if (rc != kSqliteOk || !stmt) {
        captureError();
        return {};
    }
    m_lastError.clear();
    return MxSqlStmt(this, stmt);
}

bool MxSqlDb::beginImmediate() { return exec("BEGIN IMMEDIATE;"); }
bool MxSqlDb::commit() { return exec("COMMIT;"); }
void MxSqlDb::rollback() { exec("ROLLBACK;"); }

int MxSqlDb::changes() const {
    return m_db ? sqliteApi().changes(m_db) : 0;
}

int64_t MxSqlDb::lastInsertRowId() const {
    return m_db ? sqliteApi().last_insert_rowid(m_db) : 0;
}

bool MxSqlDb::tableExists(std::string_view tableName) {
    auto st = prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?1 LIMIT 1;");
    if (!st.valid()) return false;
    st.bindText(1, tableName);
    return st.stepRow();
}

bool MxSqlDb::columnExists(std::string_view tableName, std::string_view columnName) {
    std::string pragma = "PRAGMA table_info(\"" + std::string(tableName) + "\");";
    auto st = prepare(pragma);
    if (!st.valid()) return false;
    while (st.stepRow()) {
        if (st.colText(1) == columnName) return true;
    }
    return false;
}

MxSqlStmt::MxSqlStmt(MxSqlDb* owner, void* stmt) noexcept
    : m_owner(owner), m_stmt(stmt) {}

MxSqlStmt::~MxSqlStmt() {
    finalize();
}

MxSqlStmt::MxSqlStmt(MxSqlStmt&& other) noexcept
    : m_owner(std::exchange(other.m_owner, nullptr))
    , m_stmt(std::exchange(other.m_stmt, nullptr)) {}

MxSqlStmt& MxSqlStmt::operator=(MxSqlStmt&& other) noexcept {
    if (this != &other) {
        finalize();
        m_owner = std::exchange(other.m_owner, nullptr);
        m_stmt = std::exchange(other.m_stmt, nullptr);
    }
    return *this;
}

void MxSqlStmt::reset() {
    if (m_stmt) {
        sqliteApi().reset(m_stmt);
        sqliteApi().clear_bindings(m_stmt);
    }
}

void MxSqlStmt::finalize() {
    if (m_stmt) {
        sqliteApi().finalize(m_stmt);
        m_stmt = nullptr;
    }
}

bool MxSqlStmt::bindInt(int idx, int val) {
    return m_stmt && sqliteApi().bind_int(m_stmt, idx, val) == kSqliteOk;
}

bool MxSqlStmt::bindInt64(int idx, int64_t val) {
    return m_stmt && sqliteApi().bind_int64(m_stmt, idx, val) == kSqliteOk;
}

bool MxSqlStmt::bindDouble(int idx, double val) {
    return m_stmt && sqliteApi().bind_double(m_stmt, idx, val) == kSqliteOk;
}

bool MxSqlStmt::bindText(int idx, std::string_view val) {
    if (!m_stmt) return false;
    const auto transient = reinterpret_cast<SqliteDestructor>(static_cast<intptr_t>(-1));
    const char* ptr = val.empty() ? "" : val.data();
    return sqliteApi().bind_text(m_stmt, idx, ptr, static_cast<int>(val.size()), transient) == kSqliteOk;
}

bool MxSqlStmt::bindBlob(int idx, const void* data, int byteLen) {
    if (!m_stmt) return false;
    const auto transient = reinterpret_cast<SqliteDestructor>(static_cast<intptr_t>(-1));
    const void* ptr = (data && byteLen > 0) ? data : "";
    return sqliteApi().bind_blob(m_stmt, idx, ptr, byteLen > 0 ? byteLen : 0, transient) == kSqliteOk;
}

bool MxSqlStmt::bindNull(int idx) {
    return m_stmt && sqliteApi().bind_null(m_stmt, idx) == kSqliteOk;
}

SqlStepStatus MxSqlStmt::stepStatus() {
    if (!m_stmt) return SqlStepStatus::Error;
    const int rc = sqliteApi().step(m_stmt);
    if (rc == kSqliteRow) {
        if (m_owner) m_owner->m_lastError.clear();
        return SqlStepStatus::Row;
    }
    if (rc == kSqliteDone) {
        if (m_owner) m_owner->m_lastError.clear();
        return SqlStepStatus::Done;
    }
    if (m_owner) m_owner->captureError();
    return SqlStepStatus::Error;
}

bool MxSqlStmt::stepRow() {
    return stepStatus() == SqlStepStatus::Row;
}

bool MxSqlStmt::stepDone() {
    const auto st = stepStatus();
    return st == SqlStepStatus::Done || st == SqlStepStatus::Row;
}

int MxSqlStmt::colCount() const {
    return m_stmt ? sqliteApi().column_count(m_stmt) : 0;
}

std::string MxSqlStmt::colName(int col) const {
    if (!m_stmt) return {};
    const char* n = sqliteApi().column_name(m_stmt, col);
    return n ? std::string(n) : std::string();
}

SqlColType MxSqlStmt::colType(int col) const {
    if (!m_stmt) return SqlColType::Null;
    return static_cast<SqlColType>(sqliteApi().column_type(m_stmt, col));
}

bool MxSqlStmt::colIsNull(int col) const {
    return colType(col) == SqlColType::Null;
}

int MxSqlStmt::colInt(int col) const {
    return m_stmt ? sqliteApi().column_int(m_stmt, col) : 0;
}

int64_t MxSqlStmt::colInt64(int col) const {
    return m_stmt ? sqliteApi().column_int64(m_stmt, col) : 0;
}

double MxSqlStmt::colDouble(int col) const {
    return m_stmt ? sqliteApi().column_double(m_stmt, col) : 0.0;
}

std::string MxSqlStmt::colText(int col) const {
    if (!m_stmt) return {};
    const unsigned char* p = sqliteApi().column_text(m_stmt, col);
    const int len = sqliteApi().column_bytes(m_stmt, col);
    if (!p || len <= 0) return {};
    return std::string(reinterpret_cast<const char*>(p), static_cast<size_t>(len));
}

std::vector<uint8_t> MxSqlStmt::colBlob(int col) const {
    if (!m_stmt) return {};
    const void* p = sqliteApi().column_blob(m_stmt, col);
    const int len = sqliteApi().column_bytes(m_stmt, col);
    if (!p || len <= 0) return {};
    const auto* bytes = static_cast<const uint8_t*>(p);
    return std::vector<uint8_t>(bytes, bytes + static_cast<size_t>(len));
}

} // namespace mx::core

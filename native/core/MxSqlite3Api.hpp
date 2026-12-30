#pragma once

#include <cstdint>
#include <string>
#include <string_view>
#include <vector>

namespace mx::core {

enum class SqlColType : int {
    Integer = 1,
    Float   = 2,
    Text    = 3,
    Blob    = 4,
    Null    = 5
};

enum class SqlStepStatus : int {
    Row   = 0,
    Done  = 1,
    Error = 2
};

class MxSqlStmt;

class MxSqlDb {
public:
    MxSqlDb() = default;
    explicit MxSqlDb(const std::string& path);
    ~MxSqlDb();

    MxSqlDb(const MxSqlDb&) = delete;
    MxSqlDb& operator=(const MxSqlDb&) = delete;
    MxSqlDb(MxSqlDb&& other) noexcept;
    MxSqlDb& operator=(MxSqlDb&& other) noexcept;

    bool open(const std::string& path);
    void close();
    bool isOpen() const noexcept { return m_db != nullptr; }
    void* rawHandle() const noexcept { return m_db; }
    const std::string& lastError() const noexcept { return m_lastError; }

    bool exec(std::string_view sql);
    MxSqlStmt prepare(std::string_view sql);

    bool beginImmediate();
    bool commit();
    void rollback();

    int changes() const;
    int64_t lastInsertRowId() const;

    bool tableExists(std::string_view tableName);
    bool columnExists(std::string_view tableName, std::string_view columnName);

    static bool isRuntimeAvailable();

private:
    friend class MxSqlStmt;
    void* m_db = nullptr;
    std::string m_lastError;
    void captureError();
};

class MxSqlStmt {
public:
    MxSqlStmt() = default;
    MxSqlStmt(MxSqlDb* owner, void* stmt) noexcept;
    ~MxSqlStmt();

    MxSqlStmt(const MxSqlStmt&) = delete;
    MxSqlStmt& operator=(const MxSqlStmt&) = delete;
    MxSqlStmt(MxSqlStmt&& other) noexcept;
    MxSqlStmt& operator=(MxSqlStmt&& other) noexcept;

    bool valid() const noexcept { return m_stmt != nullptr; }
    void reset();
    void finalize();

    bool bindInt(int idx, int val);
    bool bindInt64(int idx, int64_t val);
    bool bindDouble(int idx, double val);
    bool bindText(int idx, std::string_view val);
    bool bindBlob(int idx, const void* data, int byteLen);
    bool bindNull(int idx);

    SqlStepStatus stepStatus();
    bool stepRow();
    bool stepDone();

    int colCount() const;
    std::string colName(int col) const;
    SqlColType colType(int col) const;
    bool colIsNull(int col) const;
    int colInt(int col) const;
    int64_t colInt64(int col) const;
    double colDouble(int col) const;
    std::string colText(int col) const;
    std::vector<uint8_t> colBlob(int col) const;

private:
    MxSqlDb* m_owner = nullptr;
    void* m_stmt = nullptr;
};

} // namespace mx::core

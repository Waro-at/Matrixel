#pragma once

#include <cstdint>
#include <map>
#include <string>
#include <string_view>
#include <vector>

namespace mx::core {

class MxJsonValue {
public:
    enum class Type { Null, Bool, Int, Double, String, Array, Object };
    using Array = std::vector<MxJsonValue>;
    using Object = std::map<std::string, MxJsonValue, std::less<>>;

    MxJsonValue() noexcept = default;
    MxJsonValue(std::nullptr_t) noexcept : m_type(Type::Null) {}
    MxJsonValue(bool b) noexcept : m_type(Type::Bool), m_bool(b) {}
    MxJsonValue(int v) noexcept : m_type(Type::Int), m_int(v) {}
    MxJsonValue(int64_t v) noexcept : m_type(Type::Int), m_int(v) {}
    MxJsonValue(double v) noexcept : m_type(Type::Double), m_double(v) {}
    MxJsonValue(const char* s) : m_type(Type::String), m_str(s ? s : "") {}
    MxJsonValue(std::string s) noexcept : m_type(Type::String), m_str(std::move(s)) {}
    MxJsonValue(std::string_view sv) : m_type(Type::String), m_str(sv) {}
    MxJsonValue(Array arr) noexcept : m_type(Type::Array), m_arr(std::move(arr)) {}
    MxJsonValue(Object obj) noexcept : m_type(Type::Object), m_obj(std::move(obj)) {}

    static MxJsonValue makeArray() { return MxJsonValue(Array{}); }
    static MxJsonValue makeObject() { return MxJsonValue(Object{}); }

    Type type() const noexcept { return m_type; }
    bool isNull() const noexcept { return m_type == Type::Null; }
    bool isBool() const noexcept { return m_type == Type::Bool; }
    bool isInt() const noexcept { return m_type == Type::Int; }
    bool isNumber() const noexcept { return m_type == Type::Int || m_type == Type::Double; }
    bool isString() const noexcept { return m_type == Type::String; }
    bool isArray() const noexcept { return m_type == Type::Array; }
    bool isObject() const noexcept { return m_type == Type::Object; }

    bool toBool(bool def = false) const noexcept;
    int64_t toInt64(int64_t def = 0) const noexcept;
    double toDouble(double def = 0.0) const noexcept;
    std::string toString(std::string_view def = {}) const;

    const Array& asArray() const noexcept { return m_arr; }
    Array& asArray() noexcept { return m_arr; }
    const Object& asObject() const noexcept { return m_obj; }
    Object& asObject() noexcept { return m_obj; }

    bool contains(std::string_view key) const noexcept;
    const MxJsonValue& get(std::string_view key) const noexcept;
    void set(std::string key, MxJsonValue val);
    void push(MxJsonValue val);

    std::string dump() const;
    static MxJsonValue parse(std::string_view jsonText, bool* okOut = nullptr);

private:
    void dumpInto(std::string& out) const;

    Type m_type = Type::Null;
    bool m_bool = false;
    int64_t m_int = 0;
    double m_double = 0.0;
    std::string m_str;
    Array m_arr;
    Object m_obj;
};

} // namespace mx::core

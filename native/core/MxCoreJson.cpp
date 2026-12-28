#include "MxCoreJson.hpp"

#include <charconv>
#include <cmath>
#include <cstdio>
#include <cstdlib>

namespace mx::core {

namespace {

const MxJsonValue kNullSingleton{};

void appendUtf8(std::string& out, uint32_t cp) {
    if (cp <= 0x7F) {
        out.push_back(static_cast<char>(cp));
    } else if (cp <= 0x7FF) {
        out.push_back(static_cast<char>(0xC0 | ((cp >> 6) & 0x1F)));
        out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
    } else if (cp <= 0xFFFF) {
        out.push_back(static_cast<char>(0xE0 | ((cp >> 12) & 0x0F)));
        out.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
        out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
    } else if (cp <= 0x10FFFF) {
        out.push_back(static_cast<char>(0xF0 | ((cp >> 18) & 0x07)));
        out.push_back(static_cast<char>(0x80 | ((cp >> 12) & 0x3F)));
        out.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
        out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
    }
}

void appendEscapedString(std::string& out, std::string_view s) {
    out.push_back('"');
    for (unsigned char c : s) {
        switch (c) {
            case '"':  out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\b': out += "\\b"; break;
            case '\f': out += "\\f"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if (c < 0x20) {
                    char buf[8];
                    std::snprintf(buf, sizeof(buf), "\\u%04x", static_cast<unsigned>(c));
                    out += buf;
                } else {
                    out.push_back(static_cast<char>(c));
                }
                break;
        }
    }
    out.push_back('"');
}

struct JsonParser {
    std::string_view src;
    size_t pos = 0;
    bool ok = true;

    void skipWs() {
        while (pos < src.size()) {
            const char c = src[pos];
            if (c == ' ' || c == '\t' || c == '\r' || c == '\n') ++pos;
            else break;
        }
    }

    bool parseHex4(uint16_t& outHex) {
        if (pos + 4 > src.size()) return false;
        uint16_t v = 0;
        for (int i = 0; i < 4; ++i) {
            const char c = src[pos++];
            v <<= 4;
            if (c >= '0' && c <= '9') v |= static_cast<uint16_t>(c - '0');
            else if (c >= 'a' && c <= 'f') v |= static_cast<uint16_t>(10 + c - 'a');
            else if (c >= 'A' && c <= 'F') v |= static_cast<uint16_t>(10 + c - 'A');
            else return false;
        }
        outHex = v;
        return true;
    }

    std::string parseString() {
        std::string res;
        if (pos >= src.size() || src[pos] != '"') { ok = false; return res; }
        ++pos;
        while (pos < src.size()) {
            const char c = src[pos++];
            if (c == '"') return res;
            if (c == '\\') {
                if (pos >= src.size()) { ok = false; return res; }
                const char esc = src[pos++];
                switch (esc) {
                    case '"':  res.push_back('"'); break;
                    case '\\': res.push_back('\\'); break;
                    case '/':  res.push_back('/'); break;
                    case 'b':  res.push_back('\b'); break;
                    case 'f':  res.push_back('\f'); break;
                    case 'n':  res.push_back('\n'); break;
                    case 'r':  res.push_back('\r'); break;
                    case 't':  res.push_back('\t'); break;
                    case 'u': {
                        uint16_t h1 = 0;
                        if (!parseHex4(h1)) { ok = false; return res; }
                        uint32_t cp = h1;
                        if (h1 >= 0xD800 && h1 <= 0xDBFF && pos + 2 <= src.size() &&
                            src[pos] == '\\' && src[pos + 1] == 'u') {
                            pos += 2;
                            uint16_t h2 = 0;
                            if (!parseHex4(h2)) { ok = false; return res; }
                            if (h2 >= 0xDC00 && h2 <= 0xDFFF) {
                                cp = 0x10000u + (((static_cast<uint32_t>(h1) - 0xD800u) << 10) |
                                                 (static_cast<uint32_t>(h2) - 0xDC00u));
                            }
                        }
                        appendUtf8(res, cp);
                        break;
                    }
                    default:
                        ok = false;
                        return res;
                }
            } else {
                res.push_back(c);
            }
        }
        ok = false;
        return res;
    }

    MxJsonValue parseNumber() {
        const size_t start = pos;
        bool isFloat = false;
        if (pos < src.size() && src[pos] == '-') ++pos;
        while (pos < src.size() && src[pos] >= '0' && src[pos] <= '9') ++pos;
        if (pos < src.size() && src[pos] == '.') {
            isFloat = true;
            ++pos;
            while (pos < src.size() && src[pos] >= '0' && src[pos] <= '9') ++pos;
        }
        if (pos < src.size() && (src[pos] == 'e' || src[pos] == 'E')) {
            isFloat = true;
            ++pos;
            if (pos < src.size() && (src[pos] == '+' || src[pos] == '-')) ++pos;
            while (pos < src.size() && src[pos] >= '0' && src[pos] <= '9') ++pos;
        }
        const std::string_view token = src.substr(start, pos - start);
        if (token.empty() || token == "-") { ok = false; return {}; }
        if (!isFloat) {
            int64_t iv = 0;
            auto [ptr, ec] = std::from_chars(token.data(), token.data() + token.size(), iv);
            if (ec == std::errc{} && ptr == token.data() + token.size()) {
                return MxJsonValue(iv);
            }
        }
        std::string tmp(token);
        char* endPtr = nullptr;
        const double dv = std::strtod(tmp.c_str(), &endPtr);
        if (!endPtr || *endPtr != '\0') { ok = false; return {}; }
        return MxJsonValue(dv);
    }

    MxJsonValue parseValue(int depth) {
        if (depth > 96) { ok = false; return {}; }
        skipWs();
        if (pos >= src.size()) { ok = false; return {}; }
        const char c = src[pos];
        if (c == 'n') {
            if (src.substr(pos, 4) == "null") { pos += 4; return MxJsonValue(nullptr); }
            ok = false; return {};
        }
        if (c == 't') {
            if (src.substr(pos, 4) == "true") { pos += 4; return MxJsonValue(true); }
            ok = false; return {};
        }
        if (c == 'f') {
            if (src.substr(pos, 5) == "false") { pos += 5; return MxJsonValue(false); }
            ok = false; return {};
        }
        if (c == '"') return MxJsonValue(parseString());
        if (c == '[') {
            ++pos;
            MxJsonValue::Array arr;
            skipWs();
            if (pos < src.size() && src[pos] == ']') { ++pos; return MxJsonValue(std::move(arr)); }
            while (ok && pos < src.size()) {
                arr.push_back(parseValue(depth + 1));
                if (!ok) return {};
                skipWs();
                if (pos < src.size() && src[pos] == ',') { ++pos; continue; }
                if (pos < src.size() && src[pos] == ']') { ++pos; return MxJsonValue(std::move(arr)); }
                ok = false; return {};
            }
            ok = false; return {};
        }
        if (c == '{') {
            ++pos;
            MxJsonValue::Object obj;
            skipWs();
            if (pos < src.size() && src[pos] == '}') { ++pos; return MxJsonValue(std::move(obj)); }
            while (ok && pos < src.size()) {
                skipWs();
                if (pos >= src.size() || src[pos] != '"') { ok = false; return {}; }
                std::string key = parseString();
                if (!ok) return {};
                skipWs();
                if (pos >= src.size() || src[pos] != ':') { ok = false; return {}; }
                ++pos;
                MxJsonValue val = parseValue(depth + 1);
                if (!ok) return {};
                obj[std::move(key)] = std::move(val);
                skipWs();
                if (pos < src.size() && src[pos] == ',') { ++pos; continue; }
                if (pos < src.size() && src[pos] == '}') { ++pos; return MxJsonValue(std::move(obj)); }
                ok = false; return {};
            }
            ok = false; return {};
        }
        if (c == '-' || (c >= '0' && c <= '9')) return parseNumber();
        ok = false;
        return {};
    }
};

} // namespace

bool MxJsonValue::toBool(bool def) const noexcept {
    if (m_type == Type::Bool) return m_bool;
    if (m_type == Type::Int) return m_int != 0;
    return def;
}

int64_t MxJsonValue::toInt64(int64_t def) const noexcept {
    if (m_type == Type::Int) return m_int;
    if (m_type == Type::Double) return static_cast<int64_t>(m_double);
    if (m_type == Type::Bool) return m_bool ? 1 : 0;
    if (m_type == Type::String && !m_str.empty()) {
        int64_t v = 0;
        auto [p, ec] = std::from_chars(m_str.data(), m_str.data() + m_str.size(), v);
        if (ec == std::errc{} && p == m_str.data() + m_str.size()) return v;
    }
    return def;
}

double MxJsonValue::toDouble(double def) const noexcept {
    if (m_type == Type::Double) return m_double;
    if (m_type == Type::Int) return static_cast<double>(m_int);
    return def;
}

std::string MxJsonValue::toString(std::string_view def) const {
    if (m_type == Type::String) return m_str;
    if (m_type == Type::Int) return std::to_string(m_int);
    if (m_type == Type::Bool) return m_bool ? "true" : "false";
    return std::string(def);
}

bool MxJsonValue::contains(std::string_view key) const noexcept {
    if (m_type != Type::Object) return false;
    return m_obj.find(key) != m_obj.end();
}

const MxJsonValue& MxJsonValue::get(std::string_view key) const noexcept {
    if (m_type != Type::Object) return kNullSingleton;
    auto it = m_obj.find(key);
    return it != m_obj.end() ? it->second : kNullSingleton;
}

void MxJsonValue::set(std::string key, MxJsonValue val) {
    if (m_type != Type::Object) {
        m_type = Type::Object;
        m_obj.clear();
    }
    m_obj[std::move(key)] = std::move(val);
}

void MxJsonValue::push(MxJsonValue val) {
    if (m_type != Type::Array) {
        m_type = Type::Array;
        m_arr.clear();
    }
    m_arr.push_back(std::move(val));
}

void MxJsonValue::dumpInto(std::string& out) const {
    switch (m_type) {
        case Type::Null:   out += "null"; break;
        case Type::Bool:   out += (m_bool ? "true" : "false"); break;
        case Type::Int:    out += std::to_string(m_int); break;
        case Type::Double: {
            if (!std::isfinite(m_double)) { out += "null"; break; }
            char buf[64];
            std::snprintf(buf, sizeof(buf), "%.15g", m_double);
            out += buf;
            break;
        }
        case Type::String: appendEscapedString(out, m_str); break;
        case Type::Array: {
            out.push_back('[');
            for (size_t i = 0; i < m_arr.size(); ++i) {
                if (i > 0) out.push_back(',');
                m_arr[i].dumpInto(out);
            }
            out.push_back(']');
            break;
        }
        case Type::Object: {
            out.push_back('{');
            bool first = true;
            for (const auto& [k, v] : m_obj) {
                if (!first) out.push_back(',');
                first = false;
                appendEscapedString(out, k);
                out.push_back(':');
                v.dumpInto(out);
            }
            out.push_back('}');
            break;
        }
    }
}

std::string MxJsonValue::dump() const {
    std::string out;
    out.reserve(256);
    dumpInto(out);
    return out;
}

MxJsonValue MxJsonValue::parse(std::string_view jsonText, bool* okOut) {
    JsonParser p{jsonText, 0, true};
    MxJsonValue v = p.parseValue(0);
    p.skipWs();
    if (p.pos != jsonText.size()) p.ok = false;
    if (okOut) *okOut = p.ok;
    return p.ok ? v : MxJsonValue{};
}

} // namespace mx::core

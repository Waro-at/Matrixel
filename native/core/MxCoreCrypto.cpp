#include "MxCoreCrypto.hpp"
#if defined(MX_PORTABLE_CRYPTO) || defined(__ANDROID__)
#include "MxCorePortableCrypto.hpp"
#include "MxCorePortableX25519.hpp"
#endif

#include <chrono>
#include <cstdio>
#include <cstring>
#include <dlfcn.h>
#include <mutex>
#include <unordered_map>

namespace mx::core {

namespace {

constexpr int kPbkdf2Iterations = 100000;
constexpr int kIvBytes = 12;
constexpr int kTagBytes = 16;
constexpr int kKeyBytes = 32;
constexpr int kEvpCtrlGcmSetIvLen = 0x9;
constexpr int kEvpCtrlGcmGetTag = 0x10;
constexpr int kEvpCtrlGcmSetTag = 0x11;
constexpr int kEvpPkeyX25519 = 1034; // NID_X25519 in OpenSSL 3
constexpr const char* kDomainSalt = "matrixel-e2ee-v1-salt";

#if !defined(MX_PORTABLE_CRYPTO) && !defined(__ANDROID__)
struct CryptoDynApi {
    void* handle = nullptr;
    const void* (*EVP_sha256)() = nullptr;
    const void* (*EVP_aes_256_gcm)() = nullptr;
    int (*EVP_Digest)(const void*, size_t, unsigned char*, unsigned int*, const void*, void*) = nullptr;
    int (*PKCS5_PBKDF2_HMAC)(const char*, int, const unsigned char*, int, int, const void*, int, unsigned char*) = nullptr;
    void* (*EVP_CIPHER_CTX_new)() = nullptr;
    void (*EVP_CIPHER_CTX_free)(void*) = nullptr;
    int (*EVP_EncryptInit_ex)(void*, const void*, void*, const unsigned char*, const unsigned char*) = nullptr;
    int (*EVP_EncryptUpdate)(void*, unsigned char*, int*, const unsigned char*, int) = nullptr;
    int (*EVP_EncryptFinal_ex)(void*, unsigned char*, int*) = nullptr;
    int (*EVP_DecryptInit_ex)(void*, const void*, void*, const unsigned char*, const unsigned char*) = nullptr;
    int (*EVP_DecryptUpdate)(void*, unsigned char*, int*, const unsigned char*, int) = nullptr;
    int (*EVP_DecryptFinal_ex)(void*, unsigned char*, int*) = nullptr;
    int (*EVP_CIPHER_CTX_ctrl)(void*, int, int, void*) = nullptr;
    int (*RAND_bytes)(unsigned char*, int) = nullptr;

    void* (*EVP_PKEY_CTX_new_id)(int, void*) = nullptr;
    void* (*EVP_PKEY_CTX_new)(void*, void*) = nullptr;
    void (*EVP_PKEY_CTX_free)(void*) = nullptr;
    void (*EVP_PKEY_free)(void*) = nullptr;
    int (*EVP_PKEY_keygen_init)(void*) = nullptr;
    int (*EVP_PKEY_keygen)(void*, void**) = nullptr;
    int (*EVP_PKEY_get_raw_public_key)(const void*, unsigned char*, size_t*) = nullptr;
    int (*EVP_PKEY_get_raw_private_key)(const void*, unsigned char*, size_t*) = nullptr;
    void* (*EVP_PKEY_new_raw_public_key)(int, void*, const unsigned char*, size_t) = nullptr;
    void* (*EVP_PKEY_new_raw_private_key)(int, void*, const unsigned char*, size_t) = nullptr;
    int (*EVP_PKEY_derive_init)(void*) = nullptr;
    int (*EVP_PKEY_derive_set_peer)(void*, void*) = nullptr;
    int (*EVP_PKEY_derive)(void*, unsigned char*, size_t*) = nullptr;
    bool ready = false;
};

const CryptoDynApi& cryptoApi() {
    static CryptoDynApi api = []() {
        CryptoDynApi a;
        const char* libs[] = {"libcrypto.so.3", "libcrypto.so.1.1", "libcrypto.so"};
        for (const char* name : libs) {
            a.handle = dlopen(name, RTLD_LAZY | RTLD_LOCAL);
            if (a.handle) break;
        }
        if (!a.handle) return a;
        auto sym = [&](const char* fn) -> void* { return dlsym(a.handle, fn); };
        a.EVP_sha256 = reinterpret_cast<decltype(a.EVP_sha256)>(sym("EVP_sha256"));
        a.EVP_aes_256_gcm = reinterpret_cast<decltype(a.EVP_aes_256_gcm)>(sym("EVP_aes_256_gcm"));
        a.EVP_Digest = reinterpret_cast<decltype(a.EVP_Digest)>(sym("EVP_Digest"));
        a.PKCS5_PBKDF2_HMAC = reinterpret_cast<decltype(a.PKCS5_PBKDF2_HMAC)>(sym("PKCS5_PBKDF2_HMAC"));
        a.EVP_CIPHER_CTX_new = reinterpret_cast<decltype(a.EVP_CIPHER_CTX_new)>(sym("EVP_CIPHER_CTX_new"));
        a.EVP_CIPHER_CTX_free = reinterpret_cast<decltype(a.EVP_CIPHER_CTX_free)>(sym("EVP_CIPHER_CTX_free"));
        a.EVP_EncryptInit_ex = reinterpret_cast<decltype(a.EVP_EncryptInit_ex)>(sym("EVP_EncryptInit_ex"));
        a.EVP_EncryptUpdate = reinterpret_cast<decltype(a.EVP_EncryptUpdate)>(sym("EVP_EncryptUpdate"));
        a.EVP_EncryptFinal_ex = reinterpret_cast<decltype(a.EVP_EncryptFinal_ex)>(sym("EVP_EncryptFinal_ex"));
        a.EVP_DecryptInit_ex = reinterpret_cast<decltype(a.EVP_DecryptInit_ex)>(sym("EVP_DecryptInit_ex"));
        a.EVP_DecryptUpdate = reinterpret_cast<decltype(a.EVP_DecryptUpdate)>(sym("EVP_DecryptUpdate"));
        a.EVP_DecryptFinal_ex = reinterpret_cast<decltype(a.EVP_DecryptFinal_ex)>(sym("EVP_DecryptFinal_ex"));
        a.EVP_CIPHER_CTX_ctrl = reinterpret_cast<decltype(a.EVP_CIPHER_CTX_ctrl)>(sym("EVP_CIPHER_CTX_ctrl"));
        a.RAND_bytes = reinterpret_cast<decltype(a.RAND_bytes)>(sym("RAND_bytes"));

        a.EVP_PKEY_CTX_new_id = reinterpret_cast<decltype(a.EVP_PKEY_CTX_new_id)>(sym("EVP_PKEY_CTX_new_id"));
        a.EVP_PKEY_CTX_new = reinterpret_cast<decltype(a.EVP_PKEY_CTX_new)>(sym("EVP_PKEY_CTX_new"));
        a.EVP_PKEY_CTX_free = reinterpret_cast<decltype(a.EVP_PKEY_CTX_free)>(sym("EVP_PKEY_CTX_free"));
        a.EVP_PKEY_free = reinterpret_cast<decltype(a.EVP_PKEY_free)>(sym("EVP_PKEY_free"));
        a.EVP_PKEY_keygen_init = reinterpret_cast<decltype(a.EVP_PKEY_keygen_init)>(sym("EVP_PKEY_keygen_init"));
        a.EVP_PKEY_keygen = reinterpret_cast<decltype(a.EVP_PKEY_keygen)>(sym("EVP_PKEY_keygen"));
        a.EVP_PKEY_get_raw_public_key = reinterpret_cast<decltype(a.EVP_PKEY_get_raw_public_key)>(sym("EVP_PKEY_get_raw_public_key"));
        a.EVP_PKEY_get_raw_private_key = reinterpret_cast<decltype(a.EVP_PKEY_get_raw_private_key)>(sym("EVP_PKEY_get_raw_private_key"));
        a.EVP_PKEY_new_raw_public_key = reinterpret_cast<decltype(a.EVP_PKEY_new_raw_public_key)>(sym("EVP_PKEY_new_raw_public_key"));
        a.EVP_PKEY_new_raw_private_key = reinterpret_cast<decltype(a.EVP_PKEY_new_raw_private_key)>(sym("EVP_PKEY_new_raw_private_key"));
        a.EVP_PKEY_derive_init = reinterpret_cast<decltype(a.EVP_PKEY_derive_init)>(sym("EVP_PKEY_derive_init"));
        a.EVP_PKEY_derive_set_peer = reinterpret_cast<decltype(a.EVP_PKEY_derive_set_peer)>(sym("EVP_PKEY_derive_set_peer"));
        a.EVP_PKEY_derive = reinterpret_cast<decltype(a.EVP_PKEY_derive)>(sym("EVP_PKEY_derive"));

        a.ready = a.EVP_sha256 && a.EVP_aes_256_gcm && a.EVP_Digest && a.PKCS5_PBKDF2_HMAC &&
                  a.EVP_CIPHER_CTX_new && a.EVP_CIPHER_CTX_free && a.EVP_EncryptInit_ex &&
                  a.EVP_EncryptUpdate && a.EVP_EncryptFinal_ex && a.EVP_DecryptInit_ex &&
                  a.EVP_DecryptUpdate && a.EVP_DecryptFinal_ex && a.EVP_CIPHER_CTX_ctrl && a.RAND_bytes;
        return a;
    }();
    return api;
}

#endif

std::vector<uint8_t> deriveKey256(std::string_view passphrase) {
    const std::string clean = MxCoreCrypto::trim(passphrase);
    if (clean.empty()) return {};

    static std::mutex cacheMtx;
    static std::unordered_map<std::string, std::vector<uint8_t>> cache;
    {
        std::lock_guard<std::mutex> lk(cacheMtx);
        auto it = cache.find(clean);
        if (it != cache.end()) return it->second;
    }

    std::vector<uint8_t> out(kKeyBytes, 0);
#if defined(MX_PORTABLE_CRYPTO) || defined(__ANDROID__)
    portable::pbkdf2HmacSha256(
        reinterpret_cast<const uint8_t*>(clean.data()), clean.size(),
        reinterpret_cast<const uint8_t*>(kDomainSalt), std::strlen(kDomainSalt),
        static_cast<uint32_t>(kPbkdf2Iterations), out.data(), kKeyBytes);
#else
    const auto& api = cryptoApi();
    if (!api.ready) return {};
    const int rc = api.PKCS5_PBKDF2_HMAC(
        clean.data(), static_cast<int>(clean.size()),
        reinterpret_cast<const unsigned char*>(kDomainSalt),
        static_cast<int>(std::strlen(kDomainSalt)),
        kPbkdf2Iterations, api.EVP_sha256(), kKeyBytes, out.data());
    if (rc != 1) return {};
#endif

    std::lock_guard<std::mutex> lk(cacheMtx);
    if (cache.size() >= 16) cache.clear();
    cache[clean] = out;
    return out;
}

} // namespace

std::string MxCoreCrypto::trim(std::string_view sv) {
    size_t b = 0;
    size_t e = sv.size();
    while (b < e && (sv[b] == ' ' || sv[b] == '\t' || sv[b] == '\r' || sv[b] == '\n')) ++b;
    while (e > b && (sv[e - 1] == ' ' || sv[e - 1] == '\t' || sv[e - 1] == '\r' || sv[e - 1] == '\n')) --e;
    return std::string(sv.substr(b, e - b));
}

int64_t MxCoreCrypto::nowMs() {
    using namespace std::chrono;
    return duration_cast<milliseconds>(system_clock::now().time_since_epoch()).count();
}

std::string MxCoreCrypto::base64Encode(const uint8_t* data, size_t len) {
    static constexpr char kTbl[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    std::string out;
    out.reserve(((len + 2) / 3) * 4);
    for (size_t i = 0; i < len; i += 3) {
        const uint32_t b0 = data[i];
        const uint32_t b1 = (i + 1 < len) ? data[i + 1] : 0;
        const uint32_t b2 = (i + 2 < len) ? data[i + 2] : 0;
        const uint32_t triple = (b0 << 16) | (b1 << 8) | b2;
        out.push_back(kTbl[(triple >> 18) & 0x3F]);
        out.push_back(kTbl[(triple >> 12) & 0x3F]);
        out.push_back((i + 1 < len) ? kTbl[(triple >> 6) & 0x3F] : '=');
        out.push_back((i + 2 < len) ? kTbl[triple & 0x3F] : '=');
    }
    return out;
}

std::vector<uint8_t> MxCoreCrypto::base64Decode(std::string_view b64) {
    auto valOf = [](unsigned char c) -> int {
        if (c >= 'A' && c <= 'Z') return c - 'A';
        if (c >= 'a' && c <= 'z') return 26 + (c - 'a');
        if (c >= '0' && c <= '9') return 52 + (c - '0');
        if (c == '+') return 62;
        if (c == '/') return 63;
        return -1;
    };
    std::vector<uint8_t> out;
    out.reserve((b64.size() * 3) / 4);
    uint32_t buf = 0;
    int bits = 0;
    for (unsigned char c : b64) {
        if (c == '=') break;
        const int v = valOf(c);
        if (v < 0) continue;
        buf = (buf << 6) | static_cast<uint32_t>(v);
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out.push_back(static_cast<uint8_t>((buf >> bits) & 0xFF));
        }
    }
    return out;
}

std::string MxCoreCrypto::sha256Hex(std::string_view data, bool upperCase) {
    unsigned char md[32]{};
#if defined(MX_PORTABLE_CRYPTO) || defined(__ANDROID__)
    portable::sha256(reinterpret_cast<const uint8_t*>(data.data()), data.size(), md);
#else
    const auto& api = cryptoApi();
    if (!api.ready) return {};
    unsigned int mdLen = 0;
    if (api.EVP_Digest(data.data(), data.size(), md, &mdLen, api.EVP_sha256(), nullptr) != 1 || mdLen != 32) {
        return {};
    }
#endif
    const char* fmt = upperCase ? "%02X" : "%02x";
    std::string hex;
    hex.reserve(64);
    char buf[4];
    for (int i = 0; i < 32; ++i) {
        std::snprintf(buf, sizeof(buf), fmt, md[i]);
        hex += buf;
    }
    return hex;
}

std::string MxCoreCrypto::randomUuidV4() {
    uint8_t b[16]{};
#if defined(MX_PORTABLE_CRYPTO) || defined(__ANDROID__)
    if (!portable::randomBytes(b, 16)) {
        const uint64_t t = static_cast<uint64_t>(nowMs());
        std::memcpy(b, &t, 8);
    }
#else
    const auto& api = cryptoApi();
    if (!api.ready || api.RAND_bytes(b, 16) != 1) {
        const uint64_t t = static_cast<uint64_t>(nowMs());
        std::memcpy(b, &t, 8);
    }
#endif
    b[6] = static_cast<uint8_t>((b[6] & 0x0F) | 0x40);
    b[8] = static_cast<uint8_t>((b[8] & 0x3F) | 0x80);
    char out[40];
    std::snprintf(out, sizeof(out),
                  "%02x%02x%02x%02x-%02x%02x-%02x%02x-%02x%02x-%02x%02x%02x%02x%02x%02x",
                  b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7],
                  b[8], b[9], b[10], b[11], b[12], b[13], b[14], b[15]);
    return std::string(out);
}

bool MxCoreCrypto::isEncryptedText(std::string_view raw) {
    return raw.size() >= 8 && raw.substr(0, 8) == kE2eePrefix;
}

std::string MxCoreCrypto::encryptText(std::string_view plainText, std::string_view passphrase) {
    if (plainText.empty() || isEncryptedText(plainText)) return std::string(plainText);
    const std::vector<uint8_t> key = deriveKey256(passphrase);
    if (key.size() != kKeyBytes) return {};
    uint8_t iv[kIvBytes]{};
    std::vector<uint8_t> cipherAndTag(plainText.size() + kTagBytes, 0);
#if defined(MX_PORTABLE_CRYPTO) || defined(__ANDROID__)
    if (!portable::randomBytes(iv, kIvBytes)) return {};
    if (!portable::aes256GcmEncrypt(
            key.data(), iv,
            reinterpret_cast<const uint8_t*>(plainText.data()), plainText.size(),
            cipherAndTag.data(), cipherAndTag.data() + plainText.size())) {
        return {};
    }
#else
    const auto& api = cryptoApi();
    if (!api.ready || api.RAND_bytes(iv, kIvBytes) != 1) return {};
    void* ctx = api.EVP_CIPHER_CTX_new();
    if (!ctx) return {};
    int out1 = 0, out2 = 0;
    const bool ok =
        api.EVP_EncryptInit_ex(ctx, api.EVP_aes_256_gcm(), nullptr, nullptr, nullptr) == 1 &&
        api.EVP_CIPHER_CTX_ctrl(ctx, kEvpCtrlGcmSetIvLen, kIvBytes, nullptr) == 1 &&
        api.EVP_EncryptInit_ex(ctx, nullptr, nullptr, key.data(), iv) == 1 &&
        api.EVP_EncryptUpdate(ctx, cipherAndTag.data(), &out1,
                              reinterpret_cast<const unsigned char*>(plainText.data()),
                              static_cast<int>(plainText.size())) == 1 &&
        api.EVP_EncryptFinal_ex(ctx, cipherAndTag.data() + out1, &out2) == 1 &&
        api.EVP_CIPHER_CTX_ctrl(ctx, kEvpCtrlGcmGetTag, kTagBytes, cipherAndTag.data() + out1 + out2) == 1;
    api.EVP_CIPHER_CTX_free(ctx);
    if (!ok) return {};
    cipherAndTag.resize(static_cast<size_t>(out1 + out2 + kTagBytes));
#endif
    return std::string(kE2eePrefix) + base64Encode(iv, kIvBytes) + ":" +
           base64Encode(cipherAndTag.data(), cipherAndTag.size());
}

std::string MxCoreCrypto::decryptText(std::string_view cipherText, std::string_view passphrase, bool* okOut) {
    if (okOut) *okOut = false;
    if (!isEncryptedText(cipherText)) {
        if (okOut) *okOut = true;
        return std::string(cipherText);
    }
    const std::vector<uint8_t> key = deriveKey256(passphrase);
    if (key.size() != kKeyBytes) return {};
#if !defined(MX_PORTABLE_CRYPTO) && !defined(__ANDROID__)
    const auto& api = cryptoApi();
    if (!api.ready) return {};
#endif

    std::string current(cipherText);
    for (int stage = 0; stage < 3; ++stage) {
        if (!isEncryptedText(current)) break;
        const std::string_view rest = std::string_view(current).substr(8);
        const size_t sep = rest.find(':');
        if (sep == std::string_view::npos || sep == 0) return {};

        const std::vector<uint8_t> iv = base64Decode(rest.substr(0, sep));
        const std::vector<uint8_t> combined = base64Decode(rest.substr(sep + 1));
        if (iv.size() != kIvBytes || combined.size() < kTagBytes) return {};

        const size_t cipherLen = combined.size() - kTagBytes;
        std::vector<uint8_t> tag(combined.end() - kTagBytes, combined.end());
        std::vector<uint8_t> plainBuf(cipherLen + 1, 0);

#if defined(MX_PORTABLE_CRYPTO) || defined(__ANDROID__)
        if (!portable::aes256GcmDecrypt(
                key.data(), iv.data(), combined.data(), cipherLen, tag.data(), plainBuf.data())) {
            return {};
        }
        current.assign(reinterpret_cast<const char*>(plainBuf.data()), cipherLen);
#else
        void* ctx = api.EVP_CIPHER_CTX_new();
        if (!ctx) return {};

        int out1 = 0, out2 = 0;
        const bool stepOk =
            api.EVP_DecryptInit_ex(ctx, api.EVP_aes_256_gcm(), nullptr, nullptr, nullptr) == 1 &&
            api.EVP_CIPHER_CTX_ctrl(ctx, kEvpCtrlGcmSetIvLen, kIvBytes, nullptr) == 1 &&
            api.EVP_DecryptInit_ex(ctx, nullptr, nullptr, key.data(), iv.data()) == 1 &&
            (cipherLen == 0 || api.EVP_DecryptUpdate(ctx, plainBuf.data(), &out1,
                                                     combined.data(), static_cast<int>(cipherLen)) == 1) &&
            api.EVP_CIPHER_CTX_ctrl(ctx, kEvpCtrlGcmSetTag, kTagBytes, tag.data()) == 1 &&
            api.EVP_DecryptFinal_ex(ctx, plainBuf.data() + out1, &out2) == 1;
        api.EVP_CIPHER_CTX_free(ctx);
        if (!stepOk) return {};

        current.assign(reinterpret_cast<const char*>(plainBuf.data()), static_cast<size_t>(out1 + out2));
#endif
    }
    if (okOut) *okOut = true;
    return current;
}

std::string MxCoreCrypto::decryptWithCandidates(std::string_view cipherText,
                                                const std::vector<std::string>& candidates,
                                                bool* okOut) {
    if (okOut) *okOut = false;
    if (!isEncryptedText(cipherText)) {
        if (okOut) *okOut = true;
        return std::string(cipherText);
    }
    for (const std::string& c : candidates) {
        if (trim(c).empty()) continue;
        bool ok = false;
        std::string plain = decryptText(cipherText, c, &ok);
        if (ok) {
            if (okOut) *okOut = true;
            return plain;
        }
    }
    return {};
}

std::string MxCoreCrypto::computeKeyCheckId(std::string_view passphrase) {
    const std::string clean = trim(passphrase);
    if (clean.empty()) return {};
    const std::string hex = sha256Hex("matrixel-e2ee-check-v1:" + clean, true);
    return hex.size() >= 4 ? ("#" + hex.substr(0, 4)) : std::string();
}

std::string MxCoreCrypto::createSealCanary(std::string_view userId,
                                           std::string_view keyId,
                                           std::string_view passphrase) {
    const std::string clean = trim(passphrase);
    if (clean.empty()) return {};
    std::string kid = trim(keyId);
    for (char& ch : kid) if (ch >= 'a' && ch <= 'z') ch = static_cast<char>(ch - 'a' + 'A');
    return encryptText("matrixel-seal-v1:" + trim(userId) + ":" + kid, clean);
}

bool MxCoreCrypto::verifySealCanary(std::string_view canaryCipher, std::string_view passphrase) {
    bool ok = false;
    const std::string plain = decryptText(canaryCipher, passphrase, &ok);
    return ok && (plain.rfind("matrixel-seal-v1:", 0) == 0 || plain.rfind("matrixel-seal-v4:", 0) == 0);
}

X25519KeyPair MxCoreCrypto::generateX25519KeyPair() {
    X25519KeyPair out;
#if defined(MX_PORTABLE_CRYPTO) || defined(__ANDROID__)
    uint8_t priv[32]{}, pub[32]{};
    if (!portable::randomBytes(priv, 32)) return out;
    portable::x25519PublicFromPrivate(priv, pub);
    out.publicKeyB64 = base64Encode(pub, 32);
    out.privateKeyB64 = base64Encode(priv, 32);
    return out;
#else
    const auto& api = cryptoApi();
    if (!api.EVP_PKEY_CTX_new_id || !api.EVP_PKEY_keygen_init || !api.EVP_PKEY_keygen ||
        !api.EVP_PKEY_get_raw_public_key || !api.EVP_PKEY_get_raw_private_key) {
        return out;
    }
    void* pctx = api.EVP_PKEY_CTX_new_id(kEvpPkeyX25519, nullptr);
    if (!pctx) return out;
    void* pkey = nullptr;
    if (api.EVP_PKEY_keygen_init(pctx) == 1 && api.EVP_PKEY_keygen(pctx, &pkey) == 1 && pkey) {
        uint8_t pub[32]{}, priv[32]{};
        size_t pubLen = sizeof(pub), privLen = sizeof(priv);
        if (api.EVP_PKEY_get_raw_public_key(pkey, pub, &pubLen) == 1 &&
            api.EVP_PKEY_get_raw_private_key(pkey, priv, &privLen) == 1 &&
            pubLen == 32 && privLen == 32) {
            out.publicKeyB64 = base64Encode(pub, 32);
            out.privateKeyB64 = base64Encode(priv, 32);
        }
        api.EVP_PKEY_free(pkey);
    }
    api.EVP_PKEY_CTX_free(pctx);
    return out;
#endif
}

std::string MxCoreCrypto::wrapSecretForRecipient(std::string_view secretPlain, std::string_view recipientPubKeyB64) {
    if (secretPlain.empty()) return {};
    const std::vector<uint8_t> peerPubBytes = base64Decode(recipientPubKeyB64);
    if (peerPubBytes.size() != 32) return {};
#if defined(MX_PORTABLE_CRYPTO) || defined(__ANDROID__)
    const X25519KeyPair eph = generateX25519KeyPair();
    const std::vector<uint8_t> ephPrivBytes = base64Decode(eph.privateKeyB64);
    if (ephPrivBytes.size() != 32) return {};
    uint8_t shared[32]{};
    portable::x25519ScalarMult(ephPrivBytes.data(), peerPubBytes.data(), shared);
    const std::string derivedPass = sha256Hex(std::string_view(reinterpret_cast<const char*>(shared), 32), false);
    const std::string innerCipher = encryptText(secretPlain, derivedPass);
    if (innerCipher.empty()) return {};
    return std::string(kWrapPrefix) + eph.publicKeyB64 + ":" + innerCipher;
#else
    const auto& api = cryptoApi();
    if (!api.EVP_PKEY_new_raw_public_key || !api.EVP_PKEY_derive) return {};

    const X25519KeyPair eph = generateX25519KeyPair();
    const std::vector<uint8_t> ephPrivBytes = base64Decode(eph.privateKeyB64);
    if (ephPrivBytes.size() != 32) return {};

    void* ephKey = api.EVP_PKEY_new_raw_private_key(kEvpPkeyX25519, nullptr, ephPrivBytes.data(), 32);
    void* peerKey = api.EVP_PKEY_new_raw_public_key(kEvpPkeyX25519, nullptr, peerPubBytes.data(), 32);
    if (!ephKey || !peerKey) {
        if (ephKey) api.EVP_PKEY_free(ephKey);
        if (peerKey) api.EVP_PKEY_free(peerKey);
        return {};
    }

    void* dctx = api.EVP_PKEY_CTX_new(ephKey, nullptr);
    uint8_t shared[32]{};
    size_t sharedLen = sizeof(shared);
    const bool ok = dctx &&
                    api.EVP_PKEY_derive_init(dctx) == 1 &&
                    api.EVP_PKEY_derive_set_peer(dctx, peerKey) == 1 &&
                    api.EVP_PKEY_derive(dctx, shared, &sharedLen) == 1 &&
                    sharedLen == 32;
    if (dctx) api.EVP_PKEY_CTX_free(dctx);
    api.EVP_PKEY_free(peerKey);
    api.EVP_PKEY_free(ephKey);
    if (!ok) return {};

    const std::string derivedPass = sha256Hex(std::string_view(reinterpret_cast<const char*>(shared), 32), false);
    const std::string innerCipher = encryptText(secretPlain, derivedPass);
    if (innerCipher.empty()) return {};
    return std::string(kWrapPrefix) + eph.publicKeyB64 + ":" + innerCipher;
#endif
}

std::string MxCoreCrypto::unwrapSecretWithPrivateKey(std::string_view wrappedToken,
                                                     std::string_view recipientPrivKeyB64,
                                                     bool* okOut) {
    if (okOut) *okOut = false;
    if (wrappedToken.rfind(kWrapPrefix, 0) != 0) return {};
    const std::string_view rest = wrappedToken.substr(std::strlen(kWrapPrefix));
    const size_t sep = rest.find(':');
    if (sep == std::string_view::npos) return {};

    const std::vector<uint8_t> ephPubBytes = base64Decode(rest.substr(0, sep));
    const std::vector<uint8_t> myPrivBytes = base64Decode(recipientPrivKeyB64);
    const std::string_view innerCipher = rest.substr(sep + 1);
    if (ephPubBytes.size() != 32 || myPrivBytes.size() != 32) return {};
#if defined(MX_PORTABLE_CRYPTO) || defined(__ANDROID__)
    uint8_t shared[32]{};
    portable::x25519ScalarMult(myPrivBytes.data(), ephPubBytes.data(), shared);
    const std::string derivedPass = sha256Hex(std::string_view(reinterpret_cast<const char*>(shared), 32), false);
    return decryptText(innerCipher, derivedPass, okOut);
#else
    const auto& api = cryptoApi();
    if (!api.EVP_PKEY_new_raw_private_key) return {};

    void* myKey = api.EVP_PKEY_new_raw_private_key(kEvpPkeyX25519, nullptr, myPrivBytes.data(), 32);
    void* peerKey = api.EVP_PKEY_new_raw_public_key(kEvpPkeyX25519, nullptr, ephPubBytes.data(), 32);
    if (!myKey || !peerKey) {
        if (myKey) api.EVP_PKEY_free(myKey);
        if (peerKey) api.EVP_PKEY_free(peerKey);
        return {};
    }

    void* dctx = api.EVP_PKEY_CTX_new(myKey, nullptr);
    uint8_t shared[32]{};
    size_t sharedLen = sizeof(shared);
    const bool ok = dctx &&
                    api.EVP_PKEY_derive_init(dctx) == 1 &&
                    api.EVP_PKEY_derive_set_peer(dctx, peerKey) == 1 &&
                    api.EVP_PKEY_derive(dctx, shared, &sharedLen) == 1 &&
                    sharedLen == 32;
    if (dctx) api.EVP_PKEY_CTX_free(dctx);
    api.EVP_PKEY_free(peerKey);
    api.EVP_PKEY_free(myKey);
    if (!ok) return {};

    const std::string derivedPass = sha256Hex(std::string_view(reinterpret_cast<const char*>(shared), 32), false);
    return decryptText(innerCipher, derivedPass, okOut);
#endif
}

} // namespace mx::core

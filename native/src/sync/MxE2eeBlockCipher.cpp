#include <QCryptographicHash>
#include "sync/MxE2eeBlockCipher.hpp"

#include <QDir>
#include <QFile>
#include <QHash>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QMutex>
#include <QMutexLocker>

#include <dlfcn.h>

namespace mx {

namespace {

constexpr int kPbkdf2Iterations = 100000;
constexpr int kIvBytes = 12;
constexpr int kTagBytes = 16;
constexpr int kKeyBytes = 32;
constexpr int kEvpCtrlGcmSetIvLen = 0x9;
constexpr int kEvpCtrlGcmGetTag = 0x10;
constexpr int kEvpCtrlGcmSetTag = 0x11;
constexpr const char* kDomainSalt = "matrixel-e2ee-v1-salt";

struct OpenSslApi {
    void* handle = nullptr;
    const void* (*EVP_sha256)() = nullptr;
    const void* (*EVP_aes_256_gcm)() = nullptr;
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
    bool ready = false;
};

const OpenSslApi& sslApi() {
    static OpenSslApi api = []() {
        OpenSslApi a;
        const char* libs[] = {"libcrypto.so.3", "libcrypto.so.1.1", "libcrypto.so"};
        for (const char* name : libs) {
            a.handle = dlopen(name, RTLD_LAZY | RTLD_LOCAL);
            if (a.handle) break;
        }
        if (!a.handle) return a;

        auto sym = [&](const char* fn) -> void* { return dlsym(a.handle, fn); };
        a.EVP_sha256 = reinterpret_cast<decltype(a.EVP_sha256)>(sym("EVP_sha256"));
        a.EVP_aes_256_gcm = reinterpret_cast<decltype(a.EVP_aes_256_gcm)>(sym("EVP_aes_256_gcm"));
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

        a.ready = a.EVP_sha256 && a.EVP_aes_256_gcm && a.PKCS5_PBKDF2_HMAC && a.EVP_CIPHER_CTX_new &&
                  a.EVP_CIPHER_CTX_free && a.EVP_EncryptInit_ex && a.EVP_EncryptUpdate && a.EVP_EncryptFinal_ex &&
                  a.EVP_DecryptInit_ex && a.EVP_DecryptUpdate && a.EVP_DecryptFinal_ex && a.EVP_CIPHER_CTX_ctrl &&
                  a.RAND_bytes;
        return a;
    }();
    return api;
}

} // namespace

bool MxE2eeBlockCipher::isAlwaysOnHubMachine() {
    if (qEnvironmentVariable("MATRIXEL_ALWAYS_ON_HUB") == QStringLiteral("1")) return true;
    QFile f(QStringLiteral("/proc/device-tree/model"));
    if (f.open(QIODevice::ReadOnly)) {
        const QString model = QString::fromUtf8(f.readAll());
        if (model.contains(QStringLiteral("Raspberry Pi"), Qt::CaseInsensitive)) return true;
    }
    return false;
}

bool MxE2eeBlockCipher::isEncryptedText(const QString& raw) {
    return raw.startsWith(QLatin1String(kPrefix));
}

QByteArray MxE2eeBlockCipher::deriveKey256(const QString& passphrase) {
    const QString clean = passphrase.trimmed();
    if (clean.isEmpty()) return {};

    static QMutex cacheMutex;
    static QHash<QString, QByteArray> keyCache;
    {
        QMutexLocker lock(&cacheMutex);
        auto it = keyCache.constFind(clean);
        if (it != keyCache.cend()) return it.value();
    }

    const auto& api = sslApi();
    if (!api.ready) return {};

    const QByteArray passUtf8 = clean.toUtf8();
    const QByteArray saltUtf8(kDomainSalt);
    QByteArray out(kKeyBytes, Qt::Uninitialized);
    const int rc = api.PKCS5_PBKDF2_HMAC(
        passUtf8.constData(), passUtf8.size(),
        reinterpret_cast<const unsigned char*>(saltUtf8.constData()), saltUtf8.size(),
        kPbkdf2Iterations, api.EVP_sha256(), kKeyBytes,
        reinterpret_cast<unsigned char*>(out.data()));
    if (rc != 1) return {};

    QMutexLocker lock(&cacheMutex);
    if (keyCache.size() >= 12) keyCache.clear();
    keyCache.insert(clean, out);
    return out;
}

QString MxE2eeBlockCipher::encryptText(const QString& plainText, const QString& passphrase) {
    if (plainText.isEmpty() || isEncryptedText(plainText)) return plainText;
    const QByteArray key = deriveKey256(passphrase);
    const auto& api = sslApi();
    if (key.size() != kKeyBytes || !api.ready) return plainText;

    QByteArray iv(kIvBytes, Qt::Uninitialized);
    if (api.RAND_bytes(reinterpret_cast<unsigned char*>(iv.data()), kIvBytes) != 1) return plainText;

    const QByteArray plainUtf8 = plainText.toUtf8();
    QByteArray cipherAndTag(plainUtf8.size() + kTagBytes, Qt::Uninitialized);

    void* ctx = api.EVP_CIPHER_CTX_new();
    if (!ctx) return plainText;

    int outLen1 = 0;
    int outLen2 = 0;
    bool ok = api.EVP_EncryptInit_ex(ctx, api.EVP_aes_256_gcm(), nullptr, nullptr, nullptr) == 1 &&
              api.EVP_CIPHER_CTX_ctrl(ctx, kEvpCtrlGcmSetIvLen, kIvBytes, nullptr) == 1 &&
              api.EVP_EncryptInit_ex(ctx, nullptr, nullptr,
                                     reinterpret_cast<const unsigned char*>(key.constData()),
                                     reinterpret_cast<const unsigned char*>(iv.constData())) == 1 &&
              api.EVP_EncryptUpdate(ctx, reinterpret_cast<unsigned char*>(cipherAndTag.data()), &outLen1,
                                    reinterpret_cast<const unsigned char*>(plainUtf8.constData()), plainUtf8.size()) == 1 &&
              api.EVP_EncryptFinal_ex(ctx, reinterpret_cast<unsigned char*>(cipherAndTag.data()) + outLen1, &outLen2) == 1 &&
              api.EVP_CIPHER_CTX_ctrl(ctx, kEvpCtrlGcmGetTag, kTagBytes, cipherAndTag.data() + outLen1 + outLen2) == 1;
    api.EVP_CIPHER_CTX_free(ctx);
    if (!ok) return plainText;

    cipherAndTag.resize(outLen1 + outLen2 + kTagBytes);
    return QString::fromLatin1(kPrefix) +
           QString::fromLatin1(iv.toBase64()) +
           QLatin1Char(':') +
           QString::fromLatin1(cipherAndTag.toBase64());
}

QString MxE2eeBlockCipher::decryptTextWithPassphrase(const QString& cipherText, const QString& passphrase, bool* okOut) {
    if (okOut) *okOut = false;
    if (!isEncryptedText(cipherText)) {
        if (okOut) *okOut = true;
        return cipherText;
    }

    const QByteArray key = deriveKey256(passphrase);
    const auto& api = sslApi();
    if (key.size() != kKeyBytes || !api.ready) return {};

    QString current = cipherText;
    for (int stage = 0; stage < 3; ++stage) {
        if (!isEncryptedText(current)) break;
        const QString rest = current.mid(8); // strlen("e2ee:v1:")
        const int sep = rest.indexOf(QLatin1Char(':'));
        if (sep <= 0) return {};

        const QByteArray iv = QByteArray::fromBase64(rest.left(sep).toLatin1());
        const QByteArray combined = QByteArray::fromBase64(rest.mid(sep + 1).toLatin1());
        if (iv.size() != kIvBytes || combined.size() < kTagBytes) return {};

        const int cipherLen = combined.size() - kTagBytes;
        QByteArray tag = combined.right(kTagBytes);
        QByteArray plainBuf(cipherLen + 1, Qt::Uninitialized);

        void* ctx = api.EVP_CIPHER_CTX_new();
        if (!ctx) return {};

        int outLen1 = 0;
        int outLen2 = 0;
        bool stepOk = api.EVP_DecryptInit_ex(ctx, api.EVP_aes_256_gcm(), nullptr, nullptr, nullptr) == 1 &&
                      api.EVP_CIPHER_CTX_ctrl(ctx, kEvpCtrlGcmSetIvLen, kIvBytes, nullptr) == 1 &&
                      api.EVP_DecryptInit_ex(ctx, nullptr, nullptr,
                                             reinterpret_cast<const unsigned char*>(key.constData()),
                                             reinterpret_cast<const unsigned char*>(iv.constData())) == 1 &&
                      (cipherLen == 0 || api.EVP_DecryptUpdate(
                                             ctx, reinterpret_cast<unsigned char*>(plainBuf.data()), &outLen1,
                                             reinterpret_cast<const unsigned char*>(combined.constData()), cipherLen) == 1) &&
                      api.EVP_CIPHER_CTX_ctrl(ctx, kEvpCtrlGcmSetTag, kTagBytes, tag.data()) == 1 &&
                      api.EVP_DecryptFinal_ex(ctx, reinterpret_cast<unsigned char*>(plainBuf.data()) + outLen1, &outLen2) == 1;
        api.EVP_CIPHER_CTX_free(ctx);
        if (!stepOk) return {};

        plainBuf.resize(outLen1 + outLen2);
        current = QString::fromUtf8(plainBuf);
    }

    if (okOut) *okOut = true;
    return current;
}

QString MxE2eeBlockCipher::decryptTextWithCandidates(const QString& raw, const QStringList& candidates, bool* lockedOut) {
    if (lockedOut) *lockedOut = false;
    if (raw.isEmpty() || !isEncryptedText(raw)) return raw;

    for (const QString& pass : candidates) {
        if (pass.trimmed().isEmpty()) continue;
        bool ok = false;
        const QString plain = decryptTextWithPassphrase(raw, pass, &ok);
        if (ok) return plain;
    }
    if (lockedOut) *lockedOut = true;
    return QStringLiteral("🔒 [Verschlüsselter Inhalt – bitte passendes E2EE-Tresor-Passwort eingeben]");
}

QJsonValue MxE2eeBlockCipher::decryptJsonBox(const QJsonValue& rawBox, const QStringList& candidates, bool* lockedOut) {
    if (lockedOut) *lockedOut = false;
    QString cipherStr;
    if (rawBox.isObject()) {
        const QJsonObject o = rawBox.toObject();
        if (o.contains(QStringLiteral("__e2ee"))) cipherStr = o.value(QStringLiteral("__e2ee")).toString();
    } else if (rawBox.isString() && isEncryptedText(rawBox.toString())) {
        cipherStr = rawBox.toString();
    }
    if (cipherStr.isEmpty()) return rawBox;

    bool locked = false;
    const QString jsonStr = decryptTextWithCandidates(cipherStr, candidates, &locked);
    if (locked) {
        if (lockedOut) *lockedOut = true;
        return QJsonValue();
    }
    const QJsonDocument doc = QJsonDocument::fromJson(jsonStr.toUtf8());
    if (doc.isObject()) return doc.object();
    if (doc.isArray()) return doc.array();
    return QJsonValue(jsonStr);
}

QStringList MxE2eeBlockCipher::loadLocalKeyCandidates(bool preferSharedFirst) {
    QStringList out;
    auto pushUnique = [&](const QString& k) {
        const QString clean = k.trimmed();
        if (!clean.isEmpty() && !out.contains(clean)) out.append(clean);
    };

    QFile kf(QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/native-keys.json"));
    if (kf.open(QIODevice::ReadOnly)) {
        const QJsonObject ko = QJsonDocument::fromJson(kf.readAll()).object();
        const QString user = qEnvironmentVariable("USER").trimmed().toLower();
        const QString pUser = ko.value(QStringLiteral("MX_E2EE_PERSONAL_") + user).toString();
        const QString pGen = ko.value(QStringLiteral("MX_E2EE_PERSONAL_KEY")).toString();
        const QString shared = ko.value(QStringLiteral("MX_E2EE_SHARED_KEY")).toString();
        QStringList extraPersonal;
        for (auto it = ko.begin(); it != ko.end(); ++it) {
            if (it.key().startsWith(QStringLiteral("MX_E2EE_PERSONAL_")) &&
                it.key() != QStringLiteral("MX_E2EE_PERSONAL_KEY")) {
                extraPersonal.append(it.value().toString());
            }
        }
        if (preferSharedFirst) {
            pushUnique(shared);
            pushUnique(pGen);
            pushUnique(pUser);
            for (const QString& ep : extraPersonal) pushUnique(ep);
        } else {
            pushUnique(pGen);
            pushUnique(pUser);
            for (const QString& ep : extraPersonal) pushUnique(ep);
            pushUnique(shared);
        }
    }
    return out;
}

QString MxE2eeBlockCipher::computeKeyCheckId(const QString& passphrase) {
    const QString clean = passphrase.trimmed();
    if (clean.isEmpty()) return QString();
    const QByteArray payload = (QStringLiteral("matrixel-e2ee-check-v1:") + clean).toUtf8();
    const QByteArray digest = QCryptographicHash::hash(payload, QCryptographicHash::Sha256).toHex().toUpper();
    return QStringLiteral("#") + QString::fromLatin1(digest.left(4));
}

QString MxE2eeBlockCipher::createSealCanary(const QString& ownerId, const QString& keyId, const QString& passphrase) {
    const QString clean = passphrase.trimmed();
    if (clean.isEmpty()) return QString();
    return encryptText(QStringLiteral("matrixel-seal-v1:%1:%2").arg(ownerId.trimmed(), keyId.trimmed().toUpper()), clean);
}

} // namespace mx

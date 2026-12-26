#pragma once

#include <QByteArray>
#include <QJsonValue>
#include <QString>
#include <QStringList>

namespace mx {

class MxE2eeBlockCipher {
public:
    static constexpr const char* kPrefix = "e2ee:v1:";

    static bool isEncryptedText(const QString& raw);
    static QString encryptText(const QString& plainText, const QString& passphrase);
    static QString decryptTextWithPassphrase(const QString& cipherText, const QString& passphrase, bool* okOut = nullptr);
    static QString decryptTextWithCandidates(const QString& raw, const QStringList& candidates, bool* lockedOut = nullptr);
    static QJsonValue decryptJsonBox(const QJsonValue& rawBox, const QStringList& candidates, bool* lockedOut = nullptr);

    static QStringList loadLocalKeyCandidates(bool preferSharedFirst = false);
    static bool isAlwaysOnHubMachine();
    static QString computeKeyCheckId(const QString& passphrase);
    static QString createSealCanary(const QString& ownerId, const QString& keyId, const QString& passphrase);

private:
    static QByteArray deriveKey256(const QString& passphrase);
};

} // namespace mx

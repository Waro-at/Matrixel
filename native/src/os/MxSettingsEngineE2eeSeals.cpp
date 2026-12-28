#include "os/MxSettingsEngine.hpp"
#include "sync/MxE2eeBlockCipher.hpp"
#include "sync/MxNotesAndSyncEngine.hpp"

#include <QCryptographicHash>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QUrl>
#include <QUrlQuery>

namespace mx {

namespace {

QVariantMap evaluateAgainstPi(const QString& effectivePass,
                              const QString& piState,
                              const QString& piKeyId,
                              const QString& sampleCipher) {
    const QString clean = effectivePass.trimmed();
    const QString localId = MxE2eeBlockCipher::computeKeyCheckId(clean);

    if (piState == QStringLiteral("loading")) {
        return {{QStringLiteral("tone"), QStringLiteral("muted")},
                {QStringLiteral("mismatch"), false},
                {QStringLiteral("localId"), localId.isEmpty() ? QStringLiteral("Nicht gesetzt") : localId},
                {QStringLiteral("text"), QStringLiteral("🍓 Prüfe 1-TB-Pi Benutzer-Siegel…")}};
    }
    if (piState == QStringLiteral("offline")) {
        return {{QStringLiteral("tone"), QStringLiteral("muted")},
                {QStringLiteral("mismatch"), false},
                {QStringLiteral("localId"), localId.isEmpty() ? QStringLiteral("Nicht gesetzt") : localId},
                {QStringLiteral("text"), QStringLiteral("⚪ 🍓 1-TB-Pi momentan nicht erreichbar")}};
    }
    if (!sampleCipher.isEmpty()) {
        if (clean.isEmpty()) {
            const QString tag = piKeyId.isEmpty() ? QStringLiteral("(verschlüsselt)") : piKeyId;
            return {{QStringLiteral("tone"), QStringLiteral("warn")},
                    {QStringLiteral("mismatch"), false},
                    {QStringLiteral("localId"), QStringLiteral("Nicht gesetzt")},
                    {QStringLiteral("text"), QStringLiteral("🔒 🍓 Pi enthält Daten ") + tag + QStringLiteral(" · Bitte Passwort eingeben")}};
        }
        bool ok = false;
        MxE2eeBlockCipher::decryptTextWithPassphrase(sampleCipher, clean, &ok);
        if (ok) {
            const QString tag = piKeyId.isEmpty() ? localId : piKeyId;
            return {{QStringLiteral("tone"), QStringLiteral("ok")},
                    {QStringLiteral("mismatch"), false},
                    {QStringLiteral("localId"), localId},
                    {QStringLiteral("text"), QStringLiteral("✅ Passt zu 🍓 1-TB-Pi (") + tag + QStringLiteral(")")}};
        }
        const QString tag = piKeyId.isEmpty() ? QStringLiteral("(bestehende Pi-Daten)") : piKeyId;
        return {{QStringLiteral("tone"), QStringLiteral("err")},
                {QStringLiteral("mismatch"), true},
                {QStringLiteral("localId"), localId},
                {QStringLiteral("text"), QStringLiteral("❌ Abweichung! Lokal ") + localId + QStringLiteral(" ≠ 🍓 1-TB-Pi ") + tag}};
    }
    if (!clean.isEmpty()) {
        return {{QStringLiteral("tone"), QStringLiteral("ok")},
                {QStringLiteral("mismatch"), false},
                {QStringLiteral("localId"), localId},
                {QStringLiteral("text"), QStringLiteral("🟢 🍓 Pi-Tresor noch leer · Setzt Siegel ") + localId}};
    }
    return {{QStringLiteral("tone"), QStringLiteral("muted")},
            {QStringLiteral("mismatch"), false},
            {QStringLiteral("localId"), QStringLiteral("Nicht gesetzt")},
            {QStringLiteral("text"), QStringLiteral("⚪ Noch kein E2EE-Schlüssel gesetzt")}};
}

} // namespace

QString MxSettingsEngine::previewKeyCheckId(const QString& draft) const {
    return MxE2eeBlockCipher::computeKeyCheckId(draft);
}

QVariantMap MxSettingsEngine::evaluatePersonalKeyState(const QString& draft) const {
    const QString stored = m_keys.value(QStringLiteral("MX_E2EE_PERSONAL_") + m_activeUserId.toLower(),
                                        m_keys.value(QStringLiteral("MX_E2EE_PERSONAL_KEY")));
    const QString effective = draft.trimmed().isEmpty() ? stored : draft.trimmed();
    return evaluateAgainstPi(effective, m_piPersonalState, m_piPersonalKeyId, m_piPersonalSample);
}

QVariantMap MxSettingsEngine::evaluateSharedKeyState(const QString& draft) const {
    return evaluatePersonalKeyState(draft);
}

void MxSettingsEngine::refreshPiRoomSeals() {
    const QString userId = m_activeUserId.trimmed().isEmpty() ? QStringLiteral("walter") : m_activeUserId.trimmed();
    QStringList urls;
    if (!piLanUrl().trimmed().isEmpty()) urls << piLanUrl().trimmed();
    if (!piTailscaleUrl().trimmed().isEmpty()) urls << piTailscaleUrl().trimmed();
    if (urls.isEmpty()) urls << QStringLiteral("http://192.168.0.145:3000");

    auto tryFetch = [this, urls, userId](auto&& self, int idx) -> void {
        if (idx >= urls.size()) {
            m_piPersonalState = QStringLiteral("offline");
            m_piSharedState = QStringLiteral("offline");
            ++m_piSealRevision;
            emit keysChanged();
            return;
        }
        QString base = urls.at(idx);
        while (base.endsWith(QLatin1Char('/'))) base.chop(1);
        QUrl u(base + QStringLiteral("/api/home-sync/v3/seals"));
        QUrlQuery q;
        q.addQueryItem(QStringLiteral("user_id"), userId);
        u.setQuery(q);

        QNetworkRequest req(u);
        req.setTransferTimeout(2800);
        auto* reply = m_net.get(req);
        connect(reply, &QNetworkReply::finished, this, [this, reply, self, idx]() mutable {
            const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
            const QByteArray raw = reply->readAll();
            const bool ok = (reply->error() == QNetworkReply::NoError && status >= 200 && status < 300);
            reply->deleteLater();
            if (!ok) {
                self(self, idx + 1);
                return;
            }
            const QJsonObject root = QJsonDocument::fromJson(raw).object();
            const QJsonObject seal = root.value(QStringLiteral("seal")).toObject();
            m_piPersonalState = QStringLiteral("online");
            m_piPersonalKeyId = seal.value(QStringLiteral("keyCheckId")).toString();
            m_piPersonalSample = seal.value(QStringLiteral("sampleCipher")).toString();
            m_piSharedState = m_piPersonalState;
            m_piSharedKeyId = m_piPersonalKeyId;
            m_piSharedSample = m_piPersonalSample;
            ++m_piSealRevision;
            emit keysChanged();
        });
    };

    m_piPersonalState = QStringLiteral("loading");
    ++m_piSealRevision;
    emit keysChanged();
    tryFetch(tryFetch, 0);
}

void MxSettingsEngine::pushSealToPiAsync(const QString& userId, const QString& passphrase, bool forceOverwrite) {
    const QString clean = passphrase.trimmed();
    if (userId.isEmpty() || clean.size() < 4) return;
    const QString keyId = MxE2eeBlockCipher::computeKeyCheckId(clean);
    const QString sample = MxE2eeBlockCipher::encryptText(QStringLiteral("matrixel-seal-v4:") + userId, clean);
    if (keyId.isEmpty() || sample.isEmpty()) return;

    QStringList urls;
    if (!piLanUrl().trimmed().isEmpty()) urls << piLanUrl().trimmed();
    if (!piTailscaleUrl().trimmed().isEmpty()) urls << piTailscaleUrl().trimmed();
    if (urls.isEmpty()) urls << QStringLiteral("http://192.168.0.145:3000");

    const QByteArray body = QJsonDocument(QJsonObject{
        {QStringLiteral("userId"), userId},
        {QStringLiteral("keyCheckId"), keyId},
        {QStringLiteral("sampleCipher"), sample},
        {QStringLiteral("forceOverwrite"), forceOverwrite}
    }).toJson(QJsonDocument::Compact);

    auto tryPost = [this, urls, body](auto&& self, int idx) -> void {
        if (idx >= urls.size()) return;
        QString base = urls.at(idx);
        while (base.endsWith(QLatin1Char('/'))) base.chop(1);
        QNetworkRequest req(QUrl(base + QStringLiteral("/api/home-sync/v3/seals")));
        req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
        req.setTransferTimeout(2800);
        auto* reply = m_net.post(req, body);
        connect(reply, &QNetworkReply::finished, this, [this, reply, self, idx]() mutable {
            const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
            const bool ok = (reply->error() == QNetworkReply::NoError && status >= 200 && status < 300);
            reply->deleteLater();
            if (!ok && status != 409) {
                self(self, idx + 1);
                return;
            }
            refreshPiRoomSeals();
        });
    };
    tryPost(tryPost, 0);
}

bool MxSettingsEngine::setPersonalE2eePassphrase(const QString& pass, bool forceOverwrite) {
    const QString clean = pass.trimmed();
    if (clean.size() < 4) return false;
    const QVariantMap ev = evaluatePersonalKeyState(clean);
    if (ev.value(QStringLiteral("mismatch")).toBool() && !forceOverwrite) {
        m_statusBanner = QStringLiteral("⚠️ Abweichung zum Benutzer-Siegel am 1-TB-Pi – bitte Passwort prüfen!");
        emit statusChanged();
        return false;
    }
    m_personalKeyId = deriveKeyFingerprint(clean);
    m_sharedKeyId = m_personalKeyId;
    m_state[QStringLiteral("personalKeyFingerprint")] = m_personalKeyId;
    if (!MxE2eeBlockCipher::isAlwaysOnHubMachine()) {
        m_keys.insert(QStringLiteral("MX_E2EE_PERSONAL_") + m_activeUserId.toLower(), clean);
        m_keys.insert(QStringLiteral("MX_E2EE_PERSONAL_KEY"), clean);
        writeNativeKeysFile();
    }
    saveStateToDisk(QStringLiteral("E2EE-Benutzerschlüssel ") + m_personalKeyId);
    const QString uid = m_activeUserId.trimmed().isEmpty() ? QStringLiteral("walter") : m_activeUserId.trimmed();
    pushSealToPiAsync(uid, clean, forceOverwrite);
    if (m_notesSync) m_notesSync->reloadBoard();
    m_statusBanner = QStringLiteral("🔐 E2EE-Benutzerschlüssel aktiv (Prüf-ID ") + m_personalKeyId + QStringLiteral(")");
    emit keysChanged();
    emit statusChanged();
    return true;
}

bool MxSettingsEngine::setSharedE2eePassphrase(const QString& pass, bool forceOverwrite) {
    return setPersonalE2eePassphrase(pass, forceOverwrite);
}

} // namespace mx

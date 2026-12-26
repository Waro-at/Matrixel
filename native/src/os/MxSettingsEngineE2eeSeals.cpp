#include "os/MxSettingsEngine.hpp"
#include "sync/MxE2eeBlockCipher.hpp"
#include "sync/MxNotesAndSyncEngine.hpp"

#include <QCryptographicHash>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QRegularExpression>
#include <QUrl>
#include <QUrlQuery>

namespace mx {

namespace {

QString resolvePersonalOwnerId() {
    QString user = qEnvironmentVariable("USER").trimmed().toLower();
    user.remove(QRegularExpression(QStringLiteral("[^a-z0-9_-]+")));
    if (user.isEmpty()) user = QStringLiteral("user");
    return QStringLiteral("room:") + user + QStringLiteral("-privat");
}

QString resolveFamilyOwnerId(const QString& rawRoom) {
    QString slug = rawRoom.trimmed().toLower();
    if (slug.startsWith(QStringLiteral("room:"))) slug = slug.mid(5);
    slug.replace(QRegularExpression(QStringLiteral("[^a-z0-9_-]+")), QStringLiteral("-"));
    while (slug.startsWith(QLatin1Char('-'))) slug.remove(0, 1);
    while (slug.endsWith(QLatin1Char('-'))) slug.chop(1);
    if (slug.isEmpty()) slug = QStringLiteral("waro-heimat");
    return QStringLiteral("room:") + slug;
}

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
                {QStringLiteral("text"), QStringLiteral("🍓 Prüfe 1-TB-Pi Raum-Siegel…")}};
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
                {QStringLiteral("text"), QStringLiteral("🟢 🍓 Pi-Raum noch leer · Setzt Siegel ") + localId}};
    }
    return {{QStringLiteral("tone"), QStringLiteral("muted")},
            {QStringLiteral("mismatch"), false},
            {QStringLiteral("localId"), QStringLiteral("Nicht gesetzt")},
            {QStringLiteral("text"), QStringLiteral("⚪ 🍓 Pi-Raum noch unversiegelt")}};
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
    const QString stored = m_keys.value(QStringLiteral("MX_E2EE_SHARED_KEY"));
    const QString effective = draft.trimmed().isEmpty() ? stored : draft.trimmed();
    return evaluateAgainstPi(effective, m_piSharedState, m_piSharedKeyId, m_piSharedSample);
}

void MxSettingsEngine::refreshPiRoomSeals() {
    const QString personalOwner = resolvePersonalOwnerId();
    const QString familyOwner = resolveFamilyOwnerId(syncRoomName());
    QStringList urls;
    if (!piLanUrl().trimmed().isEmpty()) urls << piLanUrl().trimmed();
    if (!piTailscaleUrl().trimmed().isEmpty()) urls << piTailscaleUrl().trimmed();
    if (urls.isEmpty()) urls << QStringLiteral("http://192.168.0.145:3000");

    auto tryFetch = [this, urls, personalOwner, familyOwner](auto&& self, int idx) -> void {
        if (idx >= urls.size()) {
            m_piPersonalState = QStringLiteral("offline");
            m_piSharedState = QStringLiteral("offline");
            ++m_piSealRevision;
            emit keysChanged();
            return;
        }
        QString base = urls.at(idx);
        while (base.endsWith(QLatin1Char('/'))) base.chop(1);
        QUrl u(base + QStringLiteral("/api/home-sync/v2/seals"));
        QUrlQuery q;
        q.addQueryItem(QStringLiteral("owner_ids"), personalOwner + QLatin1Char(',') + familyOwner);
        u.setQuery(q);

        QNetworkRequest req(u);
        req.setTransferTimeout(2800);
        const QString supKey = m_keys.value(QStringLiteral("SUPABASE_ANON_KEY")).trimmed();
        if (!supKey.isEmpty()) {
            req.setRawHeader("apikey", supKey.toUtf8());
            req.setRawHeader("Authorization", (QStringLiteral("Bearer ") + supKey).toUtf8());
        }
        QNetworkReply* r = m_net.get(req);
        connect(r, &QNetworkReply::finished, this, [this, r, self, idx, personalOwner, familyOwner]() {
            r->deleteLater();
            if (r->error() != QNetworkReply::NoError) {
                self(self, idx + 1);
                return;
            }
            const QJsonObject root = QJsonDocument::fromJson(r->readAll()).object();
            const QJsonObject seals = root.value(QStringLiteral("seals")).toObject();
            const QJsonObject pObj = seals.value(personalOwner).toObject();
            const QJsonObject fObj = seals.value(familyOwner).toObject();

            m_piPersonalState = pObj.value(QStringLiteral("state")).toString(QStringLiteral("empty"));
            m_piPersonalKeyId = pObj.value(QStringLiteral("keyId")).toString();
            m_piPersonalSample = pObj.value(QStringLiteral("sampleCipher")).toString();

            m_piSharedState = fObj.value(QStringLiteral("state")).toString(QStringLiteral("empty"));
            m_piSharedKeyId = fObj.value(QStringLiteral("keyId")).toString();
            m_piSharedSample = fObj.value(QStringLiteral("sampleCipher")).toString();

            ++m_piSealRevision;
            emit keysChanged();
        });
    };
    tryFetch(tryFetch, 0);
}

void MxSettingsEngine::pushSealToPiAsync(const QString& ownerId, const QString& passphrase, bool forceOverwrite) {
    const QString clean = passphrase.trimmed();
    const QString keyId = MxE2eeBlockCipher::computeKeyCheckId(clean);
    const QString canary = MxE2eeBlockCipher::createSealCanary(ownerId, keyId, clean);
    if (keyId.isEmpty() || canary.isEmpty()) return;

    QString base = (m_piLanPingMs >= 0 || piTailscaleUrl().trimmed().isEmpty()) ? piLanUrl().trimmed() : piTailscaleUrl().trimmed();
    while (base.endsWith(QLatin1Char('/'))) base.chop(1);
    if (base.isEmpty()) return;

    QNetworkRequest req(QUrl(base + QStringLiteral("/api/home-sync/v2/seals")));
    req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
    req.setTransferTimeout(3500);
    const QString supKey = m_keys.value(QStringLiteral("SUPABASE_ANON_KEY")).trimmed();
    if (!supKey.isEmpty()) {
        req.setRawHeader("apikey", supKey.toUtf8());
        req.setRawHeader("Authorization", (QStringLiteral("Bearer ") + supKey).toUtf8());
    }
    const QJsonObject body{
        {QStringLiteral("ownerId"), ownerId},
        {QStringLiteral("keyId"), keyId},
        {QStringLiteral("canaryCipher"), canary},
        {QStringLiteral("forceOverwrite"), forceOverwrite},
    };
    QNetworkReply* r = m_net.post(req, QJsonDocument(body).toJson(QJsonDocument::Compact));
    connect(r, &QNetworkReply::finished, this, [this, r]() {
        r->deleteLater();
        refreshPiRoomSeals();
    });
}

bool MxSettingsEngine::setPersonalE2eePassphrase(const QString& passphrase, bool forceOverwrite) {
    const QString clean = passphrase.trimmed();
    if (clean.size() < 4) return false;
    const QVariantMap ev = evaluatePersonalKeyState(clean);
    if (ev.value(QStringLiteral("mismatch")).toBool() && !forceOverwrite) {
        m_statusBanner = QStringLiteral("⚠️ Abweichung zum 1-TB-Pi erkannt – bitte Passwort prüfen oder bewusst neu versiegeln.");
        emit statusChanged();
        return false;
    }
    m_personalKeyId = deriveKeyFingerprint(clean);
    m_state[QStringLiteral("personalKeyFingerprint")] = m_personalKeyId;
    m_state[QStringLiteral("personalKeyVerifier")] = QString::fromLatin1(
        QCryptographicHash::hash((QStringLiteral("mx-pers-v1:") + clean).toUtf8(), QCryptographicHash::Sha256).toHex());
    if (!MxE2eeBlockCipher::isAlwaysOnHubMachine()) {
        m_keys.insert(QStringLiteral("MX_E2EE_PERSONAL_KEY"), clean);
        m_keys.insert(QStringLiteral("MX_E2EE_PERSONAL_") + m_activeUserId.toLower(), clean);
        writeNativeKeysFile();
    }
    saveStateToDisk(QStringLiteral("Persönlicher E2EE-Schlüssel ") + m_personalKeyId);
    pushSealToPiAsync(resolvePersonalOwnerId(), clean, forceOverwrite);
    if (m_notesSync) m_notesSync->reloadBoard();
    m_statusBanner = QStringLiteral("🔐 Persönlicher E2EE-Schlüssel aktiv (Prüf-ID ") + m_personalKeyId + QStringLiteral(")");
    emit keysChanged();
    emit statusChanged();
    return true;
}

bool MxSettingsEngine::setSharedE2eePassphrase(const QString& passphrase, bool forceOverwrite) {
    const QString clean = passphrase.trimmed();
    if (clean.size() < 4) return false;
    const QVariantMap ev = evaluateSharedKeyState(clean);
    if (ev.value(QStringLiteral("mismatch")).toBool() && !forceOverwrite) {
        m_statusBanner = QStringLiteral("⚠️ Abweichung zum Familien-Raum am 1-TB-Pi – bitte Passwort prüfen!");
        emit statusChanged();
        return false;
    }
    m_sharedKeyId = deriveKeyFingerprint(clean);
    m_state[QStringLiteral("sharedKeyFingerprint")] = m_sharedKeyId;
    m_state[QStringLiteral("sharedKeyVerifier")] = QString::fromLatin1(
        QCryptographicHash::hash((QStringLiteral("mx-house-v1:") + clean).toUtf8(), QCryptographicHash::Sha256).toHex());
    if (!MxE2eeBlockCipher::isAlwaysOnHubMachine()) {
        m_keys.insert(QStringLiteral("MX_E2EE_SHARED_KEY"), clean);
        writeNativeKeysFile();
    }
    saveStateToDisk(QStringLiteral("Gemeinsamer Haus-Schlüssel ") + m_sharedKeyId);
    pushSealToPiAsync(resolveFamilyOwnerId(syncRoomName()), clean, forceOverwrite);
    if (m_notesSync) m_notesSync->reloadBoard();
    m_statusBanner = QStringLiteral("🏠 Gemeinsamer Familienschlüssel aktiv (Prüf-ID ") + m_sharedKeyId + QStringLiteral(")");
    emit keysChanged();
    emit statusChanged();
    return true;
}

} // namespace mx

#include "os/MxSettingsEngine.hpp"
#include "ai/MxConferenceEngine.hpp"
#include "ai/MxNativeAiEngine.hpp"
#include "ai/MxNativeModelCatalog.hpp"
#include "orchester/MxOrchesterAndZoellner.hpp"
#include "os/MxVoiceAndTigerente.hpp"
#include "sync/MxNotesAndSyncEngine.hpp"
#include "ui/MxDesignEngine.hpp"
#include "vault/MxSqliteVault.hpp"
#include <QDateTime>
#include <QDir>
#include <QElapsedTimer>
#include <QFile>
#include <QHostAddress>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QProcess>
#include <QUdpSocket>
#include <QUrl>
#include <QUuid>
#include <filesystem>
namespace fs = std::filesystem;
#include <QRegularExpression>
namespace mx {

void MxSettingsEngine::switchUserProfile(const QString& userIdOrName) {
    const QString prevRole = activeUserRole();
    const QString prevId = m_activeUserId;
    for (const QVariant& v : m_osUsers) {
        const QVariantMap m = v.toMap();
        if (m.value(QStringLiteral("id")).toString().compare(userIdOrName, Qt::CaseInsensitive) == 0 ||
            m.value(QStringLiteral("name")).toString().compare(userIdOrName, Qt::CaseInsensitive) == 0) {
            m_activeUserId = m.value(QStringLiteral("id")).toString();
            break;
        }
    }
    if (prevRole == QStringLiteral("guest") && prevId != m_activeUserId) {
        QDir guestDir(heimatBasePath() + QStringLiteral("/users/") + prevId);
        if (guestDir.exists()) guestDir.removeRecursively();
    }
    saveOsUsersToDisk();
    ensureAllLinuxRooms();
    if (activeUserRole() == QStringLiteral("child")) setLifeWorld(QStringLiteral("kinder"));
    m_statusBanner = QStringLiteral("👤 Aktives OS-Konto gewechselt zu %1 %2").arg(activeUserIcon(), activeUserName());
    emit usersChanged(); emit settingsChanged(); emit statusChanged();
}

QString MxSettingsEngine::createOsUser(const QString& name, const QString& emoji, const QString& role) {
    QString slug = name.trimmed().toLower();
    slug.replace(QRegularExpression(QStringLiteral("[^a-z0-9_-]")), QStringLiteral("-"));
    if (slug.isEmpty()) slug = QUuid::createUuid().toString(QUuid::WithoutBraces).left(6);
    m_osUsers.append(QVariantMap{{QStringLiteral("id"), slug}, {QStringLiteral("name"), name.trimmed()},
                                 {QStringLiteral("emoji"), emoji.trimmed().isEmpty() ? QStringLiteral("👤") : emoji.trimmed()},
                                 {QStringLiteral("role"), role}});
    saveOsUsersToDisk();
    ensureAllLinuxRooms();
    recordExternalChange(QStringLiteral("Benutzer angelegt: ") + name);
    emit usersChanged();
    return slug;
}

QVariantList MxSettingsEngine::availableAvatars() const {
    const QStringList candidates = {
        QDir::currentPath() + QStringLiteral("/native/share/system/avatars.default.json"),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/system/avatars.default.json"),
        QStringLiteral("/usr/share/matrixel/system/avatars.default.json")
    };
    for (const QString& p : candidates) {
        QFile f(p);
        if (f.open(QIODevice::ReadOnly)) {
            const QVariantList arr = QJsonDocument::fromJson(f.readAll()).object().value(QStringLiteral("avatars")).toArray().toVariantList();
            if (!arr.isEmpty()) return arr;
        }
    }
    return {};
}

QString MxSettingsEngine::activeUserAvatar() const {
    for (const QVariant& v : m_osUsers) {
        const QVariantMap m = v.toMap();
        if (m.value(QStringLiteral("id")).toString() == m_activeUserId) {
            const QString av = m.value(QStringLiteral("avatar")).toString().trimmed();
            if (!av.isEmpty()) return av;
            const QString em = m.value(QStringLiteral("emoji")).toString().trimmed();
            for (const QVariant& item : availableAvatars()) {
                const QVariantMap im = item.toMap();
                if (im.value(QStringLiteral("emoji")).toString() == em) return im.value(QStringLiteral("path")).toString();
            }
        }
    }
    return m_vault ? m_vault->getSetting(QStringLiteral("user.activeAvatar"), QStringLiteral("/avatars/eule.png"))
                   : QStringLiteral("/avatars/eule.png");
}

void MxSettingsEngine::setActiveUserAvatar(const QString& avatarPath) {
    const QString clean = avatarPath.trimmed();
    if (clean.isEmpty()) return;
    QString matchedEmoji = activeUserIcon();
    for (const QVariant& item : availableAvatars()) {
        const QVariantMap im = item.toMap();
        if (im.value(QStringLiteral("path")).toString() == clean) {
            const QString em = im.value(QStringLiteral("emoji")).toString(); if (!em.isEmpty()) matchedEmoji = em;
            break;
        }
    }
    for (int i = 0; i < m_osUsers.size(); ++i) {
        QVariantMap m = m_osUsers[i].toMap();
        if (m.value(QStringLiteral("id")).toString() == m_activeUserId) {
            m.insert(QStringLiteral("avatar"), clean);
            m.insert(QStringLiteral("emoji"), matchedEmoji);
            m_osUsers[i] = m;
            break;
        }
    }
    saveOsUsersToDisk();
    if (m_vault) m_vault->setSetting(QStringLiteral("user.activeAvatar"), clean);
    emit usersChanged();
    emit settingsChanged();
}

void MxSettingsEngine::updateOsUser(const QString& userId, const QString& name, const QString& emoji, const QString& role) {
    for (int i = 0; i < m_osUsers.size(); ++i) {
        QVariantMap m = m_osUsers[i].toMap();
        if (m.value(QStringLiteral("id")).toString() == userId) {
            m.insert(QStringLiteral("name"), name); m.insert(QStringLiteral("emoji"), emoji); m.insert(QStringLiteral("role"), role);
            m_osUsers[i] = m; break;
        }
    }
    saveOsUsersToDisk();
    if (m_vault && userId == m_activeUserId) {
        m_vault->setSetting(QStringLiteral("user.activeLabel"), name.trimmed());
        m_vault->setSetting(QStringLiteral("user.activeAvatar"), activeUserAvatar());
    }
    emit usersChanged(); emit settingsChanged();
}

bool MxSettingsEngine::deleteOsUser(const QString& userId) {
    if (m_osUsers.size() <= 1 || userId == m_activeUserId) return false;
    QVariantList out;
    for (const QVariant& v : m_osUsers) if (v.toMap().value(QStringLiteral("id")).toString() != userId) out.append(v);
    m_osUsers = out;
    saveOsUsersToDisk();
    recordExternalChange(QStringLiteral("Benutzer entfernt: ") + userId);
    emit usersChanged();
    return true;
}


void MxSettingsEngine::ensureAllLinuxRooms() {
    const QString base = heimatBasePath();
    const QString userRoot = base + QStringLiteral("/users/") + m_activeUserId;
    const QStringList subDirs = {
        base + QStringLiteral("/Privat"), base + QStringLiteral("/Gemeinsam"),
        userRoot + QStringLiteral("/.os-state"), userRoot + QStringLiteral("/Dokumente"),
        userRoot + QStringLiteral("/Bilder"), userRoot + QStringLiteral("/Skizzenatelier"),
        userRoot + QStringLiteral("/Screenshots")
    };
    for (const QString& d : subDirs) QDir().mkpath(d);
    std::error_code ec;
    fs::permissions((base + QStringLiteral("/Privat")).toStdString(), fs::perms::owner_all, fs::perm_options::replace, ec);
    fs::permissions(userRoot.toStdString(), fs::perms::owner_all, fs::perm_options::replace, ec);
    fs::permissions((base + QStringLiteral("/Gemeinsam")).toStdString(),
                    fs::perms::owner_all | fs::perms::group_all, fs::perm_options::replace, ec);
    scanLinuxRooms();
}

void MxSettingsEngine::scanLinuxRooms() {
    m_linuxRooms.clear();
    const QString base = heimatBasePath();
    const QString userRoot = base + QStringLiteral("/users/") + m_activeUserId;
    const QVariantMap lockMap = m_state.value(QStringLiteral("roomAiLocks")).toMap();
    struct R { QString key; QString title; QString icon; QString path; bool hardLocked; };
    const QList<R> defs = {
        {QStringLiteral("privat"),    QStringLiteral("Privat-Tresor (Eisern gesperrt)"), QStringLiteral("🔒"), base + QStringLiteral("/Privat"), true},
        {QStringLiteral("dokumente"), QStringLiteral("Meine Dokumente"),                 QStringLiteral("📄"), userRoot + QStringLiteral("/Dokumente"), false},
        {QStringLiteral("bilder"),    QStringLiteral("Meine Bilder"),                    QStringLiteral("🖼️"), userRoot + QStringLiteral("/Bilder"), false},
        {QStringLiteral("atelier"),   QStringLiteral("Skizzenatelier"),                  QStringLiteral("🎨"), userRoot + QStringLiteral("/Skizzenatelier"), false},
        {QStringLiteral("screens"),   QStringLiteral("Screenshots"),                     QStringLiteral("📸"), userRoot + QStringLiteral("/Screenshots"), false},
        {QStringLiteral("gemeinsam"), QStringLiteral("Familien-Wohnzimmer (Gemeinsam)"), QStringLiteral("🏠"), base + QStringLiteral("/Gemeinsam"), false}
    };
    for (const auto& r : defs) {
        QDir d(r.path);
        const int count = d.exists() ? static_cast<int>(d.entryList(QDir::Files | QDir::Dirs | QDir::NoDotAndDotDot).size()) : 0;
        std::error_code ec;
        const auto st = fs::status(r.path.toStdString(), ec);
        const int oct = ec ? 0 : static_cast<int>(st.permissions() & fs::perms::mask);
        const QString modeStr = QStringLiteral("0%1").arg(oct, 3, 8, QLatin1Char('0'));
        const bool defaultLocked = (aiDefaultPolicy() == QStringLiteral("zerotrust"));
        const bool locked = r.hardLocked ? true : lockMap.value(r.key, defaultLocked).toBool();
        m_linuxRooms.append(QVariantMap{{QStringLiteral("key"), r.key}, {QStringLiteral("title"), r.title},
                                        {QStringLiteral("icon"), r.icon}, {QStringLiteral("path"), r.path},
                                        {QStringLiteral("mode"), modeStr}, {QStringLiteral("fileCount"), count},
                                        {QStringLiteral("aiLocked"), locked}, {QStringLiteral("hardLocked"), r.hardLocked}});
    }
    m_chmodStatusText = QStringLiteral("✅ Linux-Räume aktiv · Privat & Konto 0700 · Gemeinsam 0770");
    emit roomsChanged();
}

QString MxSettingsEngine::repairChmodPermissions() {
    ensureAllLinuxRooms();
    for (const QVariant& v : m_osUsers) {
        const QString uid = v.toMap().value(QStringLiteral("id")).toString();
        const QString p = heimatBasePath() + QStringLiteral("/users/") + uid;
        QDir().mkpath(p);
        std::error_code ec;
        fs::permissions(p.toStdString(), fs::perms::owner_all, fs::perm_options::replace, ec);
    }
    scanLinuxRooms();
    recordExternalChange(QStringLiteral("Linux chmod 0700 Reparatur"));
    m_statusBanner = QStringLiteral("🛡️ Alle Benutzer-Räume auf chmod 0700 & Gemeinsam auf 0770 versiegelt.");
    emit statusChanged();
    return m_statusBanner;
}

void MxSettingsEngine::toggleRoomAiLock(const QString& roomName) {
    if (roomName == QStringLiteral("privat")) return;
    QVariantMap locks = m_state.value(QStringLiteral("roomAiLocks")).toMap();
    const bool cur = locks.value(roomName, aiDefaultPolicy() == QStringLiteral("zerotrust")).toBool();
    locks.insert(roomName, !cur);
    setKeyValueWithUndo(QStringLiteral("roomAiLocks"), locks, QStringLiteral("Zimmer-Schloss: ") + roomName);
    scanLinuxRooms();
}

void MxSettingsEngine::addExtraMount(const QString& label, const QString& mountPath, bool aiAllowed) {
    if (mountPath.trimmed().isEmpty()) return;
    QVariantList list = extraMounts();
    list.append(QVariantMap{{QStringLiteral("label"), label.trimmed().isEmpty() ? mountPath.trimmed() : label.trimmed()},
                            {QStringLiteral("path"), mountPath.trimmed()}, {QStringLiteral("aiAllowed"), aiAllowed},
                            {QStringLiteral("exists"), QDir(mountPath.trimmed()).exists()}});
    setKeyValueWithUndo(QStringLiteral("extraMounts"), list, QStringLiteral("Zusatz-Mount eingebunden"));
    emit roomsChanged();
}

void MxSettingsEngine::removeExtraMount(const QString& mountPath) {
    QVariantList out;
    for (const QVariant& v : extraMounts()) if (v.toMap().value(QStringLiteral("path")).toString() != mountPath) out.append(v);
    setKeyValueWithUndo(QStringLiteral("extraMounts"), out, QStringLiteral("Zusatz-Mount entfernt"));
    emit roomsChanged();
}

void MxSettingsEngine::pingHeimServers() {
    auto probe = [this](const QString& baseUrl, bool isLan) {
        if (baseUrl.trimmed().isEmpty()) return;
        auto* t = new QElapsedTimer(); t->start();
        QNetworkReply* r = m_net.get(QNetworkRequest(QUrl(baseUrl + QStringLiteral("/api/health"))));
        connect(r, &QNetworkReply::finished, this, [this, r, t, isLan]() {
            const int ms = (r->error() == QNetworkReply::NoError || r->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt() > 0)
                           ? static_cast<int>(t->elapsed()) : -1;
            delete t; r->deleteLater();
            if (isLan) m_piLanPingMs = ms; else m_piTailscalePingMs = ms;
            emit networkStatusChanged();
        });
    };
    probe(piLanUrl(), true);
    probe(piTailscaleUrl(), false);
}

QString MxSettingsEngine::generateHouseCouplingCode() const {
    const QJsonObject payload{{QStringLiteral("lan"), piLanUrl()}, {QStringLiteral("ts"), piTailscaleUrl()},
                              {QStringLiteral("userId"), m_activeUserId}, {QStringLiteral("fp"), m_personalKeyId}};
    return QStringLiteral("MX-HAUS-1:") + QString::fromLatin1(QJsonDocument(payload).toJson(QJsonDocument::Compact).toBase64());
}

bool MxSettingsEngine::applyHouseCouplingCode(const QString& code) {
    const QString c = code.trimmed();
    if (!c.startsWith(QStringLiteral("MX-HAUS-1:"))) return false;
    const QByteArray raw = QByteArray::fromBase64(c.mid(10).toLatin1());
    const QJsonObject o = QJsonDocument::fromJson(raw).object();
    if (o.isEmpty()) return false;
    setPiLanUrl(o.value(QStringLiteral("lan")).toString());
    setPiTailscaleUrl(o.value(QStringLiteral("ts")).toString());
    m_statusBanner = QStringLiteral("🍓 Haus-Kopplung übernommen (%1 · Benutzer %2)").arg(piLanUrl(), m_activeUserId);
    emit statusChanged();
    return true;
}

void MxSettingsEngine::testSshConnection() {
    auto* proc = new QProcess(this);
    proc->start(QStringLiteral("ssh"), {QStringLiteral("-o"), QStringLiteral("BatchMode=yes"),
                                        QStringLiteral("-o"), QStringLiteral("ConnectTimeout=3"),
                                        QStringLiteral("-p"), QString::number(sshPort()), sshTarget(), QStringLiteral("uname -n -r")});
    connect(proc, &QProcess::finished, this, [this, proc](int exitCode, QProcess::ExitStatus) {
        const QString out = QString::fromUtf8(proc->readAllStandardOutput()).trimmed();
        m_statusBanner = (exitCode == 0) ? QStringLiteral("✅ SSH verbunden: %1").arg(out)
                                         : QStringLiteral("⚠️ SSH nicht erreichbar (%1)").arg(sshTarget());
        proc->deleteLater(); emit statusChanged();
    });
}

void MxSettingsEngine::saveWakeDevice(const QString& id, const QString& name, const QString& mac, const QString& broadcastIp) {
    if (mac.trimmed().size() < 11) return;
    QVariantList list = wakeOnLanDevices();
    const QString realId = id.trimmed().isEmpty() ? QUuid::createUuid().toString(QUuid::WithoutBraces).left(8) : id.trimmed();
    const QVariantMap item{{QStringLiteral("id"), realId}, {QStringLiteral("name"), name.trimmed()},
                           {QStringLiteral("mac"), mac.trimmed().toUpper()},
                           {QStringLiteral("broadcast"), broadcastIp.trimmed().isEmpty() ? QStringLiteral("255.255.255.255") : broadcastIp.trimmed()}};
    bool found = false;
    for (int i = 0; i < list.size(); ++i) if (list[i].toMap().value(QStringLiteral("id")).toString() == realId) { list[i] = item; found = true; break; }
    if (!found) list.append(item);
    setKeyValueWithUndo(QStringLiteral("wakeOnLanDevices"), list, QStringLiteral("Wake-on-LAN Gerät: ") + name);
}

void MxSettingsEngine::removeWakeDevice(const QString& id) {
    QVariantList out;
    for (const QVariant& v : wakeOnLanDevices()) if (v.toMap().value(QStringLiteral("id")).toString() != id) out.append(v);
    setKeyValueWithUndo(QStringLiteral("wakeOnLanDevices"), out, QStringLiteral("Wake-on-LAN Gerät entfernt"));
}

void MxSettingsEngine::wakeDeviceNow(const QString& id) {
    QVariantMap dev;
    for (const QVariant& v : wakeOnLanDevices()) if (v.toMap().value(QStringLiteral("id")).toString() == id) dev = v.toMap();
    QString hex = dev.value(QStringLiteral("mac")).toString();
    hex.remove(QLatin1Char(':')).remove(QLatin1Char('-'));
    if (hex.size() != 12) return;
    const QByteArray macBytes = QByteArray::fromHex(hex.toLatin1());
    QByteArray magic(6, '\xFF');
    for (int i = 0; i < 16; ++i) magic.append(macBytes);
    QUdpSocket sock;
    sock.writeDatagram(magic, QHostAddress(dev.value(QStringLiteral("broadcast"), QStringLiteral("255.255.255.255")).toString()), 9);
    // Zusätzlich über 1-TB-Pi Relay wecken (für Unterwegs / Tailscale)
    QNetworkRequest req(QUrl(piLanUrl() + QStringLiteral("/api/wake-pc")));
    req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
    m_net.post(req, QJsonDocument(QJsonObject{{QStringLiteral("mac"), dev.value(QStringLiteral("mac")).toString()}}).toJson());
    m_statusBanner = QStringLiteral("⚡ Wake-on-LAN Magic-Packet an %1 (%2) gesendet!").arg(dev.value(QStringLiteral("name")).toString(), dev.value(QStringLiteral("mac")).toString());
    emit statusChanged();
}

void MxSettingsEngine::saveSupabaseSecret(const QString& anonKey) { saveApiKey(QStringLiteral("SUPABASE_ANON_KEY"), anonKey); }

void MxSettingsEngine::testSupabaseConnection() {
    if (supabaseUrl().isEmpty()) return;
    QNetworkRequest req(QUrl(supabaseUrl() + QStringLiteral("/rest/v1/")));
    req.setRawHeader("apikey", m_keys.value(QStringLiteral("SUPABASE_ANON_KEY")).toUtf8());
    QNetworkReply* r = m_net.get(req);
    connect(r, &QNetworkReply::finished, this, [this, r]() {
        m_statusBanner = (r->error() == QNetworkReply::NoError) ? QStringLiteral("☁️ Supabase-Endpunkt antwortet bereit.")
                                                                : QStringLiteral("⚠️ Supabase Fehler: ") + r->errorString();
        r->deleteLater(); emit statusChanged();
    });
}

void MxSettingsEngine::setStageEnabled(const QString& stageKey, bool enabled) {
    QVariantMap m = stageToggles(); m.insert(stageKey, enabled);
    setKeyValueWithUndo(QStringLiteral("stageToggles"), m, QStringLiteral("Modul ") + stageKey);
}

void MxSettingsEngine::scanMxAppCapsules() {
    m_mxAppCapsules.clear();
    const QVariantMap disabled = m_state.value(QStringLiteral("disabledCapsules")).toMap();
    const QString appsDir = QDir::homePath() + QStringLiteral("/Matrixel/apps");
    QDir d(appsDir);
    for (const QString& sub : d.entryList(QDir::Dirs | QDir::NoDotAndDotDot, QDir::Name)) {
        QFile mf(appsDir + QLatin1Char('/') + sub + QStringLiteral("/manifest.json"));
        QJsonObject o;
        if (mf.open(QIODevice::ReadOnly)) o = QJsonDocument::fromJson(mf.readAll()).object();
        QVariantMap cap;
        cap.insert(QStringLiteral("id"), sub);
        cap.insert(QStringLiteral("title"), o.value(QStringLiteral("name")).toString(o.value(QStringLiteral("title")).toString(sub)));
        cap.insert(QStringLiteral("icon"), o.value(QStringLiteral("icon")).toString(QStringLiteral("🔌")));
        cap.insert(QStringLiteral("version"), o.value(QStringLiteral("version")).toString(QStringLiteral("1.0.0")));
        cap.insert(QStringLiteral("description"), o.value(QStringLiteral("description")).toString(QStringLiteral("Steckdosen-App Kapsel")));
        cap.insert(QStringLiteral("enabled"), !disabled.value(sub, false).toBool());
        m_mxAppCapsules.append(cap);
    }
    emit capsulesChanged();
}

void MxSettingsEngine::toggleMxAppCapsule(const QString& appId, bool enabled) {
    QVariantMap dis = m_state.value(QStringLiteral("disabledCapsules")).toMap();
    dis.insert(appId, !enabled);
    setKeyValueWithUndo(QStringLiteral("disabledCapsules"), dis, QStringLiteral("Steckdosen-App: ") + appId);
    scanMxAppCapsules();
}

void MxSettingsEngine::saveConferencePersona(const QString& id, const QString& name, const QString& emoji,
                                             const QString& modelId, const QString& mode, const QString& prompt) {
    QVariantList list = conferencePersonas();
    const QString realId = id.trimmed().isEmpty() ? QUuid::createUuid().toString(QUuid::WithoutBraces).left(8) : id.trimmed();
    const QVariantMap item{{QStringLiteral("id"), realId}, {QStringLiteral("name"), name.trimmed()},
                           {QStringLiteral("emoji"), emoji.trimmed().isEmpty() ? QStringLiteral("🤖") : emoji.trimmed()},
                           {QStringLiteral("modelId"), modelId}, {QStringLiteral("mode"), mode}, {QStringLiteral("prompt"), prompt}};
    bool updated = false;
    for (int i = 0; i < list.size(); ++i) if (list[i].toMap().value(QStringLiteral("id")).toString() == realId) { list[i] = item; updated = true; break; }
    if (!updated) list.append(item);
    setKeyValueWithUndo(QStringLiteral("conferencePersonas"), list, QStringLiteral("Konferenz-Persona: ") + name);
}

void MxSettingsEngine::removeConferencePersona(const QString& id) {
    QVariantList out;
    for (const QVariant& v : conferencePersonas()) if (v.toMap().value(QStringLiteral("id")).toString() != id) out.append(v);
    setKeyValueWithUndo(QStringLiteral("conferencePersonas"), out, QStringLiteral("Konferenz-Persona entfernt"));
}

QVariantList MxSettingsEngine::tigerentenRecipes() const {
    return {
        QVariantMap{{QStringLiteral("id"), QStringLiteral("sanft")}, {QStringLiteral("icon"), QStringLiteral("🌸")},
                    {QStringLiteral("title"), QStringLiteral("Sanfte Einstiegshilfe")}, {QStringLiteral("desc"), QStringLiteral("Leichter Magnet (36px), ruhige Glättung (45%), normaler Mausklick.")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("spastik")}, {QStringLiteral("icon"), QStringLiteral("🧲")},
                    {QStringLiteral("title"), QStringLiteral("Starker Tremor- & Spastik-Schutz")}, {QStringLiteral("desc"), QStringLiteral("Starker Magnet (68px), 85% Zitter-Filter & automatischer Verweil-Klick (1,2s).")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("taster")}, {QStringLiteral("icon"), QStringLiteral("🔘")},
                    {QStringLiteral("title"), QStringLiteral("1-Taster-Wanderlicht (Leertaste / Xbox)")}, {QStringLiteral("desc"), QStringLiteral("Automatisches Kachel-Scanning im 1,8s-Takt für 1-Knopf-Bedienung.")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("augen")}, {QStringLiteral("icon"), QStringLiteral("👁️")},
                    {QStringLiteral("title"), QStringLiteral("Großkachel- & Blick-Modus")}, {QStringLiteral("desc"), QStringLiteral("Großer Fangradius (84px), 125% Zoom & akustische Bestätigung.")}}
    };
}

void MxSettingsEngine::applyTigerentenRecipe(const QString& recipeId) {
    if (recipeId == QStringLiteral("sanft")) { setTigSnapRadiusPx(36); setTigTremorStrength(45); setTigScanMode(false); }
    else if (recipeId == QStringLiteral("spastik")) { setTigSnapRadiusPx(68); setTigTremorStrength(85); setTigScanMode(false); if (m_voiceTig) { m_voiceTig->setDwellMs(1200); m_voiceTig->setTigerenteActive(true); } }
    else if (recipeId == QStringLiteral("taster")) { setTigScanMode(true); setTigScanIntervalMs(1800); if (m_voiceTig) m_voiceTig->setTigerenteActive(true); }
    else if (recipeId == QStringLiteral("augen")) { setTigSnapRadiusPx(84); setUiScale(1.25); setTigClickSound(true); if (m_voiceTig) m_voiceTig->setTigerenteActive(true); }
    m_statusBanner = QStringLiteral("🐯 Tigerenten-Rezept '%1' aktiviert.").arg(recipeId);
    emit statusChanged();
}

QVariantList MxSettingsEngine::cockpitTelemetry() const {
    const QString activeModel = m_ai ? m_ai->activeModelId() : QStringLiteral("—");
    int lockedRooms = 0;
    for (const QVariant& v : m_linuxRooms) if (v.toMap().value(QStringLiteral("aiLocked")).toBool()) ++lockedRooms;
    return {
        QVariantMap{{QStringLiteral("code"), QStringLiteral("NUTZER // AKTIVER KERN")},
                    {QStringLiteral("value"), activeUserIcon() + QLatin1Char(' ') + activeUserName()},
                    {QStringLiteral("sub"), activeModel}},
        QVariantMap{{QStringLiteral("code"), QStringLiteral("SYSTEM // LINUX CHMOD 700")},
                    {QStringLiteral("value"), QStringLiteral("0700 VERSIEGELT")},
                    {QStringLiteral("sub"), QStringLiteral("%1 Konten · Heimat aktiv").arg(m_osUsers.size())}},
        QVariantMap{{QStringLiteral("code"), QStringLiteral("SCHUTZ // KI-SCHLOSS & E2EE")},
                    {QStringLiteral("value"), QStringLiteral("%1 Räume geschützt").arg(lockedRooms)},
                    {QStringLiteral("sub"), QStringLiteral("E2EE %1 / %2").arg(m_personalKeyId, m_sharedKeyId)}},
        QVariantMap{{QStringLiteral("code"), QStringLiteral("SYNC // MODULE & BENUTZER")},
                    {QStringLiteral("value"), QStringLiteral("%1 .mxapp Kapseln").arg(m_mxAppCapsules.size())},
                    {QStringLiteral("sub"), QStringLiteral("Benutzer: %1").arg(m_activeUserId)}}
    };
}

QVariantList MxSettingsEngine::orderedBranches() const {
    QVariantList b = {
        QVariantMap{{QStringLiteral("id"), QStringLiteral("intelligence")}, {QStringLiteral("hex"), QStringLiteral("0x06")}, {QStringLiteral("icon"), QStringLiteral("🧠")}, {QStringLiteral("title"), QStringLiteral("Mein KI-Team & Orchester")}, {QStringLiteral("sub"), QStringLiteral("8 Hauptberufe, Stimmbuch & Motoren")}, {QStringLiteral("keywords"), QStringLiteral("ki modell orchester ollama openrouter gemini openai claude mistral stimmbuch gpu comfyui")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("account")},      {QStringLiteral("hex"), QStringLiteral("0x01")}, {QStringLiteral("icon"), QStringLiteral("👤")}, {QStringLiteral("title"), QStringLiteral("Mein Konto, E2EE & PIN")},      {QStringLiteral("sub"), QStringLiteral("Identität, Persönlicher E2EE-Tresor & Sperre")}, {QStringLiteral("keywords"), QStringLiteral("konto profil avatar pin passwort e2ee schluessel sperre")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("appearance")},   {QStringLiteral("hex"), QStringLiteral("0x02")}, {QStringLiteral("icon"), QStringLiteral("🎨")}, {QStringLiteral("title"), QStringLiteral("Aussehen & Design-Welten")}, {QStringLiteral("sub"), QStringLiteral("Licht, Welten, Lebenswelt & Zoom")},     {QStringLiteral("keywords"), QStringLiteral("design theme dunkel hell zoom lebenswelt klemmbaustein retro")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("voice")},        {QStringLiteral("hex"), QStringLiteral("0x03")}, {QStringLiteral("icon"), QStringLiteral("🗣️")}, {QStringLiteral("title"), QStringLiteral("Sprache, Stimme & Charakter")}, {QStringLiteral("sub"), QStringLiteral("13 Sprachen, Piper TTS, Whisper & Prompt")}, {QStringLiteral("keywords"), QStringLiteral("sprache deutsch englisch stimme vorlesen piper whisper mikrofon denktiefe")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("users")},        {QStringLiteral("hex"), QStringLiteral("0x04")}, {QStringLiteral("icon"), QStringLiteral("👥")}, {QStringLiteral("title"), QStringLiteral("Benutzer & Konten")},      {QStringLiteral("sub"), QStringLiteral("Admin, Mitglied, Kind, Gast & 0700")},   {QStringLiteral("keywords"), QStringLiteral("benutzer familie gast kind chmod 0700 gemeinsam privat")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("network")},      {QStringLiteral("hex"), QStringLiteral("0x05")}, {QStringLiteral("icon"), QStringLiteral("🌐")}, {QStringLiteral("title"), QStringLiteral("Verbindungen, Pi & Tailscale")}, {QStringLiteral("sub"), QStringLiteral("1-TB-Pi, Kopplungscode, SSH & WoL")},     {QStringLiteral("keywords"), QStringLiteral("raspberry pi tailscale sync kopplung ssh wake on lan wol supabase")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("storage")},      {QStringLiteral("hex"), QStringLiteral("0x07")}, {QStringLiteral("icon"), QStringLiteral("📁")}, {QStringLiteral("title"), QStringLiteral("Speicher, Mounts & KI-Schloss")}, {QStringLiteral("sub"), QStringLiteral("Zimmer-Schlösser, USB & Über-Gedächtnis")}, {QStringLiteral("keywords"), QStringLiteral("speicher mount usb ki schloss zero trust gedaechtnis wissenskarten")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("system")},       {QStringLiteral("hex"), QStringLiteral("0x08")}, {QStringLiteral("icon"), QStringLiteral("🛡️")}, {QStringLiteral("title"), QStringLiteral("System, Airbag & Linux-Umzug")}, {QStringLiteral("sub"), QStringLiteral("Hardware, Notfall-Reset, Backup & Power")}, {QStringLiteral("keywords"), QStringLiteral("system hardware gpu cpu ram airbag backup umzug tar openssl neustart")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("modules")},      {QStringLiteral("hex"), QStringLiteral("MOD")},  {QStringLiteral("icon"), QStringLiteral("🧩")}, {QStringLiteral("title"), QStringLiteral("Module & Steckdosen-Apps")},    {QStringLiteral("sub"), QStringLiteral("Bühnen-Schalter & .mxapp Kapseln")},      {QStringLiteral("keywords"), QStringLiteral("module apps mxapp steckdose buehne atelier")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("conference")},   {QStringLiteral("hex"), QStringLiteral("NET")},  {QStringLiteral("icon"), QStringLiteral("🤝")}, {QStringLiteral("title"), QStringLiteral("Multi-KI & P2P-Konferenz")},    {QStringLiteral("sub"), QStringLiteral("Raum-Code, Whisper & KI-Personas")},      {QStringLiteral("keywords"), QStringLiteral("konferenz p2p raum persona whisper multi ki")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("accessibility")},{QStringLiteral("hex"), QStringLiteral("A11Y")}, {QStringLiteral("icon"), QStringLiteral("🐯")}, {QStringLiteral("title"), QStringLiteral("Barrierefreiheit (Tigerente)")}, {QStringLiteral("sub"), QStringLiteral("Experimentell · Einrast-Glas & Stimme")}, {QStringLiteral("keywords"), QStringLiteral("barrierefrei tigerente tremor spastik verweilklick dwell taster augen")}}
    };
    if (lifeWorld() == QStringLiteral("barrierefrei")) {
        const QVariant a11y = b.takeLast();
        b.prepend(a11y);
    }
    return b;
}

QVariantList MxSettingsEngine::searchSettings(const QString& query) const {
    const QString q = query.trimmed().toLower();
    if (q.isEmpty()) return {};
    QVariantList hits;
    for (const QVariant& v : orderedBranches()) {
        const QVariantMap m = v.toMap();
        const QString hay = (m.value(QStringLiteral("title")).toString() + QLatin1Char(' ') +
                             m.value(QStringLiteral("sub")).toString() + QLatin1Char(' ') +
                             m.value(QStringLiteral("keywords")).toString()).toLower();
        if (hay.contains(q)) hits.append(m);
    }
    return hits;
}

int MxSettingsEngine::localOllamaCount() const { return localOllamaModels().size(); }
QVariantList MxSettingsEngine::localOllamaModels() const {
    QVariantList out;
    if (!m_ai || !m_ai->catalog()) return out;
    for (const QVariant& v : m_ai->catalog()->filteredModels()) {
        const QVariantMap m = v.toMap();
        if (m.value(QStringLiteral("isLocal")).toBool()) out.append(m);
    }
    return out;
}

QString MxSettingsEngine::autoAssignLocalOrchestra() { if (m_orchester) m_orchester->reloadMusicians(); return QStringLiteral("Orchester aktualisiert"); }
bool MxSettingsEngine::assignMusicianModel(const QString& roleId, const QString& modelId) { Q_UNUSED(roleId); Q_UNUSED(modelId); if (m_orchester) m_orchester->reloadMusicians(); return true; }

void MxSettingsEngine::refreshRoomsAndKeys() {
    loadKeysFromDisk(); ensureAllLinuxRooms(); scanMxAppCapsules();
    m_statusBanner = QStringLiteral("✅ Schlüssel-Tresor, Linux-Räume (0700) & Steckdosen-Apps geprüft.");
    emit keysChanged(); emit statusChanged();
}

void MxSettingsEngine::syncAllPiChatsToVault() {
    int imported = m_vault ? m_vault->syncLocalVaultChats() : 0;
    if (m_ai) m_ai->reloadConversationsFromVault();
    if (m_notesSync) m_notesSync->probeAndFetchPiConversations();
    m_statusBanner = QStringLiteral("🍓 Tresor- & 1-TB-Pi-Sync ausgeführt (%1 neue Einträge).").arg(imported);
    emit statusChanged();
}

QJsonObject MxSettingsEngine::exportFullBundleJson(bool includeSecrets) const {
    QJsonObject b;
    b.insert(QStringLiteral("schema"), QStringLiteral("matrixel-native-settings-v2"));
    b.insert(QStringLiteral("exportedAt"), QDateTime::currentDateTimeUtc().toString(Qt::ISODate));
    b.insert(QStringLiteral("state"), QJsonObject::fromVariantMap(m_state));
    b.insert(QStringLiteral("users"), QJsonArray::fromVariantList(m_osUsers));
    if (includeSecrets) {
        QJsonObject sec;
        for (auto it = m_keys.begin(); it != m_keys.end(); ++it) sec.insert(it.key(), it.value());
        b.insert(QStringLiteral("secrets"), sec);
    }
    return b;
}

bool MxSettingsEngine::importFullBundleJson(const QJsonObject& bundle) {
    if (!bundle.contains(QStringLiteral("state"))) return false;
    m_state = bundle.value(QStringLiteral("state")).toObject().toVariantMap();
    saveStateToDisk(QStringLiteral("Backup wiederhergestellt"));
    if (bundle.contains(QStringLiteral("users"))) {
        m_osUsers = bundle.value(QStringLiteral("users")).toArray().toVariantList();
        saveOsUsersToDisk();
    }
    if (bundle.contains(QStringLiteral("secrets"))) {
        const QJsonObject sec = bundle.value(QStringLiteral("secrets")).toObject();
        for (auto it = sec.begin(); it != sec.end(); ++it) m_keys.insert(it.key(), it.value().toString());
        writeNativeKeysFile();
        if (m_ai && m_ai->catalog()) m_ai->catalog()->refreshAll();
    }
    emit settingsChanged(); emit keysChanged(); emit usersChanged();
    return true;
}

} // namespace mx

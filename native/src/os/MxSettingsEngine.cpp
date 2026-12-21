#include "os/MxSettingsEngine.hpp"
#include "ai/MxConferenceEngine.hpp"
#include "ai/MxNativeAiEngine.hpp"
#include "ai/MxNativeModelCatalog.hpp"
#include "cockpit/MxSystemCockpit.hpp"
#include "orchester/MxOrchesterAndZoellner.hpp"
#include "os/MxVoiceAndTigerente.hpp"
#include "sync/MxNotesAndSyncEngine.hpp"
#include "tools/MxOsToolsEngine.hpp"
#include "ui/MxDesignEngine.hpp"
#include "vault/MxSqliteVault.hpp"

#include <QCryptographicHash>
#include <QDateTime>
#include <QDir>
#include <QElapsedTimer>
#include <QFile>
#include <QFileInfo>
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
#include <algorithm>
#include <filesystem>

namespace fs = std::filesystem;

namespace mx {

MxSettingsEngine::MxSettingsEngine(MxSqliteVault* vault, MxNativeAiEngine* aiEngine,
                                   MxOrchesterAndZoellner* orchester, MxNotesAndSyncEngine* notesSync,
                                   QObject* parent)
    : QObject(parent), m_vault(vault), m_ai(aiEngine), m_orchester(orchester), m_notesSync(notesSync) {
    loadOsUsersFromDisk();
    loadKeysFromDisk();
    loadAllFromDisk();
    ensureAllLinuxRooms();
    scanMxAppCapsules();

    m_autoLockTimer.setSingleShot(false);
    connect(&m_autoLockTimer, &QTimer::timeout, this, [this]() {
        if (m_osTools && m_osTools->hasPinConfigured() && !m_osTools->appLocked()) m_osTools->lockNow();
    });
    if (pinAutoLockMinutes() > 0) m_autoLockTimer.start(pinAutoLockMinutes() * 60 * 1000);
}

void MxSettingsEngine::attachSubsystems(MxDesignEngine* design, MxSystemCockpit* cockpit,
                                        MxVoiceAndTigerente* voiceTig, MxOsToolsEngine* osTools,
                                        MxConferenceEngine* conference) {
    m_design = design; m_cockpit = cockpit; m_voiceTig = voiceTig;
    m_osTools = osTools; m_conference = conference;
    if (m_design) {
        m_state[QStringLiteral("lightMood")] = m_design->darkMode() ? QStringLiteral("dark") : QStringLiteral("light");
        connect(m_design, &MxDesignEngine::themeChanged, this, [this]() {
            if (!m_design) return;
            const QString synced = m_design->darkMode() ? QStringLiteral("dark") : QStringLiteral("light");
            if (m_state.value(QStringLiteral("lightMood")).toString() != synced) {
                m_state[QStringLiteral("lightMood")] = synced;
                emit settingsChanged();
            }
        });
    }
    emit settingsChanged();
}

QString MxSettingsEngine::systemConfigDir() const {
    const QString p = QDir::homePath() + QStringLiteral("/.local/share/matrixel/system");
    QDir().mkpath(p);
    QFile::setPermissions(p, QFileDevice::ReadOwner | QFileDevice::WriteOwner | QFileDevice::ExeOwner);
    return p;
}

QString MxSettingsEngine::heimatBasePath() const {
    return QDir::homePath() + QStringLiteral("/Matrixel-Heimat");
}

QString MxSettingsEngine::maskSecret(const QString& raw) {
    const QString t = raw.trimmed();
    if (t.isEmpty()) return QStringLiteral("Nicht hinterlegt");
    if (t.size() <= 10) return QStringLiteral("••••••••");
    return t.left(6) + QStringLiteral("••••••") + t.right(4);
}

QString MxSettingsEngine::deriveKeyFingerprint(const QString& raw) {
    if (raw.trimmed().isEmpty()) return QStringLiteral("Nicht gesetzt");
    const QByteArray h = QCryptographicHash::hash(raw.trimmed().toUtf8(), QCryptographicHash::Sha256).toHex().toUpper();
    return QStringLiteral("#") + QString::fromLatin1(h.left(4));
}

void MxSettingsEngine::loadAllFromDisk() {
    QFile f(systemConfigDir() + QStringLiteral("/native-settings.json"));
    if (f.open(QIODevice::ReadOnly)) {
        m_state = QJsonDocument::fromJson(f.readAll()).object().toVariantMap();
    }
    if (!m_state.contains(QStringLiteral("localEngineProfiles"))) {
        QVariantList profs;
        profs.append(QVariantMap{{QStringLiteral("id"), QStringLiteral("local-ollama")},
                                 {QStringLiteral("name"), QStringLiteral("Heim-GPU Ollama")},
                                 {QStringLiteral("kind"), QStringLiteral("ollama")},
                                 {QStringLiteral("lanUrl"), QStringLiteral("http://127.0.0.1:11434")},
                                 {QStringLiteral("tailscaleUrl"), QString()},
                                 {QStringLiteral("numCtx"), 16384},
                                 {QStringLiteral("temp"), 0.3},
                                 {QStringLiteral("keepAlive"), QStringLiteral("15m")}});
        m_state.insert(QStringLiteral("localEngineProfiles"), profs);
    }
    if (!m_state.contains(QStringLiteral("modelDefaults"))) {
        m_state.insert(QStringLiteral("modelDefaults"),
                       QVariantMap{{QStringLiteral("temperature"), 0.7},
                                   {QStringLiteral("topP"), 0.95},
                                   {QStringLiteral("maxTokens"), 8192},
                                   {QStringLiteral("thinking"), QStringLiteral("auto")}});
    }
    if (!m_state.contains(QStringLiteral("stageToggles"))) {
        m_state.insert(QStringLiteral("stageToggles"),
                       QVariantMap{{QStringLiteral("atelier"), true}, {QStringLiteral("sketch"), true},
                                   {QStringLiteral("notes"), true}, {QStringLiteral("bibliothekar"), true},
                                   {QStringLiteral("tools"), true}, {QStringLiteral("conference"), true},
                                   {QStringLiteral("terminal"), true}, {QStringLiteral("tigerente"), true}});
    }
    if (!m_state.contains(QStringLiteral("wakeOnLanDevices"))) {
        QVariantList wol;
        QFile wf(systemConfigDir() + QStringLiteral("/wol-devices.json"));
        if (wf.open(QIODevice::ReadOnly)) wol = QJsonDocument::fromJson(wf.readAll()).array().toVariantList();
        m_state.insert(QStringLiteral("wakeOnLanDevices"), wol);
    }
    if (!m_state.contains(QStringLiteral("conferencePersonas"))) {
        QVariantList pers;
        pers.append(QVariantMap{{QStringLiteral("id"), QStringLiteral("architekt")},
                                {QStringLiteral("name"), QStringLiteral("Architektur-Wächter")},
                                {QStringLiteral("emoji"), QStringLiteral("🏛️")},
                                {QStringLiteral("modelId"), QString()},
                                {QStringLiteral("mode"), QStringLiteral("room")},
                                {QStringLiteral("prompt"), QStringLiteral("Prüft Modularität (<600 Zeilen) und OOP.")}});
        pers.append(QVariantMap{{QStringLiteral("id"), QStringLiteral("atelier-muse")},
                                {QStringLiteral("name"), QStringLiteral("Atelier-Muse")},
                                {QStringLiteral("emoji"), QStringLiteral("🌸")},
                                {QStringLiteral("modelId"), QString()},
                                {QStringLiteral("mode"), QStringLiteral("mention")},
                                {QStringLiteral("prompt"), QStringLiteral("Kreativer Begleiter für Skizzen & Geschichten.")}});
        m_state.insert(QStringLiteral("conferencePersonas"), pers);
    }
    m_personalKeyId = m_state.value(QStringLiteral("personalKeyFingerprint"), QStringLiteral("Nicht gesetzt")).toString();
    m_sharedKeyId = m_state.value(QStringLiteral("sharedKeyFingerprint"), QStringLiteral("Nicht gesetzt")).toString();
    if (lifeWorld() == QStringLiteral("barrierefrei")) m_activeBranch = QStringLiteral("accessibility");
}

void MxSettingsEngine::saveStateToDisk(const QString& changeLabel) {
    QFile f(systemConfigDir() + QStringLiteral("/native-settings.json"));
    if (f.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
        f.write(QJsonDocument(QJsonObject::fromVariantMap(m_state)).toJson(QJsonDocument::Indented));
        f.close();
        QFile::setPermissions(f.fileName(), QFileDevice::ReadOwner | QFileDevice::WriteOwner);
    }
    if (!changeLabel.isEmpty()) {
        m_lastChangeLabel = changeLabel;
        emit journalChanged();
    }
}

void MxSettingsEngine::setKeyValueWithUndo(const QString& key, const QVariant& value, const QString& changeLabel) {
    if (m_state.value(key) == value) return;
    m_undoStack.append(qMakePair(changeLabel, m_state));
    if (m_undoStack.size() > 25) m_undoStack.removeFirst();
    m_state.insert(key, value);
    saveStateToDisk(changeLabel);
    emit settingsChanged();
}

void MxSettingsEngine::recordExternalChange(const QString& label) {
    m_lastChangeLabel = label;
    emit journalChanged();
}

bool MxSettingsEngine::undoLastChange() {
    if (m_undoStack.isEmpty()) return false;
    const auto prev = m_undoStack.takeLast();
    m_state = prev.second;
    saveStateToDisk();
    m_lastChangeLabel = QStringLiteral("Zurückgestellt: ") + prev.first;
        emit settingsChanged();
    emit journalChanged();
    m_statusBanner = QStringLiteral("↺ Änderung rückgängig gemacht: %1").arg(prev.first);
    emit statusChanged();
    return true;
}

void MxSettingsEngine::loadOsUsersFromDisk() {
    QFile f(systemConfigDir() + QStringLiteral("/os-users.json"));
    if (f.open(QIODevice::ReadOnly)) {
        const QJsonObject root = QJsonDocument::fromJson(f.readAll()).object();
        m_osUsers = root.value(QStringLiteral("users")).toArray().toVariantList();
        m_activeUserId = root.value(QStringLiteral("activeUserId")).toString(QStringLiteral("walter"));
    }
    if (m_osUsers.isEmpty()) {
        const QString sysUser = qEnvironmentVariable("USER", QStringLiteral("walter"));
        m_osUsers.append(QVariantMap{{QStringLiteral("id"), QStringLiteral("walter")},
                                     {QStringLiteral("name"), sysUser == QStringLiteral("matrixel") ? QStringLiteral("Walter") : sysUser},
                                     {QStringLiteral("emoji"), QStringLiteral("🦊")},
                                     {QStringLiteral("role"), QStringLiteral("admin")}});
        m_osUsers.append(QVariantMap{{QStringLiteral("id"), QStringLiteral("romana")},
                                     {QStringLiteral("name"), QStringLiteral("Romana")},
                                     {QStringLiteral("emoji"), QStringLiteral("🌸")},
                                     {QStringLiteral("role"), QStringLiteral("member")}});
        m_osUsers.append(QVariantMap{{QStringLiteral("id"), QStringLiteral("kind")},
                                     {QStringLiteral("name"), QStringLiteral("Kinder-Modus")},
                                     {QStringLiteral("emoji"), QStringLiteral("🐯")},
                                     {QStringLiteral("role"), QStringLiteral("child")}});
        m_osUsers.append(QVariantMap{{QStringLiteral("id"), QStringLiteral("gast")},
                                     {QStringLiteral("name"), QStringLiteral("Besucher / Gast")},
                                     {QStringLiteral("emoji"), QStringLiteral("🧳")},
                                     {QStringLiteral("role"), QStringLiteral("guest")}});
        saveOsUsersToDisk();
    }
}

void MxSettingsEngine::saveOsUsersToDisk() {
    QJsonObject root;
    root.insert(QStringLiteral("activeUserId"), m_activeUserId);
    root.insert(QStringLiteral("users"), QJsonArray::fromVariantList(m_osUsers));
    QFile f(systemConfigDir() + QStringLiteral("/os-users.json"));
    if (f.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
        f.write(QJsonDocument(root).toJson(QJsonDocument::Indented));
        f.close();
        QFile::setPermissions(f.fileName(), QFileDevice::ReadOwner | QFileDevice::WriteOwner);
    }
}

QString MxSettingsEngine::activeUserName() const {
    for (const QVariant& v : m_osUsers) {
        const QVariantMap m = v.toMap();
        if (m.value(QStringLiteral("id")).toString() == m_activeUserId) return m.value(QStringLiteral("name")).toString();
    }
    return QStringLiteral("Walter");
}

QString MxSettingsEngine::activeUserIcon() const {
    for (const QVariant& v : m_osUsers) {
        const QVariantMap m = v.toMap();
        if (m.value(QStringLiteral("id")).toString() == m_activeUserId) return m.value(QStringLiteral("emoji")).toString();
    }
    return QStringLiteral("🦊");
}

QString MxSettingsEngine::activeUserRole() const {
    for (const QVariant& v : m_osUsers) {
        const QVariantMap m = v.toMap();
        if (m.value(QStringLiteral("id")).toString() == m_activeUserId) return m.value(QStringLiteral("role")).toString();
    }
    return QStringLiteral("admin");
}

QString MxSettingsEngine::greetingLine() const {
    const int h = QTime::currentTime().hour();
    const QString g = (h < 11) ? QStringLiteral("Guten Morgen") : (h < 18 ? QStringLiteral("Willkommen daheim") : QStringLiteral("Schönen Feierabend"));
    return QStringLiteral("%1, %2 %3").arg(g, activeUserIcon(), activeUserName());
}

void MxSettingsEngine::setActiveUserName(const QString& name) {
    if (name.trimmed().isEmpty()) return;
    updateOsUser(m_activeUserId, name.trimmed(), activeUserIcon(), activeUserRole());
}

void MxSettingsEngine::setActiveUserIcon(const QString& icon) {
    if (icon.trimmed().isEmpty()) return;
    updateOsUser(m_activeUserId, activeUserName(), icon.trimmed(), activeUserRole());
}

void MxSettingsEngine::setSettingsDepth(const QString& d) { setKeyValueWithUndo(QStringLiteral("settingsDepth"), d, QStringLiteral("Detailtiefe: ") + d); }
void MxSettingsEngine::setPresentationMode(const QString& m) { setKeyValueWithUndo(QStringLiteral("presentationMode"), m, QStringLiteral("Ansicht: ") + m); }
void MxSettingsEngine::setActiveBranch(const QString& b) { if (m_activeBranch != b) { m_activeBranch = b; emit settingsChanged(); } }

void MxSettingsEngine::setPinAutoLockMinutes(int mins) {
    setKeyValueWithUndo(QStringLiteral("pinAutoLockMinutes"), std::max(0, mins), QStringLiteral("Auto-Sperre"));
    m_autoLockTimer.stop();
    if (mins > 0) m_autoLockTimer.start(mins * 60 * 1000);
}

void MxSettingsEngine::setLightMood(const QString& mood) {
    setKeyValueWithUndo(QStringLiteral("lightMood"), mood, QStringLiteral("Lichtstimmung: ") + mood);
    if (m_design) {
        const bool wantDark = (mood == QStringLiteral("dark")) || (mood == QStringLiteral("system"));
        if (m_design->darkMode() != wantDark) m_design->toggleDarkMode();
    }
}

void MxSettingsEngine::setAccentPalette(const QString& pal) { setKeyValueWithUndo(QStringLiteral("accentPalette"), pal, QStringLiteral("Akzentfarbe: ") + pal); }

void MxSettingsEngine::setLifeWorld(const QString& world) {
    setKeyValueWithUndo(QStringLiteral("lifeWorld"), world, QStringLiteral("Lebenswelt: ") + world);
    if (world == QStringLiteral("barrierefrei")) {
        m_activeBranch = QStringLiteral("accessibility");
        if (m_voiceTig && !m_voiceTig->tigerenteActive()) m_voiceTig->setTigerenteActive(true);
    } else if (world == QStringLiteral("kinder") && m_design) {
        m_design->setActiveId(QStringLiteral("klemmbaustein"));
    }
    emit settingsChanged();
}

void MxSettingsEngine::setUiMode(const QString& mode) { setKeyValueWithUndo(QStringLiteral("uiMode"), mode, QStringLiteral("Oberflächen-Umfang")); }

void MxSettingsEngine::setUiScale(double scale) {
    const double c = std::clamp(scale, 0.80, 1.40);
    setKeyValueWithUndo(QStringLiteral("uiScale"), c, QStringLiteral("UI-Zoom %1%").arg(qRound(c * 100)));
    }

void MxSettingsEngine::setWarnArchive(bool v) { setKeyValueWithUndo(QStringLiteral("warnArchive"), v, QStringLiteral("Archiv-Warner")); }
void MxSettingsEngine::setWarnWebSearch(bool v) { setKeyValueWithUndo(QStringLiteral("warnWebSearch"), v, QStringLiteral("Websuche-Warner")); }
void MxSettingsEngine::setWarnThinking(bool v) { setKeyValueWithUndo(QStringLiteral("warnThinking"), v, QStringLiteral("Denk-Warner")); }
void MxSettingsEngine::setAutoReadAloud(bool v) { setKeyValueWithUndo(QStringLiteral("autoReadAloud"), v, QStringLiteral("Auto-Vorlesen")); }
void MxSettingsEngine::setStartupChime(bool v) { setKeyValueWithUndo(QStringLiteral("startupChime"), v, QStringLiteral("Begrüßungsklang")); }
void MxSettingsEngine::setTtsVoiceEngine(const QString& v) { setKeyValueWithUndo(QStringLiteral("ttsVoiceEngine"), v, QStringLiteral("TTS-Stimme")); }
void MxSettingsEngine::setSttEngine(const QString& v) { setKeyValueWithUndo(QStringLiteral("sttEngine"), v, QStringLiteral("Spracherkennung")); }
void MxSettingsEngine::setDefaultThinkingMode(const QString& m) { setKeyValueWithUndo(QStringLiteral("defaultThinkingMode"), m, QStringLiteral("Standard-Denktiefe")); }
void MxSettingsEngine::setCustomSystemPrompt(const QString& p) { setKeyValueWithUndo(QStringLiteral("customSystemPrompt"), p, QStringLiteral("KI-Charakter")); }
void MxSettingsEngine::resetSystemPrompt() { setCustomSystemPrompt(QString()); }

void MxSettingsEngine::setOllamaUrl(const QString& url) {
    setKeyValueWithUndo(QStringLiteral("ollamaUrl"), url.trimmed(), QStringLiteral("Ollama-URL"));
    if (m_ai && m_ai->catalog()) m_ai->catalog()->refreshAll();
    emit keysChanged();
}

void MxSettingsEngine::setActiveLocalProfileId(const QString& id) { setKeyValueWithUndo(QStringLiteral("activeLocalProfileId"), id, QStringLiteral("Lokales Engine-Profil")); }
void MxSettingsEngine::setEaselServerType(const QString& t) { setKeyValueWithUndo(QStringLiteral("easelServerType"), t, QStringLiteral("Bild-Server Typ")); }
void MxSettingsEngine::setEaselServerUrl(const QString& u) { setKeyValueWithUndo(QStringLiteral("easelServerUrl"), u.trimmed(), QStringLiteral("Bild-Server URL")); }
void MxSettingsEngine::setEaselFreeOllamaVram(bool v) { setKeyValueWithUndo(QStringLiteral("easelFreeOllamaVram"), v, QStringLiteral("VRAM vor Malen freigeben")); }
void MxSettingsEngine::setEaselLocalUpscale(bool v) { setKeyValueWithUndo(QStringLiteral("easelLocalUpscale"), v, QStringLiteral("Lokales Upscaling")); }
void MxSettingsEngine::setActiveWorkspaceRealm(const QString& r) { setKeyValueWithUndo(QStringLiteral("activeWorkspaceRealm"), r, QStringLiteral("Arbeitsraum: ") + r); }
void MxSettingsEngine::setAiDefaultPolicy(const QString& p) { setKeyValueWithUndo(QStringLiteral("aiDefaultPolicy"), p, QStringLiteral("KI-Grundregel: ") + p); emit roomsChanged(); }
void MxSettingsEngine::setPiLanUrl(const QString& url) { setKeyValueWithUndo(QStringLiteral("piLanUrl"), url.trimmed(), QStringLiteral("Pi Heim-LAN URL")); }
void MxSettingsEngine::setPiTailscaleUrl(const QString& url) { setKeyValueWithUndo(QStringLiteral("piTailscaleUrl"), url.trimmed(), QStringLiteral("Pi Tailscale URL")); }
void MxSettingsEngine::setNetworkMode(const QString& mode) { setKeyValueWithUndo(QStringLiteral("networkMode"), mode, QStringLiteral("Netzwerk-Modus")); }
void MxSettingsEngine::setSyncRoomName(const QString& room) { setKeyValueWithUndo(QStringLiteral("syncRoomName"), room.trimmed(), QStringLiteral("Sync-Raum")); }
void MxSettingsEngine::setSyncAutoSse(bool v) { setKeyValueWithUndo(QStringLiteral("syncAutoSse"), v, QStringLiteral("Echtzeit-SSE Sync")); }
void MxSettingsEngine::setSshTarget(const QString& t) { setKeyValueWithUndo(QStringLiteral("sshTarget"), t.trimmed(), QStringLiteral("SSH-Ziel")); }
void MxSettingsEngine::setSshPort(int p) { setKeyValueWithUndo(QStringLiteral("sshPort"), std::clamp(p, 1, 65535), QStringLiteral("SSH-Port")); }
void MxSettingsEngine::setSupabaseUrl(const QString& u) { setKeyValueWithUndo(QStringLiteral("supabaseUrl"), u.trimmed(), QStringLiteral("Supabase URL")); }
void MxSettingsEngine::setSupabaseEmail(const QString& e) { setKeyValueWithUndo(QStringLiteral("supabaseEmail"), e.trimmed(), QStringLiteral("Supabase Konto")); }

void MxSettingsEngine::setConferenceRoomCode(const QString& c) {
    setKeyValueWithUndo(QStringLiteral("conferenceRoomCode"), c.trimmed(), QStringLiteral("Konferenz-Raum"));
    }
void MxSettingsEngine::setConferencePassphrase(const QString& p) { setKeyValueWithUndo(QStringLiteral("conferencePassphrase"), p, QStringLiteral("Konferenz-Codewort")); }

void MxSettingsEngine::setTigGrowthStage(const QString& s) { setKeyValueWithUndo(QStringLiteral("tigGrowthStage"), s, QStringLiteral("Tigerente Mitwachs-Stufe")); }
void MxSettingsEngine::setTigSnapRadiusPx(int px) {
    const int c = std::clamp(px, 16, 120);
    setKeyValueWithUndo(QStringLiteral("tigSnapRadiusPx"), c, QStringLiteral("Magnet-Radius %1px").arg(c));
    }
void MxSettingsEngine::setTigTremorStrength(int pct) { setKeyValueWithUndo(QStringLiteral("tigTremorStrength"), std::clamp(pct, 0, 100), QStringLiteral("Tremor-Glättung")); }
void MxSettingsEngine::setTigScanMode(bool on) { setKeyValueWithUndo(QStringLiteral("tigScanMode"), on, QStringLiteral("1-Taster Wanderlicht")); }
void MxSettingsEngine::setTigScanIntervalMs(int ms) { setKeyValueWithUndo(QStringLiteral("tigScanIntervalMs"), std::clamp(ms, 500, 5000), QStringLiteral("Wanderlicht-Takt")); }
void MxSettingsEngine::setTigClickSound(bool on) { setKeyValueWithUndo(QStringLiteral("tigClickSound"), on, QStringLiteral("Klick-Ton")); }
void MxSettingsEngine::setTigMotherTongue(const QString& code) { setKeyValueWithUndo(QStringLiteral("tigMotherTongue"), code, QStringLiteral("Muttersprache Meine Stimme")); }

void MxSettingsEngine::loadKeysFromDisk() {
    m_keys.clear();
    const QString keysPath = systemConfigDir() + QStringLiteral("/native-keys.json");
    QFile f(keysPath);
    const bool hadKeysFile = f.exists();
    if (hadKeysFile && f.open(QIODevice::ReadOnly)) {
        const QJsonObject o = QJsonDocument::fromJson(f.readAll()).object();
        for (auto it = o.begin(); it != o.end(); ++it) m_keys.insert(it.key(), it.value().toString());
    }
    if (!hadKeysFile) {
        QFile ef(QDir::homePath() + QStringLiteral("/Matrixel/.env"));
        if (ef.open(QIODevice::ReadOnly | QIODevice::Text)) {
            while (!ef.atEnd()) {
                const QString l = QString::fromUtf8(ef.readLine()).trimmed();
                const int eq = l.indexOf(QLatin1Char('='));
                if (l.startsWith(QLatin1Char('#')) || eq <= 0) continue;
                QString k = l.left(eq).trimmed();
                QString v = l.mid(eq + 1).trimmed().remove(QLatin1Char('"')).remove(QLatin1Char('\''));
                if (k == QStringLiteral("VITE_SUPABASE_ANON_KEY")) k = QStringLiteral("SUPABASE_ANON_KEY");
                if (!v.isEmpty() && m_keys.value(k).isEmpty()) m_keys.insert(k, v);
            }
        }
    }
    const char* envNames[] = {"OPENROUTER_API_KEY", "GEMINI_API_KEY", "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "MISTRAL_API_KEY", "SUPABASE_ANON_KEY"};
    for (const char* en : envNames) {
        const QString k = QString::fromLatin1(en);
        if (!m_keys.contains(k) && !qEnvironmentVariable(en).isEmpty()) m_keys.insert(k, qEnvironmentVariable(en));
        qputenv(en, m_keys.value(k).toUtf8());
    }
}

bool MxSettingsEngine::writeNativeKeysFile() const {
    QJsonObject o;
    for (auto it = m_keys.begin(); it != m_keys.end(); ++it) o.insert(it.key(), it.value());
    QFile f(systemConfigDir() + QStringLiteral("/native-keys.json"));
    if (!f.open(QIODevice::WriteOnly | QIODevice::Truncate)) return false;
    f.write(QJsonDocument(o).toJson(QJsonDocument::Indented));
    f.close();
    QFile::setPermissions(f.fileName(), QFileDevice::ReadOwner | QFileDevice::WriteOwner);
    return true;
}

bool MxSettingsEngine::saveApiKey(const QString& providerKeyName, const QString& secretValue) {
    const QString clean = secretValue.trimmed();
    m_keys.insert(providerKeyName, clean);
    qputenv(providerKeyName.toUtf8().constData(), clean.toUtf8());
    const bool ok = writeNativeKeysFile();
    if (m_ai && m_ai->catalog()) m_ai->catalog()->refreshAll();
    recordExternalChange(QStringLiteral("Schlüssel: ") + providerKeyName);
    m_statusBanner = clean.isEmpty()
        ? QStringLiteral("🗑️ Schlüssel %1 entfernt (Geister-Modelle ausgeblendet).").arg(providerKeyName)
        : QStringLiteral("🔑 Schlüssel %1 sicher gespeichert (chmod 0600) & Katalog aktualisiert.").arg(providerKeyName);
    emit keysChanged(); emit statusChanged();
    return ok;
}

QVariantList MxSettingsEngine::cloudProviders() const {
    struct P { const char* id; const char* key; const char* title; const char* icon; const char* hint; };
    static const P kList[] = {
        {"openrouter", "OPENROUTER_API_KEY", "OpenRouter (Universal-Katalog)", "🌐", "sk-or-v1-..."},
        {"gemini",     "GEMINI_API_KEY",     "Google Gemini (Direkt-API)",     "✨", "AIzaSy..."},
        {"openai",     "OPENAI_API_KEY",     "OpenAI (GPT / o-Serie)",         "🟢", "sk-proj-..."},
        {"anthropic",  "ANTHROPIC_API_KEY",  "Anthropic (Claude Direkt)",      "🟠", "sk-ant-..."},
        {"mistral",    "MISTRAL_API_KEY",    "Mistral AI (Europa / Paris)",    "🇫🇷", "mistral-..."}
    };
    QVariantList out;
    for (const auto& p : kList) {
        const QString kName = QString::fromLatin1(p.key);
        const QString val = m_keys.value(kName).trimmed();
        out.append(QVariantMap{{QStringLiteral("id"), QString::fromLatin1(p.id)},
                               {QStringLiteral("keyName"), kName},
                               {QStringLiteral("title"), QString::fromUtf8(p.title)},
                               {QStringLiteral("icon"), QString::fromUtf8(p.icon)},
                               {QStringLiteral("hint"), QString::fromLatin1(p.hint)},
                               {QStringLiteral("hasKey"), !val.isEmpty()},
                               {QStringLiteral("masked"), maskSecret(val)}});
    }
    return out;
}

void MxSettingsEngine::testCloudProvider(const QString& providerId) {
    QString url; QByteArray authHeader; QByteArray authVal;
    if (providerId == QStringLiteral("openrouter")) {
        url = QStringLiteral("https://openrouter.ai/api/v1/models");
        authHeader = "Authorization"; authVal = "Bearer " + m_keys.value(QStringLiteral("OPENROUTER_API_KEY")).toUtf8();
    } else if (providerId == QStringLiteral("gemini")) {
        url = QStringLiteral("https://generativelanguage.googleapis.com/v1beta/models?key=") + m_keys.value(QStringLiteral("GEMINI_API_KEY"));
    } else if (providerId == QStringLiteral("openai")) {
        url = QStringLiteral("https://api.openai.com/v1/models");
        authHeader = "Authorization"; authVal = "Bearer " + m_keys.value(QStringLiteral("OPENAI_API_KEY")).toUtf8();
    } else if (providerId == QStringLiteral("anthropic")) {
        url = QStringLiteral("https://api.anthropic.com/v1/models");
        authHeader = "x-api-key"; authVal = m_keys.value(QStringLiteral("ANTHROPIC_API_KEY")).toUtf8();
    } else if (providerId == QStringLiteral("mistral")) {
        url = QStringLiteral("https://api.mistral.ai/v1/models");
        authHeader = "Authorization"; authVal = "Bearer " + m_keys.value(QStringLiteral("MISTRAL_API_KEY")).toUtf8();
    }
    QNetworkRequest req{QUrl(url)};
    if (!authHeader.isEmpty()) req.setRawHeader(authHeader, authVal);
    if (providerId == QStringLiteral("anthropic")) req.setRawHeader("anthropic-version", "2023-06-01");
    auto* timer = new QElapsedTimer(); timer->start();
    QNetworkReply* r = m_net.get(req);
    connect(r, &QNetworkReply::finished, this, [this, r, providerId, timer]() {
        const qint64 ms = timer->elapsed(); delete timer;
        const int code = r->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        m_statusBanner = (r->error() == QNetworkReply::NoError && code >= 200 && code < 300)
            ? QStringLiteral("✅ %1 erreichbar & Schlüssel gültig (HTTP %2 · %3 ms)").arg(providerId).arg(code).arg(ms)
            : QStringLiteral("⚠️ %1 Test fehlgeschlagen (HTTP %2): %3").arg(providerId).arg(code).arg(r->errorString());
        r->deleteLater();
        emit statusChanged();
    });
}

void MxSettingsEngine::addCustomCloudModel(const QString& providerId, const QString& modelId, const QString& label) {
    if (modelId.trimmed().isEmpty()) return;
    QVariantList list = customCloudModels();
    const QString fullId = providerId + QStringLiteral(":") + modelId.trimmed();
    list.append(QVariantMap{{QStringLiteral("fullId"), fullId}, {QStringLiteral("provider"), providerId},
                            {QStringLiteral("modelId"), modelId.trimmed()},
                            {QStringLiteral("label"), label.trimmed().isEmpty() ? modelId.trimmed() : label.trimmed()}});
    setKeyValueWithUndo(QStringLiteral("customCloudModels"), list, QStringLiteral("Eigenes Cloud-Modell hinzugefügt"));
    emit keysChanged();
}

void MxSettingsEngine::removeCustomCloudModel(const QString& fullId) {
    QVariantList out;
    for (const QVariant& v : customCloudModels()) if (v.toMap().value(QStringLiteral("fullId")).toString() != fullId) out.append(v);
    setKeyValueWithUndo(QStringLiteral("customCloudModels"), out, QStringLiteral("Eigenes Modell entfernt"));
    emit keysChanged();
}

void MxSettingsEngine::setModelDefaultParams(double temp, double topP, int maxTokens, const QString& thinking) {
    setKeyValueWithUndo(QStringLiteral("modelDefaults"),
                        QVariantMap{{QStringLiteral("temperature"), std::clamp(temp, 0.0, 2.0)},
                                    {QStringLiteral("topP"), std::clamp(topP, 0.05, 1.0)},
                                    {QStringLiteral("maxTokens"), std::clamp(maxTokens, 256, 131072)},
                                    {QStringLiteral("thinking"), thinking}},
                        QStringLiteral("Standard-Modellparameter"));
}

void MxSettingsEngine::saveLocalEngineProfile(const QString& id, const QString& name, const QString& kind,
                                              const QString& lanUrl, const QString& tailscaleUrl,
                                              int numCtx, double temp, const QString& keepAlive) {
    QVariantList list = localEngineProfiles();
    const QString realId = id.trimmed().isEmpty() ? QUuid::createUuid().toString(QUuid::WithoutBraces).left(8) : id.trimmed();
    const QVariantMap item{{QStringLiteral("id"), realId}, {QStringLiteral("name"), name.trimmed()},
                           {QStringLiteral("kind"), kind}, {QStringLiteral("lanUrl"), lanUrl.trimmed()},
                           {QStringLiteral("tailscaleUrl"), tailscaleUrl.trimmed()},
                           {QStringLiteral("numCtx"), std::max(2048, numCtx)}, {QStringLiteral("temp"), temp},
                           {QStringLiteral("keepAlive"), keepAlive.trimmed()}};
    bool updated = false;
    for (int i = 0; i < list.size(); ++i) {
        if (list[i].toMap().value(QStringLiteral("id")).toString() == realId) { list[i] = item; updated = true; break; }
    }
    if (!updated) list.append(item);
    setKeyValueWithUndo(QStringLiteral("localEngineProfiles"), list, QStringLiteral("Lokales Profil: ") + name);
}

void MxSettingsEngine::removeLocalEngineProfile(const QString& id) {
    QVariantList out;
    for (const QVariant& v : localEngineProfiles()) if (v.toMap().value(QStringLiteral("id")).toString() != id) out.append(v);
    setKeyValueWithUndo(QStringLiteral("localEngineProfiles"), out, QStringLiteral("Lokales Profil gelöscht"));
}

void MxSettingsEngine::testEaselServer() {
    QNetworkReply* r = m_net.get(QNetworkRequest(QUrl(easelServerUrl())));
    connect(r, &QNetworkReply::finished, this, [this, r]() {
        m_statusBanner = (r->error() == QNetworkReply::NoError)
            ? QStringLiteral("🎨 Lokaler Bild-Atelier-Server (%1) antwortet bereit!").arg(easelServerUrl())
            : QStringLiteral("⚠️ Bild-Atelier-Server (%1) nicht erreichbar: %2").arg(easelServerUrl(), r->errorString());
        r->deleteLater(); emit statusChanged();
    });
}

bool MxSettingsEngine::setPersonalE2eePassphrase(const QString& passphrase) {
    m_personalKeyId = deriveKeyFingerprint(passphrase);
    const QByteArray verifier = QCryptographicHash::hash(("mx-personal-v1:" + passphrase).toUtf8(), QCryptographicHash::Sha256).toHex();
    m_state.insert(QStringLiteral("personalKeyFingerprint"), m_personalKeyId);
    m_state.insert(QStringLiteral("personalKeyVerifier"), QString::fromLatin1(verifier));
    saveStateToDisk(QStringLiteral("Persönlicher E2EE-Schlüssel"));
    m_statusBanner = QStringLiteral("🔐 Persönlicher E2EE-Schlüssel gesetzt (Prüf-ID %1).").arg(m_personalKeyId);
    emit keysChanged(); emit statusChanged();
    return true;
}

bool MxSettingsEngine::setSharedE2eePassphrase(const QString& passphrase) {
    m_sharedKeyId = deriveKeyFingerprint(passphrase);
    const QByteArray verifier = QCryptographicHash::hash(("mx-shared-v1:" + passphrase).toUtf8(), QCryptographicHash::Sha256).toHex();
    m_state.insert(QStringLiteral("sharedKeyFingerprint"), m_sharedKeyId);
    m_state.insert(QStringLiteral("sharedKeyVerifier"), QString::fromLatin1(verifier));
    saveStateToDisk(QStringLiteral("Gemeinsamer Familien-Schlüssel"));
    m_statusBanner = QStringLiteral("🏠 Gemeinsamer Familien-Schlüssel gesetzt (Prüf-ID %1).").arg(m_sharedKeyId);
    emit keysChanged(); emit statusChanged();
    return true;
}

} // namespace mx

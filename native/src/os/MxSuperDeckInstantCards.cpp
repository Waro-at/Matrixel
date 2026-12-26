#include "config/MxConfigEngine.hpp"
#include "os/MxSuperDeckController.hpp"

#include "ai/MxNativeAiEngine.hpp"
#include "cockpit/MxSystemCockpit.hpp"
#include "core/MxUmschichtungsController.hpp"
#include "desktop/OsDesktopGridEngine.hpp"
#include "files/MxFileManager.hpp"
#include "memory/MxMemoryEngine.hpp"
#include "os/MxMiniSdkBridge.hpp"
#include "os/MxSettingsEngine.hpp"
#include "os/MxTrashAndBackupEngine.hpp"
#include "os/MxVoiceAndTigerente.hpp"
#include "sync/MxNotesAndSyncEngine.hpp"
#include "tools/MxOsToolsEngine.hpp"
#include "ui/MxDesignEngine.hpp"
#include "vault/MxSqliteVault.hpp"

#include <QCoreApplication>
#include <QDateTime>
#include <QDir>
#include <QDirIterator>
#include <QEvent>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QKeyEvent>
#include <QRegularExpression>
#include <algorithm>

namespace mx {

QVariantMap MxSuperDeckController::evaluateInstantCard(const QString& query) const {
    const QString raw = query.trimmed();
    if (raw.isEmpty()) return {};
    const QString low = raw.toLower();

    if (raw.startsWith(QLatin1Char('?'))) {
        const QString prompt = raw.mid(1).trimmed();
        if (!prompt.isEmpty()) {
            return {
                {QStringLiteral("active"), true},
                {QStringLiteral("kind"), QStringLiteral("ai")},
                {QStringLiteral("icon"), QStringLiteral("✨")},
                {QStringLiteral("title"), QStringLiteral("Direkt im KI-Chat fragen")},
                {QStringLiteral("subtitle"), prompt},
                {QStringLiteral("actionLabel"), QStringLiteral("Fragen (Enter)")},
                {QStringLiteral("actionId"), QStringLiteral("ask-ai")},
                {QStringLiteral("payload"), prompt}
            };
        }
    }

    static const QRegularExpression timerRx(QStringLiteral("^timer\\s+(\\d+)\\s*(.*)$"), QRegularExpression::CaseInsensitiveOption);
    const auto tm = timerRx.match(raw);
    if (tm.hasMatch()) {
        const int mins = tm.captured(1).toInt();
        if (mins > 0) {
            return {
                {QStringLiteral("active"), true},
                {QStringLiteral("kind"), QStringLiteral("timer")},
                {QStringLiteral("icon"), QStringLiteral("⏱️")},
                {QStringLiteral("title"), QStringLiteral("%1-Minuten-Timer sofort starten").arg(mins)},
                {QStringLiteral("subtitle"), tm.captured(2).trimmed().isEmpty() ? QStringLiteral("Wecker läuft oben im Hintergrund") : tm.captured(2).trimmed()},
                {QStringLiteral("actionLabel"), QStringLiteral("Starten")},
                {QStringLiteral("actionId"), QStringLiteral("start-timer")},
                {QStringLiteral("payload"), raw.mid(5).trimmed()}
            };
        }
    }

    static const QRegularExpression mathRx(QStringLiteral("^[0-9\\(\\)\\+\\-\\*/%\\.,\\s]+$"));
    if (raw.size() >= 3 && mathRx.match(raw).hasMatch()
        && (raw.contains(QLatin1Char('+')) || raw.contains(QLatin1Char('-'))
            || raw.contains(QLatin1Char('*')) || raw.contains(QLatin1Char('/')))) {
        QString expr = raw;
        expr.replace(QLatin1Char(','), QLatin1Char('.'));
        if (m_d.osTools) {
            const QString res = m_d.osTools->evaluateCalc(expr);
            if (!res.isEmpty() && !res.startsWith(QLatin1String("Fehler"), Qt::CaseInsensitive)) {
                return {
                    {QStringLiteral("active"), true},
                    {QStringLiteral("kind"), QStringLiteral("calc")},
                    {QStringLiteral("icon"), QStringLiteral("🧮")},
                    {QStringLiteral("title"), QStringLiteral("= %1").arg(res)},
                    {QStringLiteral("subtitle"), QStringLiteral("Sofort-Rechner · Enter kopiert Ergebnis")},
                    {QStringLiteral("actionLabel"), QStringLiteral("Kopieren")},
                    {QStringLiteral("actionId"), QStringLiteral("copy")},
                    {QStringLiteral("payload"), res}
                };
            }
        }
    }

    if (low == QLatin1String("dunkel") || low == QLatin1String("hell") || low == QLatin1String("dark") || low == QLatin1String("modus")) {
        return {
            {QStringLiteral("active"), true},
            {QStringLiteral("kind"), QStringLiteral("switch")},
            {QStringLiteral("icon"), QStringLiteral("🌓")},
            {QStringLiteral("title"), QStringLiteral("Hell- / Dunkel-Modus umschalten")},
            {QStringLiteral("subtitle"), m_d.designEngine && m_d.designEngine->darkMode() ? QStringLiteral("Aktuell: Dunkel") : QStringLiteral("Aktuell: Hell")},
            {QStringLiteral("actionLabel"), QStringLiteral("Umschalten")},
            {QStringLiteral("actionId"), QStringLiteral("toggle-dark")},
            {QStringLiteral("payload"), QString()}
        };
    }

    if (low == QLatin1String("ton") || low == QLatin1String("stumm") || low == QLatin1String("audio") || low == QLatin1String("laut")) {
        const int vol = m_d.cockpit ? m_d.cockpit->audioVolume() : 0;
        const bool muted = m_d.cockpit ? m_d.cockpit->audioMuted() : false;
        return {
            {QStringLiteral("active"), true},
            {QStringLiteral("kind"), QStringLiteral("switch")},
            {QStringLiteral("icon"), muted ? QStringLiteral("🔇") : QStringLiteral("🔊")},
            {QStringLiteral("title"), QStringLiteral("System-Ton: %1 %2%").arg(muted ? QStringLiteral("(Stumm)") : QString()).arg(vol)},
            {QStringLiteral("subtitle"), QStringLiteral("Enter schaltet Stumm ein/aus")},
            {QStringLiteral("actionLabel"), muted ? QStringLiteral("Ton ein") : QStringLiteral("Stumm")},
            {QStringLiteral("actionId"), QStringLiteral("toggle-mute")},
            {QStringLiteral("payload"), QString()}
        };
    }

    if (m_d.configEngine && raw.size() >= 3) {
        const QVariantList cfgHits = m_d.configEngine->searchAll(raw);
        if (!cfgHits.isEmpty()) {
            const QVariantMap top = cfgHits.first().toMap();
            const QString cId = top.value(QStringLiteral("center")).toString();
            const QString bId = top.value(QStringLiteral("id")).toString();
            const QString cTitle = top.value(QStringLiteral("centerTitle")).toString();
            const QString cIcon = top.value(QStringLiteral("centerIcon"), QStringLiteral("⚙️")).toString();
            return {
                {QStringLiteral("active"), true},
                {QStringLiteral("kind"), QStringLiteral("setting")},
                {QStringLiteral("icon"), cIcon},
                {QStringLiteral("title"), top.value(QStringLiteral("title")).toString()},
                {QStringLiteral("subtitle"), cTitle + QStringLiteral(" · Enter öffnet direkt die richtige Sektion")},
                {QStringLiteral("actionLabel"), QStringLiteral("Öffnen")},
                {QStringLiteral("actionId"), QStringLiteral("open-config-branch")},
                {QStringLiteral("payload"), cId + QStringLiteral("|") + bId + QStringLiteral("|") + cTitle + QStringLiteral("|") + cIcon}
            };
        }
    }

    if (low == QLatin1String("snapshot") || low == QLatin1String("sicherung") || low == QLatin1String("backup")) {
        return {
            {QStringLiteral("active"), true},
            {QStringLiteral("kind"), QStringLiteral("switch")},
            {QStringLiteral("icon"), QStringLiteral("🛡️")},
            {QStringLiteral("title"), QStringLiteral("Sofort-Backup im Tresor anlegen")},
            {QStringLiteral("subtitle"), m_d.trashBackup ? m_d.trashBackup->ssdFreeLabel() : QString()},
            {QStringLiteral("actionLabel"), QStringLiteral("Sichern")},
            {QStringLiteral("actionId"), QStringLiteral("backup-now")},
            {QStringLiteral("payload"), QString()}
        };
    }

    return {};
}

bool MxSuperDeckController::executeInstantCard(const QString& actionId, const QString& payload) {
    if (actionId == QLatin1String("copy") && m_d.aiEngine) {
        m_d.aiEngine->copyToClipboard(payload);
        if (m_d.stageCtrl) m_d.stageCtrl->showOsToast(QStringLiteral("📋 %1 kopiert").arg(payload));
        return true;
    }
    if (actionId == QLatin1String("ask-ai") && m_d.aiEngine && m_d.stageCtrl) {
        m_d.stageCtrl->setProperty("chatSheetCollapsed", false);
        m_d.aiEngine->sendPrompt(payload);
        return true;
    }
    if (actionId == QLatin1String("start-timer") && m_d.osTools) {
        const QStringList parts = payload.trimmed().split(QLatin1Char(' '), Qt::SkipEmptyParts);
        const int mins = parts.value(0).toInt();
        const QString note = parts.mid(1).join(QLatin1Char(' '));
        if (mins > 0) {
            m_d.osTools->startTimerMinutes(mins, note);
            if (m_d.stageCtrl) m_d.stageCtrl->showOsToast(QStringLiteral("⏱️ Timer (%1 Min.) gestartet").arg(mins));
            return true;
        }
    }
    if (actionId == QLatin1String("toggle-dark") && m_d.designEngine) {
        m_d.designEngine->toggleDarkMode();
        return true;
    }
    if (actionId == QLatin1String("toggle-mute") && m_d.cockpit) {
        m_d.cockpit->toggleAudioMute();
        return true;
    }
    if (actionId == QLatin1String("open-config-branch") && m_d.desktopGrid) {
        const QStringList parts = payload.split(QLatin1Char('|'));
        const QString appType = parts.value(0, QStringLiteral("settings"));
        const QString branch  = parts.value(1);
        const QString title   = parts.value(2, QStringLiteral("Einstellungen"));
        const QString icon    = parts.value(3, QStringLiteral("⚙️"));
        QMetaObject::invokeMethod(m_d.desktopGrid, "spawnCapsule",
                                  Q_ARG(QString, appType), Q_ARG(QString, title),
                                  Q_ARG(QString, icon), Q_ARG(QString, branch), Q_ARG(bool, false));
        return true;
    }
    if (actionId == QLatin1String("backup-now") && m_d.trashBackup) {
        const QString msg = m_d.trashBackup->createAutoBackupNow();
        if (m_d.stageCtrl) m_d.stageCtrl->showOsToast(QStringLiteral("🛡️ ") + msg);
        return true;
    }
    return false;
}

QVariantList MxSuperDeckController::searchHeimatFiles(const QString& query) const {
    const QString q = query.trimmed().toLower();
    if (q.size() < 2 || q.startsWith(QLatin1Char('?'))) return {};
    const QString rootPath = m_d.desktopGrid ? m_d.desktopGrid->property("heimatRoot").toString()
                                             : (QDir::homePath() + QStringLiteral("/Matrixel-Heimat"));
    if (!QDir(rootPath).exists()) return {};

    QVariantList hits;
    QDirIterator it(rootPath, QDir::Files | QDir::Dirs | QDir::NoDotAndDotDot, QDirIterator::Subdirectories);
    int scanned = 0;
    while (it.hasNext() && hits.size() < m_maxFileHits && scanned < 1500) {
        const QString path = it.next();
        ++scanned;
        const QFileInfo fi(path);
        const QString name = fi.fileName();
        if (name.startsWith(QLatin1Char('.')) || name.endsWith(QLatin1String(".mxtrash.json"))) continue;
        if (!name.toLower().contains(q)) continue;
        const bool locked = m_d.fileMgr ? m_d.fileMgr->isPathKiLocked(path) : false;
        hits.push_back(QVariantMap{
            {QStringLiteral("name"), name},
            {QStringLiteral("path"), path},
            {QStringLiteral("isDir"), fi.isDir()},
            {QStringLiteral("kiLocked"), locked},
            {QStringLiteral("icon"), fi.isDir() ? QStringLiteral("📁") : (locked ? QStringLiteral("🔒") : QStringLiteral("📄"))}
        });
    }
    return hits;
}

QVariantList MxSuperDeckController::recentHeimatFiles() const {
    const QString rootPath = m_d.desktopGrid ? m_d.desktopGrid->property("heimatRoot").toString()
                                             : (QDir::homePath() + QStringLiteral("/Matrixel-Heimat"));
    if (!QDir(rootPath).exists()) return {};

    struct Entry { QFileInfo info; qint64 mtime; };
    QVector<Entry> found;
    QDirIterator it(rootPath, QDir::Files | QDir::NoDotAndDotDot, QDirIterator::Subdirectories);
    int scanned = 0;
    while (it.hasNext() && scanned < 1200) {
        const QString path = it.next();
        ++scanned;
        if (path.contains(QLatin1String("/."))) continue;
        const QFileInfo fi(path);
        found.push_back({fi, fi.lastModified().toSecsSinceEpoch()});
    }
    std::sort(found.begin(), found.end(), [](const Entry& a, const Entry& b) { return a.mtime > b.mtime; });

    QVariantList out;
    const int limit = std::min<int>(found.size(), m_maxRecentFiles);
    for (int i = 0; i < limit; ++i) {
        const QFileInfo& fi = found[i].info;
        const QString p = fi.absoluteFilePath();
        const bool locked = m_d.fileMgr ? m_d.fileMgr->isPathKiLocked(p) : false;
        out.push_back(QVariantMap{
            {QStringLiteral("name"), fi.fileName()},
            {QStringLiteral("path"), p},
            {QStringLiteral("dirPath"), fi.absolutePath()},
            {QStringLiteral("kiLocked"), locked},
            {QStringLiteral("timeLabel"), fi.lastModified().toString(QStringLiteral("dd.MM. HH:mm"))}
        });
    }
    return out;
}

QVariantList MxSuperDeckController::runningWindows() const {
    QVariantList out;
    if (!m_d.desktopGrid) return out;
    const QVariantList caps = m_d.desktopGrid->property("capsules").toList();
    for (const QVariant& v : caps) {
        const QVariantMap c = v.toMap();
        if (c.value(QStringLiteral("folded")).toBool()) continue;
        const QString at = c.value(QStringLiteral("appType")).toString();
        if (at == QLatin1String("system-menu")) continue;
        const QString realm = c.value(QStringLiteral("realm")).toString();
        QString realmLabel = QStringLiteral("Schreibtisch");
        if (realm == QLatin1String("left-column")) realmLabel = QStringLiteral("Linke Spalte");
        else if (realm == QLatin1String("right-column")) realmLabel = QStringLiteral("Rechte Spalte");
        else if (realm == QLatin1String("full-stage")) realmLabel = QStringLiteral("Hauptbühne");

        out.push_back(QVariantMap{
            {QStringLiteral("instanceId"), c.value(QStringLiteral("instanceId")).toString()},
            {QStringLiteral("appType"), at},
            {QStringLiteral("title"), c.value(QStringLiteral("title")).toString()},
            {QStringLiteral("icon"), c.value(QStringLiteral("icon")).toString()},
            {QStringLiteral("realm"), realm},
            {QStringLiteral("realmLabel"), realmLabel}
        });
    }
    return out;
}

QVariantMap MxSuperDeckController::evaluateThinkingAmpel(int draftChars, bool hasAttachment) const {
    QString color = QStringLiteral("green");
    QString nextReason = QStringLiteral("Für kurze Fragen oder reine Befehls-Ausführungen reicht Niedrig.");
    QString saveTip = QStringLiteral("Spart bis zu 80 % Reasoning-Tokens gegenüber Maximal.");

    if (m_d.aiEngine) {
        const QString cid = m_d.aiEngine->activeConversationId();
        const QString md = cid.isEmpty() ? QString() : m_d.aiEngine->conversationMarkdown(cid);
        static const QRegularExpression tagRx(QStringLiteral("<thinking_ampel>\\s*(\\{[^\\n]*?\\})\\s*</thinking_ampel>"),
                                              QRegularExpression::CaseInsensitiveOption);
        auto it = tagRx.globalMatch(md);
        QJsonObject lastObj;
        while (it.hasNext()) {
            const auto m = it.next();
            const QJsonDocument d = QJsonDocument::fromJson(m.captured(1).toUtf8());
            if (d.isObject()) lastObj = d.object();
        }
        if (!lastObj.isEmpty()) {
            const QString lvl = lastObj.value(QStringLiteral("level")).toString().toLower();
            if (lvl == QLatin1String("red") || lvl == QLatin1String("high")) color = QStringLiteral("red");
            else if (lvl == QLatin1String("yellow") || lvl == QLatin1String("medium")) color = QStringLiteral("yellow");
            else color = QStringLiteral("green");
            const QString nr = lastObj.value(QStringLiteral("next")).toString().trimmed();
            const QString sv = lastObj.value(QStringLiteral("save")).toString().trimmed();
            if (!nr.isEmpty()) nextReason = nr;
            if (!sv.isEmpty()) saveTip = sv;
        } else if (draftChars > 600) {
            color = QStringLiteral("yellow");
            nextReason = QStringLiteral("Längerer Entwurf erkannt – mittlere Denktiefe empfohlen.");
        }
    }

    const QString curDepth = m_d.aiEngine ? m_d.aiEngine->thinkingDepth().toLower() : QStringLiteral("medium");
    const QString targetDepth = (color == QLatin1String("red")) ? QStringLiteral("high")
                              : (color == QLatin1String("yellow") ? QStringLiteral("medium") : QStringLiteral("low"));
    const bool optimal = (color == QLatin1String("green") && (curDepth == QLatin1String("low") || curDepth == QLatin1String("minimal") || curDepth == QLatin1String("off")))
                      || (color == QLatin1String("yellow") && curDepth == QLatin1String("medium"))
                      || (color == QLatin1String("red") && (curDepth == QLatin1String("high") || curDepth == QLatin1String("max")));

    if (hasAttachment) {
        saveTip = QStringLiteral("Anhang im Rucksack aktiv · ") + saveTip;
    }

    const QString badge = (color == QLatin1String("red")) ? QStringLiteral("🔴 ROT · MAXIMAL")
                        : (color == QLatin1String("yellow") ? QStringLiteral("🟡 GELB · MITTEL")
                                                            : QStringLiteral("🟢 GRÜN · NIEDRIG"));

    return {
        {QStringLiteral("color"), color},
        {QStringLiteral("badge"), badge},
        {QStringLiteral("nextReason"), nextReason},
        {QStringLiteral("saveTip"), saveTip},
        {QStringLiteral("targetDepth"), targetDepth},
        {QStringLiteral("currentDepth"), curDepth},
        {QStringLiteral("optimal"), optimal}
    };
}

} // namespace mx

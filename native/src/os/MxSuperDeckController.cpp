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

MxSuperDeckController::MxSuperDeckController(const MxSuperDeckDeps& deps, QObject* parent)
    : QObject(parent)
    , m_d(deps) {
    m_holdTimer.setSingleShot(true);
    connect(&m_holdTimer, &QTimer::timeout, this, [this]() {
        if (!m_superDown || m_superComboUsed) return;
        m_superHoldTriggered = true;
        emit superHoldChanged();
        if (m_d.voiceTig && !m_d.voiceTig->recording()) {
            m_d.voiceTig->toggleRecording();
        }
        if (m_d.stageCtrl) {
            m_d.stageCtrl->showOsToast(QStringLiteral("🎙️ Super-Taste gehalten: Sprachbefehl sprechen (Loslassen = Stopp)"));
        }
    });

    connect(&m_watcher, &QFileSystemWatcher::fileChanged, this, [this](const QString& p) {
        if (QFileInfo::exists(p) && !m_watcher.files().contains(p)) m_watcher.addPath(p);
        reloadConfig();
    });

    if (m_d.desktopGrid) connect(m_d.desktopGrid, &OsDesktopGridEngine::capsulesChanged, this, &MxSuperDeckController::bumpRevision);
    if (m_d.miniSdk) connect(m_d.miniSdk, &MxMiniSdkBridge::pluggedAppsChanged, this, &MxSuperDeckController::bumpRevision);
    if (m_d.notesSync) connect(m_d.notesSync, &MxNotesAndSyncEngine::boardChanged, this, &MxSuperDeckController::bumpRevision);
    if (m_d.trashBackup) connect(m_d.trashBackup, &MxTrashAndBackupEngine::trashChanged, this, &MxSuperDeckController::bumpRevision);
    if (m_d.cockpit) connect(m_d.cockpit, &MxSystemCockpit::telemetryChanged, this, &MxSuperDeckController::bumpRevision);
    if (m_d.osTools) connect(m_d.osTools, &MxOsToolsEngine::timerChanged, this, &MxSuperDeckController::bumpRevision);
    if (m_d.aiEngine) {
        connect(m_d.aiEngine, &MxNativeAiEngine::generatingChanged, this, &MxSuperDeckController::bumpRevision);
        connect(m_d.aiEngine, &MxNativeAiEngine::activeConversationChanged, this, &MxSuperDeckController::bumpRevision);
        connect(m_d.aiEngine, &MxNativeAiEngine::thinkingDepthChanged, this, &MxSuperDeckController::bumpRevision);
    }

    reloadConfig();
}

void MxSuperDeckController::bumpRevision() {
    if (m_bumpPending) return;
    m_bumpPending = true;
    QTimer::singleShot(0, this, [this]() {
        m_bumpPending = false;
        ++m_revision;
        emit liveStateChanged();
    });
}

QStringList MxSuperDeckController::configCandidatePaths() const {
    return {
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/system-menu.json"),
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/system-menu.default.json"),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/system/system-menu.default.json"),
        QCoreApplication::applicationDirPath() + QStringLiteral("/../share/system/system-menu.default.json"),
        QStringLiteral("/usr/share/matrixel/system/system-menu.default.json")
    };
}

void MxSuperDeckController::reloadConfig() {
    for (const QString& p : configCandidatePaths()) {
        if (QFileInfo::exists(p) && !m_watcher.files().contains(p)) m_watcher.addPath(p);
    }
    for (const QString& p : configCandidatePaths()) {
        QFile f(p);
        if (!f.exists() || !f.open(QIODevice::ReadOnly)) continue;
        const QJsonDocument doc = QJsonDocument::fromJson(f.readAll());
        if (!doc.isObject()) continue;
        const QJsonObject root = doc.object();
        m_defaultLeftColW = std::clamp(root.value(QStringLiteral("defaultLeftColumnWidth")).toInt(392), 300, 640);
        m_compassSplitW = std::clamp(root.value(QStringLiteral("compassSplitWidth")).toInt(620), 480, 1200);
        m_superHoldMs = std::clamp(root.value(QStringLiteral("superHoldMs")).toInt(420), 220, 1200);
        m_maxFileHits = std::clamp(root.value(QStringLiteral("maxFileHits")).toInt(8), 2, 25);
        m_maxRecentFiles = std::clamp(root.value(QStringLiteral("maxRecentFiles")).toInt(6), 2, 20);
        m_categories = root.value(QStringLiteral("categories")).toArray().toVariantList();
        m_rawPrograms = root.value(QStringLiteral("programs")).toArray().toVariantList();
        emit configChanged();
        bumpRevision();
        return;
    }
}

void MxSuperDeckController::openAndFocusSearch() {
    if (!m_d.desktopGrid) return;
    if (!m_d.desktopGrid->systemMenuOpen()) {
        m_d.desktopGrid->summonOrToggleSystemMenuLeft();
    }
    QTimer::singleShot(35, this, [this]() { emit focusSearchRequested(); });
}

void MxSuperDeckController::toggleSuperDeck() {
    if (!m_d.desktopGrid) return;
    const bool wasOpen = m_d.desktopGrid->systemMenuOpen();
    m_d.desktopGrid->summonOrToggleSystemMenuLeft();
    if (!wasOpen) {
        QTimer::singleShot(35, this, [this]() { emit focusSearchRequested(); });
    }
}

QString MxSuperDeckController::activeTargetCapsuleId() const {
    if (!m_d.desktopGrid) return {};
    const QString fullId = m_d.desktopGrid->property("activeFullStageId").toString();
    if (!fullId.isEmpty()) return fullId;
    const QVariantList caps = m_d.desktopGrid->property("capsules").toList();
    for (auto it = caps.crbegin(); it != caps.crend(); ++it) {
        const QVariantMap m = it->toMap();
        if (m.value(QStringLiteral("folded")).toBool()) continue;
        const QString t = m.value(QStringLiteral("appType")).toString();
        if (t == QLatin1String("system-menu") || t == QLatin1String("chat-menu")) continue;
        return m.value(QStringLiteral("instanceId")).toString();
    }
    return {};
}

void MxSuperDeckController::snapActiveWindowToRealm(const QString& targetRealm) {
    if (!m_d.desktopGrid) return;
    const QString id = activeTargetCapsuleId();
    if (id.isEmpty()) return;
    m_d.desktopGrid->setCapsuleRealm(id, targetRealm);
}

bool MxSuperDeckController::eventFilter(QObject* watched, QEvent* event) {
    (void)watched;
    if (event->type() == QEvent::KeyPress) {
        auto* ke = static_cast<QKeyEvent*>(event);
        if (ke->isAutoRepeat()) return false;
        const int k = ke->key();
        if (k == Qt::Key_Super_L || k == Qt::Key_Super_R || k == Qt::Key_Meta) {
            m_superDown = true;
            m_superComboUsed = false;
            m_superHoldTriggered = false;
            m_holdTimer.start(m_superHoldMs);
            return false;
        }
        if (m_superDown || (ke->modifiers() & Qt::MetaModifier)) {
            m_superComboUsed = true;
            m_holdTimer.stop();
            if (k == Qt::Key_Left)  { snapActiveWindowToRealm(QStringLiteral("left-column")); return true; }
            if (k == Qt::Key_Right) { snapActiveWindowToRealm(QStringLiteral("right-column")); return true; }
            if (k == Qt::Key_Up)    { snapActiveWindowToRealm(QStringLiteral("full-stage")); return true; }
            if (k == Qt::Key_Down)  { snapActiveWindowToRealm(QStringLiteral("grid")); return true; }
        }
    } else if (event->type() == QEvent::KeyRelease) {
        auto* ke = static_cast<QKeyEvent*>(event);
        if (ke->isAutoRepeat()) return false;
        const int k = ke->key();
        if (k == Qt::Key_Super_L || k == Qt::Key_Super_R || k == Qt::Key_Meta) {
            m_holdTimer.stop();
            if (m_superHoldTriggered) {
                m_superHoldTriggered = false;
                emit superHoldChanged();
                if (m_d.voiceTig && m_d.voiceTig->recording()) {
                    m_d.voiceTig->toggleRecording();
                }
            } else if (m_superDown && !m_superComboUsed) {
                toggleSuperDeck();
            }
            m_superDown = false;
            return false;
        }
    }
    return false;
}

QVariantList MxSuperDeckController::queryPrograms(const QString& query, const QString& categoryId) const {
    const QString q = query.trimmed().toLower();
    const QString cat = categoryId.trimmed().isEmpty() ? QStringLiteral("all") : categoryId.trimmed();

    QMap<QString, int> openCounts;
    if (m_d.desktopGrid) {
        const QVariantList caps = m_d.desktopGrid->property("capsules").toList();
        for (const QVariant& v : caps) {
            const QVariantMap cm = v.toMap();
            if (!cm.value(QStringLiteral("folded")).toBool()) {
                const QString at = cm.value(QStringLiteral("appType")).toString();
                openCounts[at] = openCounts.value(at, 0) + 1;
            }
        }
    }

    auto makeBadge = [&](const QString& appType) -> QString {
        if (appType == QLatin1String("notes") && m_d.notesSync) {
            const int n = m_d.notesSync->totalOpenCount();
            if (n > 0) return QStringLiteral("%1 offen").arg(n);
        }
        if (appType == QLatin1String("trash") && m_d.trashBackup) {
            const int n = m_d.trashBackup->trashCount();
            if (n > 0) return QString::number(n);
        }
        if (appType == QLatin1String("memory") && m_d.memoryEngine) {
            const int n = m_d.memoryEngine->property("totalCardsCount").toInt();
            if (n > 0) return QStringLiteral("%1 Karten").arg(n);
        }
        if (appType == QLatin1String("cockpit") && m_d.cockpit) {
            return QStringLiteral("%1% · %2")
                .arg(m_d.cockpit->cpuPercent())
                .arg(m_d.cockpit->piLanOnline() ? QStringLiteral("Pi LAN") : (m_d.cockpit->piTailscaleOnline() ? QStringLiteral("Pi VPN") : QStringLiteral("Lokal")));
        }
        if (appType == QLatin1String("tools") && m_d.osTools && m_d.osTools->timerRunning()) {
            return m_d.osTools->timerLabel();
        }
        if (appType == QLatin1String("apps") && m_d.miniSdk) {
            return QString::number(m_d.miniSdk->pluggedAppCount());
        }
        return {};
    };

    QVariantList combined = m_rawPrograms;
    if (m_d.miniSdk) {
        const QVariantList plugged = m_d.miniSdk->pluggedApps();
        for (const QVariant& pv : plugged) {
            const QVariantMap pm = pv.toMap();
            QVariantMap entry;
            entry.insert(QStringLiteral("appType"), QStringLiteral("apps"));
            entry.insert(QStringLiteral("pluggedId"), pm.value(QStringLiteral("id")).toString());
            entry.insert(QStringLiteral("category"), QStringLiteral("apps"));
            entry.insert(QStringLiteral("iconKey"), QString());
            entry.insert(QStringLiteral("fallbackIcon"), pm.value(QStringLiteral("icon"), QStringLiteral("🧩")).toString());
            entry.insert(QStringLiteral("title"), pm.value(QStringLiteral("title"), pm.value(QStringLiteral("name"), pm.value(QStringLiteral("id")))).toString());
            entry.insert(QStringLiteral("sub"), pm.value(QStringLiteral("description"), QStringLiteral("Steckdosen-App (~/Matrixel/apps)")).toString());
            entry.insert(QStringLiteral("keywords"), QStringLiteral("sdk app modul erweiterung"));
            combined.push_back(entry);
        }
    }

    QVariantList out;
    for (const QVariant& v : combined) {
        QVariantMap m = v.toMap();
        const QString itemCat = m.value(QStringLiteral("category")).toString();
        if (q.isEmpty() && cat != QLatin1String("all") && itemCat != cat) continue;

        const QString hay = (m.value(QStringLiteral("title")).toString() + QLatin1Char(' ')
                           + m.value(QStringLiteral("sub")).toString() + QLatin1Char(' ')
                           + m.value(QStringLiteral("keywords")).toString()).toLower();
        if (!q.isEmpty() && !q.startsWith(QLatin1Char('?'))) {
            bool hit = hay.contains(q);
            if (!hit && (QStringLiteral("ansicht anzeige darstellung optik farbe hell dunkel").contains(q)))
                hit = hay.contains(QStringLiteral("design")) || hay.contains(QStringLiteral("ansicht")) || hay.contains(QStringLiteral("atelier"));
            if (!hit && (QStringLiteral("hilfe anleitung start wie").contains(q)))
                hit = hay.contains(QStringLiteral("handbuch"));
            if (!hit) continue;
        }

        const QString at = m.value(QStringLiteral("appType")).toString();
        const QString iconKey = m.value(QStringLiteral("iconKey")).toString();
        QString icon = m.value(QStringLiteral("fallbackIcon")).toString();
        if (!iconKey.isEmpty() && m_d.designEngine) {
            const QString resolved = m_d.designEngine->icon(iconKey, icon);
            if (!resolved.isEmpty()) icon = resolved;
        }
        m.insert(QStringLiteral("icon"), icon);
        m.insert(QStringLiteral("openCount"), openCounts.value(at, 0));
        m.insert(QStringLiteral("isOpen"), openCounts.value(at, 0) > 0);
        m.insert(QStringLiteral("liveBadge"), makeBadge(at));
        out.push_back(m);
    }
    return out;
}

} // namespace mx

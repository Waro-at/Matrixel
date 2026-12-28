#include "MxNotesAndSyncEngine.hpp"
#include "../../core/MxCoreCrypto.hpp"
#include "../../core/MxCoreJson.hpp"
#include "../../core/MxCoreSyncEngine.hpp"
#include "../../core/MxSqlite3Api.hpp"

#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QJsonDocument>
#include <QJsonObject>
#include <QStandardPaths>
#include <QVariantMap>

namespace mx {

namespace {

static QString readStringField(const QJsonObject& obj, const char* k1, const char* k2 = nullptr) {
    QString v = obj.value(QLatin1String(k1)).toString().trimmed();
    if (v.isEmpty() && k2) v = obj.value(QLatin1String(k2)).toString().trimmed();
    return v;
}

} // namespace

MxNotesAndSyncEngine::MxNotesAndSyncEngine(MxSqliteVault* vault, QObject* parent)
    : QObject(parent), m_vault(vault), m_syncClient(this) {
    if (m_vault) {
        m_syncPaused = (m_vault->getSetting(QStringLiteral("home.sync.paused"), QStringLiteral("1")) != QLatin1String("0"));
        bool okSec = false;
        const int dbSec = m_vault->getSetting(QStringLiteral("home.sync.intervalSec"), QStringLiteral("60")).toInt(&okSec);
        m_syncIntervalSec = (okSec && dbSec >= 15) ? qMin(3600, dbSec) : 60;
    }

    m_pushDebounce.setSingleShot(true);
    m_pushDebounce.setInterval(4000);
    connect(&m_pushDebounce, &QTimer::timeout, this, [this]() {
        if (!m_syncPaused && !m_syncing) syncNow(false);
    });

    connect(&m_periodicSync, &QTimer::timeout, this, [this]() {
        if (!m_syncPaused && !m_syncing) syncNow(false);
    });

    connect(&m_syncClient, &::MxCoreNativeSyncClient::syncStatusChanged, this,
            [this](const QString& ampel, const QString& txt) {
        m_syncAmpel = m_syncPaused ? QStringLiteral("off") : ampel;
        m_piStatus = m_syncPaused ? QStringLiteral("⏸ Heim-Sync pausiert (lokaler Betrieb)") : txt;
        m_syncing = (ampel == QLatin1String("yellow"));
        emit syncChanged();
    });
    connect(&m_syncClient, &::MxCoreNativeSyncClient::remoteRecordsApplied, this, [this](qint64 applied) {
        m_suppressAutoPushUntilMs = QDateTime::currentMSecsSinceEpoch() + 4500;
        if (m_vault) m_vault->stampOwnDbChange();
        if (applied > 0) {
            reloadBoard();
            if (m_vault) m_vault->reloadAfterRemoteSync();
        }
    });
    connect(&m_syncClient, &::MxCoreNativeSyncClient::syncCycleFinished, this, [this](bool /*ok*/, qint64 /*applied*/) {
        m_suppressAutoPushUntilMs = QDateTime::currentMSecsSinceEpoch() + 4500;
        if (m_vault) {
            m_vault->stampOwnDbChange();
            m_vault->setWatcherSuspended(false);
        }
        m_syncing = false;
        emit syncChanged();
    });

    if (m_vault) {
        connect(m_vault, &MxSqliteVault::externalVaultChanged, this, [this](const QString&) {
            m_suppressAutoPushUntilMs = QDateTime::currentMSecsSinceEpoch() + 4500;
        });
        connect(m_vault, &MxSqliteVault::vaultStatsChanged, this, [this]() {
            if (m_syncPaused || m_syncing) return;
            if (QDateTime::currentMSecsSinceEpoch() < m_suppressAutoPushUntilMs) return;
            m_pushDebounce.start();
        });
    }

    configureSyncClientFromSettings();
    reloadBoard();
    applySyncTimerSchedule();
    if (!m_syncPaused) {
        QTimer::singleShot(3000, this, [this]() {
            if (!m_syncPaused) probeAndFetchPiConversations();
        });
    }
}

void MxNotesAndSyncEngine::applySyncTimerSchedule() {
    m_periodicSync.stop();
    if (m_syncPaused) {
        m_pushDebounce.stop();
        m_syncAmpel = QStringLiteral("off");
        m_piStatus = QStringLiteral("⏸ Heim-Sync pausiert (lokaler Betrieb)");
    } else {
        m_periodicSync.setInterval(qMax(15, m_syncIntervalSec) * 1000);
        m_periodicSync.start();
        m_piStatus = QStringLiteral("▶ Auto-Sync aktiv (alle %1 s)").arg(m_syncIntervalSec);
    }
    emit syncChanged();
}

void MxNotesAndSyncEngine::setSyncPaused(bool paused) {
    if (m_syncPaused == paused) return;
    m_syncPaused = paused;
    if (m_vault) {
        m_vault->setSetting(QStringLiteral("home.sync.paused"), paused ? QStringLiteral("1") : QStringLiteral("0"));
        m_vault->stampOwnDbChange();
    }
    applySyncTimerSchedule();
}

void MxNotesAndSyncEngine::setSyncIntervalSec(int sec) {
    const int clean = qBound(15, sec, 3600);
    if (m_syncIntervalSec == clean) return;
    m_syncIntervalSec = clean;
    if (m_vault) {
        m_vault->setSetting(QStringLiteral("home.sync.intervalSec"), QString::number(clean));
        m_vault->stampOwnDbChange();
    }
    applySyncTimerSchedule();
}

void MxNotesAndSyncEngine::configureSyncClientFromSettings() {
    if (!m_vault) return;
    const QString homeDir = QStandardPaths::writableLocation(QStandardPaths::HomeLocation);
    const QString sysDir = homeDir + QStringLiteral("/.local/share/matrixel/system");

    QJsonObject settingsObj;
    {
        QFile f(sysDir + QStringLiteral("/native-settings.json"));
        if (f.open(QIODevice::ReadOnly)) settingsObj = QJsonDocument::fromJson(f.readAll()).object();
    }
    QString primaryUrl = readStringField(settingsObj, "piLanUrl", "piServerUrl");
    if (primaryUrl.isEmpty()) primaryUrl = readStringField(settingsObj, "homeServerUrl");
    if (primaryUrl.isEmpty()) primaryUrl = QStringLiteral("http://192.168.0.145:3000");
    QString fallbackUrl = readStringField(settingsObj, "piTailscaleUrl", "tailscaleServerUrl");
    if (fallbackUrl.isEmpty()) fallbackUrl = readStringField(settingsObj, "fallbackServerUrl");
    if (fallbackUrl.isEmpty()) fallbackUrl = QStringLiteral("http://100.122.208.56:3000");

    m_syncClient.configure(m_vault->dbPath(), primaryUrl, fallbackUrl, m_vault->localSelfUserId());
}

void MxNotesAndSyncEngine::setActiveCategoryId(const QString& cid) {
    if (cid.trimmed().isEmpty() || cid == m_activeCatId) return;
    m_activeCatId = cid.trimmed();
    if (m_vault) m_vault->setSetting(QStringLiteral("board.activeCategoryId"), m_activeCatId);
    rebuildBoardViews();
    emit boardChanged();
}

void MxNotesAndSyncEngine::setTodoFilter(const QString& f) {
    const QString v = f.trimmed().isEmpty() ? QStringLiteral("all") : f.trimmed();
    if (v == m_todoFilter) return;
    m_todoFilter = v;
    rebuildBoardViews();
    emit boardChanged();
}

void MxNotesAndSyncEngine::setNoteColorFilter(const QString& c) {
    const QString v = c.trimmed().isEmpty() ? QStringLiteral("all") : c.trimmed();
    if (v == m_noteColorFilter) return;
    m_noteColorFilter = v;
    rebuildBoardViews();
    emit boardChanged();
}

void MxNotesAndSyncEngine::setNoteSortMode(const QString& m) {
    const QString v = m.trimmed().isEmpty() ? QStringLiteral("custom") : m.trimmed();
    if (v == m_noteSortMode) return;
    m_noteSortMode = v;
    rebuildBoardViews();
    emit boardChanged();
}

void MxNotesAndSyncEngine::setSearchQuery(const QString& q) {
    if (q == m_searchQuery) return;
    m_searchQuery = q;
    rebuildBoardViews();
    emit boardChanged();
}

void MxNotesAndSyncEngine::reloadBoard() {
    if (!m_vault) return;
    if (m_activeCatId.isEmpty()) {
        m_activeCatId = m_vault->getSetting(QStringLiteral("board.activeCategoryId"));
    }
    rebuildBoardViews();
    emit boardChanged();
}

void MxNotesAndSyncEngine::notifyLocalSqlMutation() {
    rebuildBoardViews();
    if (m_vault) m_vault->reloadUnlockedTodosFromSql();
    emit boardChanged();
    m_pushDebounce.start();
}

void MxNotesAndSyncEngine::rebuildBoardViews() {
    m_categories.clear();
    m_activeTodos.clear();
    m_activeNotes.clear();
    m_activeOpenCount = 0;
    m_activeDoneCount = 0;
    m_totalOpen = 0;
    if (!m_vault || m_vault->dbPath().isEmpty()) return;

    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return;

    auto catStmt = db.prepare(
        "SELECT c.category_id, c.owner_user_id, c.name, c.icon, c.color, c.ai_visible, "
        "(SELECT COUNT(*) FROM todo_items t WHERE t.category_id = c.category_id AND t.deleted_at_ms IS NULL AND t.done = 0), "
        "(SELECT COUNT(*) FROM todo_items t WHERE t.category_id = c.category_id AND t.deleted_at_ms IS NULL AND t.done = 1), "
        "(SELECT COUNT(*) FROM pin_notes n WHERE n.category_id = c.category_id AND n.deleted_at_ms IS NULL) "
        "FROM board_categories c WHERE c.deleted_at_ms IS NULL ORDER BY c.sort_order ASC, c.name COLLATE NOCASE ASC;");

    bool foundActive = false;
    while (catStmt.stepRow()) {
        const QString cid = QString::fromStdString(catStmt.colText(0));
        const QString ownerUserId = QString::fromStdString(catStmt.colText(1));
        const QString cname = QString::fromStdString(catStmt.colText(2));
        const QString icon = QString::fromStdString(catStmt.colText(3));
        const QString color = QString::fromStdString(catStmt.colText(4));
        const bool aiVis = catStmt.colInt(5) != 0;
        const int openCnt = catStmt.colInt(6);
        const int doneCnt = catStmt.colInt(7);
        const int noteCnt = catStmt.colInt(8);
        m_totalOpen += openCnt;

        QVariantMap m;
        m.insert(QStringLiteral("id"), cid);
        m.insert(QStringLiteral("ownerUserId"), ownerUserId);
        m.insert(QStringLiteral("name"), cname);
        m.insert(QStringLiteral("icon"), icon.isEmpty() ? QStringLiteral("📋") : icon);
        m.insert(QStringLiteral("color"), color);
        m.insert(QStringLiteral("aiVisible"), aiVis);
        m.insert(QStringLiteral("aiLocked"), !aiVis);
        m.insert(QStringLiteral("openCount"), openCnt);
        m.insert(QStringLiteral("doneCount"), doneCnt);
        m.insert(QStringLiteral("noteCount"), noteCnt);
        m_categories.push_back(m);

        if (cid == m_activeCatId) {
            foundActive = true;
            m_activeCatName = cname;
            m_activeCatAiVisible = aiVis;
            m_activeOpenCount = openCnt;
            m_activeDoneCount = doneCnt;
        }
    }

    if (!foundActive && !m_categories.isEmpty()) {
        const QVariantMap first = m_categories.first().toMap();
        m_activeCatId = first.value(QStringLiteral("id")).toString();
        m_activeCatName = first.value(QStringLiteral("name")).toString();
        m_activeCatSpaceId = first.value(QStringLiteral("spaceId")).toString();
        m_activeCatAiVisible = first.value(QStringLiteral("aiVisible")).toBool();
        m_activeOpenCount = first.value(QStringLiteral("openCount")).toInt();
        m_activeDoneCount = first.value(QStringLiteral("doneCount")).toInt();
    }
    if (m_activeCatId.isEmpty()) return;

    const QString needle = m_searchQuery.trimmed().toLower();

    auto tStmt = db.prepare(
        "SELECT todo_id, title, description, done, important, ai_created, due_at_ms, author_label, "
        "completed_by_label, updated_at_ms FROM todo_items "
        "WHERE category_id = ?1 AND deleted_at_ms IS NULL "
        "ORDER BY done ASC, important DESC, sort_order ASC, updated_at_ms DESC;");
    tStmt.bindText(1, m_activeCatId.toStdString());
    while (tStmt.stepRow()) {
        const QString tid = QString::fromStdString(tStmt.colText(0));
        const QString title = QString::fromStdString(tStmt.colText(1));
        const QString desc = QString::fromStdString(tStmt.colText(2));
        const bool done = tStmt.colInt(3) != 0;
        const bool imp = tStmt.colInt(4) != 0;
        if (m_todoFilter == QLatin1String("open") && done) continue;
        if (m_todoFilter == QLatin1String("done") && !done) continue;
        if (m_todoFilter == QLatin1String("important") && (!imp || done)) continue;
        if (!needle.isEmpty() && !title.toLower().contains(needle) && !desc.toLower().contains(needle)) continue;

        QVariantMap tm;
        tm.insert(QStringLiteral("id"), tid);
        tm.insert(QStringLiteral("text"), title);
        tm.insert(QStringLiteral("title"), title);
        tm.insert(QStringLiteral("description"), desc);
        tm.insert(QStringLiteral("done"), done);
        tm.insert(QStringLiteral("important"), imp);
        tm.insert(QStringLiteral("aiCreated"), tStmt.colInt(5) != 0);
        tm.insert(QStringLiteral("dueAtMs"), static_cast<qlonglong>(tStmt.colInt64(6)));
        tm.insert(QStringLiteral("authorLabel"), QString::fromStdString(tStmt.colText(7)));
        tm.insert(QStringLiteral("completedByLabel"), QString::fromStdString(tStmt.colText(8)));
        tm.insert(QStringLiteral("updatedAt"), static_cast<qlonglong>(tStmt.colInt64(9)));
        tm.insert(QStringLiteral("attachments"), loadAttachmentsForOwner(QStringLiteral("todo"), tid));
        m_activeTodos.push_back(tm);
    }

    std::string noteOrder = "pinned DESC, sort_order ASC, updated_at_ms DESC";
    if (m_noteSortMode == QLatin1String("updated")) noteOrder = "pinned DESC, updated_at_ms DESC";
    else if (m_noteSortMode == QLatin1String("title")) noteOrder = "pinned DESC, title COLLATE NOCASE ASC";

    auto nStmt = db.prepare(
        "SELECT note_id, title, content, color, pinned, important, author_label, updated_at_ms "
        "FROM pin_notes WHERE category_id = ?1 AND deleted_at_ms IS NULL ORDER BY " + noteOrder + ";");
    nStmt.bindText(1, m_activeCatId.toStdString());
    while (nStmt.stepRow()) {
        const QString nid = QString::fromStdString(nStmt.colText(0));
        const QString title = QString::fromStdString(nStmt.colText(1));
        const QString content = QString::fromStdString(nStmt.colText(2));
        const QString color = QString::fromStdString(nStmt.colText(3));
        if (m_noteColorFilter != QLatin1String("all") && !m_noteColorFilter.isEmpty() && color != m_noteColorFilter) continue;
        if (!needle.isEmpty() && !title.toLower().contains(needle) && !content.toLower().contains(needle)) continue;

        QVariantMap nm;
        nm.insert(QStringLiteral("id"), nid);
        nm.insert(QStringLiteral("title"), title);
        nm.insert(QStringLiteral("content"), content);
        nm.insert(QStringLiteral("color"), color.isEmpty() ? QStringLiteral("amber") : color);
        nm.insert(QStringLiteral("pinned"), nStmt.colInt(4) != 0);
        nm.insert(QStringLiteral("important"), nStmt.colInt(5) != 0);
        nm.insert(QStringLiteral("authorLabel"), QString::fromStdString(nStmt.colText(6)));
        nm.insert(QStringLiteral("updatedAt"), static_cast<qlonglong>(nStmt.colInt64(7)));
        nm.insert(QStringLiteral("attachments"), loadAttachmentsForOwner(QStringLiteral("note"), nid));
        m_activeNotes.push_back(nm);
    }
}

void MxNotesAndSyncEngine::probeAndFetchPiConversations() {
    if (m_syncClient.isBusy()) return;
    m_suppressAutoPushUntilMs = QDateTime::currentMSecsSinceEpoch() + 10000;
    configureSyncClientFromSettings();
    if (m_vault) m_vault->setWatcherSuspended(true);
    m_syncClient.syncUserNow(false);
}

void MxNotesAndSyncEngine::syncNow(bool forceFullSnapshot) {
    if (m_syncPaused && !forceFullSnapshot) return;
    if (m_syncClient.isBusy()) return;
    m_suppressAutoPushUntilMs = QDateTime::currentMSecsSinceEpoch() + 10000;
    configureSyncClientFromSettings();
    if (m_vault) m_vault->setWatcherSuspended(true);
    m_syncClient.syncUserNow(forceFullSnapshot);
}

void MxNotesAndSyncEngine::importPiConversationToVault(const QString& /*convId*/, const QString& /*title*/) {
    syncNow(false);
}

QVariantList MxNotesAndSyncEngine::fetchHubUsersDirectory() {
    configureSyncClientFromSettings();
    return m_syncClient.fetchHubUsersDirectory();
}

QVariantList MxNotesAndSyncEngine::fetchPendingInvites() {
    configureSyncClientFromSettings();
    return m_syncClient.fetchPendingInvites();
}

bool MxNotesAndSyncEngine::sendInviteToUser(const QString& targetUserId, const QString& targetKind, const QString& targetId, const QString& targetLabel) {
    configureSyncClientFromSettings();
    return m_syncClient.sendInviteToUser(targetUserId, targetKind, targetId, targetLabel);
}

bool MxNotesAndSyncEngine::respondToUserInvite(const QString& inviteId, bool accept) {
    configureSyncClientFromSettings();
    const bool ok = m_syncClient.respondToUserInvite(inviteId, accept, nullptr);
    if (ok) reloadBoard();
    return ok;
}

} // namespace mx

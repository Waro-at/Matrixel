#include "os/MxLinuxUserContext.hpp"
#include "window/MxWindowConfig.hpp"
#include "desktop/OsDesktopGridEngine.hpp"
#include "desktop/OsFensterZonenPhysik.hpp"
#include "files/MxFileManager.hpp"
#include "vault/MxSqliteVault.hpp"

#include <QDateTime>
#include <QDir>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QSet>
#include <algorithm>
#include <cmath>

namespace mx {

OsDesktopGridEngine::OsDesktopGridEngine(MxSqliteVault* vault, MxFileManager* fileMgr, QObject* parent)
    : QObject(parent)
    , m_vault(vault)
    , m_fileMgr(fileMgr)
    , m_heimatRoot(QDir::homePath() + QStringLiteral("/Matrixel-Heimat"))
    , m_desktopSubdir(m_heimatRoot + QStringLiteral("/Schreibtisch")) {
    for (const auto& sub : {QStringLiteral(""), QStringLiteral("/Schreibtisch"), QStringLiteral("/Gemeinsam"),
                            QStringLiteral("/Atelier"), QStringLiteral("/Privat"), QStringLiteral("/Dokumente"),
                            QStringLiteral("/Skizzenatelier"), QStringLiteral("/Screenshots")}) {
        QDir().mkpath(m_heimatRoot + sub);
    }
    m_watcher.addPath(m_heimatRoot);
    m_watcher.addPath(m_desktopSubdir);
    connect(&m_watcher, &QFileSystemWatcher::directoryChanged, this, [this](const QString&) {
        refreshDesktopItems();
    });
    refreshDesktopItems();
    loadCapsulesFromVault();
    ensureChatMenuCapsuleExists();
}

void OsDesktopGridEngine::updateViewportMetrics(double availableWidth, double availableHeight, double uiScale) {
    if (availableWidth < 180.0 || availableHeight < 160.0) return;
    const double scale = std::clamp(uiScale, 0.75, 1.50);
    const int baseW = m_winCfg ? m_winCfg->gridBaseBlockW() : 336;
    const int baseH = m_winCfg ? m_winCfg->gridBaseBlockH() : 252;
    const int floorW = m_winCfg ? m_winCfg->gridMinBlockW() : 250;
    const int floorH = m_winCfg ? m_winCfg->gridMinBlockH() : 190;
    const int minW = std::max(floorW, static_cast<int>(std::round(static_cast<double>(baseW) * scale)));
    const int minH = std::max(floorH, static_cast<int>(std::round(static_cast<double>(baseH) * scale)));
    const int cols = std::clamp(static_cast<int>(std::floor(availableWidth / minW)), 1, 10);
    const int rows = std::clamp(static_cast<int>(std::floor(availableHeight / minH)), 1, 8);

    if (cols == m_gridCols && rows == m_gridRows && minW == m_minBlockWidthPx && minH == m_minBlockHeightPx) return;
    m_gridCols = cols;
    m_gridRows = rows;
    m_minBlockWidthPx = minW;
    m_minBlockHeightPx = minH;
    reclampAllToCurrentGrid();
    emit gridMetricsChanged();
}

void OsDesktopGridEngine::reclampAllToCurrentGrid() {
    enforceZeroOverlap(-1, false);
}

void OsDesktopGridEngine::refreshDesktopItems() {
    QVariantList items;
    auto appendRealEntry = [&](const QFileInfo& fi, const QString& accentTint) {
        if (!fi.exists() || fi.fileName().startsWith(QLatin1Char('.'))) return;
        const QString full = fi.absoluteFilePath();
        const bool isDir = fi.isDir();
        const bool locked = full.contains(QStringLiteral("/Privat"))
            || (m_fileMgr && m_fileMgr->isPathKiLocked(full))
            || QFileInfo::exists(full + QStringLiteral("/.matrixel-ai-lock"));
        QString icon = isDir ? QStringLiteral("📁") : QStringLiteral("📄");
        QString tint = accentTint;
        const QString fn = fi.fileName();
        if (fn == QStringLiteral("Atelier")) { icon = QStringLiteral("🎨"); tint = QStringLiteral("rose"); }
        else if (fn == QStringLiteral("Gemeinsam")) { icon = QStringLiteral("🏠"); tint = QStringLiteral("emerald"); }
        else if (fn == QStringLiteral("Privat")) { icon = QStringLiteral("🔒"); tint = QStringLiteral("amber"); }
        else if (fn.startsWith(QStringLiteral("Dokumente"))) { icon = QStringLiteral("📂"); tint = QStringLiteral("amber"); }
        else if (fn == QStringLiteral("Skizzenatelier")) { icon = QStringLiteral("✒️"); tint = QStringLiteral("rose"); }
        else if (fn == QStringLiteral("Screenshots")) { icon = QStringLiteral("📸"); tint = QStringLiteral("sky"); }
        else if (!isDir) {
            const QString ext = fi.suffix().toLower();
            if (ext == QStringLiteral("md") || ext == QStringLiteral("txt")) { icon = QStringLiteral("📝"); tint = QStringLiteral("violet"); }
            else if (ext == QStringLiteral("webp") || ext == QStringLiteral("png") || ext == QStringLiteral("jpg")) { icon = QStringLiteral("🖼️"); tint = QStringLiteral("rose"); }
            else if (ext == QStringLiteral("pdf")) { icon = QStringLiteral("📕"); tint = QStringLiteral("amber"); }
        }
        QString badge;
        if (locked) badge = QStringLiteral("🔒");
        else if (isDir) {
            const int cnt = QDir(full).entryList(QDir::NoDotAndDotDot | QDir::AllEntries).size();
            if (cnt > 0) badge = QString::number(cnt);
        }
        items.push_back(QVariantMap{
            {QStringLiteral("kind"), isDir ? QStringLiteral("real_dir") : QStringLiteral("real_file")},
            {QStringLiteral("title"), fn}, {QStringLiteral("icon"), icon},
            {QStringLiteral("path"), full}, {QStringLiteral("tint"), tint},
            {QStringLiteral("badge"), badge}, {QStringLiteral("kiLocked"), locked}
        });
    };

    for (const QFileInfo& fi : QDir(m_heimatRoot).entryInfoList(QDir::NoDotAndDotDot | QDir::AllEntries, QDir::DirsFirst | QDir::Name)) {
        if (fi.fileName() == QStringLiteral("users") || fi.fileName() == QStringLiteral("Schreibtisch") || fi.fileName() == QStringLiteral("Dokument")) continue;
        appendRealEntry(fi, fi.isDir() ? QStringLiteral("sky") : QStringLiteral("violet"));
    }
    const QString userPosixDir = MxLinuxUserContext::userHeimatRoot();
    if (QFileInfo::exists(userPosixDir)) {
        QSet<QString> seenNames;
        for (const QVariant& v : items) seenNames.insert(v.toMap().value(QStringLiteral("title")).toString());
        for (const QFileInfo& fi : QDir(userPosixDir).entryInfoList(QDir::NoDotAndDotDot | QDir::AllEntries, QDir::DirsFirst | QDir::Name)) {
            if (fi.fileName().startsWith(QLatin1Char('.')) || seenNames.contains(fi.fileName())) continue;
            appendRealEntry(fi, fi.isDir() ? QStringLiteral("sky") : QStringLiteral("violet"));
        }
    }
    for (const QFileInfo& fi : QDir(m_desktopSubdir).entryInfoList(QDir::NoDotAndDotDot | QDir::AllEntries, QDir::DirsFirst | QDir::Name)) {
        appendRealEntry(fi, fi.isDir() ? QStringLiteral("emerald") : QStringLiteral("violet"));
    }

    m_desktopItems = items;
    emit desktopItemsChanged();
}

QString OsDesktopGridEngine::createDesktopFolder(const QString& folderName) {
    const QString clean = folderName.trimmed().isEmpty()
        ? QStringLiteral("Neuer-Ordner-%1").arg(QDateTime::currentDateTime().toString(QStringLiteral("HHmmss")))
        : folderName.trimmed();
    const QString full = m_desktopSubdir + QLatin1Char('/') + clean;
    QDir().mkpath(full);
    refreshDesktopItems();
    emit toastRequested(QStringLiteral("📁 Echter Linux-Ordner angelegt: %1").arg(clean));
    return full;
}

QString OsDesktopGridEngine::createDesktopNote(const QString& noteTitle) {
    QString clean = noteTitle.trimmed();
    if (clean.isEmpty()) clean = QStringLiteral("Notiz-%1.md").arg(QDateTime::currentDateTime().toString(QStringLiteral("yyyy-MM-dd-HHmm")));
    else if (!clean.contains(QLatin1Char('.'))) clean += QStringLiteral(".md");
    const QString full = m_desktopSubdir + QLatin1Char('/') + clean;
    if (!QFileInfo::exists(full) && m_fileMgr) {
        m_fileMgr->writeTextFile(full, QStringLiteral("# %1\n\nGeschrieben auf dem Matrixel Native OS Schreibtisch.\n").arg(clean));
    }
    refreshDesktopItems();
    return spawnCapsule(QStringLiteral("notepad"), clean, QStringLiteral("📝"), full, false);
}

QVariantList OsDesktopGridEngine::capsules() const {
    QVariantList out;
    for (const auto& c : m_capsules) {
        const bool locked = c.targetPath.contains(QStringLiteral("/Privat"))
            || (m_fileMgr && !c.targetPath.isEmpty() && m_fileMgr->isPathKiLocked(c.targetPath));
        out.push_back(QVariantMap{
            {QStringLiteral("instanceId"), c.instanceId}, {QStringLiteral("appType"), c.appType},
            {QStringLiteral("title"), c.title},           {QStringLiteral("icon"), c.icon},
            {QStringLiteral("targetPath"), c.targetPath}, {QStringLiteral("col"), c.col},
            {QStringLiteral("row"), c.row},               {QStringLiteral("colSpan"), c.colSpan},
            {QStringLiteral("rowSpan"), c.rowSpan},       {QStringLiteral("folded"), c.folded},
            {QStringLiteral("realm"), c.realm},           {QStringLiteral("collapseWall"), c.collapseWall},
            {QStringLiteral("posRatio"), c.posRatio},     {QStringLiteral("kiLocked"), locked}, {QStringLiteral("priority"), appWindowPriority(c.appType)}, {QStringLiteral("bondedTo"), m_bondedPairs.value(c.instanceId)},
            {QStringLiteral("badge"), locked ? QStringLiteral("🔒") : QStringLiteral("%1×%2").arg(c.colSpan).arg(c.rowSpan)}
        });
    }
    return out;
}

int OsDesktopGridEngine::openCapsuleCount() const { return static_cast<int>(m_capsules.size()); }

int OsDesktopGridEngine::leftColumnOpenCount() const {
    int n = 0;
    for (const auto& c : m_capsules) if (!c.folded && c.realm == QLatin1String("left-column")) ++n;
    return n;
}

int OsDesktopGridEngine::rightColumnOpenCount() const {
    int n = 0;
    for (const auto& c : m_capsules) if (!c.folded && c.realm == QLatin1String("right-column")) ++n;
    return n;
}

int OsDesktopGridEngine::findCapsuleIndex(const QString& instanceId) const {
    for (size_t i = 0; i < m_capsules.size(); ++i) {
        if (m_capsules[i].instanceId == instanceId) return static_cast<int>(i);
    }
    return -1;
}

bool OsDesktopGridEngine::rectsOverlap(int c1, int r1, int cs1, int rs1, int c2, int r2, int cs2, int rs2) {
    return !(c1 + cs1 <= c2 || c2 + cs2 <= c1 || r1 + rs1 <= r2 || r2 + rs2 <= r1);
}

bool OsDesktopGridEngine::overlaps(const DesktopCapsule& a, const DesktopCapsule& b) const {
    if (a.folded || b.folded || a.realm != QLatin1String("grid") || b.realm != QLatin1String("grid")) return false;
    return rectsOverlap(a.col, a.row, a.colSpan, a.rowSpan, b.col, b.row, b.colSpan, b.rowSpan);
}

void OsDesktopGridEngine::rememberPreFoldGeometry(DesktopCapsule& c) {
    c.savedRealm = c.realm;
    c.savedCol = c.col;
    c.savedRow = c.row;
    c.savedColSpan = c.colSpan;
    c.savedRowSpan = c.rowSpan;
    const QString slotKey = c.targetPath.isEmpty() ? c.appType : (c.appType + QStringLiteral("::") + c.targetPath);
    m_lastSlotByKey.insert(slotKey, QVariantMap{
        {QStringLiteral("realm"), c.realm},
        {QStringLiteral("col"), c.col},
        {QStringLiteral("row"), c.row},
        {QStringLiteral("cs"), c.colSpan},
        {QStringLiteral("rs"), c.rowSpan}
    });
}

void OsDesktopGridEngine::placeInPreferredOrFreeSlot(DesktopCapsule& c,
                                                     int ignoreIdx,
                                                     int prefCol,
                                                     int prefRow,
                                                     int prefCs,
                                                     int prefRs,
                                                     bool hasPreferred) {
    auto isRectFree = [&](int tc, int tr, int tcs, int trs) {
        if (tc < 0 || tr < 0 || tc + tcs > m_gridCols || tr + trs > m_gridRows) return false;
        for (size_t j = 0; j < m_capsules.size(); ++j) {
            if (static_cast<int>(j) == ignoreIdx) continue;
            const auto& o = m_capsules[j];
            if (o.folded || o.realm != QLatin1String("grid")) continue;
            if (rectsOverlap(tc, tr, tcs, trs, o.col, o.row, o.colSpan, o.rowSpan)) return false;
        }
        return true;
    };

    const int wantCs = std::clamp(prefCs, 1, m_gridCols);
    const int wantRs = std::clamp(prefRs, 1, m_gridRows);
    const int clampPrefC = std::clamp(prefCol, 0, std::max(0, m_gridCols - wantCs));
    const int clampPrefR = std::clamp(prefRow, 0, std::max(0, m_gridRows - wantRs));

    if (hasPreferred && prefCol >= 0 && prefRow >= 0 && isRectFree(clampPrefC, clampPrefR, wantCs, wantRs)) {
        c.col = clampPrefC;
        c.row = clampPrefR;
        c.colSpan = wantCs;
        c.rowSpan = wantRs;
        return;
    }

    QList<QPair<int, int>> sizes;
    sizes.append({wantCs, wantRs});
    if (wantCs > 1 || wantRs > 1) {
        if (wantCs >= 2) sizes.append({2, 1});
        if (wantRs >= 2) sizes.append({1, 2});
        sizes.append({1, 1});
    }
    for (const auto& sz : sizes) {
        const int cs = std::min(sz.first, m_gridCols);
        const int rs = std::min(sz.second, m_gridRows);
        int bestC = -1, bestR = -1, bestScore = 999999;
        for (int r = 0; r <= m_gridRows - rs; ++r) {
            for (int col = 0; col <= m_gridCols - cs; ++col) {
                if (!isRectFree(col, r, cs, rs)) continue;
                const int score = hasPreferred && prefCol >= 0
                                      ? (std::abs(col - clampPrefC) + std::abs(r - clampPrefR))
                                      : (r * 16 + col);
                if (score < bestScore) {
                    bestScore = score;
                    bestC = col;
                    bestR = r;
                }
            }
        }
        if (bestC >= 0) {
            c.col = bestC;
            c.row = bestR;
            c.colSpan = cs;
            c.rowSpan = rs;
            return;
        }
    }

    c.col = hasPreferred && prefCol >= 0 ? clampPrefC : 0;
    c.row = hasPreferred && prefRow >= 0 ? clampPrefR : 0;
    c.colSpan = wantCs;
    c.rowSpan = wantRs;
}

QString OsDesktopGridEngine::spawnCapsule(const QString& appType,
                                          const QString& title,
                                          const QString& icon,
                                          const QString& targetPath,
                                          bool forceNewInstance) {
    if (!forceNewInstance && appType == QLatin1String("easel-stage")) {
        return spawnFullStageCapsule(appType, title.isEmpty() ? QStringLiteral("Atelier") : title, icon, targetPath);
    }
    const bool multiCapable = isMultiInstanceApp(appType);
    if (!forceNewInstance) {
        for (size_t i = 0; i < m_capsules.size(); ++i) {
            auto& existing = m_capsules[i];
            const bool exactSameTarget = !targetPath.isEmpty() && existing.targetPath == targetPath;
            const bool shouldReuse = multiCapable ? exactSameTarget : (existing.appType == appType);
            if (existing.appType == appType && shouldReuse) {
                if (!targetPath.isEmpty()) existing.targetPath = targetPath;
                if (!title.isEmpty()) existing.title = title;
                if (existing.folded) {
                    expandCapsule(existing.instanceId);
                    return existing.instanceId;
                }
                if (existing.realm == QLatin1String("full-stage")) {
                    m_activeFullStageId = existing.instanceId;
                } else if (existing.realm == QLatin1String("grid")) {
                    m_activeFullStageId.clear();
                    enforceZeroOverlap(static_cast<int>(i), false);
                }
                emit capsulesChanged();
                saveCapsulesToVault();
                return existing.instanceId;
            }
        }
    }
    DesktopCapsule c;
    c.instanceId = QStringLiteral("cap-%1-%2").arg(appType).arg(m_nextSeq++);
    c.appType = appType;
    c.title = title.isEmpty() ? appType : title;
    c.icon = icon.isEmpty() ? QStringLiteral("🧩") : icon;
    c.targetPath = targetPath.isEmpty() && appType == QLatin1String("files") ? m_heimatRoot : targetPath;
    c.realm = QStringLiteral("grid");
    c.collapseWall = QStringLiteral("center-right");
    c.posRatio = std::clamp(0.22 + 0.16 * static_cast<double>(m_capsules.size() % 4), 0.15, 0.85);

    int defaultCs = 1;
    int defaultRs = 1;
    if (appType == QLatin1String("calculator") || appType == QLatin1String("alarm")
        || appType == QLatin1String("snake") || appType == QLatin1String("tigerente")
        || appType == QLatin1String("trash")) {
        defaultCs = 1;
        defaultRs = 1;
    } else if (appType == QLatin1String("terminal") || appType == QLatin1String("notepad")
               || appType == QLatin1String("calendar") || appType == QLatin1String("cockpit")
               || appType == QLatin1String("taskmgr")) {
        defaultCs = 1;
        defaultRs = std::min(2, m_gridRows);
    } else {
        defaultCs = std::min(2, m_gridCols);
        defaultRs = std::min(2, m_gridRows);
    }
    const QString slotKey = c.targetPath.isEmpty() ? c.appType : (c.appType + QStringLiteral("::") + c.targetPath);
    const QVariantMap remembered = m_lastSlotByKey.value(slotKey).toMap();
    const bool hasMem = !forceNewInstance && !remembered.isEmpty();
    const int prefC = hasMem ? remembered.value(QStringLiteral("col"), -1).toInt() : -1;
    const int prefR = hasMem ? remembered.value(QStringLiteral("row"), -1).toInt() : -1;
    const int prefCs = hasMem ? remembered.value(QStringLiteral("cs"), defaultCs).toInt() : defaultCs;
    const int prefRs = hasMem ? remembered.value(QStringLiteral("rs"), defaultRs).toInt() : defaultRs;

    placeInPreferredOrFreeSlot(c, -1, prefC, prefR, prefCs, prefRs, hasMem);
    c.savedRealm = c.realm;
    c.savedCol = c.col;
    c.savedRow = c.row;
    c.savedColSpan = c.colSpan;
    c.savedRowSpan = c.rowSpan;

    int sameTypeCount = 0;
    for (const auto& ex : m_capsules) if (ex.appType == appType) ++sameTypeCount;
    if (sameTypeCount > 0 && targetPath.isEmpty() && !c.title.contains(QLatin1Char('#'))) {
        c.title = QStringLiteral("%1 #%2").arg(c.title).arg(sameTypeCount + 1);
    }

    if (appWindowPriority(appType) >= 75) {
        c.colSpan = std::clamp(prefCs, 1, m_gridCols);
        c.rowSpan = std::clamp(prefRs, 1, m_gridRows);
        c.col = std::clamp(c.col, 0, m_gridCols - c.colSpan);
        c.row = std::clamp(c.row, 0, m_gridRows - c.rowSpan);
    }

    m_capsules.push_back(c);
    const int newIdx = static_cast<int>(m_capsules.size()) - 1;
    m_activeFullStageId.clear();
    makeRoomForPriorityCapsule(newIdx, c.col, c.row, c.colSpan, c.rowSpan);
    enforceZeroOverlap(newIdx, true);
    emit capsulesChanged();
    saveCapsulesToVault();
    return c.instanceId;
}

QString OsDesktopGridEngine::cloneCapsule(const QString& instanceId) {
    const int idx = findCapsuleIndex(instanceId);
    if (idx < 0) return {};
    const DesktopCapsule src = m_capsules[static_cast<size_t>(idx)];
    const QString id = spawnCapsule(src.appType, src.title + QStringLiteral(" (2)"), src.icon, src.targetPath, true);
    emit toastRequested(QStringLiteral("➕ Zweite Parallel-Instanz im freien Bereich geöffnet"));
    return id;
}

void OsDesktopGridEngine::closeCapsule(const QString& instanceId) {
    const int cmIdx = findCapsuleIndex(instanceId);
    if (cmIdx >= 0 && m_capsules[static_cast<size_t>(cmIdx)].appType == QLatin1String("chat-menu")) {
        collapseCapsuleToWall(instanceId, QStringLiteral("center-left"), 0.18);
        return;
    }
    const int idx = findCapsuleIndex(instanceId);
    if (idx < 0) return;
    unbondCapsule(instanceId);
    rememberPreFoldGeometry(m_capsules[static_cast<size_t>(idx)]);
    m_capsules.erase(m_capsules.begin() + idx);
    restoreAutoFoldedAfterClose(instanceId);
    reconcileActiveFullStage();
    emit capsulesChanged();
    saveCapsulesToVault();
}

void OsDesktopGridEngine::closeAllCapsules() {
    for (auto& c : m_capsules) rememberPreFoldGeometry(c);
    m_capsules.clear();
    m_activeFullStageId.clear();
    emit capsulesChanged();
    saveCapsulesToVault();
}

void OsDesktopGridEngine::toggleFoldCapsule(const QString& instanceId) {
    const int idx = findCapsuleIndex(instanceId);
    if (idx < 0) return;
    if (m_capsules[static_cast<size_t>(idx)].folded) {
        expandCapsule(instanceId);
    } else {
        auto& c = m_capsules[static_cast<size_t>(idx)];
        QString targetWall = c.collapseWall;
        if (c.realm == QLatin1String("left-column")) targetWall = QStringLiteral("center-left");
        else if (c.realm == QLatin1String("right-column")) targetWall = QStringLiteral("center-right");
        collapseCapsuleToWall(instanceId, targetWall, c.posRatio);
    }
}

void OsDesktopGridEngine::collapseCapsuleToWall(const QString& instanceId, const QString& wall, double posRatio) {
    const int idx = findCapsuleIndex(instanceId);
    if (idx < 0) return;
    const QString peerId = m_bondedPairs.value(instanceId);
    auto& c = m_capsules[static_cast<size_t>(idx)];
    if (!c.folded) rememberPreFoldGeometry(c);
    c.folded = true;
    c.collapseWall = wall.isEmpty() ? QStringLiteral("center-bottom") : wall;
    c.posRatio = std::clamp(posRatio, 0.08, 0.92);
    reconcileActiveFullStage();
    emit capsulesChanged();
    saveCapsulesToVault();
    emit toastRequested(QStringLiteral("✨ „%1“ am Rand eingefaltet (merkt sich seinen Platz)").arg(c.title));
}

void OsDesktopGridEngine::foldColumnCapsules(const QString& columnRealm) {
    const QString targetWall = (columnRealm == QLatin1String("left-column"))
                                   ? QStringLiteral("center-left")
                                   : QStringLiteral("center-right");
    int count = 0;
    for (auto& c : m_capsules) {
        if (!c.folded && c.realm == columnRealm) {
            rememberPreFoldGeometry(c);
            c.folded = true;
            c.collapseWall = targetWall;
            ++count;
        }
    }
    if (count > 0) {
        emit capsulesChanged();
        saveCapsulesToVault();
        emit toastRequested(QStringLiteral("✨ Kleiner geht nicht — Spalte an den Rand eingefaltet"));
    }
}

void OsDesktopGridEngine::expandCapsule(const QString& instanceId) {
    const int idx = findCapsuleIndex(instanceId);
    if (idx < 0) return;
    auto& c = m_capsules[static_cast<size_t>(idx)];
    QString targetRealm = c.savedRealm.isEmpty() ? c.realm : c.savedRealm;
    if (c.appType == QLatin1String("chat-menu") && targetRealm == QLatin1String("full-stage")) {
        targetRealm = QStringLiteral("left-column");
        c.savedRealm = targetRealm;
    }
    const int curCountBefore = (targetRealm == QLatin1String("left-column"))
                                   ? leftColumnOpenCount()
                                   : ((targetRealm == QLatin1String("right-column")) ? rightColumnOpenCount() : 0);
    c.folded = false;

    if (targetRealm == QLatin1String("left-column") || targetRealm == QLatin1String("right-column")) {
        if (curCountBefore < 2 || c.appType == QLatin1String("chat-menu")) {
            c.realm = targetRealm;
            enforceSideColumnLimit(c.realm, c.instanceId);
            reconcileActiveFullStage();
        } else {
            c.realm = QStringLiteral("grid");
            const int edgePrefC = (targetRealm == QLatin1String("left-column")) ? 0 : std::max(0, m_gridCols - 1);
            placeInPreferredOrFreeSlot(c, idx, edgePrefC, 0, 1, std::min(2, m_gridRows), true);
            applyPuzzleSlide(m_capsules, idx, c.col, c.row, true);
        }
    } else if (targetRealm == QLatin1String("full-stage")) {
        c.realm = QStringLiteral("full-stage");
        m_activeFullStageId = c.instanceId;
    } else {
        m_activeFullStageId.clear();
        c.realm = QStringLiteral("grid");
        const int prefC = (c.savedCol >= 0) ? c.savedCol : c.col;
        const int prefR = (c.savedRow >= 0) ? c.savedRow : c.row;
        const int prefCs = std::max(1, c.savedColSpan);
        const int prefRs = std::max(1, c.savedRowSpan);
        placeInPreferredOrFreeSlot(c, idx, prefC, prefR, prefCs, prefRs, true);
        applyPuzzleSlide(m_capsules, idx, prefC, prefR, true);
    }
    emit capsulesChanged();
    saveCapsulesToVault();
}

void OsDesktopGridEngine::enforceSideColumnLimit(const QString& columnRealm, const QString& newestId) {
    std::vector<int> indices;
    for (size_t i = 0; i < m_capsules.size(); ++i) {
        if (!m_capsules[i].folded && m_capsules[i].realm == columnRealm && m_capsules[i].instanceId != newestId) {
            indices.push_back(static_cast<int>(i));
        }
    }
    while (indices.size() >= 2) {
        const int evictIdx = indices.front();
        indices.erase(indices.begin());
        auto& ev = m_capsules[static_cast<size_t>(evictIdx)];
        ev.realm = QStringLiteral("grid");
        ev.colSpan = 1;
        ev.rowSpan = std::min(2, m_gridRows);
        ev.col = (columnRealm == QLatin1String("left-column")) ? 0 : std::max(0, m_gridCols - 1);
        ev.row = 0;
        applyPuzzleSlide(m_capsules, evictIdx, ev.col, ev.row, true);
    }
}

void OsDesktopGridEngine::setCapsuleRealm(const QString& instanceId, const QString& targetRealm) {
    const int idx = findCapsuleIndex(instanceId);
    if (idx < 0) return;
    auto& c = m_capsules[static_cast<size_t>(idx)];
    const QString oldRealm = c.realm;

    if (targetRealm == QLatin1String("full-stage") && oldRealm != QLatin1String("full-stage")) {
        rememberPreFoldGeometry(c);
        c.prevRealm = oldRealm;
    } else if (oldRealm != targetRealm && oldRealm != QLatin1String("full-stage")) {
        c.prevRealm = oldRealm;
    }

    c.realm = targetRealm;
    c.folded = false;
    if (targetRealm == QLatin1String("left-column") || targetRealm == QLatin1String("right-column")) {
        c.collapseWall = (targetRealm == QLatin1String("left-column")) ? QStringLiteral("center-left") : QStringLiteral("center-right");
        enforceSideColumnLimit(targetRealm, instanceId);
        reconcileActiveFullStage();
    } else if (targetRealm == QLatin1String("full-stage")) {
        c.collapseWall = QStringLiteral("center-top");
        syncTandemFullStage(idx, instanceId);
    } else {
        m_activeFullStageId.clear();
        if (oldRealm == QLatin1String("full-stage") && c.savedCol >= 0 && c.savedRow >= 0) {
            c.col = c.savedCol;
            c.row = c.savedRow;
            c.colSpan = std::max(1, c.savedColSpan);
            c.rowSpan = std::max(1, c.savedRowSpan);
        } else if (oldRealm == QLatin1String("left-column") || oldRealm == QLatin1String("right-column")) {
            const bool isCompactTool = (c.appType == QLatin1String("calculator") || c.appType == QLatin1String("alarm")
                                        || c.appType == QLatin1String("snake") || c.appType == QLatin1String("chat-menu")
                                        || c.appType == QLatin1String("terminal") || c.appType == QLatin1String("notepad")
                                        || c.appType == QLatin1String("trash"));
            if (!isCompactTool && c.savedCol < 0) {
                if (c.colSpan < 2) c.colSpan = std::min(2, m_gridCols);
                if (c.rowSpan < 2) c.rowSpan = std::min(2, m_gridRows);
            }
        }
        c.colSpan = std::clamp(c.colSpan, 1, m_gridCols);
        c.rowSpan = std::clamp(c.rowSpan, 1, m_gridRows);
        c.col = std::clamp(c.col, 0, m_gridCols - c.colSpan);
        c.row = std::clamp(c.row, 0, m_gridRows - c.rowSpan);
        applyPuzzleSlide(m_capsules, idx, c.col, c.row, true);
    }
    if (!m_tandemSyncGuard) {
        const QString peerId = m_bondedPairs.value(instanceId);
        if (!peerId.isEmpty()) {
            const int pIdx = findCapsuleIndex(peerId);
            if (pIdx >= 0 && m_capsules[static_cast<size_t>(pIdx)].folded) {
                m_tandemSyncGuard = true;
                expandCapsule(peerId);
                m_tandemSyncGuard = false;
            }
        }
    }
    emit capsulesChanged();
    saveCapsulesToVault();
}

void OsDesktopGridEngine::toggleMaximizeCapsule(const QString& instanceId) {
    const int idx = findCapsuleIndex(instanceId);
    if (idx < 0) return;
    auto& c = m_capsules[static_cast<size_t>(idx)];
    setCapsuleRealm(instanceId, c.realm == QLatin1String("full-stage")
                                    ? (c.prevRealm.isEmpty() ? QStringLiteral("grid") : c.prevRealm)
                                    : QStringLiteral("full-stage"));
}

} // namespace mx

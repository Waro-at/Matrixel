#include "desktop/OsDesktopGridEngine.hpp"
#include "desktop/OsFensterZonenPhysik.hpp"
#include "vault/MxSqliteVault.hpp"

#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QList>
#include <QPair>
#include <algorithm>

namespace mx {

void OsDesktopGridEngine::beginWindowDrag(const QString& instanceId,
                                          const QString& mode,
                                          double /*startX*/,
                                          double /*startY*/,
                                          double /*stageW*/,
                                          double /*stageH*/) {
    m_draggingInstanceId = instanceId;
    m_dragMode = mode;
    m_activeDragOutcome.clear();
    emit dragStateChanged();
}

void OsDesktopGridEngine::updateWindowMoveDrag(double relX,
                                               double relY,
                                               double stageW,
                                               double stageH,
                                               double chatTargetX,
                                               double chatTargetY) {
    const int idx = findCapsuleIndex(m_draggingInstanceId);
    if (idx < 0) return;
    const auto& c = m_capsules[static_cast<size_t>(idx)];
    const bool isSingleColTool = (c.appType == QLatin1String("calculator") || c.appType == QLatin1String("alarm")
                                  || c.appType == QLatin1String("snake") || c.appType == QLatin1String("chat-menu")
                                  || c.appType == QLatin1String("terminal") || c.appType == QLatin1String("notepad")
                                  || c.appType == QLatin1String("trash"));
    const int fallbackCs = isSingleColTool ? 1 : std::min(2, m_gridCols);
    const int fallbackRs = isSingleColTool ? 1 : std::min(2, m_gridRows);
    int effCs = (c.realm == QLatin1String("grid")) ? std::max(1, c.colSpan)
                : (c.appType == QLatin1String("chat-menu") ? 1 : std::max(fallbackCs, c.savedColSpan));
    int effRs = (c.realm == QLatin1String("grid")) ? std::max(1, c.rowSpan) : std::max(fallbackRs, c.savedRowSpan);
    computeTandemMoveSpan(idx, effCs, effRs);
    m_activeDragOutcome = OsFensterZonenPhysik::evaluateWindowMove(
        relX, relY, stageW, stageH, chatTargetX, chatTargetY, effCs, effRs, m_gridCols, m_gridRows);
    if (m_activeDragOutcome.value(QStringLiteral("kind")).toString() == QLatin1String("grid-place")) {
        const QVariantMap dockCand = evaluateWindowDockCandidate(idx, relX, relY, stageW, stageH, effCs, effRs);
        if (!dockCand.isEmpty()) {
            m_activeDragOutcome = dockCand;
        } else {
            m_activeDragOutcome.insert(
                QStringLiteral("displacedPreviews"),
                simulateDisplacedPreviews(idx,
                                          m_activeDragOutcome.value(QStringLiteral("col")).toInt(),
                                          m_activeDragOutcome.value(QStringLiteral("row")).toInt(),
                                          m_activeDragOutcome.value(QStringLiteral("colSpan")).toInt(),
                                          m_activeDragOutcome.value(QStringLiteral("rowSpan")).toInt()));
        }
    }
    m_activeDragOutcome.insert(QStringLiteral("panelIcon"), c.icon);
    m_activeDragOutcome.insert(QStringLiteral("panelTitle"), c.title);
    emit dragStateChanged();
}

void OsDesktopGridEngine::updateEdgePullDrag(const QString& dir,
                                             double relX,
                                             double relY,
                                             double stageW,
                                             double stageH,
                                             double chatTargetX,
                                             double chatTargetY) {
    const int idx = findCapsuleIndex(m_draggingInstanceId);
    if (idx < 0) return;
    const auto& c = m_capsules[static_cast<size_t>(idx)];
    const int startC = (c.realm == QLatin1String("left-column")) ? 0
                       : ((c.realm == QLatin1String("right-column")) ? std::max(0, m_gridCols - 1) : c.col);
    const int startR = (c.realm == QLatin1String("grid")) ? c.row : 0;
    const int curCs  = (c.realm == QLatin1String("grid")) ? c.colSpan : 1;
    const int curRs  = (c.realm == QLatin1String("grid")) ? c.rowSpan : std::min(2, m_gridRows);
    m_activeDragOutcome = OsFensterZonenPhysik::evaluateEdgePull(
        dir, relX, relY, stageW, stageH, chatTargetX, chatTargetY, startC, startR, curCs, curRs, m_gridCols, m_gridRows);
    if (m_activeDragOutcome.value(QStringLiteral("kind")).toString() == QLatin1String("grid-place")) {
        m_activeDragOutcome.insert(
            QStringLiteral("displacedPreviews"),
            simulateDisplacedPreviews(idx,
                                      m_activeDragOutcome.value(QStringLiteral("col")).toInt(),
                                      m_activeDragOutcome.value(QStringLiteral("row")).toInt(),
                                      m_activeDragOutcome.value(QStringLiteral("colSpan")).toInt(),
                                      m_activeDragOutcome.value(QStringLiteral("rowSpan")).toInt()));
    }
    m_activeDragOutcome.insert(QStringLiteral("panelIcon"), c.icon);
    m_activeDragOutcome.insert(QStringLiteral("panelTitle"), c.title);
    emit dragStateChanged();
}

QString OsDesktopGridEngine::commitActiveDrag(const QString& instanceId) {
    const QString iid = instanceId.isEmpty() ? m_draggingInstanceId : instanceId;
    const QVariantMap out = m_activeDragOutcome;
    m_draggingInstanceId.clear();
    m_activeDragOutcome.clear();
    emit dragStateChanged();
    const int idx = findCapsuleIndex(iid);
    if (idx < 0 || out.isEmpty()) return {};

    const QString kind = out.value(QStringLiteral("kind")).toString();
    if (kind == QLatin1String("chat-drop")) {
        return kind;
    } else if (kind == QLatin1String("realm-switch")) {
        setCapsuleRealm(iid, out.value(QStringLiteral("targetRealm")).toString());
    } else if (kind == QLatin1String("collapse")) {
        collapseCapsuleToWall(iid, out.value(QStringLiteral("wall")).toString(), out.value(QStringLiteral("posRatio"), 0.5).toDouble());
    } else if (kind == QLatin1String("window-dock")) {
        commitWindowDockOutcome(idx, out);
    } else if (kind == QLatin1String("grid-place")) {
        auto& c = m_capsules[static_cast<size_t>(idx)];
        const int oldCol = (c.realm == QLatin1String("grid")) ? c.col : out.value(QStringLiteral("col")).toInt();
        const int oldRow = (c.realm == QLatin1String("grid")) ? c.row : out.value(QStringLiteral("row")).toInt();
        const int newCol = std::clamp(out.value(QStringLiteral("col"), c.col).toInt(), 0, m_gridCols - std::clamp(out.value(QStringLiteral("colSpan"), c.colSpan).toInt(), 1, m_gridCols));
        const int newRow = std::clamp(out.value(QStringLiteral("row"), c.row).toInt(), 0, m_gridRows - std::clamp(out.value(QStringLiteral("rowSpan"), c.rowSpan).toInt(), 1, m_gridRows));
        const int dCol = newCol - oldCol;
        const int dRow = newRow - oldRow;
        c.realm = QStringLiteral("grid");
        c.folded = false;
        c.colSpan = std::clamp(out.value(QStringLiteral("colSpan"), c.colSpan).toInt(), 1, m_gridCols);
        c.rowSpan = std::clamp(out.value(QStringLiteral("rowSpan"), c.rowSpan).toInt(), 1, m_gridRows);
        c.col = newCol;
        c.row = newRow;

        commitTandemGridMove(idx, oldCol, oldRow, newCol, newRow, out);(void)dCol;(void)dRow;
        makeRoomForPriorityCapsule(idx, c.col, c.row, c.colSpan, c.rowSpan);
        enforceZeroOverlap(idx, true);
        emit capsulesChanged();
        saveCapsulesToVault();
    }
    return kind;
}

void OsDesktopGridEngine::cancelActiveDrag() {
    m_draggingInstanceId.clear();
    m_activeDragOutcome.clear();
    emit dragStateChanged();
}

void OsDesktopGridEngine::stepCapsuleEdge(const QString& instanceId, const QString& dir, int delta) {
    const int idx = findCapsuleIndex(instanceId);
    if (idx < 0 || delta == 0) return;
    if (stepBondedTandemEdge(idx, dir, delta)) return;
    auto& c = m_capsules[static_cast<size_t>(idx)];

    const bool isLeft  = (dir == QLatin1String("west")  || dir == QLatin1String("left"));
    const bool isRight = (dir == QLatin1String("east")  || dir == QLatin1String("right"));
    const bool isTop   = (dir == QLatin1String("north") || dir == QLatin1String("top"));
    const bool isBot   = (dir == QLatin1String("south") || dir == QLatin1String("bottom"));

    if (delta < 0) {
        if (c.realm == QLatin1String("full-stage")) {
            setCapsuleRealm(instanceId, c.prevRealm.isEmpty() ? QStringLiteral("grid") : c.prevRealm);
            return;
        }
        if (c.realm == QLatin1String("left-column")) {
            collapseCapsuleToWall(instanceId, QStringLiteral("center-left"), c.posRatio);
            return;
        }
        if (c.realm == QLatin1String("right-column")) {
            collapseCapsuleToWall(instanceId, QStringLiteral("center-right"), c.posRatio);
            return;
        }
        if (isLeft) {
            if (c.colSpan > 1) { c.col += 1; c.colSpan -= 1; }
            else { collapseCapsuleToWall(instanceId, QStringLiteral("center-right"), c.posRatio); return; }
        } else if (isRight) {
            if (c.colSpan > 1) { c.colSpan -= 1; }
            else { collapseCapsuleToWall(instanceId, QStringLiteral("center-left"), c.posRatio); return; }
        } else if (isTop) {
            if (c.rowSpan > 1) { c.row += 1; c.rowSpan -= 1; }
            else { collapseCapsuleToWall(instanceId, QStringLiteral("center-bottom"), c.posRatio); return; }
        } else if (isBot) {
            if (c.rowSpan > 1) { c.rowSpan -= 1; }
            else { collapseCapsuleToWall(instanceId, QStringLiteral("center-top"), c.posRatio); return; }
        }
        rememberPreFoldGeometry(c);
        emit capsulesChanged();
        saveCapsulesToVault();
        return;
    }

    if (c.realm == QLatin1String("left-column")) {
        if (isTop) { setCapsuleRealm(instanceId, QStringLiteral("full-stage")); return; }
        if (isLeft) { collapseCapsuleToWall(instanceId, QStringLiteral("center-left"), c.posRatio); return; }
        if (isRight) {
            c.prevRealm = c.realm;
            c.realm = QStringLiteral("grid");
            placeInPreferredOrFreeSlot(c, idx, 0, 0, std::min(2, m_gridCols), std::min(2, m_gridRows), true);
            applyPuzzleSlide(m_capsules, idx, 0, c.row, true);
            rememberPreFoldGeometry(c);
            emit capsulesChanged();
            saveCapsulesToVault();
            return;
        }
    } else if (c.realm == QLatin1String("right-column")) {
        if (isTop) { setCapsuleRealm(instanceId, QStringLiteral("full-stage")); return; }
        if (isRight) { collapseCapsuleToWall(instanceId, QStringLiteral("center-right"), c.posRatio); return; }
        if (isLeft) {
            c.prevRealm = c.realm;
            c.realm = QStringLiteral("grid");
            placeInPreferredOrFreeSlot(c, idx, std::max(0, m_gridCols - 2), 0, std::min(2, m_gridCols), std::min(2, m_gridRows), true);
            applyPuzzleSlide(m_capsules, idx, m_gridCols - 1, c.row, true);
            rememberPreFoldGeometry(c);
            emit capsulesChanged();
            saveCapsulesToVault();
            return;
        }
    } else if (c.realm == QLatin1String("grid")) {
        const int oldC = c.col;
        const int oldR = c.row;
        if (isLeft) {
            if (c.col > 0) {
                c.col -= 1;
                c.colSpan = std::min(m_gridCols - c.col, c.colSpan + 1);
                applyPuzzleSlide(m_capsules, idx, c.col + 1, oldR, true);
            } else {
                setCapsuleRealm(instanceId, QStringLiteral("left-column"));
                return;
            }
        } else if (isRight) {
            if (c.col + c.colSpan < m_gridCols) {
                c.colSpan += 1;
                applyPuzzleSlide(m_capsules, idx, oldC - 1, oldR, true);
            } else {
                setCapsuleRealm(instanceId, QStringLiteral("right-column"));
                return;
            }
        } else if (isTop) {
            if (c.row > 0) {
                c.row -= 1;
                c.rowSpan = std::min(m_gridRows - c.row, c.rowSpan + 1);
                applyPuzzleSlide(m_capsules, idx, oldC, c.row + 1, true);
            } else {
                setCapsuleRealm(instanceId, QStringLiteral("full-stage"));
                return;
            }
        } else if (isBot) {
            if (c.row + c.rowSpan < m_gridRows) {
                c.rowSpan += 1;
                applyPuzzleSlide(m_capsules, idx, oldC, oldR - 1, true);
            } else {
                emit toastRequested(QStringLiteral("⌄ Unterer Rasterrand erreicht (%1×%2 Blöcke)").arg(c.colSpan).arg(c.rowSpan));
                return;
            }
        }
        rememberPreFoldGeometry(c);
        emit capsulesChanged();
        saveCapsulesToVault();
    }
}

void OsDesktopGridEngine::moveCapsuleToCell(const QString& instanceId, int col, int row) {
    const int idx = findCapsuleIndex(instanceId);
    if (idx < 0) return;
    auto& c = m_capsules[static_cast<size_t>(idx)];
    const int oldC = c.col, oldR = c.row;
    c.realm = QStringLiteral("grid");
    c.folded = false;
    c.col = std::clamp(col, 0, m_gridCols - c.colSpan);
    c.row = std::clamp(row, 0, m_gridRows - c.rowSpan);
    applyPuzzleSlide(m_capsules, idx, oldC, oldR, true);
    emit capsulesChanged();
    saveCapsulesToVault();
}

void OsDesktopGridEngine::tileAllCapsules() {
    std::vector<size_t> vis;
    for (size_t i = 0; i < m_capsules.size(); ++i) {
        if (!m_capsules[i].folded && m_capsules[i].realm == QLatin1String("grid")) vis.push_back(i);
    }
    for (size_t k = 0; k < vis.size(); ++k) {
        auto& c = m_capsules[vis[k]];
        c.colSpan = 1;
        c.rowSpan = 1;
        c.col = static_cast<int>(k) % m_gridCols;
        c.row = (static_cast<int>(k) / m_gridCols) % m_gridRows;
        if (static_cast<int>(k) >= m_gridCols * m_gridRows) c.folded = true;
    }
    emit capsulesChanged();
    saveCapsulesToVault();
}

void OsDesktopGridEngine::updateCapsulePath(const QString& instanceId, const QString& newPath, const QString& newTitle) {
    const int idx = findCapsuleIndex(instanceId);
    if (idx < 0) return;
    m_capsules[static_cast<size_t>(idx)].targetPath = newPath;
    if (!newTitle.isEmpty()) m_capsules[static_cast<size_t>(idx)].title = newTitle;
    emit capsulesChanged();
    saveCapsulesToVault();
}

void OsDesktopGridEngine::saveCapsulesToVault() const {
    if (!m_vault) return;
    QJsonArray arr;
    for (const auto& c : m_capsules) {
        arr.append(QJsonObject{
            {QStringLiteral("id"), c.instanceId}, {QStringLiteral("type"), c.appType},
            {QStringLiteral("title"), c.title},   {QStringLiteral("icon"), c.icon},
            {QStringLiteral("path"), c.targetPath}, {QStringLiteral("col"), c.col},
            {QStringLiteral("row"), c.row},       {QStringLiteral("cs"), c.colSpan},
            {QStringLiteral("rs"), c.rowSpan},    {QStringLiteral("folded"), c.folded},
            {QStringLiteral("realm"), c.realm},   {QStringLiteral("wall"), c.collapseWall},
            {QStringLiteral("ratio"), c.posRatio},
            {QStringLiteral("sRealm"), c.savedRealm}, {QStringLiteral("sc"), c.savedCol},
            {QStringLiteral("sr"), c.savedRow},       {QStringLiteral("scs"), c.savedColSpan},
            {QStringLiteral("srs"), c.savedRowSpan}
        });
    }
    m_vault->setSetting(QStringLiteral("desktop_capsules_v4"), QString::fromUtf8(QJsonDocument(arr).toJson(QJsonDocument::Compact)));
    m_vault->setSetting(QStringLiteral("desktop_last_slots_v1"), QString::fromUtf8(QJsonDocument(QJsonObject::fromVariantMap(m_lastSlotByKey)).toJson(QJsonDocument::Compact)));
}

void OsDesktopGridEngine::loadCapsulesFromVault() {
    if (!m_vault) return;
    const QString raw = m_vault->getSetting(QStringLiteral("desktop_capsules_v4"), QString());
    if (raw.isEmpty()) return;
    const QJsonArray arr = QJsonDocument::fromJson(raw.toUtf8()).array();
    m_capsules.clear();
    for (const QJsonValue& v : arr) {
        const QJsonObject o = v.toObject();
        DesktopCapsule c;
        c.instanceId = o.value(QStringLiteral("id")).toString();
        c.appType = o.value(QStringLiteral("type")).toString();
        c.title = o.value(QStringLiteral("title")).toString();
        c.icon = o.value(QStringLiteral("icon")).toString();
        c.targetPath = o.value(QStringLiteral("path")).toString();
        c.col = std::max(0, o.value(QStringLiteral("col")).toInt(0));
        c.row = std::max(0, o.value(QStringLiteral("row")).toInt(0));
        c.colSpan = std::max(1, o.value(QStringLiteral("cs")).toInt(1));
        c.rowSpan = std::max(1, o.value(QStringLiteral("rs")).toInt(1));
        c.folded = o.value(QStringLiteral("folded")).toBool(false);
        c.realm = o.value(QStringLiteral("realm")).toString(QStringLiteral("grid"));
        c.collapseWall = o.value(QStringLiteral("wall")).toString(QStringLiteral("center-bottom"));
        c.posRatio = std::clamp(o.value(QStringLiteral("ratio")).toDouble(0.5), 0.08, 0.92);
        c.savedRealm = o.value(QStringLiteral("sRealm")).toString(c.realm);
        c.savedCol = o.value(QStringLiteral("sc")).toInt(c.col);
        c.savedRow = o.value(QStringLiteral("sr")).toInt(c.row);
        c.savedColSpan = std::max(1, o.value(QStringLiteral("scs")).toInt(c.colSpan));
        c.savedRowSpan = std::max(1, o.value(QStringLiteral("srs")).toInt(c.rowSpan));
        if (!c.appType.isEmpty()) m_capsules.push_back(c);
    }
    const QString rawSlots = m_vault->getSetting(QStringLiteral("desktop_last_slots_v1"), QString());
    if (!rawSlots.isEmpty()) {
        m_lastSlotByKey = QJsonDocument::fromJson(rawSlots.toUtf8()).object().toVariantMap();
    }
    m_nextSeq = static_cast<int>(m_capsules.size()) + 1;
    enforceZeroOverlap(-1, false);
}

bool OsDesktopGridEngine::chatMenuOpen() const {
    for (const auto& c : m_capsules) {
        if (c.appType == QLatin1String("chat-menu")) return !c.folded;
    }
    return false;
}

bool OsDesktopGridEngine::systemMenuOpen() const {
    for (const auto& c : m_capsules) {
        if (c.appType == QLatin1String("system-menu") && !c.folded) return true;
    }
    return false;
}

void OsDesktopGridEngine::ensureChatMenuCapsuleExists() {
    for (auto& c : m_capsules) {
        if (c.appType == QLatin1String("chat-menu")) {
            return;
        }
    }
    DesktopCapsule cm;
    cm.instanceId = QStringLiteral("cap-chat-menu");
    cm.appType = QStringLiteral("chat-menu");
    cm.title = QStringLiteral("Matrixel");
    cm.icon = QStringLiteral("🦉");
    cm.col = 0;
    cm.row = 0;
    cm.colSpan = 1;
    cm.rowSpan = 2;
    cm.savedColSpan = 1;
    cm.savedRowSpan = 2;
    cm.folded = false;
    cm.realm = QStringLiteral("left-column");
    cm.savedRealm = QStringLiteral("left-column");
    cm.collapseWall = QStringLiteral("center-left");
    cm.posRatio = 0.18;
    m_capsules.insert(m_capsules.begin(), cm);
    enforceSideColumnLimit(QStringLiteral("left-column"), cm.instanceId);
}

void OsDesktopGridEngine::summonOrToggleChatMenuLeft() {
    for (auto& c : m_capsules) {
        if (c.appType != QLatin1String("chat-menu")) continue;
        if (c.folded) {
            c.folded = false;
            c.realm = c.savedRealm = QStringLiteral("left-column");
            c.collapseWall = QStringLiteral("center-left");
            enforceSideColumnLimit(c.realm, c.instanceId);
            reconcileActiveFullStage();
            emit capsulesChanged(); saveCapsulesToVault();
        } else if (c.realm != QLatin1String("left-column")) {
            setCapsuleRealm(c.instanceId, QStringLiteral("left-column"));
            emit toastRequested(QStringLiteral("🦉 Chat-Liste wieder links eingehängt"));
        } else {
            collapseCapsuleToWall(c.instanceId, QStringLiteral("center-left"), c.posRatio);
        }
        return;
    }
    ensureChatMenuCapsuleExists();
    emit capsulesChanged(); saveCapsulesToVault();
}

void OsDesktopGridEngine::toggleChatMenuCapsule() { summonOrToggleChatMenuLeft(); }

void OsDesktopGridEngine::summonOrToggleSystemMenuLeft() {
    for (auto& c : m_capsules) {
        if (c.appType != QLatin1String("system-menu")) continue;
        if (c.folded) {
            c.folded = false;
            c.realm = c.savedRealm = QStringLiteral("left-column");
            c.collapseWall = QStringLiteral("center-left");
            enforceSideColumnLimit(c.realm, c.instanceId);
            reconcileActiveFullStage();
            emit capsulesChanged(); saveCapsulesToVault();
        } else if (c.realm != QLatin1String("left-column")) {
            setCapsuleRealm(c.instanceId, QStringLiteral("left-column"));
            emit toastRequested(QStringLiteral("🦉 Systemmenü wieder links eingehängt"));
        } else {
            collapseCapsuleToWall(c.instanceId, QStringLiteral("center-left"), c.posRatio);
        }
        return;
    }
    DesktopCapsule sm;
    sm.instanceId = QStringLiteral("cap-system-menu");
    sm.appType = QStringLiteral("system-menu");
    sm.title = QStringLiteral("Systemmenü");
    sm.icon = QStringLiteral("🦉");
    sm.colSpan = sm.savedColSpan = 1;
    sm.rowSpan = sm.savedRowSpan = 2;
    sm.realm = sm.savedRealm = QStringLiteral("left-column");
    sm.collapseWall = QStringLiteral("center-left");
    sm.posRatio = 0.14;
    m_capsules.insert(m_capsules.begin(), sm);
    enforceSideColumnLimit(sm.realm, sm.instanceId);
    reconcileActiveFullStage();
    emit capsulesChanged(); saveCapsulesToVault();
}

QVariantList OsDesktopGridEngine::capsulesInRealm(const QString& realm) const {
    QVariantList out;
    const QVariantList all = capsules();
    int zIdx = 1;
    for (const QVariant& v : all) {
        QVariantMap m = v.toMap();
        if (m.value(QStringLiteral("folded")).toBool()) continue;
        if (m.value(QStringLiteral("realm")).toString() != realm) continue;
        m.insert(QStringLiteral("zOrder"), zIdx++);
        out.push_back(m);
    }
    return out;
}

QVariantList OsDesktopGridEngine::gridCapsules() const {
    return capsulesInRealm(QStringLiteral("grid"));
}

QVariantList OsDesktopGridEngine::fullStageCapsules() const {
    return capsulesInRealm(QStringLiteral("full-stage"));
}

QVariantList OsDesktopGridEngine::leftColumnCapsules() const {
    return capsulesInRealm(QStringLiteral("left-column"));
}

QVariantList OsDesktopGridEngine::rightColumnCapsules() const {
    return capsulesInRealm(QStringLiteral("right-column"));
}

void OsDesktopGridEngine::reconcileActiveFullStage() {
    if (m_activeFullStageId.isEmpty()) return;
    const int idx = findCapsuleIndex(m_activeFullStageId);
    if (idx >= 0 && !m_capsules[static_cast<size_t>(idx)].folded
        && m_capsules[static_cast<size_t>(idx)].realm == QLatin1String("full-stage")) {
        return;
    }
    m_activeFullStageId.clear();
    for (int i = static_cast<int>(m_capsules.size()) - 1; i >= 0; --i) {
        const auto& c = m_capsules[static_cast<size_t>(i)];
        if (!c.folded && c.realm == QLatin1String("full-stage")) {
            m_activeFullStageId = c.instanceId;
            return;
        }
    }
}

QString OsDesktopGridEngine::activeFullStageTitle() const {
    const int idx = findCapsuleIndex(m_activeFullStageId);
    if (idx < 0) return {};
    return m_capsules[static_cast<size_t>(idx)].title;
}

QString OsDesktopGridEngine::activeFullStageAppType() const {
    const int idx = findCapsuleIndex(m_activeFullStageId);
    if (idx < 0) return {};
    return m_capsules[static_cast<size_t>(idx)].appType;
}

void OsDesktopGridEngine::activateFullStageCapsule(const QString& instanceId) {
    if (instanceId.isEmpty()) {
        if (!m_activeFullStageId.isEmpty()) {
            m_activeFullStageId.clear();
            emit capsulesChanged();
        }
        return;
    }
    const int idx = findCapsuleIndex(instanceId);
    if (idx < 0) return;
    auto& c = m_capsules[static_cast<size_t>(idx)];
    c.folded = false;
    if (c.realm != QLatin1String("full-stage")) {
        rememberPreFoldGeometry(c);
        c.prevRealm = c.realm;
        c.realm = QStringLiteral("full-stage");
        c.collapseWall = QStringLiteral("center-top");
    }
    m_activeFullStageId = instanceId;
    emit capsulesChanged();
    saveCapsulesToVault();
}

QString OsDesktopGridEngine::spawnFullStageCapsule(const QString& appType,
                                                   const QString& title,
                                                   const QString& icon,
                                                   const QString& targetPath) {
    for (size_t i = 0; i < m_capsules.size(); ++i) {
        auto& existing = m_capsules[i];
        if (existing.appType == appType && (targetPath.isEmpty() || existing.targetPath == targetPath)) {
            if (!targetPath.isEmpty()) existing.targetPath = targetPath;
            if (!title.isEmpty()) existing.title = title;
            if (!icon.isEmpty()) existing.icon = icon;
            existing.folded = false;
            if (existing.realm != QLatin1String("full-stage")) {
                rememberPreFoldGeometry(existing);
                existing.prevRealm = existing.realm;
                existing.realm = QStringLiteral("full-stage");
            }
            existing.collapseWall = QStringLiteral("center-top");
            m_activeFullStageId = existing.instanceId;
            emit capsulesChanged();
            saveCapsulesToVault();
            return existing.instanceId;
        }
    }
    const QString createdId = spawnCapsule(appType, title, icon, targetPath, true);
    setCapsuleRealm(createdId, QStringLiteral("full-stage"));
    return createdId;
}

void OsDesktopGridEngine::demoteFullStageCapsule(const QString& instanceId) {
    const int idx = findCapsuleIndex(instanceId);
    if (idx < 0) return;
    const auto& c = m_capsules[static_cast<size_t>(idx)];
    const QString target = (c.prevRealm.isEmpty() || c.prevRealm == QLatin1String("full-stage"))
                               ? QStringLiteral("grid")
                               : c.prevRealm;
    setCapsuleRealm(instanceId, target);
}

void OsDesktopGridEngine::openAtelierWorkspace(const QString& portfolioTitle, const QString& icon) {
    const QString wbTitle = portfolioTitle.isEmpty() ? QStringLiteral("Allgemeines Atelier") : portfolioTitle;
    const QString wbIcon = icon.isEmpty() ? QStringLiteral("🎨") : icon;

    bool hadWorkbench = false;
    for (const auto& c : m_capsules) {
        if (c.appType == QLatin1String("easel")) {
            hadWorkbench = true;
            break;
        }
    }
    const QString wbId = spawnCapsule(QStringLiteral("easel"), wbTitle, wbIcon, QString(), false);
    if (!hadWorkbench && !wbId.isEmpty()) {
        setCapsuleRealm(wbId, QStringLiteral("right-column"));
    }
    spawnFullStageCapsule(QStringLiteral("easel-stage"), QStringLiteral("Atelier"), wbIcon, QString());
}

} // namespace mx

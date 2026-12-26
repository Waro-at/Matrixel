#include "desktop/OsFensterZonenPhysik.hpp"
#include "desktop/OsDesktopGridEngine.hpp"

#include <algorithm>
#include <cmath>

namespace mx {

QString OsDesktopGridEngine::activeFullStagePartnerId() const {
    if (m_activeFullStageId.isEmpty()) return {};
    const QString peer = m_bondedPairs.value(m_activeFullStageId);
    if (peer.isEmpty()) return {};
    const int pIdx = findCapsuleIndex(peer);
    if (pIdx < 0) return {};
    const auto& pc = m_capsules[static_cast<size_t>(pIdx)];
    if (pc.folded || pc.realm != QLatin1String("full-stage")) return {};
    return peer;
}

QString OsDesktopGridEngine::activeFullStageSplitOrientation() const {
    const QString peer = activeFullStagePartnerId();
    if (peer.isEmpty()) return QStringLiteral("vertical");
    return m_bondOrientations.value(m_activeFullStageId, QStringLiteral("vertical"));
}

void OsDesktopGridEngine::setFullStageSplitRatio(double r) {
    const double clamped = std::clamp(r, 0.20, 0.80);
    if (std::abs(m_fullStageSplitRatio - clamped) < 0.002) return;
    m_fullStageSplitRatio = clamped;
    emit capsulesChanged();
}

void OsDesktopGridEngine::unbondAndKeepFullStage(const QString& instanceId) {
    const QString peer = m_bondedPairs.value(instanceId);
    unbondCapsule(instanceId);
    if (!peer.isEmpty()) {
        const int pIdx = findCapsuleIndex(peer);
        if (pIdx >= 0 && m_capsules[static_cast<size_t>(pIdx)].realm == QLatin1String("full-stage")
            && m_activeFullStageId == instanceId) {
            // Partner sanft zurück ins Raster legen, damit Hauptfenster 100 % Bühne bekommt
            auto& p = m_capsules[static_cast<size_t>(pIdx)];
            p.realm = QStringLiteral("grid");
            if (p.savedCol >= 0) {
                p.col = p.savedCol; p.row = p.savedRow;
                p.colSpan = std::max(1, p.savedColSpan); p.rowSpan = std::max(1, p.savedRowSpan);
            }
            emit capsulesChanged();
            saveCapsulesToVault();
        }
    }
}

bool OsDesktopGridEngine::stepBondedTandemEdge(int idx, const QString& dir, int delta) {
    if (idx < 0 || idx >= static_cast<int>(m_capsules.size()) || delta == 0) return false;
    auto& c = m_capsules[static_cast<size_t>(idx)];
    const QString peerId = m_bondedPairs.value(c.instanceId);
    if (peerId.isEmpty() || c.realm != QLatin1String("grid")) return false;
    const int pIdx = findCapsuleIndex(peerId);
    if (pIdx < 0) return false;
    auto& p = m_capsules[static_cast<size_t>(pIdx)];
    if (p.folded || p.realm != QLatin1String("grid")) return false;

    const bool isLeft  = (dir == QLatin1String("west")  || dir == QLatin1String("left"));
    const bool isRight = (dir == QLatin1String("east")  || dir == QLatin1String("right"));
    const bool isTop   = (dir == QLatin1String("north") || dir == QLatin1String("top"));
    const bool isBot   = (dir == QLatin1String("south") || dir == QLatin1String("bottom"));

    const bool sideBySide = (c.col + c.colSpan == p.col || p.col + p.colSpan == c.col);
    const bool stacked    = (c.row + c.rowSpan == p.row || p.row + p.rowSpan == c.row);

    if (sideBySide) {
        auto& left  = (c.col < p.col) ? c : p;
        auto& right = (c.col < p.col) ? p : c;
        const bool cIsLeft = (&c == &left);

        // 1. Gemeinsame Ober- oder Unterkante -> BEIDE Partner synchron höher/niedriger machen!
        if (isTop) {
            if (delta > 0 && left.row > 0 && right.row > 0) {
                left.row -= 1; left.rowSpan += 1;
                right.row -= 1; right.rowSpan += 1;
            } else if (delta < 0) {
                if (left.rowSpan > 1 && right.rowSpan > 1) {
                    left.row += 1; left.rowSpan -= 1;
                    right.row += 1; right.rowSpan -= 1;
                } else {
                    collapseCapsuleToWall(c.instanceId, QStringLiteral("center-bottom"), c.posRatio);
                    return true;
                }
            }
            rememberPreFoldGeometry(left); rememberPreFoldGeometry(right);
            emit capsulesChanged(); saveCapsulesToVault();
            return true;
        }
        if (isBot) {
            if (delta > 0 && left.row + left.rowSpan < m_gridRows && right.row + right.rowSpan < m_gridRows) {
                left.rowSpan += 1; right.rowSpan += 1;
            } else if (delta < 0) {
                if (left.rowSpan > 1 && right.rowSpan > 1) {
                    left.rowSpan -= 1; right.rowSpan -= 1;
                } else {
                    collapseCapsuleToWall(c.instanceId, QStringLiteral("center-top"), c.posRatio);
                    return true;
                }
            }
            rememberPreFoldGeometry(left); rememberPreFoldGeometry(right);
            emit capsulesChanged(); saveCapsulesToVault();
            return true;
        }
        // 2. Innere Naht -> verschiebt die Teilung zwischen Links & Rechts!
        if ((cIsLeft && isRight) || (!cIsLeft && isLeft)) {
            stepDockedSeam(left.instanceId, right.instanceId, QStringLiteral("vertical"),
                           (cIsLeft ? delta : -delta));
            return true;
        }
        // 3. Äußere linke/rechte Kante des Tandems -> vergrößert/verkleinert den Verbund nach außen!
        if (cIsLeft && isLeft) {
            if (delta > 0 && left.col > 0) { left.col -= 1; left.colSpan += 1; }
            else if (delta < 0) {
                if (left.colSpan > 1) { left.col += 1; left.colSpan -= 1; }
                else { collapseCapsuleToWall(c.instanceId, QStringLiteral("center-left"), c.posRatio); return true; }
            }
            rememberPreFoldGeometry(left); emit capsulesChanged(); saveCapsulesToVault();
            return true;
        }
        if (!cIsLeft && isRight) {
            if (delta > 0 && right.col + right.colSpan < m_gridCols) { right.colSpan += 1; }
            else if (delta < 0) {
                if (right.colSpan > 1) { right.colSpan -= 1; }
                else { collapseCapsuleToWall(c.instanceId, QStringLiteral("center-right"), c.posRatio); return true; }
            }
            rememberPreFoldGeometry(right); emit capsulesChanged(); saveCapsulesToVault();
            return true;
        }
    } else if (stacked) {
        auto& top = (c.row < p.row) ? c : p;
        auto& bot = (c.row < p.row) ? p : c;
        const bool cIsTop = (&c == &top);

        // Gemeinsame linke/rechte Außenkante -> BEIDE Partner synchron breiter/schmaler!
        if (isLeft) {
            if (delta > 0 && top.col > 0 && bot.col > 0) {
                top.col -= 1; top.colSpan += 1; bot.col -= 1; bot.colSpan += 1;
            } else if (delta < 0) {
                if (top.colSpan > 1 && bot.colSpan > 1) {
                    top.col += 1; top.colSpan -= 1; bot.col += 1; bot.colSpan -= 1;
                } else {
                    collapseCapsuleToWall(c.instanceId, QStringLiteral("center-left"), c.posRatio);
                    return true;
                }
            }
            rememberPreFoldGeometry(top); rememberPreFoldGeometry(bot);
            emit capsulesChanged(); saveCapsulesToVault();
            return true;
        }
        if (isRight) {
            if (delta > 0 && top.col + top.colSpan < m_gridCols && bot.col + bot.colSpan < m_gridCols) {
                top.colSpan += 1; bot.colSpan += 1;
            } else if (delta < 0) {
                if (top.colSpan > 1 && bot.colSpan > 1) {
                    top.colSpan -= 1; bot.colSpan -= 1;
                } else {
                    collapseCapsuleToWall(c.instanceId, QStringLiteral("center-right"), c.posRatio);
                    return true;
                }
            }
            rememberPreFoldGeometry(top); rememberPreFoldGeometry(bot);
            emit capsulesChanged(); saveCapsulesToVault();
            return true;
        }
        if ((cIsTop && isBot) || (!cIsTop && isTop)) {
            stepDockedSeam(top.instanceId, bot.instanceId, QStringLiteral("horizontal"),
                           (cIsTop ? delta : -delta));
            return true;
        }
    }
    return false;
}

void OsDesktopGridEngine::syncTandemFullStage(int idx, const QString& instanceId) {
    auto& c = m_capsules[static_cast<size_t>(idx)];
    const QString peerId = m_bondedPairs.value(instanceId);
    if (!m_tandemSyncGuard && !peerId.isEmpty()) {
        const int pIdx = findCapsuleIndex(peerId);
        if (pIdx >= 0) {
            auto& p = m_capsules[static_cast<size_t>(pIdx)];
            const bool pFirst = (p.savedCol >= 0 && c.savedCol >= 0)
                                ? ((p.savedCol < c.savedCol) || (p.savedCol == c.savedCol && p.savedRow < c.savedRow))
                                : false;
            if (p.realm != QLatin1String("full-stage")) {
                rememberPreFoldGeometry(p);
                p.prevRealm = p.realm;
                p.realm = QStringLiteral("full-stage");
                p.folded = false;
            }
            const QString ori = (std::abs(p.savedRow - c.savedRow) >= 1 && p.savedCol == c.savedCol)
                                ? QStringLiteral("horizontal") : QStringLiteral("vertical");
            m_bondOrientations.insert(instanceId, ori);
            m_bondOrientations.insert(peerId, ori);
            m_activeFullStageId = pFirst ? peerId : instanceId;
            return;
        }
    }
    if (!m_tandemSyncGuard) m_activeFullStageId = instanceId;
}

void OsDesktopGridEngine::computeTandemMoveSpan(int idx, int& effCs, int& effRs) const {
    if (idx < 0 || idx >= static_cast<int>(m_capsules.size())) return;
    const auto& c = m_capsules[static_cast<size_t>(idx)];
    const QString movePeerId = m_bondedPairs.value(c.instanceId);
    if (!movePeerId.isEmpty() && c.realm == QLatin1String("grid")) {
        const int mpIdx = findCapsuleIndex(movePeerId);
        if (mpIdx >= 0 && !m_capsules[static_cast<size_t>(mpIdx)].folded
            && m_capsules[static_cast<size_t>(mpIdx)].realm == QLatin1String("grid")) {
            const auto& mp = m_capsules[static_cast<size_t>(mpIdx)];
            const int minC = std::min(c.col, mp.col);
            const int maxC = std::max(c.col + c.colSpan, mp.col + mp.colSpan);
            const int minR = std::min(c.row, mp.row);
            const int maxR = std::max(c.row + c.rowSpan, mp.row + mp.rowSpan);
            effCs = std::clamp(maxC - minC, 1, m_gridCols);
            effRs = std::clamp(maxR - minR, 1, m_gridRows);
        }
    }
}

void OsDesktopGridEngine::commitTandemGridMove(int idx, int oldCol, int oldRow, int newCol, int newRow, const QVariantMap& out) {
    auto& c = m_capsules[static_cast<size_t>(idx)];
    const QString partnerId = m_bondedPairs.value(c.instanceId);
    if (partnerId.isEmpty()) return;
    const int pIdx = findCapsuleIndex(partnerId);
    if (pIdx < 0 || m_capsules[static_cast<size_t>(pIdx)].realm != QLatin1String("grid")) return;
    auto& p = m_capsules[static_cast<size_t>(pIdx)];
    const int relC = p.col - oldCol;
    const int relR = p.row - oldRow;
    if (relC != 0 && c.colSpan > p.colSpan && out.value(QStringLiteral("colSpan")).toInt() >= c.colSpan) {
        c.colSpan = std::max(1, out.value(QStringLiteral("colSpan")).toInt() - p.colSpan);
    }
    if (relR != 0 && c.rowSpan > p.rowSpan && out.value(QStringLiteral("rowSpan")).toInt() >= c.rowSpan) {
        c.rowSpan = std::max(1, out.value(QStringLiteral("rowSpan")).toInt() - p.rowSpan);
    }
    const int minRelC = std::min(0, relC);
    const int maxEndC = std::max(c.colSpan, relC + p.colSpan);
    const int minRelR = std::min(0, relR);
    const int maxEndR = std::max(c.rowSpan, relR + p.rowSpan);
    const int anchorCol = std::clamp(newCol - minRelC, -minRelC, m_gridCols - maxEndC);
    const int anchorRow = std::clamp(newRow - minRelR, -minRelR, m_gridRows - maxEndR);
    c.col = anchorCol;
    c.row = anchorRow;
    p.col = anchorCol + relC;
    p.row = anchorRow + relR;
    p.folded = false;
    makeRoomForPriorityCapsule(pIdx, p.col, p.row, p.colSpan, p.rowSpan);
}
QString OsDesktopGridEngine::buildWindowChatContext(const QString& instanceId) const {
    const int idx = findCapsuleIndex(instanceId);
    if (idx < 0) return {};
    const auto& c = m_capsules[static_cast<size_t>(idx)];
    return OsFensterZonenPhysik::buildWindowChatContext(c.appType, c.title, c.icon, c.targetPath, m_fileMgr);
}

void OsDesktopGridEngine::sendCapsuleToChat(const QString& instanceId) {
    const QString md = buildWindowChatContext(instanceId);
    if (!md.isEmpty()) emit windowDroppedToChat(md);
}

} // namespace mx



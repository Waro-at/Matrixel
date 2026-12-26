#include "desktop/OsDesktopGridEngine.hpp"

#include <QSet>
#include <algorithm>
#include <cmath>

namespace mx {

int OsDesktopGridEngine::appWindowPriority(const QString& appType) {
    if (appType == QLatin1String("files")) return 90; // Dateimanager hat hoechste Arbeits-Prioritaet!
    if (appType == QLatin1String("sketch") || appType == QLatin1String("sketch-studio")
        || appType == QLatin1String("atelier") || appType == QLatin1String("gallery")
        || appType == QLatin1String("settings") || appType == QLatin1String("ai-center")
        || appType == QLatin1String("network-center")) {
        return 75;
    }
    if (appType == QLatin1String("todos") || appType == QLatin1String("notes")
        || appType == QLatin1String("terminal") || appType == QLatin1String("notepad")
        || appType == QLatin1String("browser") || appType == QLatin1String("memory")
        || appType == QLatin1String("librarian") || appType == QLatin1String("bibliothekar")
        || appType == QLatin1String("manual") || appType == QLatin1String("calendar")) {
        return 55;
    }
    return 30; // Leichte Begleitfenster (Rechner, Wecker, Cockpit, Trash, Snake, Tigerente)
}

bool OsDesktopGridEngine::isMultiInstanceApp(const QString& appType) {
    return appType == QLatin1String("files")
        || appType == QLatin1String("terminal")
        || appType == QLatin1String("notepad")
        || appType == QLatin1String("browser")
        || appType == QLatin1String("todos")
        || appType == QLatin1String("notes")
        || appType == QLatin1String("gallery")
        || appType == QLatin1String("sketch")
        || appType == QLatin1String("sketch-studio");
}

void OsDesktopGridEngine::makeRoomForPriorityCapsule(int winnerIdx, int wantCol, int wantRow, int wantCs, int wantRs) {
    if (winnerIdx < 0 || winnerIdx >= static_cast<int>(m_capsules.size())) return;
    const auto& winner = m_capsules[static_cast<size_t>(winnerIdx)];
    const int winPrio = appWindowPriority(winner.appType);

    // Sortiere alle kollidierenden Grid-Fenster aufsteigend nach Prioritaet (niedrigste machen zuerst Platz!)
    std::vector<int> victims;
    for (size_t i = 0; i < m_capsules.size(); ++i) {
        if (static_cast<int>(i) == winnerIdx) continue;
        const auto& o = m_capsules[i];
        if (o.folded || o.realm != QLatin1String("grid")) continue;
        if (rectsOverlap(wantCol, wantRow, wantCs, wantRs, o.col, o.row, o.colSpan, o.rowSpan)) {
            victims.push_back(static_cast<int>(i));
        }
    }
    std::sort(victims.begin(), victims.end(), [&](int a, int b) {
        return appWindowPriority(m_capsules[static_cast<size_t>(a)].appType)
             < appWindowPriority(m_capsules[static_cast<size_t>(b)].appType);
    });

    auto isCellRangeFree = [&](int tc, int tr, int tcs, int trs, int ignoreA, int ignoreB) {
        if (tc < 0 || tr < 0 || tc + tcs > m_gridCols || tr + trs > m_gridRows) return false;
        if (rectsOverlap(tc, tr, tcs, trs, wantCol, wantRow, wantCs, wantRs)) return false;
        for (size_t k = 0; k < m_capsules.size(); ++k) {
            const int ki = static_cast<int>(k);
            if (ki == ignoreA || ki == ignoreB) continue;
            const auto& other = m_capsules[k];
            if (other.folded || other.realm != QLatin1String("grid")) continue;
            if (rectsOverlap(tc, tr, tcs, trs, other.col, other.row, other.colSpan, other.rowSpan)) return false;
        }
        return true;
    };

    for (int vIdx : victims) {
        auto& v = m_capsules[static_cast<size_t>(vIdx)];
        const int vPrio = appWindowPriority(v.appType);
        // Hoeherpriorisierte Fenster (z. B. Dateimanager 90) werden NIEMALS von niedrigeren Fenstern verdrängt!
        if (vPrio > winPrio) continue;

        // 1. Versuche freien Platz in aktueller Groesse oder höflich verkleinert (bis 1x1) zu finden
        bool relocated = false;
        const QList<QPair<int, int>> trySizes = {
            {v.colSpan, v.rowSpan},
            {1, v.rowSpan},
            {v.colSpan, 1},
            {1, 1}
        };
        for (const auto& sz : trySizes) {
            const int cs = std::clamp(sz.first, 1, m_gridCols);
            const int rs = std::clamp(sz.second, 1, m_gridRows);
            for (int r = 0; r <= m_gridRows - rs && !relocated; ++r) {
                for (int c = 0; c <= m_gridCols - cs && !relocated; ++c) {
                    if (isCellRangeFree(c, r, cs, rs, winnerIdx, vIdx)) {
                        v.col = c;
                        v.row = r;
                        v.colSpan = cs;
                        v.rowSpan = rs;
                        relocated = true;
                    }
                }
            }
            if (relocated) break;
        }

        // 2. Kein freier Rasterplatz mehr und Gewinner hat höhere Priorität -> sanft an die Wand einfalten!
        if (!relocated && winPrio >= vPrio) {
            rememberPreFoldGeometry(v);
            v.folded = true;
            v.collapseWall = (v.col < m_gridCols / 2) ? QStringLiteral("center-left") : QStringLiteral("center-right");
            m_autoFoldedByHighPrio.insert(v.instanceId, winner.instanceId);
            emit toastRequested(QStringLiteral("👑 „%1“ hat Vorrang — „%2“ macht am Rand Platz").arg(winner.title, v.title));
        }
    }
}

void OsDesktopGridEngine::restoreAutoFoldedAfterClose(const QString& closedId) {
    QList<QString> toRestore;
    for (auto it = m_autoFoldedByHighPrio.begin(); it != m_autoFoldedByHighPrio.end(); ) {
        if (it.value() == closedId) {
            toRestore.append(it.key());
            it = m_autoFoldedByHighPrio.erase(it);
        } else {
            ++it;
        }
    }
    for (const QString& vid : toRestore) {
        const int idx = findCapsuleIndex(vid);
        if (idx >= 0 && m_capsules[static_cast<size_t>(idx)].folded) {
            expandCapsule(vid);
        }
    }
}

QVariantMap OsDesktopGridEngine::evaluateWindowDockCandidate(int dragIdx,
                                                             double relX,
                                                             double relY,
                                                             double stageW,
                                                             double stageH,
                                                             int effCs,
                                                             int /*effRs*/) const {
    if (dragIdx < 0 || stageW < 160.0 || stageH < 120.0 || m_gridCols < 2) return {};
    const double cellW = stageW / m_gridCols;
    const double cellH = stageH / m_gridRows;

    for (size_t i = 0; i < m_capsules.size(); ++i) {
        if (static_cast<int>(i) == dragIdx) continue;
        const auto& t = m_capsules[i];
        if (t.folded || t.realm != QLatin1String("grid")) continue;

        const double tx = t.col * cellW;
        const double ty = t.row * cellH;
        const double tw = t.colSpan * cellW;
        const double th = t.rowSpan * cellH;

        if (relX < tx - 14.0 || relX > tx + tw + 14.0 || relY < ty - 14.0 || relY > ty + th + 14.0) {
            continue;
        }

        const double rx = (relX - tx) / std::max(1.0, tw);
        const double ry = (relY - ty) / std::max(1.0, th);

        QString side;
        if (rx <= 0.27) side = QStringLiteral("left");
        else if (rx >= 0.73) side = QStringLiteral("right");
        else if (ry <= 0.24 && m_gridRows >= 2) side = QStringLiteral("top");
        else if (ry >= 0.76 && m_gridRows >= 2) side = QStringLiteral("bottom");
        if (side.isEmpty()) continue;

        int dCol = t.col, dRow = t.row, dCs = std::min(effCs, m_gridCols), dRs = t.rowSpan;
        int pCol = t.col, pRow = t.row, pCs = t.colSpan, pRs = t.rowSpan;

        if (side == QLatin1String("left") || side == QLatin1String("right")) {
            if (t.colSpan >= 2) {
                // Sauberer 50/50 Split innerhalb der breiten Kachel – kein Wegspringen!
                const int halfA = std::max(1, t.colSpan / 2);
                const int halfB = std::max(1, t.colSpan - halfA);
                if (side == QLatin1String("left")) {
                    dCol = t.col; dCs = halfA;
                    pCol = t.col + halfA; pCs = halfB;
                } else {
                    pCol = t.col; pCs = halfA;
                    dCol = t.col + halfA; dCs = halfB;
                }
            } else {
                // 1-Block-Fenster: bündig links oder rechts daneben andocken!
                dCs = 1;
                if (side == QLatin1String("left")) {
                    if (t.col > 0) { dCol = t.col - 1; pCol = t.col; }
                    else { dCol = 0; pCol = 1; }
                } else {
                    if (t.col + 1 < m_gridCols) { pCol = t.col; dCol = t.col + 1; }
                    else { pCol = std::max(0, m_gridCols - 2); dCol = m_gridCols - 1; }
                }
                pCs = 1;
            }
            dRow = t.row; dRs = t.rowSpan;
            pRow = t.row; pRs = t.rowSpan;
        } else {
            if (t.rowSpan >= 2) {
                const int halfA = std::max(1, t.rowSpan / 2);
                const int halfB = std::max(1, t.rowSpan - halfA);
                if (side == QLatin1String("top")) {
                    dRow = t.row; dRs = halfA;
                    pRow = t.row + halfA; pRs = halfB;
                } else {
                    pRow = t.row; pRs = halfA;
                    dRow = t.row + halfA; dRs = halfB;
                }
            } else {
                dRs = 1; pRs = 1;
                if (side == QLatin1String("top")) {
                    if (t.row > 0) { dRow = t.row - 1; pRow = t.row; }
                    else { dRow = 0; pRow = 1; }
                } else {
                    if (t.row + 1 < m_gridRows) { pRow = t.row; dRow = t.row + 1; }
                    else { pRow = std::max(0, m_gridRows - 2); dRow = m_gridRows - 1; }
                }
            }
            dCol = t.col; dCs = t.colSpan;
            pCol = t.col; pCs = t.colSpan;
        }

        const QString sideDe = (side == QLatin1String("left")) ? QStringLiteral("links")
                             : (side == QLatin1String("right")) ? QStringLiteral("rechts")
                             : (side == QLatin1String("top")) ? QStringLiteral("oben")
                             : QStringLiteral("unten");

        QVariantList peerPreview;
        peerPreview.append(QVariantMap{
            {QStringLiteral("instanceId"), t.instanceId},
            {QStringLiteral("col"), pCol},
            {QStringLiteral("row"), pRow},
            {QStringLiteral("colSpan"), pCs},
            {QStringLiteral("rowSpan"), pRs},
            {QStringLiteral("willFold"), false}
        });

        return {
            {QStringLiteral("kind"), QStringLiteral("window-dock")},
            {QStringLiteral("targetId"), t.instanceId},
            {QStringLiteral("targetTitle"), t.title},
            {QStringLiteral("dockSide"), side},
            {QStringLiteral("col"), dCol},
            {QStringLiteral("row"), dRow},
            {QStringLiteral("colSpan"), dCs},
            {QStringLiteral("rowSpan"), dRs},
            {QStringLiteral("peerCol"), pCol},
            {QStringLiteral("peerRow"), pRow},
            {QStringLiteral("peerColSpan"), pCs},
            {QStringLiteral("peerRowSpan"), pRs},
            {QStringLiteral("displacedPreviews"), peerPreview},
            {QStringLiteral("label"), QStringLiteral("🧲 %1 an „%2“ andocken & koppeln").arg(sideDe, t.title)}
        };
    }
    return {};
}

void OsDesktopGridEngine::commitWindowDockOutcome(int dragIdx, const QVariantMap& out) {
    if (dragIdx < 0 || dragIdx >= static_cast<int>(m_capsules.size())) return;
    const QString targetId = out.value(QStringLiteral("targetId")).toString();
    const int targetIdx = findCapsuleIndex(targetId);
    if (targetIdx < 0 || targetIdx == dragIdx) return;

    auto& dragged = m_capsules[static_cast<size_t>(dragIdx)];
    auto& target  = m_capsules[static_cast<size_t>(targetIdx)];

    // Alte Kopplungen sauber lösen, bevor das neue Paar verankert wird
    unbondCapsule(dragged.instanceId);
    unbondCapsule(target.instanceId);

    dragged.realm = QStringLiteral("grid");
    dragged.folded = false;
    dragged.col = std::clamp(out.value(QStringLiteral("col")).toInt(), 0, m_gridCols - 1);
    dragged.row = std::clamp(out.value(QStringLiteral("row")).toInt(), 0, m_gridRows - 1);
    dragged.colSpan = std::clamp(out.value(QStringLiteral("colSpan")).toInt(), 1, m_gridCols - dragged.col);
    dragged.rowSpan = std::clamp(out.value(QStringLiteral("rowSpan")).toInt(), 1, m_gridRows - dragged.row);

    target.realm = QStringLiteral("grid");
    target.folded = false;
    target.col = std::clamp(out.value(QStringLiteral("peerCol")).toInt(), 0, m_gridCols - 1);
    target.row = std::clamp(out.value(QStringLiteral("peerRow")).toInt(), 0, m_gridRows - 1);
    target.colSpan = std::clamp(out.value(QStringLiteral("peerColSpan")).toInt(), 1, m_gridCols - target.col);
    target.rowSpan = std::clamp(out.value(QStringLiteral("peerRowSpan")).toInt(), 1, m_gridRows - target.row);

    m_bondedPairs.insert(dragged.instanceId, target.instanceId);
    m_bondedPairs.insert(target.instanceId, dragged.instanceId);

    // Andere unbeteiligte Fenster machen nach Priorität Platz
    makeRoomForPriorityCapsule(dragIdx, dragged.col, dragged.row, dragged.colSpan, dragged.rowSpan);
    makeRoomForPriorityCapsule(targetIdx, target.col, target.row, target.colSpan, target.rowSpan);

    rememberPreFoldGeometry(dragged);
    rememberPreFoldGeometry(target);
    emit capsulesChanged();
    saveCapsulesToVault();
    emit toastRequested(QStringLiteral("🔗 „%1“ & „%2“ fest angedockt").arg(dragged.title, target.title));
}

QVariantList OsDesktopGridEngine::dockedSeams() const {
    QVariantList out;
    QSet<QString> visited;
    for (auto it = m_bondedPairs.constBegin(); it != m_bondedPairs.constEnd(); ++it) {
        const QString idA = it.key();
        const QString idB = it.value();
        if (visited.contains(idA) || visited.contains(idB)) continue;
        visited.insert(idA);
        visited.insert(idB);

        const int iA = findCapsuleIndex(idA);
        const int iB = findCapsuleIndex(idB);
        if (iA < 0 || iB < 0) continue;
        const auto& a = m_capsules[static_cast<size_t>(iA)];
        const auto& b = m_capsules[static_cast<size_t>(iB)];
        if (a.folded || b.folded || a.realm != QLatin1String("grid") || b.realm != QLatin1String("grid")) continue;

        // Vertikale gemeinsame Naht (Links | Rechts)
        if (a.col + a.colSpan == b.col || b.col + b.colSpan == a.col) {
            const auto& left  = (a.col < b.col) ? a : b;
            const auto& right = (a.col < b.col) ? b : a;
            const int r0 = std::max(left.row, right.row);
            const int r1 = std::min(left.row + left.rowSpan, right.row + right.rowSpan);
            if (r1 > r0) {
                out.append(QVariantMap{
                    {QStringLiteral("orientation"), QStringLiteral("vertical")},
                    {QStringLiteral("firstId"), left.instanceId},
                    {QStringLiteral("secondId"), right.instanceId},
                    {QStringLiteral("seamCol"), right.col},
                    {QStringLiteral("seamRow"), r0},
                    {QStringLiteral("spanBlocks"), r1 - r0},
                    {QStringLiteral("canStepNeg"), left.colSpan > 1},
                    {QStringLiteral("canStepPos"), right.colSpan > 1}
                });
            }
        } else if (a.row + a.rowSpan == b.row || b.row + b.rowSpan == a.row) {
            // Horizontale gemeinsame Naht (Oben / Unten)
            const auto& top = (a.row < b.row) ? a : b;
            const auto& bot = (a.row < b.row) ? b : a;
            const int c0 = std::max(top.col, bot.col);
            const int c1 = std::min(top.col + top.colSpan, bot.col + bot.colSpan);
            if (c1 > c0) {
                out.append(QVariantMap{
                    {QStringLiteral("orientation"), QStringLiteral("horizontal")},
                    {QStringLiteral("firstId"), top.instanceId},
                    {QStringLiteral("secondId"), bot.instanceId},
                    {QStringLiteral("seamCol"), c0},
                    {QStringLiteral("seamRow"), bot.row},
                    {QStringLiteral("spanBlocks"), c1 - c0},
                    {QStringLiteral("canStepNeg"), top.rowSpan > 1},
                    {QStringLiteral("canStepPos"), bot.rowSpan > 1}
                });
            }
        }
    }
    return out;
}

void OsDesktopGridEngine::stepDockedSeam(const QString& firstId,
                                         const QString& secondId,
                                         const QString& orientation,
                                         int deltaBlocks) {
    if (deltaBlocks == 0) return;
    const int i1 = findCapsuleIndex(firstId);
    const int i2 = findCapsuleIndex(secondId);
    if (i1 < 0 || i2 < 0) return;
    auto& a = m_capsules[static_cast<size_t>(i1)];
    auto& b = m_capsules[static_cast<size_t>(i2)];

    if (orientation == QLatin1String("vertical")) {
        const int step = (deltaBlocks > 0) ? 1 : -1;
        if (step > 0 && b.colSpan > 1) {
            a.colSpan += 1;
            b.col += 1;
            b.colSpan -= 1;
        } else if (step < 0 && a.colSpan > 1) {
            a.colSpan -= 1;
            b.col -= 1;
            b.colSpan += 1;
        }
    } else {
        const int step = (deltaBlocks > 0) ? 1 : -1;
        if (step > 0 && b.rowSpan > 1) {
            a.rowSpan += 1;
            b.row += 1;
            b.rowSpan -= 1;
        } else if (step < 0 && a.rowSpan > 1) {
            a.rowSpan -= 1;
            b.row -= 1;
            b.rowSpan += 1;
        }
    }
    emit capsulesChanged();
    saveCapsulesToVault();
}

} // namespace mx

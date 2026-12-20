#include "desktop/OsDesktopGridEngine.hpp"

#include <QList>
#include <QPair>
#include <algorithm>
#include <cmath>

namespace mx {

void OsDesktopGridEngine::applyPuzzleSlide(std::vector<DesktopCapsule>& list,
                                           int priorityIndex,
                                           int oldCol,
                                           int oldRow,
                                           bool emitToasts) {
    const int cols = std::max(1, m_gridCols);
    const int rows = std::max(1, m_gridRows);

    for (auto& c : list) {
        if (c.folded || c.realm != QLatin1String("grid")) continue;
        c.colSpan = std::clamp(c.colSpan, 1, cols);
        c.rowSpan = std::clamp(c.rowSpan, 1, rows);
        c.col = std::clamp(c.col, 0, cols - c.colSpan);
        c.row = std::clamp(c.row, 0, rows - c.rowSpan);
    }

    int stepX = 0;
    int stepY = 0;
    if (priorityIndex >= 0 && priorityIndex < static_cast<int>(list.size())) {
        const auto& pri = list[static_cast<size_t>(priorityIndex)];
        if (!pri.folded && pri.realm == QLatin1String("grid")) {
            stepX = (pri.col > oldCol) ? 1 : ((pri.col < oldCol) ? -1 : 0);
            stepY = (pri.row > oldRow) ? 1 : ((pri.row < oldRow) ? -1 : 0);
        }
    }

    auto inBounds = [&](int c, int r, int cs, int rs) {
        return c >= 0 && r >= 0 && c + cs <= cols && r + rs <= rows;
    };
    auto isSpotFreeExcept = [&](int ignoreIdx, int tc, int tr, int tcs, int trs) {
        if (!inBounds(tc, tr, tcs, trs)) return false;
        for (size_t j = 0; j < list.size(); ++j) {
            if (static_cast<int>(j) == ignoreIdx) continue;
            const auto& o = list[j];
            if (o.folded || o.realm != QLatin1String("grid")) continue;
            if (rectsOverlap(tc, tr, tcs, trs, o.col, o.row, o.colSpan, o.rowSpan)) return false;
        }
        return true;
    };

    // Phase 1: 15er-Schiebepuzzle Domino-Weiterschieben & Platztausch (Swap)
    for (int pass = 0; pass < 8; ++pass) {
        bool anyMoved = false;
        for (size_t i = 0; i < list.size(); ++i) {
            if (static_cast<int>(i) == priorityIndex) continue;
            auto& other = list[i];
            if (other.folded || other.realm != QLatin1String("grid")) continue;

            const DesktopCapsule* blocker = nullptr;
            if (priorityIndex >= 0 && priorityIndex < static_cast<int>(list.size())) {
                const auto& pri = list[static_cast<size_t>(priorityIndex)];
                if (!pri.folded && pri.realm == QLatin1String("grid") && overlaps(other, pri)) {
                    blocker = &pri;
                }
            }
            if (!blocker) {
                for (size_t k = 0; k < list.size(); ++k) {
                    if (k == i || static_cast<int>(k) == priorityIndex) continue;
                    if (k < i && !list[k].folded && list[k].realm == QLatin1String("grid") && overlaps(other, list[k])) {
                        blocker = &list[k];
                        break;
                    }
                }
            }
            if (!blocker) continue;
            anyMoved = true;

            QList<QPair<int, int>> candidates;
            if (stepX > 0) { candidates.append({blocker->col + blocker->colSpan, other.row}); candidates.append({blocker->col - other.colSpan, other.row}); }
            if (stepX < 0) { candidates.append({blocker->col - other.colSpan, other.row}); candidates.append({blocker->col + blocker->colSpan, other.row}); }
            if (stepY > 0) { candidates.append({other.col, blocker->row + blocker->rowSpan}); candidates.append({other.col, blocker->row - other.rowSpan}); }
            if (stepY < 0) { candidates.append({other.col, blocker->row - other.rowSpan}); candidates.append({other.col, blocker->row + blocker->rowSpan}); }
            if (priorityIndex >= 0) candidates.append({oldCol, oldRow});
            candidates.append({blocker->col + blocker->colSpan, other.row});
            candidates.append({blocker->col - other.colSpan, other.row});
            candidates.append({other.col, blocker->row + blocker->rowSpan});
            candidates.append({other.col, blocker->row - other.rowSpan});

            for (const auto& pt : candidates) {
                if (isSpotFreeExcept(static_cast<int>(i), pt.first, pt.second, other.colSpan, other.rowSpan)) {
                    other.col = pt.first;
                    other.row = pt.second;
                    break;
                }
            }
        }
        if (!anyMoved) break;
    }

    // Phase 2: Harte 0-%-Überlappungs-Belegungsmatrix (garantiert 100 % überschneidungsfreies Brett!)
    std::vector<int> occ(static_cast<size_t>(cols * rows), -1);
    auto canClaim = [&](int tc, int tr, int tcs, int trs) {
        if (!inBounds(tc, tr, tcs, trs)) return false;
        for (int r = tr; r < tr + trs; ++r) {
            for (int c = tc; c < tc + tcs; ++c) {
                if (occ[static_cast<size_t>(r * cols + c)] != -1) return false;
            }
        }
        return true;
    };
    auto claimRect = [&](int idx, int tc, int tr, int tcs, int trs) {
        for (int r = tr; r < tr + trs; ++r) {
            for (int c = tc; c < tc + tcs; ++c) {
                occ[static_cast<size_t>(r * cols + c)] = idx;
            }
        }
    };

    std::vector<int> order;
    if (priorityIndex >= 0 && priorityIndex < static_cast<int>(list.size())) {
        order.push_back(priorityIndex);
    }
    for (int i = static_cast<int>(list.size()) - 1; i >= 0; --i) {
        if (i != priorityIndex) order.push_back(i);
    }

    for (int idx : order) {
        auto& cap = list[static_cast<size_t>(idx)];
        if (cap.folded || cap.realm != QLatin1String("grid")) continue;

        if (canClaim(cap.col, cap.row, cap.colSpan, cap.rowSpan)) {
            claimRect(idx, cap.col, cap.row, cap.colSpan, cap.rowSpan);
            continue;
        }

        // Nächstgelegenes freies Feld suchen (erst Originalgröße, dann elastisch angepasst bis 1x1)
        bool placed = false;
        for (int allowShrink = 0; allowShrink < 2 && !placed; ++allowShrink) {
            int bestScore = 999999;
            int bestC = -1, bestR = -1, bestCs = cap.colSpan, bestRs = cap.rowSpan;
            const int minCs = (allowShrink == 0) ? cap.colSpan : 1;
            const int minRs = (allowShrink == 0) ? cap.rowSpan : 1;

            for (int cs = cap.colSpan; cs >= minCs; --cs) {
                for (int rs = cap.rowSpan; rs >= minRs; --rs) {
                    for (int r = 0; r <= rows - rs; ++r) {
                        for (int c = 0; c <= cols - cs; ++c) {
                            if (!canClaim(c, r, cs, rs)) continue;
                            const int shrinkCost = ((cap.colSpan - cs) + (cap.rowSpan - rs)) * 5;
                            const int dist = std::abs(c - cap.col) + std::abs(r - cap.row) + shrinkCost;
                            if (dist < bestScore) {
                                bestScore = dist;
                                bestC = c; bestR = r; bestCs = cs; bestRs = rs;
                            }
                        }
                    }
                }
            }
            if (bestC >= 0) {
                cap.col = bestC; cap.row = bestR;
                cap.colSpan = bestCs; cap.rowSpan = bestRs;
                claimRect(idx, bestC, bestR, bestCs, bestRs);
                placed = true;
            }
        }

        if (!placed) {
            rememberPreFoldGeometry(cap);
            cap.folded = true;
            if (emitToasts) {
                emit toastRequested(QStringLiteral("✨ Schreibtisch komplett belegt — „%1“ am Rand geparkt").arg(cap.title));
            }
        }
    }
}

void OsDesktopGridEngine::enforceZeroOverlap(int priorityIndex, bool emitToasts) {
    int oldC = 0, oldR = 0;
    if (priorityIndex >= 0 && priorityIndex < static_cast<int>(m_capsules.size())) {
        oldC = m_capsules[static_cast<size_t>(priorityIndex)].col;
        oldR = m_capsules[static_cast<size_t>(priorityIndex)].row;
    }
    applyPuzzleSlide(m_capsules, priorityIndex, oldC, oldR, emitToasts);
}

QVariantList OsDesktopGridEngine::simulateDisplacedPreviews(int priorityIndex, int newCol, int newRow, int newCs, int newRs) const {
    if (priorityIndex < 0 || priorityIndex >= static_cast<int>(m_capsules.size())) return {};
    std::vector<DesktopCapsule> sim = m_capsules;
    auto& pri = sim[static_cast<size_t>(priorityIndex)];
    const int oldC = (pri.realm == QLatin1String("grid")) ? pri.col : newCol;
    const int oldR = (pri.realm == QLatin1String("grid")) ? pri.row : newRow;
    pri.realm = QStringLiteral("grid");
    pri.folded = false;
    pri.col = newCol; pri.row = newRow; pri.colSpan = newCs; pri.rowSpan = newRs;

    const_cast<OsDesktopGridEngine*>(this)->applyPuzzleSlide(sim, priorityIndex, oldC, oldR, false);

    QVariantList out;
    for (size_t i = 0; i < sim.size(); ++i) {
        if (static_cast<int>(i) == priorityIndex) continue;
        const auto& before = m_capsules[i];
        const auto& after = sim[i];
        if (before.folded || before.realm != QLatin1String("grid")) continue;
        if (before.col != after.col || before.row != after.row || before.colSpan != after.colSpan
            || before.rowSpan != after.rowSpan || before.folded != after.folded) {
            out.push_back(QVariantMap{
                {QStringLiteral("instanceId"), after.instanceId},
                {QStringLiteral("title"), after.title},
                {QStringLiteral("icon"), after.icon},
                {QStringLiteral("fromCol"), before.col},
                {QStringLiteral("fromRow"), before.row},
                {QStringLiteral("col"), after.col},
                {QStringLiteral("row"), after.row},
                {QStringLiteral("colSpan"), after.colSpan},
                {QStringLiteral("rowSpan"), after.rowSpan},
                {QStringLiteral("shrunk"), (after.colSpan < before.colSpan || after.rowSpan < before.rowSpan)},
                {QStringLiteral("willFold"), after.folded}
            });
        }
    }
    return out;
}

} // namespace mx

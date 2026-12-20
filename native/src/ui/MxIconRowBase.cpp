#include "ui/MxIconRowBase.hpp"
#include "os/MxPersonalOsAdapter.hpp"
#include "window/MxWindowConfig.hpp"

#include <QVariantMap>
#include <algorithm>
#include <cmath>

namespace mx {

MxWindowConfig* MxIconRowBase::s_cfg = nullptr;
MxPersonalOsAdapter* MxIconRowBase::s_personal = nullptr;

void MxIconRowBase::attachServices(MxWindowConfig* cfg, MxPersonalOsAdapter* personal) {
    s_cfg = cfg;
    s_personal = personal;
}

MxIconRowBase::MxIconRowBase(QQuickItem* parent) : QQuickItem(parent) {
    m_dwellTimer.setInterval(30);
    connect(&m_dwellTimer, &QTimer::timeout, this, &MxIconRowBase::onDwellTick);

    if (s_cfg) {
        connect(s_cfg, &MxWindowConfig::configChanged, this, [this]() {
            emit metricsChanged();
            emit rowLayoutChanged();
        });
    }
    if (s_personal) {
        connect(s_personal, &MxPersonalOsAdapter::profileChanged, this, [this]() {
            emit metricsChanged();
            emit rowLayoutChanged();
        });
    }
}

void MxIconRowBase::setItems(const QVariantList& list) {
    m_items = list;
    emit rowLayoutChanged();
}

void MxIconRowBase::setAvailableWidth(qreal w) {
    if (std::abs(m_availableWidth - w) >= 2.0) {
        m_availableWidth = w;
        emit rowLayoutChanged();
    }
}

void MxIconRowBase::setMaxVisibleOverride(int v) {
    if (m_maxVisibleOverride != v) {
        m_maxVisibleOverride = v;
        emit rowLayoutChanged();
    }
}

int MxIconRowBase::effectiveBtnWidth() const {
    const int base = s_cfg ? s_cfg->beadBtnWidth() : 22;
    const double scale = s_personal ? s_personal->iconScale() : 1.0;
    return std::max(20, static_cast<int>(std::lround(base * scale)));
}

int MxIconRowBase::effectiveBtnHeight() const {
    const int base = s_cfg ? s_cfg->beadBtnHeight() : 19;
    const double scale = s_personal ? s_personal->iconScale() : 1.0;
    return std::max(18, static_cast<int>(std::lround(base * scale)));
}

int MxIconRowBase::effectiveSpacing() const {
    return s_personal ? s_personal->iconSpacingPx() : 2;
}

void MxIconRowBase::geometryChange(const QRectF& newGeometry, const QRectF& oldGeometry) {
    QQuickItem::geometryChange(newGeometry, oldGeometry);
    if (std::abs(newGeometry.width() - oldGeometry.width()) >= 3.0) {
        emit rowLayoutChanged();
    }
}

QVariantList MxIconRowBase::filteredItems() const {
    QVariantList out;
    const bool protectClose = s_personal && s_personal->protectAccidentalClose();
    for (const QVariant& v : m_items) {
        QVariantMap m = v.toMap();
        if (!m.value(QStringLiteral("visible"), true).toBool()) continue;
        // Bei Spastik-/Fehlklick-Schutz wandert Schließen ans Ende mit niedrigster Inline-Priorität (ins sichere Menü)
        if (protectClose && m.value(QStringLiteral("act")).toString() == QLatin1String("close")) {
            m.insert(QStringLiteral("priority"), -10);
            m.insert(QStringLiteral("forceOverflow"), true);
        }
        out.append(m);
    }
    return out;
}

int MxIconRowBase::maxInlineCount() const {
    if (m_maxVisibleOverride > 0) return m_maxVisibleOverride;
    const qreal w = (m_availableWidth > 4.0) ? m_availableWidth : width();
    if (w <= 4.0) return 12;
    const int step = std::max(18, effectiveBtnWidth() + effectiveSpacing());
    return std::clamp(static_cast<int>(std::floor((w + effectiveSpacing()) / step)), 1, 16);
}

QVariantList MxIconRowBase::inlineItems() const {
    const QVariantList all = filteredItems();
    QVariantList directCandidates;
    bool hasForcedOverflow = false;
    for (const QVariant& v : all) {
        if (v.toMap().value(QStringLiteral("forceOverflow"), false).toBool()) {
            hasForcedOverflow = true;
        } else {
            directCandidates.append(v);
        }
    }

    const int cap = maxInlineCount();
    if (!hasForcedOverflow && directCandidates.size() <= cap) return directCandidates;

    const int keepCount = std::max(1, cap - 1);
    if (directCandidates.size() <= keepCount) return directCandidates;

    struct Ranked { int idx; int prio; };
    std::vector<Ranked> ranked;
    ranked.reserve(static_cast<size_t>(directCandidates.size()));
    for (int i = 0; i < directCandidates.size(); ++i) {
        ranked.push_back({i, directCandidates[i].toMap().value(QStringLiteral("priority"), 50).toInt()});
    }
    std::stable_sort(ranked.begin(), ranked.end(), [](const Ranked& a, const Ranked& b) {
        return a.prio > b.prio;
    });

    std::vector<bool> keep(static_cast<size_t>(directCandidates.size()), false);
    for (int k = 0; k < keepCount && k < static_cast<int>(ranked.size()); ++k) {
        keep[static_cast<size_t>(ranked[static_cast<size_t>(k)].idx)] = true;
    }

    QVariantList out;
    for (int i = 0; i < directCandidates.size(); ++i) {
        if (keep[static_cast<size_t>(i)]) out.append(directCandidates[i]);
    }
    return out;
}

QVariantList MxIconRowBase::overflowItems() const {
    const QVariantList all = filteredItems();
    const QVariantList vis = inlineItems();
    if (vis.size() >= all.size()) return {};

    QStringList visActs;
    for (const QVariant& v : vis) visActs.append(v.toMap().value(QStringLiteral("act")).toString());

    QVariantList out;
    for (const QVariant& v : all) {
        const QString act = v.toMap().value(QStringLiteral("act")).toString();
        if (!visActs.contains(act)) out.append(v);
    }
    return out;
}

void MxIconRowBase::triggerAction(const QString& actionId) {
    if (actionId.isEmpty()) return;
    const int debounceMs = s_personal ? s_personal->tremorDebounceMs() : 0;
    if (debounceMs > 0 && m_tremorTimer.isValid() && m_tremorTimer.elapsed() < debounceMs) {
        return;
    }
    m_tremorTimer.restart();
    endHoverAction(m_dwellActionId);
    emit actionTriggered(actionId);
}

void MxIconRowBase::beginHoverAction(const QString& actionId, bool enabled) {
    const int dwellMs = s_personal ? s_personal->dwellClickMs() : 0;
    if (dwellMs <= 0 || !enabled || actionId.isEmpty()) {
        endHoverAction(m_dwellActionId);
        return;
    }
    m_dwellActionId = actionId;
    m_dwellProgress = 0.0;
    m_dwellElapsed.restart();
    if (!m_dwellTimer.isActive()) m_dwellTimer.start();
    emit dwellStateChanged();
}

void MxIconRowBase::endHoverAction(const QString& actionId) {
    if (m_dwellActionId.isEmpty()) return;
    if (!actionId.isEmpty() && m_dwellActionId != actionId) return;
    m_dwellTimer.stop();
    m_dwellActionId.clear();
    m_dwellProgress = 0.0;
    emit dwellStateChanged();
}

void MxIconRowBase::onDwellTick() {
    const int dwellMs = s_personal ? s_personal->dwellClickMs() : 0;
    if (dwellMs <= 0 || m_dwellActionId.isEmpty()) {
        endHoverAction(m_dwellActionId);
        return;
    }
    m_dwellProgress = std::clamp(static_cast<qreal>(m_dwellElapsed.elapsed()) / static_cast<qreal>(dwellMs), 0.0, 1.0);
    emit dwellStateChanged();
    if (m_dwellProgress >= 1.0) {
        const QString act = m_dwellActionId;
        endHoverAction(act);
        triggerAction(act);
    }
}

void MxIconRowBase::setFocusedIndex(int idx) {
    if (m_focusedIndex != idx) {
        m_focusedIndex = idx;
        emit focusStateChanged();
    }
}

void MxIconRowBase::stepFocusNext() {
    const QVariantList vis = inlineItems();
    if (vis.isEmpty()) { setFocusedIndex(-1); return; }
    setFocusedIndex((m_focusedIndex + 1) % vis.size());
}

void MxIconRowBase::stepFocusPrevious() {
    const QVariantList vis = inlineItems();
    if (vis.isEmpty()) { setFocusedIndex(-1); return; }
    setFocusedIndex((m_focusedIndex - 1 + vis.size()) % vis.size());
}

void MxIconRowBase::triggerFocused() {
    const QVariantList vis = inlineItems();
    if (m_focusedIndex < 0 || m_focusedIndex >= vis.size()) return;
    const QVariantMap item = vis[m_focusedIndex].toMap();
    if (item.value(QStringLiteral("enabled"), true).toBool()) {
        triggerAction(item.value(QStringLiteral("act")).toString());
    }
}

} // namespace mx

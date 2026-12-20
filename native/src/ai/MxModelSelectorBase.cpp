#include "ai/MxModelSelectorBase.hpp"
#include "ai/MxNativeModelCatalog.hpp"

#include <QCoreApplication>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonDocument>
#include <QJsonObject>
#include <algorithm>

namespace mx {

MxNativeModelCatalog* MxModelSelectorBase::s_catalog = nullptr;

void MxModelSelectorBase::attachCatalog(MxNativeModelCatalog* catalog) {
    s_catalog = catalog;
}

MxModelSelectorBase::MxModelSelectorBase(QQuickItem* parent) : QQuickItem(parent) {
    loadConfigFile();
    connect(&m_watcher, &QFileSystemWatcher::fileChanged, this, [this](const QString& p) {
        if (QFileInfo::exists(p) && !m_watcher.files().contains(p)) m_watcher.addPath(p);
        loadConfigFile();
    });
    if (s_catalog) {
        connect(s_catalog, &MxNativeModelCatalog::catalogChanged, this, [this]() {
            reloadRows();
            emit stateChanged();
        });
        connect(s_catalog, &MxNativeModelCatalog::slotsChanged, this, [this]() {
            reloadRows();
            emit stateChanged();
        });
    }
}

void MxModelSelectorBase::loadConfigFile() {
    const QStringList paths = {
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/model-selector.json"),
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/model-selector.default.json"),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/system/model-selector.default.json"),
        QCoreApplication::applicationDirPath() + QStringLiteral("/../share/system/model-selector.default.json"),
        QStringLiteral("/usr/share/matrixel/system/model-selector.default.json")
    };
    for (const QString& p : paths) {
        if (QFileInfo::exists(p) && !m_watcher.files().contains(p)) m_watcher.addPath(p);
    }
    for (const QString& p : paths) {
        QFile f(p);
        if (f.exists() && f.open(QIODevice::ReadOnly)) {
            const QJsonObject obj = QJsonDocument::fromJson(f.readAll()).object();
            if (!obj.isEmpty()) {
                m_uiMetrics = obj.value(QStringLiteral("uiMetrics")).toObject().toVariantMap();
                m_presets = obj.value(QStringLiteral("selectorPresets")).toObject().toVariantMap();
                emit metricsChanged();
                if (!m_selectorPreset.isEmpty()) setSelectorPreset(m_selectorPreset);
                return;
            }
        }
    }
}

void MxModelSelectorBase::setSlotId(const QString& v) {
    if (m_slotId != v) { m_slotId = v; reloadRows(); emit stateChanged(); }
}

void MxModelSelectorBase::setCapability(const QString& v) {
    if (m_capability != v) {
        m_capability = v;
        m_tabFilter = (v == QLatin1String("image")) ? QStringLiteral("image") : QStringLiteral("all");
        reloadRows();
        emit stateChanged();
    }
}

void MxModelSelectorBase::setSelectorPreset(const QString& presetName) {
    m_selectorPreset = presetName;
    const QVariantMap pm = m_presets.value(presetName).toMap();
    if (!pm.isEmpty()) {
        m_compact = pm.value(QStringLiteral("compact"), m_compact).toBool();
        m_subtitleVisible = pm.value(QStringLiteral("subtitleVisible"), m_subtitleVisible).toBool();
        m_badgesVisible = pm.value(QStringLiteral("badgesVisible"), m_badgesVisible).toBool();
        m_pendulumEnabled = pm.value(QStringLiteral("pendulumEnabled"), m_pendulumEnabled).toBool();
        m_quickNoAiVisible = pm.value(QStringLiteral("quickNoAiVisible"), m_quickNoAiVisible).toBool();
        m_quickNoAiEnabled = pm.value(QStringLiteral("quickNoAiEnabled"), m_quickNoAiEnabled).toBool();
        m_quickFavoriteVisible = pm.value(QStringLiteral("quickFavoriteVisible"), m_quickFavoriteVisible).toBool();
        m_quickFavoriteEnabled = pm.value(QStringLiteral("quickFavoriteEnabled"), m_quickFavoriteEnabled).toBool();
        m_searchVisible = pm.value(QStringLiteral("searchVisible"), m_searchVisible).toBool();
        m_searchEnabled = pm.value(QStringLiteral("searchEnabled"), m_searchEnabled).toBool();
        m_paramsVisible = pm.value(QStringLiteral("paramsVisible"), m_paramsVisible).toBool();
        m_paramsEnabled = pm.value(QStringLiteral("paramsEnabled"), m_paramsEnabled).toBool();
        m_tabsVisible = pm.value(QStringLiteral("tabsVisible"), m_tabsVisible).toBool();
        m_tabsEnabled = pm.value(QStringLiteral("tabsEnabled"), m_tabsEnabled).toBool();
        m_inheritVisible = pm.value(QStringLiteral("inheritVisible"), m_inheritVisible).toBool();
        m_inheritEnabled = pm.value(QStringLiteral("inheritEnabled"), m_inheritEnabled).toBool();
        m_noAiVisible = pm.value(QStringLiteral("noAiVisible"), m_noAiVisible).toBool();
        m_noAiEnabled = pm.value(QStringLiteral("noAiEnabled"), m_noAiEnabled).toBool();
        m_pinVisible = pm.value(QStringLiteral("pinVisible"), m_pinVisible).toBool();
        m_pinEnabled = pm.value(QStringLiteral("pinEnabled"), m_pinEnabled).toBool();
        m_favoriteVisible = pm.value(QStringLiteral("favoriteVisible"), m_favoriteVisible).toBool();
        m_favoriteEnabled = pm.value(QStringLiteral("favoriteEnabled"), m_favoriteEnabled).toBool();
        m_preselectionVisible = pm.value(QStringLiteral("preselectionVisible"), m_preselectionVisible).toBool();
        m_preselectionEnabled = pm.value(QStringLiteral("preselectionEnabled"), m_preselectionEnabled).toBool();
        m_providersBtnVisible = pm.value(QStringLiteral("providersBtnVisible"), m_providersBtnVisible).toBool();
        m_providersBtnEnabled = pm.value(QStringLiteral("providersBtnEnabled"), m_providersBtnEnabled).toBool();
    }
    emit capabilitiesChanged();
    emit stateChanged();
}

void MxModelSelectorBase::setLocalOnly(bool v) {
    if (m_localOnly != v) {
        m_localOnly = v;
        if (m_localOnly) m_tabFilter = QStringLiteral("local");
        reloadRows();
        emit capabilitiesChanged();
        emit stateChanged();
    }
}

void MxModelSelectorBase::setCompact(bool v) { if (m_compact != v) { m_compact = v; emit capabilitiesChanged(); } }
void MxModelSelectorBase::setExplicitModelId(const QString& v) { if (m_explicitModelId != v) { m_explicitModelId = v; emit stateChanged(); } }
void MxModelSelectorBase::setUseExplicitBinding(bool v) { if (m_useExplicitBinding != v) { m_useExplicitBinding = v; emit capabilitiesChanged(); emit stateChanged(); } }

void MxModelSelectorBase::setSelectorEnabled(bool v) { if (m_selectorEnabled != v) { m_selectorEnabled = v; emit capabilitiesChanged(); emit stateChanged(); } }
void MxModelSelectorBase::setSubtitleVisible(bool v) { if (m_subtitleVisible != v) { m_subtitleVisible = v; emit capabilitiesChanged(); } }
void MxModelSelectorBase::setBadgesVisible(bool v) { if (m_badgesVisible != v) { m_badgesVisible = v; emit capabilitiesChanged(); } }
void MxModelSelectorBase::setPendulumEnabled(bool v) { if (m_pendulumEnabled != v) { m_pendulumEnabled = v; emit capabilitiesChanged(); } }
void MxModelSelectorBase::setQuickNoAiVisible(bool v) { if (m_quickNoAiVisible != v) { m_quickNoAiVisible = v; emit capabilitiesChanged(); } }
void MxModelSelectorBase::setQuickNoAiEnabled(bool v) { if (m_quickNoAiEnabled != v) { m_quickNoAiEnabled = v; emit capabilitiesChanged(); } }
void MxModelSelectorBase::setQuickFavoriteVisible(bool v) { if (m_quickFavoriteVisible != v) { m_quickFavoriteVisible = v; emit capabilitiesChanged(); } }
void MxModelSelectorBase::setQuickFavoriteEnabled(bool v) { if (m_quickFavoriteEnabled != v) { m_quickFavoriteEnabled = v; emit capabilitiesChanged(); emit stateChanged(); } }
void MxModelSelectorBase::setSearchVisible(bool v) { if (m_searchVisible != v) { m_searchVisible = v; emit capabilitiesChanged(); } }
void MxModelSelectorBase::setSearchEnabled(bool v) { if (m_searchEnabled != v) { m_searchEnabled = v; emit capabilitiesChanged(); } }
void MxModelSelectorBase::setParamsVisible(bool v) { if (m_paramsVisible != v) { m_paramsVisible = v; emit capabilitiesChanged(); } }
void MxModelSelectorBase::setParamsEnabled(bool v) { if (m_paramsEnabled != v) { m_paramsEnabled = v; emit capabilitiesChanged(); emit stateChanged(); } }
void MxModelSelectorBase::setTabsVisible(bool v) { if (m_tabsVisible != v) { m_tabsVisible = v; emit capabilitiesChanged(); } }
void MxModelSelectorBase::setTabsEnabled(bool v) { if (m_tabsEnabled != v) { m_tabsEnabled = v; emit capabilitiesChanged(); emit stateChanged(); } }
void MxModelSelectorBase::setInheritVisible(bool v) { if (m_inheritVisible != v) { m_inheritVisible = v; emit capabilitiesChanged(); } }
void MxModelSelectorBase::setInheritEnabled(bool v) { if (m_inheritEnabled != v) { m_inheritEnabled = v; emit capabilitiesChanged(); } }
void MxModelSelectorBase::setNoAiVisible(bool v) { if (m_noAiVisible != v) { m_noAiVisible = v; emit capabilitiesChanged(); } }
void MxModelSelectorBase::setNoAiEnabled(bool v) { if (m_noAiEnabled != v) { m_noAiEnabled = v; emit capabilitiesChanged(); } }
void MxModelSelectorBase::setPinVisible(bool v) { if (m_pinVisible != v) { m_pinVisible = v; emit capabilitiesChanged(); } }
void MxModelSelectorBase::setPinEnabled(bool v) { if (m_pinEnabled != v) { m_pinEnabled = v; emit capabilitiesChanged(); } }
void MxModelSelectorBase::setFavoriteVisible(bool v) { if (m_favoriteVisible != v) { m_favoriteVisible = v; emit capabilitiesChanged(); } }
void MxModelSelectorBase::setFavoriteEnabled(bool v) { if (m_favoriteEnabled != v) { m_favoriteEnabled = v; emit capabilitiesChanged(); emit stateChanged(); } }
void MxModelSelectorBase::setPreselectionVisible(bool v) { if (m_preselectionVisible != v) { m_preselectionVisible = v; emit capabilitiesChanged(); } }
void MxModelSelectorBase::setPreselectionEnabled(bool v) { if (m_preselectionEnabled != v) { m_preselectionEnabled = v; emit capabilitiesChanged(); } }
void MxModelSelectorBase::setProvidersBtnVisible(bool v) { if (m_providersBtnVisible != v) { m_providersBtnVisible = v; emit capabilitiesChanged(); } }
void MxModelSelectorBase::setProvidersBtnEnabled(bool v) { if (m_providersBtnEnabled != v) { m_providersBtnEnabled = v; emit capabilitiesChanged(); } }

QVariantMap MxModelSelectorBase::summary() const {
    if (!s_catalog) return {};
    return s_catalog->slotSummary(
        m_slotId,
        m_capability,
        m_useExplicitBinding ? m_explicitModelId : QString(),
        m_inheritVisible
    );
}

QString MxModelSelectorBase::primaryIconKind() const {
    const QVariantMap s = summary();
    if (s.value(QStringLiteral("noAi")).toBool()) return QStringLiteral("ban");
    if (s.value(QStringLiteral("inheriting")).toBool()) return QStringLiteral("inherit");
    if (s.value(QStringLiteral("isWarmVram")).toBool()) return QStringLiteral("homeWarm");
    if (s.value(QStringLiteral("isLocal")).toBool()) return QStringLiteral("home");
    if (m_capability == QLatin1String("image")) return QStringLiteral("diamond");
    return QStringLiteral("cloud");
}

int MxModelSelectorBase::thinkingLevelDots() const {
    const QString d = summary().value(QStringLiteral("thinkingDepth")).toString();
    if (d == QLatin1String("high")) return 3;
    if (d == QLatin1String("low")) return 1;
    return 2;
}

bool MxModelSelectorBase::effectiveQuickFavoriteEnabled() const {
    const QVariantMap s = summary();
    return m_selectorEnabled && m_quickFavoriteEnabled && m_favoriteEnabled
        && !s.value(QStringLiteral("noAi")).toBool()
        && !s.value(QStringLiteral("inheriting")).toBool()
        && !s.value(QStringLiteral("modelId")).toString().isEmpty();
}

bool MxModelSelectorBase::effectiveParamsEnabled() const {
    return m_paramsEnabled && !summary().value(QStringLiteral("noAi")).toBool();
}

QVariantList MxModelSelectorBase::tabStates() const {
    QVariantList out;
    if (!s_catalog) return out;
    const bool online = s_catalog->onlineReachable();
    for (const QVariant& tv : s_catalog->selectorTabs()) {
        QVariantMap m = tv.toMap();
        const QString tid = m.value(QStringLiteral("id")).toString();
        bool en = m_tabsEnabled;
        QString disabledTipKey;
        if (m_localOnly && tid != QLatin1String("local")) {
            en = false;
            disabledTipKey = QStringLiteral("modelSelector.tabDisabledLocalOnly");
        } else if (!online && tid == QLatin1String("cloud")) {
            en = false;
            disabledTipKey = QStringLiteral("modelSelector.tabDisabledOffline");
        }
        m.insert(QStringLiteral("enabled"), en);
        m.insert(QStringLiteral("disabledTipKey"), disabledTipKey);
        out.append(m);
    }
    return out;
}

void MxModelSelectorBase::setTabFilter(const QString& v) {
    if (m_tabFilter != v) { m_tabFilter = v; m_highlightedIdx = 0; reloadRows(); }
}

void MxModelSelectorBase::setSearchQuery(const QString& v) {
    if (m_searchQuery != v) { m_searchQuery = v; m_highlightedIdx = 0; reloadRows(); }
}

void MxModelSelectorBase::setEditPreselection(bool v) {
    if (m_editPreselection != v) { m_editPreselection = v; reloadRows(); }
}

void MxModelSelectorBase::setParamsExpanded(bool v) {
    if (!effectiveParamsEnabled()) v = false;
    if (m_paramsExpanded != v) { m_paramsExpanded = v; emit stateChanged(); }
}

void MxModelSelectorBase::setHighlightedIdx(int idx) {
    const int clamped = m_modelRows.isEmpty() ? 0 : std::clamp(idx, 0, static_cast<int>(m_modelRows.size()) - 1);
    if (m_highlightedIdx != clamped) { m_highlightedIdx = clamped; emit rowsChanged(); }
}

void MxModelSelectorBase::preparePopupOpen() {
    m_searchQuery.clear();
    m_highlightedIdx = 0;
    if (!effectiveParamsEnabled()) m_paramsExpanded = false;
    reloadRows();
    emit stateChanged();
}

void MxModelSelectorBase::reloadRows() {
    if (!s_catalog) return;
    m_modelRows = s_catalog->querySlotModels(
        m_slotId, m_tabFilter, m_searchQuery, m_editPreselection, m_localOnly, m_capability
    );
    if (m_highlightedIdx >= m_modelRows.size()) {
        m_highlightedIdx = std::max(0, static_cast<int>(m_modelRows.size()) - 1);
    }
    emit rowsChanged();
}

void MxModelSelectorBase::moveHighlight(int delta) {
    if (m_modelRows.isEmpty()) return;
    setHighlightedIdx(m_highlightedIdx + delta);
}

bool MxModelSelectorBase::commitHighlighted() {
    if (m_highlightedIdx < 0 || m_highlightedIdx >= m_modelRows.size()) return false;
    return activateRow(m_highlightedIdx);
}

bool MxModelSelectorBase::activateRow(int rowIndex) {
    if (!s_catalog || rowIndex < 0 || rowIndex >= m_modelRows.size()) return false;
    const QVariantMap row = m_modelRows[rowIndex].toMap();
    const QString mid = row.value(QStringLiteral("id")).toString();
    const bool isLocal = row.value(QStringLiteral("isLocal")).toBool();
    if (m_editPreselection && !isLocal) {
        if (m_preselectionEnabled) {
            s_catalog->toggleModelPreselection(mid);
            reloadRows();
        }
        return false;
    }
    applyChoiceInternal(mid, true);
    return !m_editPreselection;
}

void MxModelSelectorBase::applyChoiceInternal(const QString& chosenId, bool unlockInPreselection) {
    if (!s_catalog) return;
    if (m_useExplicitBinding) emit modelChosen(chosenId);
    else emit modelChosen(s_catalog->selectSlotModel(m_slotId, chosenId, unlockInPreselection));
    emit stateChanged();
    if (!m_editPreselection) emit closePopupRequested();
    else reloadRows();
}

void MxModelSelectorBase::toggleRowPin(const QString& modelId) {
    if (!s_catalog || !m_pinEnabled || modelId.isEmpty()) return;
    s_catalog->togglePinSlotStandard(m_slotId, modelId);
    reloadRows();
    emit stateChanged();
}

void MxModelSelectorBase::toggleRowFavorite(const QString& modelId) {
    if (!s_catalog || !m_favoriteEnabled || modelId.isEmpty()) return;
    s_catalog->toggleFavorite(modelId);
    reloadRows();
    emit stateChanged();
}

void MxModelSelectorBase::toggleActiveFavorite() {
    if (!s_catalog || !effectiveQuickFavoriteEnabled()) return;
    const QString mid = summary().value(QStringLiteral("modelId")).toString();
    if (mid.isEmpty()) return;
    s_catalog->toggleFavorite(mid);
    reloadRows();
    emit stateChanged();
}

void MxModelSelectorBase::selectInherit() {
    if (!m_inheritEnabled) return;
    applyChoiceInternal(QString(), false);
}

bool MxModelSelectorBase::toggleNoAiChoice() {
    if (!s_catalog || !m_noAiEnabled) return false;
    const QVariantMap sum = summary();
    if (m_useExplicitBinding) {
        const bool curNoAi = sum.value(QStringLiteral("noAi")).toBool();
        applyChoiceInternal(curNoAi ? sum.value(QStringLiteral("standardId")).toString() : QStringLiteral("__none__"), false);
    } else {
        s_catalog->toggleSlotNoAi(m_slotId);
        emit stateChanged();
        emit closePopupRequested();
    }
    return true;
}

QString MxModelSelectorBase::triggerPendulum() {
    if (!s_catalog || !pendulumEnabled()) return QString();
    s_catalog->pendulumSlot(m_slotId, m_capability);
    emit stateChanged();
    return summary().value(QStringLiteral("title")).toString();
}

void MxModelSelectorBase::setTemperature(double temp) {
    if (!s_catalog || !effectiveParamsEnabled()) return;
    s_catalog->setSlotTemperature(m_slotId, temp);
    emit stateChanged();
}

void MxModelSelectorBase::setThinkingDepth(const QString& depth) {
    if (!s_catalog || !effectiveParamsEnabled()) return;
    s_catalog->setSlotThinkingDepth(m_slotId, depth);
    emit stateChanged();
}

} // namespace mx

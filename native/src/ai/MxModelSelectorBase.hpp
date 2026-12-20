#pragma once

#include <QFileSystemWatcher>
#include <QQuickItem>
#include <QVariantList>
#include <QVariantMap>

namespace mx {

class MxNativeModelCatalog;

class MxModelSelectorBase : public QQuickItem {
    Q_OBJECT
    Q_PROPERTY(QString slotId READ slotId WRITE setSlotId NOTIFY stateChanged)
    Q_PROPERTY(QString capability READ capability WRITE setCapability NOTIFY stateChanged)
    Q_PROPERTY(QString selectorPreset READ selectorPreset WRITE setSelectorPreset NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool localOnly READ localOnly WRITE setLocalOnly NOTIFY stateChanged)
    Q_PROPERTY(bool compact READ compact WRITE setCompact NOTIFY capabilitiesChanged)
    Q_PROPERTY(QString explicitModelId READ explicitModelId WRITE setExplicitModelId NOTIFY stateChanged)
    Q_PROPERTY(bool useExplicitBinding READ useExplicitBinding WRITE setUseExplicitBinding NOTIFY stateChanged)

    // Durchgängige visible / enabled Steuerung für JEDES Element & JEDES Icon des Objekts
    Q_PROPERTY(bool selectorEnabled READ selectorEnabled WRITE setSelectorEnabled NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool subtitleVisible READ subtitleVisible WRITE setSubtitleVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool badgesVisible READ badgesVisible WRITE setBadgesVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool pendulumEnabled READ pendulumEnabled WRITE setPendulumEnabled NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool quickNoAiVisible READ quickNoAiVisible WRITE setQuickNoAiVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool quickNoAiEnabled READ quickNoAiEnabled WRITE setQuickNoAiEnabled NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool quickFavoriteVisible READ quickFavoriteVisible WRITE setQuickFavoriteVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool quickFavoriteEnabled READ quickFavoriteEnabled WRITE setQuickFavoriteEnabled NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool effectiveQuickFavoriteEnabled READ effectiveQuickFavoriteEnabled NOTIFY stateChanged)
    Q_PROPERTY(bool searchVisible READ searchVisible WRITE setSearchVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool searchEnabled READ searchEnabled WRITE setSearchEnabled NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool paramsVisible READ paramsVisible WRITE setParamsVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool paramsEnabled READ paramsEnabled WRITE setParamsEnabled NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool effectiveParamsEnabled READ effectiveParamsEnabled NOTIFY stateChanged)
    Q_PROPERTY(bool tabsVisible READ tabsVisible WRITE setTabsVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool tabsEnabled READ tabsEnabled WRITE setTabsEnabled NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool inheritVisible READ inheritVisible WRITE setInheritVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool inheritEnabled READ inheritEnabled WRITE setInheritEnabled NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool noAiVisible READ noAiVisible WRITE setNoAiVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool noAiEnabled READ noAiEnabled WRITE setNoAiEnabled NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool pinVisible READ pinVisible WRITE setPinVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool pinEnabled READ pinEnabled WRITE setPinEnabled NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool favoriteVisible READ favoriteVisible WRITE setFavoriteVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool favoriteEnabled READ favoriteEnabled WRITE setFavoriteEnabled NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool preselectionVisible READ preselectionVisible WRITE setPreselectionVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool preselectionEnabled READ preselectionEnabled WRITE setPreselectionEnabled NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool providersBtnVisible READ providersBtnVisible WRITE setProvidersBtnVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool providersBtnEnabled READ providersBtnEnabled WRITE setProvidersBtnEnabled NOTIFY capabilitiesChanged)

    // Abwärtskompatible Kurzformen
    Q_PROPERTY(bool showParameterGear READ paramsVisible WRITE setParamsVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool allowNoAi READ noAiVisible WRITE setNoAiVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool allowInherit READ inheritVisible WRITE setInheritVisible NOTIFY capabilitiesChanged)

    // Live-Daten & 0-Konstanten-Metriken
    Q_PROPERTY(QVariantMap uiMetrics READ uiMetrics NOTIFY metricsChanged)
    Q_PROPERTY(QVariantMap summary READ summary NOTIFY stateChanged)
    Q_PROPERTY(QString primaryIconKind READ primaryIconKind NOTIFY stateChanged)
    Q_PROPERTY(int thinkingLevelDots READ thinkingLevelDots NOTIFY stateChanged)
    Q_PROPERTY(QVariantList modelRows READ modelRows NOTIFY rowsChanged)
    Q_PROPERTY(QVariantList tabStates READ tabStates NOTIFY stateChanged)
    Q_PROPERTY(QString tabFilter READ tabFilter WRITE setTabFilter NOTIFY rowsChanged)
    Q_PROPERTY(QString searchQuery READ searchQuery WRITE setSearchQuery NOTIFY rowsChanged)
    Q_PROPERTY(bool editPreselection READ editPreselection WRITE setEditPreselection NOTIFY rowsChanged)
    Q_PROPERTY(bool paramsExpanded READ paramsExpanded WRITE setParamsExpanded NOTIFY stateChanged)
    Q_PROPERTY(int highlightedIdx READ highlightedIdx WRITE setHighlightedIdx NOTIFY rowsChanged)

public:
    explicit MxModelSelectorBase(QQuickItem* parent = nullptr);

    static void attachCatalog(MxNativeModelCatalog* catalog);

    QString slotId() const { return m_slotId; }
    void setSlotId(const QString& v);
    QString capability() const { return m_capability; }
    void setCapability(const QString& v);
    QString selectorPreset() const { return m_selectorPreset; }
    void setSelectorPreset(const QString& presetName);
    bool localOnly() const { return m_localOnly; }
    void setLocalOnly(bool v);
    bool compact() const { return m_compact; }
    void setCompact(bool v);
    QString explicitModelId() const { return m_explicitModelId; }
    void setExplicitModelId(const QString& v);
    bool useExplicitBinding() const { return m_useExplicitBinding; }
    void setUseExplicitBinding(bool v);

    bool selectorEnabled() const { return m_selectorEnabled; }
    void setSelectorEnabled(bool v);
    bool subtitleVisible() const { return m_subtitleVisible && !m_compact; }
    void setSubtitleVisible(bool v);
    bool badgesVisible() const { return m_badgesVisible; }
    void setBadgesVisible(bool v);
    bool pendulumEnabled() const { return m_pendulumEnabled && !m_useExplicitBinding && m_selectorEnabled; }
    void setPendulumEnabled(bool v);
    bool quickNoAiVisible() const { return m_quickNoAiVisible && m_noAiVisible; }
    void setQuickNoAiVisible(bool v);
    bool quickNoAiEnabled() const { return m_quickNoAiEnabled && m_noAiEnabled && m_selectorEnabled; }
    void setQuickNoAiEnabled(bool v);
    bool quickFavoriteVisible() const { return m_quickFavoriteVisible && m_favoriteVisible; }
    void setQuickFavoriteVisible(bool v);
    bool quickFavoriteEnabled() const { return m_quickFavoriteEnabled; }
    void setQuickFavoriteEnabled(bool v);
    bool effectiveQuickFavoriteEnabled() const;
    bool searchVisible() const { return m_searchVisible; }
    void setSearchVisible(bool v);
    bool searchEnabled() const { return m_searchEnabled; }
    void setSearchEnabled(bool v);
    bool paramsVisible() const { return m_paramsVisible; }
    void setParamsVisible(bool v);
    bool paramsEnabled() const { return m_paramsEnabled; }
    void setParamsEnabled(bool v);
    bool effectiveParamsEnabled() const;
    bool tabsVisible() const { return m_tabsVisible; }
    void setTabsVisible(bool v);
    bool tabsEnabled() const { return m_tabsEnabled; }
    void setTabsEnabled(bool v);
    bool inheritVisible() const { return m_inheritVisible; }
    void setInheritVisible(bool v);
    bool inheritEnabled() const { return m_inheritEnabled; }
    void setInheritEnabled(bool v);
    bool noAiVisible() const { return m_noAiVisible; }
    void setNoAiVisible(bool v);
    bool noAiEnabled() const { return m_noAiEnabled; }
    void setNoAiEnabled(bool v);
    bool pinVisible() const { return m_pinVisible; }
    void setPinVisible(bool v);
    bool pinEnabled() const { return m_pinEnabled; }
    void setPinEnabled(bool v);
    bool favoriteVisible() const { return m_favoriteVisible; }
    void setFavoriteVisible(bool v);
    bool favoriteEnabled() const { return m_favoriteEnabled; }
    void setFavoriteEnabled(bool v);
    bool preselectionVisible() const { return m_preselectionVisible && !m_localOnly; }
    void setPreselectionVisible(bool v);
    bool preselectionEnabled() const { return m_preselectionEnabled; }
    void setPreselectionEnabled(bool v);
    bool providersBtnVisible() const { return m_providersBtnVisible; }
    void setProvidersBtnVisible(bool v);
    bool providersBtnEnabled() const { return m_providersBtnEnabled; }
    void setProvidersBtnEnabled(bool v);

    QVariantMap uiMetrics() const { return m_uiMetrics; }
    QVariantMap summary() const;
    QString primaryIconKind() const;
    int thinkingLevelDots() const;
    QVariantList modelRows() const { return m_modelRows; }
    QVariantList tabStates() const;
    QString tabFilter() const { return m_tabFilter; }
    void setTabFilter(const QString& v);
    QString searchQuery() const { return m_searchQuery; }
    void setSearchQuery(const QString& v);
    bool editPreselection() const { return m_editPreselection; }
    void setEditPreselection(bool v);
    bool paramsExpanded() const { return m_paramsExpanded; }
    void setParamsExpanded(bool v);
    int highlightedIdx() const { return m_highlightedIdx; }
    void setHighlightedIdx(int idx);

    Q_INVOKABLE void preparePopupOpen();
    Q_INVOKABLE void reloadRows();
    Q_INVOKABLE void moveHighlight(int delta);
    Q_INVOKABLE bool commitHighlighted();
    Q_INVOKABLE bool activateRow(int rowIndex);
    Q_INVOKABLE void toggleRowPin(const QString& modelId);
    Q_INVOKABLE void toggleRowFavorite(const QString& modelId);
    Q_INVOKABLE void toggleActiveFavorite();
    Q_INVOKABLE void selectInherit();
    Q_INVOKABLE bool toggleNoAiChoice();
    Q_INVOKABLE QString triggerPendulum();
    Q_INVOKABLE void setTemperature(double temp);
    Q_INVOKABLE void setThinkingDepth(const QString& depth);

signals:
    void capabilitiesChanged();
    void metricsChanged();
    void stateChanged();
    void rowsChanged();
    void modelChosen(const QString& chosenId);
    void openEnginesSettingsRequested();
    void closePopupRequested();

private:
    void loadConfigFile();
    void applyChoiceInternal(const QString& chosenId, bool unlockInPreselection);

    static MxNativeModelCatalog* s_catalog;
    QFileSystemWatcher m_watcher;
    QVariantMap m_uiMetrics;
    QVariantMap m_presets;

    QString m_slotId {QStringLiteral("chat.haupt")};
    QString m_capability {QStringLiteral("chat")};
    QString m_selectorPreset;
    QString m_explicitModelId;
    QString m_tabFilter {QStringLiteral("all")};
    QString m_searchQuery;
    QVariantList m_modelRows;
    int m_highlightedIdx {0};

    bool m_localOnly {false};
    bool m_compact {false};
    bool m_useExplicitBinding {false};
    bool m_editPreselection {false};
    bool m_paramsExpanded {false};

    bool m_selectorEnabled {true};
    bool m_subtitleVisible {true};
    bool m_badgesVisible {true};
    bool m_pendulumEnabled {true};
    bool m_quickNoAiVisible {true};
    bool m_quickNoAiEnabled {true};
    bool m_quickFavoriteVisible {true};
    bool m_quickFavoriteEnabled {true};
    bool m_searchVisible {true};
    bool m_searchEnabled {true};
    bool m_paramsVisible {false};
    bool m_paramsEnabled {true};
    bool m_tabsVisible {true};
    bool m_tabsEnabled {true};
    bool m_inheritVisible {false};
    bool m_inheritEnabled {true};
    bool m_noAiVisible {true};
    bool m_noAiEnabled {true};
    bool m_pinVisible {true};
    bool m_pinEnabled {true};
    bool m_favoriteVisible {true};
    bool m_favoriteEnabled {true};
    bool m_preselectionVisible {true};
    bool m_preselectionEnabled {true};
    bool m_providersBtnVisible {true};
    bool m_providersBtnEnabled {true};
};

} // namespace mx

#pragma once

#include "../vault/MxSqliteVault.hpp"
#include <QFileSystemWatcher>
#include <QHash>
#include <QNetworkAccessManager>
#include <QObject>
#include <QSet>
#include <QString>
#include <QStringList>
#include <QVariantList>
#include <QVariantMap>
#include <vector>

namespace mx {

struct NativeModelDescriptor {
    QString fullId;        // z.B. "ollama::qwen2.5-coder:14b" oder "openrouter::google/gemini-2.5-pro"
    QString provider;      // "ollama" | "openrouter" | "gemini" | "openai" | "anthropic" | "mistral"
    QString providerLabel; // z.B. "Lokal 0€" | "OpenRouter"
    QString rawModelId;
    QString cleanTitle;    // Reiner Modellname für die zweizeilige Pille
    QString displayName;   // Mit externem Symbol für Listen/Kompatibilität
    QString badge;
    int contextLength {0};
    bool supportsThinking {false};
    bool supportsVision {false};
    bool supportsImage {false};
    bool supportsTools {true};
    bool isWarmVram {false};
};

struct ModelSlotMemory {
    QString selectedId;
    QString pinnedStandardId;
    QString previousId;
    QString lastNonNoAiId;
    QStringList recentIds;
    bool noAi {false};
    double temperature {0.7};
    QString thinkingDepth {QStringLiteral("medium")};
};

class MxNativeModelCatalog : public QObject {
    Q_OBJECT
    Q_PROPERTY(QVariantList filteredModels READ filteredModels NOTIFY catalogChanged)
    Q_PROPERTY(QVariantList thinkingLevels READ thinkingLevels NOTIFY catalogChanged)
    Q_PROPERTY(QVariantList selectorTabs READ selectorTabs NOTIFY catalogChanged)
    Q_PROPERTY(QVariantMap temperatureSpec READ temperatureSpec NOTIFY catalogChanged)
    Q_PROPERTY(int totalModelCount READ totalModelCount NOTIFY catalogChanged)
    Q_PROPERTY(int preselectedCount READ preselectedCount NOTIFY catalogChanged)
    Q_PROPERTY(int localCount READ localCount NOTIFY catalogChanged)
    Q_PROPERTY(int warmVramCount READ warmVramCount NOTIFY catalogChanged)
    Q_PROPERTY(bool onlineReachable READ onlineReachable NOTIFY catalogChanged)
    Q_PROPERTY(int slotRevision READ slotRevision NOTIFY slotsChanged)
    Q_PROPERTY(QString filterQuery READ filterQuery WRITE setFilterQuery NOTIFY filterChanged)
    Q_PROPERTY(QString providerFilter READ providerFilter WRITE setProviderFilter NOTIFY filterChanged)
    Q_PROPERTY(QString stimmbuchStatus READ stimmbuchStatus NOTIFY catalogChanged)

public:
    explicit MxNativeModelCatalog(MxSqliteVault* vault, QObject* parent = nullptr);

    QVariantList filteredModels() const { return m_filteredModels; }
    QVariantList thinkingLevels() const { return m_thinkingLevels; }
    QVariantList selectorTabs() const { return m_selectorTabs; }
    QVariantMap temperatureSpec() const { return m_temperatureSpec; }
    QString defaultThinkingDepth() const { return m_defaultThinkingDepth; }
    bool isValidThinkingDepth(const QString& depth) const;
    int totalModelCount() const { return static_cast<int>(m_allModels.size()); }
    int preselectedCount() const { return m_preselected.size(); }
    int localCount() const { return static_cast<int>(m_ollamaModels.size()); }
    int warmVramCount() const { return m_warmOllamaNames.size(); }
    bool onlineReachable() const { return m_onlineReachable; }
    int slotRevision() const { return m_slotRev; }

    QString filterQuery() const { return m_filterQuery; }
    QString providerFilter() const { return m_providerFilter; }
    QString stimmbuchStatus() const { return m_stimmbuchStatus; }

    void setFilterQuery(const QString& q);
    void setProviderFilter(const QString& p);
    void setActiveModelForSort(const QString& fullId);

    QString openRouterKey() const { return m_apiKeys.value(QStringLiteral("OPENROUTER_API_KEY")); }
    QString geminiKey() const { return m_apiKeys.value(QStringLiteral("GEMINI_API_KEY")); }
    QString apiKeyForProvider(const QString& providerId) const;

    NativeModelDescriptor findModel(const QString& fullId) const;
    QString firstAvailableModelId(const QString& capability = QStringLiteral("chat")) const;

    Q_INVOKABLE void refreshAll();
    Q_INVOKABLE void refreshCatalog() { refreshAll(); }
    Q_INVOKABLE void toggleFavorite(const QString& fullId);
    Q_INVOKABLE bool isFavorite(const QString& fullId) const { return m_favorites.contains(fullId); }

    // Vorauswahl-Verwaltung (statt 746-Modelle-Flut)
    Q_INVOKABLE void toggleModelPreselection(const QString& fullId);
    Q_INVOKABLE bool isModelPreselected(const QString& fullId) const;

    // Intelligentes Bereichs-Gedächtnis (slotId) für die Grundklasse MxModelSelector
    Q_INVOKABLE QVariantMap slotSummary(const QString& slotId,
                                        const QString& capability = QStringLiteral("chat"),
                                        const QString& explicitModelId = QString(),
                                        bool allowInherit = false) const;
    Q_INVOKABLE QVariantList querySlotModels(const QString& slotId,
                                             const QString& tabFilter,
                                             const QString& searchQuery,
                                             bool showFullCatalog,
                                             bool localOnly,
                                             const QString& capability = QStringLiteral("chat")) const;
    Q_INVOKABLE QString selectSlotModel(const QString& slotId,
                                        const QString& modelId,
                                        bool unlockIntoPreselection = true);
    Q_INVOKABLE bool toggleSlotNoAi(const QString& slotId);
    Q_INVOKABLE void setSlotNoAi(const QString& slotId, bool noAi);
    Q_INVOKABLE bool isSlotNoAi(const QString& slotId) const;
    Q_INVOKABLE void togglePinSlotStandard(const QString& slotId, const QString& modelId);
    Q_INVOKABLE QString pendulumSlot(const QString& slotId, const QString& capability = QStringLiteral("chat"));
    Q_INVOKABLE QString effectiveSlotModelId(const QString& slotId, const QString& capability = QStringLiteral("chat")) const;

    Q_INVOKABLE void setSlotTemperature(const QString& slotId, double temp);
    Q_INVOKABLE double slotTemperature(const QString& slotId) const;
    Q_INVOKABLE void setSlotThinkingDepth(const QString& slotId, const QString& depth);
    Q_INVOKABLE QString slotThinkingDepth(const QString& slotId) const;

signals:
    void catalogChanged();
    void filterChanged();
    void slotsChanged();
    void mainChatModelSelected(const QString& fullId);
    void mainChatThinkingChanged(const QString& depth);

private:
    struct ProviderRule {
        QString id;
        QString keyName;
        QString iconKey;
        QString label;
    };

    void loadSelectorConfigAndIcons();
    void loadApiKeysFromVaultAndEnv();
    void loadFavoritesAndPreselection();
    void saveFavoritesToVault() const;
    void savePreselectionToVault() const;
    void ensureInitialPreselectionSeeded();
    void loadSlotsFromVault();
    void saveSlotsToVault() const;
    void checkNetworkReachability();
    void loadSystemCatalogAndStimmbuch();
    void probeOllamaTagsAndVram();
    void rebuildCombinedList();
    void rebuildFilteredVariantList();
    QString extIcon(const QString& key) const;
    bool matchesKeywordList(const QString& text, const QStringList& words) const;
    QString resolveStandardForSlot(const QString& slotId, const QString& capability) const;

    MxSqliteVault* m_vault {nullptr};
    QNetworkAccessManager m_net;
    QFileSystemWatcher m_watcher;

    QHash<QString, QString> m_apiKeys;
    QHash<QString, QString> m_icons;
    std::vector<ProviderRule> m_providerRules;
    QStringList m_curatedPatterns;
    QStringList m_imageKeywords;
    QStringList m_thinkingKeywords;
    QString m_ollamaTagsUrl;
    QString m_ollamaPsUrl;
    int m_maxDropdownItems {180};

    QString m_activeModelId;
    QString m_filterQuery;
    QString m_providerFilter {QStringLiteral("all")};
    QString m_stimmbuchStatus;
    bool m_onlineReachable {true};
    bool m_preselectionInitialized {false};
    int m_slotRev {1};

    QSet<QString> m_favorites;
    QSet<QString> m_preselected;
    QSet<QString> m_warmOllamaNames;
    QHash<QString, ModelSlotMemory> m_slots;

    std::vector<NativeModelDescriptor> m_ollamaModels;
    std::vector<NativeModelDescriptor> m_cloudModels;
    std::vector<NativeModelDescriptor> m_allModels;
    QVariantList m_filteredModels;
    QVariantList m_thinkingLevels;
    QVariantList m_selectorTabs;
    QVariantMap m_temperatureSpec;
    QString m_defaultThinkingDepth;
};

} // namespace mx

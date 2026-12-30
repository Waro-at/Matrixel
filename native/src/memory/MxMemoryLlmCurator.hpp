#pragma once

#include <QJsonObject>
#include <QNetworkAccessManager>
#include <QObject>
#include <QString>
#include <functional>
#include <vector>
#include "../vault/MxSqliteVault.hpp"

namespace mx {

class MxNativeAiEngine;
class MxOrchesterKatalog;
class MxOrchesterAndZoellner;

struct MemoryDigestInput {
    int firstMsgNr {1};
    int lastMsgNr {1};
    QString currentRelationshipProfile;
    std::vector<VaultMessageRow> messages;
};

struct MemoryDigestResult {
    bool ok {false};
    QString summaryText;
    QString updatedProfile;
    QString modelLabel;
    QString error;
};

class MxMemoryLlmCurator : public QObject {
    Q_OBJECT
public:
    explicit MxMemoryLlmCurator(MxSqliteVault* vault,
                                MxNativeAiEngine* aiEngine,
                                MxOrchesterKatalog* orchesterKatalog,
                                MxOrchesterAndZoellner* zoellner,
                                QObject* parent = nullptr);

    QString effectiveModelId(const QString& stationId) const;
    QString effectiveModelLabel(const QString& stationId) const;

    // 1) st.mem.ebene2: Semantisches Kapitel-Inhaltsverzeichnis fuer einen Nachrichten-Block
    void summarizeMessagesBlock(const MemoryDigestInput& input,
                                std::function<void(const MemoryDigestResult&)> callback);

    // 2) st.mem.ebene2: Semantische Epochen-Verschmelzung mehrerer komp_blocks
    void fuseEpochBlocks(int firstMsgNr,
                         int lastMsgNr,
                         const QStringList& childBlockEntries,
                         const QString& currentProfile,
                         std::function<void(const MemoryDigestResult&)> callback);

    // 3) st.mem.ebene3: Ueber-Gedaechtnis-Destillation (Essenz & Leitplanken)
    void distillGlobalEssence(const QString& chatTitle,
                              const QString& currentEssence,
                              const std::vector<VaultMessageRow>& recentMessages,
                              std::function<void(bool ok, const QString& updatedEssenz, const QString& modelLbl, const QString& err)> callback);

    // Sauberer Offline-/Notfall-Fallback (ohne <think>-Müll, ohne Terminal-Rauschen, echte Satzgrenzen!)
    static QString buildCleanOfflineChapterIndex(int firstMsgNr,
                                                 int lastMsgNr,
                                                 const std::vector<VaultMessageRow>& messages);

    static QString stripNoiseAndMarkup(const QString& raw);

private:
    QJsonObject loadStimmbuchSection(const QString& key) const;
    void runJsonOrTextPrompt(const QString& stationId,
                             const QString& systemPrompt,
                             const QString& userPrompt,
                             double temperature,
                             int maxTokens,
                             std::function<void(bool ok, const QString& rawReply, const QString& modelLbl, const QString& err)> done);

    MxSqliteVault* m_vault {nullptr};
    MxNativeAiEngine* m_ai {nullptr};
    MxOrchesterKatalog* m_orchKat {nullptr};
    MxOrchesterAndZoellner* m_zoellner {nullptr};
    QNetworkAccessManager m_net;
};

} // namespace mx

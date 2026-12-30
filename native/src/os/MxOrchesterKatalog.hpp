#pragma once

#include <QNetworkAccessManager>
#include <QObject>
#include <QProcess>
#include <QString>
#include <QVariantList>
#include <QVariantMap>

namespace mx {

class MxSqliteVault;
class MxNativeAiEngine;
class MxSystemCockpit;
class MxVoiceAndTigerente;

class MxOrchesterKatalog : public QObject {
    Q_OBJECT
    Q_PROPERTY(QVariantList hauptberufe READ hauptberufe NOTIFY catalogUpdated)
    Q_PROPERTY(QVariantList filteredStationen READ filteredStationen NOTIFY catalogUpdated)
    Q_PROPERTY(QString stationSearch READ stationSearch WRITE setStationSearch NOTIFY catalogUpdated)
    Q_PROPERTY(QString stationGroupFilter READ stationGroupFilter WRITE setStationGroupFilter NOTIFY catalogUpdated)

    // Hardware-Begleiter & Ollama-Pull
    Q_PROPERTY(QString hardwareSummary READ hardwareSummary NOTIFY hardwareUpdated)
    Q_PROPERTY(int localModelCount READ localModelCount NOTIFY catalogUpdated)
    Q_PROPERTY(bool pullRunning READ pullRunning NOTIFY pullStateChanged)
    Q_PROPERTY(QString pullStatusText READ pullStatusText NOTIFY pullStateChanged)
    Q_PROPERTY(int pullPercent READ pullPercent NOTIFY pullStateChanged)

    // Soundcheck
    Q_PROPERTY(bool soundcheckBusy READ soundcheckBusy NOTIFY soundcheckChanged)
    Q_PROPERTY(QString soundcheckTargetId READ soundcheckTargetId NOTIFY soundcheckChanged)
    Q_PROPERTY(QVariantMap soundcheckResults READ soundcheckResults NOTIFY soundcheckChanged)

    // KI-Stimmbuch (~/.local/share/matrixel/system/ki-stimmbuch.json)
    Q_PROPERTY(QString stimmbuchPath READ stimmbuchPath CONSTANT)
    Q_PROPERTY(QString stimmbuchJson READ stimmbuchJson NOTIFY stimmbuchChanged)
    Q_PROPERTY(QString stimmbuchStatus READ stimmbuchStatus NOTIFY stimmbuchChanged)
    Q_PROPERTY(QVariantList stimmbuchRoles READ stimmbuchRoles NOTIFY stimmbuchChanged)

public:
    explicit MxOrchesterKatalog(
        MxSqliteVault* vault,
        MxNativeAiEngine* aiEngine,
        MxSystemCockpit* cockpit,
        MxVoiceAndTigerente* voice,
        QObject* parent = nullptr);

    QVariantList hauptberufe() const { return m_hauptberufe; }
    QVariantList filteredStationen() const { return m_filteredStationen; }
    QString stationSearch() const { return m_stationSearch; }
    void setStationSearch(const QString& q);
    QString stationGroupFilter() const { return m_stationGroupFilter; }
    void setStationGroupFilter(const QString& g);

    QString hardwareSummary() const;
    int localModelCount() const;
    bool pullRunning() const { return m_pullProc != nullptr; }
    QString pullStatusText() const { return m_pullStatusText; }
    int pullPercent() const { return m_pullPercent; }

    bool soundcheckBusy() const { return m_soundcheckBusy; }
    QString soundcheckTargetId() const { return m_soundcheckTargetId; }
    QVariantMap soundcheckResults() const { return m_soundcheckResults; }

    QString stimmbuchPath() const;
    QString stimmbuchJson() const { return m_stimmbuchRawJson; }
    QString stimmbuchStatus() const { return m_stimmbuchStatus; }
    QVariantList stimmbuchRoles() const { return m_stimmbuchRoles; }

    Q_INVOKABLE bool assignPultModel(const QString& pultId, const QString& modelFullId);
    Q_INVOKABLE void resetStationToParent(const QString& stationId);
    Q_INVOKABLE QString autoAssignOptimal();
    Q_INVOKABLE void startOllamaPull(const QString& modelName);
    Q_INVOKABLE void cancelOllamaPull();
    Q_INVOKABLE void runSoundcheck(const QString& pultId, bool speakAloud = false);

    Q_INVOKABLE void reloadStimmbuch();
    Q_INVOKABLE bool saveStimmbuchJson(const QString& jsonText);
    Q_INVOKABLE bool updateStimmbuchRole(const QString& roleKey, const QString& systemPrompt, double temperature);
    Q_INVOKABLE bool resetStimmbuchToDefault();

    Q_INVOKABLE QString effectiveModelForPult(const QString& pultId) const;
    Q_INVOKABLE QString effectiveLabelForPult(const QString& pultId) const;
    QVariantMap exportAssignmentsSnapshot() const;
    void restoreAssignmentsSnapshot(const QVariantMap& snap);
    void rebuildLists();

signals:
    void catalogUpdated();
    void hardwareUpdated();
    void pullStateChanged();
    void soundcheckChanged();
    void stimmbuchChanged();
    void assignmentRecorded(const QString& changeLabel);

private:
    struct PultSpec {
        QString id;
        QString parentId; // leer bei Hauptberuf
        QString group;
        QString icon;
        QString title;
        QString desc;
        QString capability; // "chat" | "code" | "vision" | "fast" | "local_guard" | "embed"
        bool forceLocalOnly {false};
        QString soundcheckPrompt;
    };

    void initSpecs();
    QString resolveEffectiveModel(const PultSpec& spec) const;
    QString formatModelLabel(const QString& fullId) const;
    QString defaultStimmbuchTemplatePath() const;

    MxSqliteVault* m_vault {nullptr};
    MxNativeAiEngine* m_ai {nullptr};
    MxSystemCockpit* m_cockpit {nullptr};
    MxVoiceAndTigerente* m_voice {nullptr};
    QNetworkAccessManager m_net;

    QList<PultSpec> m_specs;
    QVariantMap m_assignments;
    QVariantList m_hauptberufe;
    QVariantList m_filteredStationen;
    QString m_stationSearch;
    QString m_stationGroupFilter {QStringLiteral("all")};

    QProcess* m_pullProc {nullptr};
    QString m_pullStatusText {QStringLiteral("Bereit für lokale Modell-Installation via Ollama")};
    int m_pullPercent {0};

    bool m_soundcheckBusy {false};
    QString m_soundcheckTargetId;
    QVariantMap m_soundcheckResults;

    QString m_stimmbuchRawJson;
    QString m_stimmbuchStatus;
    QVariantList m_stimmbuchRoles;
};

} // namespace mx

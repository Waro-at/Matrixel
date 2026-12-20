#pragma once

#include <QObject>
#include <QString>
#include <QVariantList>
#include <QVariantMap>
#include <vector>

namespace mx {

class MxSqliteVault;

struct MxHumanOsState {
    QString profileId {QStringLiteral("standard")};
    QString profileLabel {QStringLiteral("Standard (Unversehrt)")};
    double iconScale {1.0};
    int iconSpacingPx {3};
    double edgePillScale {1.0};
    double stripScale {1.0};
    double gridBlockScale {1.0};
    bool alwaysShowBeadIcons {false};
    bool protectAccidentalClose {false};
    int tremorDebounceMs {0};
    int dwellClickMs {0};
    double safeLeftRatio {0.0};
    double safeRightRatio {0.0};
    double safeTopRatio {0.0};
    double safeBottomRatio {0.0};
    QString lastAiExplanation;
};

/**
 * Persönlicher KI-OS-Umbau-Motor (Unversehrt -> Leicht versehrt -> Schwerst versehrt):
 * Steuert zentral über Parameter (0 Code-Konstanten) alle MxWindowBase-Erben,
 * alle 1-Reihen-Leisten (MxIconRow) und das magnetische Schreibtisch-Raster.
 */
class MxPersonalOsAdapter : public QObject {
    Q_OBJECT
    Q_PROPERTY(QString profileId READ profileId NOTIFY profileChanged)
    Q_PROPERTY(QString profileLabel READ profileLabel NOTIFY profileChanged)
    Q_PROPERTY(double iconScale READ iconScale WRITE setIconScale NOTIFY profileChanged)
    Q_PROPERTY(int iconSpacingPx READ iconSpacingPx WRITE setIconSpacingPx NOTIFY profileChanged)
    Q_PROPERTY(double edgePillScale READ edgePillScale WRITE setEdgePillScale NOTIFY profileChanged)
    Q_PROPERTY(double stripScale READ stripScale WRITE setStripScale NOTIFY profileChanged)
    Q_PROPERTY(double gridBlockScale READ gridBlockScale WRITE setGridBlockScale NOTIFY profileChanged)
    Q_PROPERTY(bool alwaysShowBeadIcons READ alwaysShowBeadIcons WRITE setAlwaysShowBeadIcons NOTIFY profileChanged)
    Q_PROPERTY(bool protectAccidentalClose READ protectAccidentalClose WRITE setProtectAccidentalClose NOTIFY profileChanged)
    Q_PROPERTY(int tremorDebounceMs READ tremorDebounceMs WRITE setTremorDebounceMs NOTIFY profileChanged)
    Q_PROPERTY(int dwellClickMs READ dwellClickMs WRITE setDwellClickMs NOTIFY profileChanged)
    Q_PROPERTY(double safeLeftRatio READ safeLeftRatio WRITE setSafeLeftRatio NOTIFY profileChanged)
    Q_PROPERTY(double safeRightRatio READ safeRightRatio WRITE setSafeRightRatio NOTIFY profileChanged)
    Q_PROPERTY(double safeTopRatio READ safeTopRatio WRITE setSafeTopRatio NOTIFY profileChanged)
    Q_PROPERTY(double safeBottomRatio READ safeBottomRatio WRITE setSafeBottomRatio NOTIFY profileChanged)
    Q_PROPERTY(QString lastAiExplanation READ lastAiExplanation NOTIFY profileChanged)
    Q_PROPERTY(bool canUndo READ canUndo NOTIFY profileChanged)
    Q_PROPERTY(bool isAdapted READ isAdapted NOTIFY profileChanged)

public:
    explicit MxPersonalOsAdapter(MxSqliteVault* vault = nullptr, QObject* parent = nullptr);

    QString profileId() const { return m_state.profileId; }
    QString profileLabel() const { return m_state.profileLabel; }
    double iconScale() const { return m_state.iconScale; }
    int iconSpacingPx() const { return m_state.iconSpacingPx; }
    double edgePillScale() const { return m_state.edgePillScale; }
    double stripScale() const { return m_state.stripScale; }
    double gridBlockScale() const { return m_state.gridBlockScale; }
    bool alwaysShowBeadIcons() const { return m_state.alwaysShowBeadIcons; }
    bool protectAccidentalClose() const { return m_state.protectAccidentalClose; }
    int tremorDebounceMs() const { return m_state.tremorDebounceMs; }
    int dwellClickMs() const { return m_state.dwellClickMs; }
    double safeLeftRatio() const { return m_state.safeLeftRatio; }
    double safeRightRatio() const { return m_state.safeRightRatio; }
    double safeTopRatio() const { return m_state.safeTopRatio; }
    double safeBottomRatio() const { return m_state.safeBottomRatio; }
    QString lastAiExplanation() const { return m_state.lastAiExplanation; }
    bool canUndo() const { return !m_undoStack.empty(); }
    bool isAdapted() const { return m_state.profileId != QLatin1String("standard"); }

    void setIconScale(double v);
    void setIconSpacingPx(int v);
    void setEdgePillScale(double v);
    void setStripScale(double v);
    void setGridBlockScale(double v);
    void setAlwaysShowBeadIcons(bool v);
    void setProtectAccidentalClose(bool v);
    void setTremorDebounceMs(int v);
    void setDwellClickMs(int v);
    void setSafeLeftRatio(double v);
    void setSafeRightRatio(double v);
    void setSafeTopRatio(double v);
    void setSafeBottomRatio(double v);

    Q_INVOKABLE QVariantList availablePresets() const;
    Q_INVOKABLE void applyPreset(const QString& presetId);
    Q_INVOKABLE QString adaptFromDescription(const QString& description);
    Q_INVOKABLE bool applyAiJsonAction(const QString& jsonPayload);
    Q_INVOKABLE bool undoLastAdaptation();
    Q_INVOKABLE void resetToStandard();

    QString buildSystemPromptDirective() const;

signals:
    void profileChanged();
    void adaptationAnnounced(const QString& summary);

private:
    void pushUndoSnapshot();
    void commitAndPersist(const QString& announceText = QString());
    void loadFromDisk();
    QString profileFilePath() const;
    static QVariantMap stateToMap(const MxHumanOsState& s);
    static MxHumanOsState mapToState(const QVariantMap& m);

    MxSqliteVault* m_vault {nullptr};
    MxHumanOsState m_state;
    std::vector<MxHumanOsState> m_undoStack;
};

} // namespace mx

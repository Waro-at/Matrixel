#pragma once

#include <QByteArray>
#include <QFileSystemWatcher>
#include <QNetworkAccessManager>
#include <QNetworkReply>
#include <QObject>
#include <QProcess>
#include <QString>
#include <QStringList>
#include <QTimer>
#include <QVariantList>

namespace mx {

class MxSqliteVault;
class MxVoiceAndTigerente;

class MxHeimatCompanionEngine : public QObject {
    Q_OBJECT
    Q_PROPERTY(QVariantList messages READ messages NOTIFY messagesChanged)
    Q_PROPERTY(QVariantList memoryTraces READ memoryTraces NOTIFY memoryTracesChanged)
    Q_PROPERTY(QVariantList availableModels READ availableModels NOTIFY modelsChanged)
    Q_PROPERTY(QString activeModel READ activeModel WRITE setActiveModel NOTIFY configChanged)
    Q_PROPERTY(bool eyesEnabled READ eyesEnabled WRITE setEyesEnabled NOTIFY eyesChanged)
    Q_PROPERTY(bool autoWatchActive READ autoWatchActive WRITE setAutoWatchActive NOTIFY eyesChanged)
    Q_PROPERTY(int watchIntervalSec READ watchIntervalSec WRITE setWatchIntervalSec NOTIFY eyesChanged)
    Q_PROPERTY(bool voiceReplyEnabled READ voiceReplyEnabled WRITE setVoiceReplyEnabled NOTIFY configChanged)
    Q_PROPERTY(bool recordingVoice READ recordingVoice NOTIFY voiceChanged)
    Q_PROPERTY(bool transcribingVoice READ transcribingVoice NOTIFY voiceChanged)
    Q_PROPERTY(bool generating READ generating NOTIFY generatingChanged)
    Q_PROPERTY(QString lastEyePreviewUrl READ lastEyePreviewUrl NOTIFY eyesChanged)
    Q_PROPERTY(QString lastEyeTimeLabel READ lastEyeTimeLabel NOTIFY eyesChanged)
    Q_PROPERTY(QString statusLabel READ statusLabel NOTIFY statusChanged)
    Q_PROPERTY(QString streamingDraft READ streamingDraft NOTIFY streamingChanged)

public:
    explicit MxHeimatCompanionEngine(MxSqliteVault* vault,
                                     MxVoiceAndTigerente* voiceEngine,
                                     QObject* parent = nullptr);
    ~MxHeimatCompanionEngine() override;

    QVariantList messages() const { return m_messages; }
    QVariantList memoryTraces() const { return m_memoryTraces; }
    QVariantList availableModels() const { return m_availableModels; }
    QString activeModel() const { return m_activeModel; }
    void setActiveModel(const QString& modelId);

    bool eyesEnabled() const { return m_eyesEnabled; }
    void setEyesEnabled(bool on);
    bool autoWatchActive() const { return m_autoWatchActive; }
    void setAutoWatchActive(bool on);
    int watchIntervalSec() const { return m_watchIntervalSec; }
    void setWatchIntervalSec(int sec);

    bool voiceReplyEnabled() const { return m_voiceReplyEnabled; }
    void setVoiceReplyEnabled(bool on);
    bool recordingVoice() const { return m_recordingVoice; }
    bool transcribingVoice() const { return m_transcribingVoice; }
    bool generating() const { return m_generating; }

    QString lastEyePreviewUrl() const { return m_lastEyePreviewUrl; }
    QString lastEyeTimeLabel() const { return m_lastEyeTimeLabel; }
    QString statusLabel() const { return m_statusLabel; }
    QString streamingDraft() const { return m_streamingDraft; }

    Q_INVOKABLE void refreshLocalModels();
    Q_INVOKABLE bool captureEyeFrameNow();
    Q_INVOKABLE void sendTalkMessage(const QString& text, bool grabFreshEye = true);
    Q_INVOKABLE void askAboutCurrentScreen();
    Q_INVOKABLE void togglePushToTalk();
    Q_INVOKABLE void abortGeneration();
    Q_INVOKABLE void addManualTrace(const QString& text);
    Q_INVOKABLE void removeMemoryTrace(int index);
    Q_INVOKABLE void clearCurrentSession();

signals:
    void messagesChanged();
    void memoryTracesChanged();
    void modelsChanged();
    void configChanged();
    void eyesChanged();
    void voiceChanged();
    void generatingChanged();
    void statusChanged();
    void streamingChanged();

private:
    void reloadCompanionConfig();
    void loadHeimatState();
    void saveHeimatState() const;
    QString stateFilePath() const;
    QString buildSystemStance() const;
    QString resolveLocalSttScript() const;
    void dispatchOllamaTurn(const QString& userDisplayLabel,
                            const QString& promptText,
                            const QByteArray& imageBase64,
                            const QByteArray& audioWavBase64,
                            const QString& previewImagePath);
    void scheduleTraceDistillation(const QString& userText, const QString& companionReply);

    MxSqliteVault* m_vault = nullptr;
    MxVoiceAndTigerente* m_voice = nullptr;
    QNetworkAccessManager m_net;
    QNetworkReply* m_activeReply = nullptr;
    QProcess* m_micProc = nullptr;
    QProcess* m_sttProc = nullptr;
    QTimer m_watchTimer;
    QFileSystemWatcher m_cfgWatcher;

    QVariantList m_messages;
    QVariantList m_memoryTraces;
    QVariantList m_availableModels;

    QString m_activeModel;
    QStringList m_preferredModels;
    QString m_companionStance;
    QString m_traceExtractorPrompt;

    bool m_eyesEnabled = true;
    bool m_autoWatchActive = false;
    int m_watchIntervalSec = 12;
    int m_maxMemoryTraces = 24;
    int m_maxHistoryTurns = 24;
    int m_maxReplyTokens = 1024;
    int m_captureMaxWidth = 1920;
    int m_captureJpegQuality = 88;
    double m_temperature = 0.65;

    bool m_voiceReplyEnabled = true;
    bool m_recordingVoice = false;
    bool m_transcribingVoice = false;
    bool m_generating = false;

    QByteArray m_lastEyeJpegBase64;
    QString m_lastEyeFilePath;
    QString m_lastEyePreviewUrl;
    QString m_lastEyeTimeLabel;
    QString m_pendingWavPath;
    QString m_statusLabel;
    QString m_streamingDraft;
    QByteArray m_ndjsonBuffer;
    bool m_insideThink = false;
};

} // namespace mx

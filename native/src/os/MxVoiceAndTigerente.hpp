#pragma once

#include <QNetworkAccessManager>
#include <QObject>
#include <QProcess>
#include <QTimer>
#include <QVariantList>

class QQuickWindow;
namespace mx {

class MxSqliteVault;

class MxVoiceAndTigerente : public QObject {
    Q_OBJECT
    Q_PROPERTY(QString clockLabel READ clockLabel NOTIFY clockChanged)
    Q_PROPERTY(bool speaking READ speaking NOTIFY voiceStateChanged)
    Q_PROPERTY(bool recording READ recording NOTIFY voiceStateChanged)
    Q_PROPERTY(bool recordingClip READ recordingClip NOTIFY voiceStateChanged)
    Q_PROPERTY(QString recordingClipSource READ recordingClipSource NOTIFY voiceStateChanged)
    Q_PROPERTY(bool downloadingVoice READ downloadingVoice NOTIFY voiceCatalogChanged)
    Q_PROPERTY(QString voiceStatus READ voiceStatus NOTIFY voiceStateChanged)
    Q_PROPERTY(bool tigerenteActive READ tigerenteActive WRITE setTigerenteActive NOTIFY tigerenteChanged)
    Q_PROPERTY(bool dwellClickEnabled READ dwellClickEnabled WRITE setDwellClickEnabled NOTIFY tigerenteChanged)
    Q_PROPERTY(int dwellMs READ dwellMs WRITE setDwellMs NOTIFY tigerenteChanged)
    Q_PROPERTY(QString speechLang READ speechLang WRITE setSpeechLang NOTIFY tigerenteChanged)
    Q_PROPERTY(QVariantList quickVoices READ quickVoices NOTIFY tigerenteChanged)
    Q_PROPERTY(QVariantList availableVoices READ availableVoices NOTIFY voiceCatalogChanged)
    Q_PROPERTY(QString activeVoiceId READ activeVoiceId WRITE setActiveVoiceId NOTIFY voiceCatalogChanged)
    Q_PROPERTY(QString activeVoiceLabel READ activeVoiceLabel NOTIFY voiceCatalogChanged)
    Q_PROPERTY(double speechRate READ speechRate WRITE setSpeechRate NOTIFY voiceCatalogChanged)
    Q_PROPERTY(QString lastGeneratedWavPath READ lastGeneratedWavPath NOTIFY voiceStateChanged)

public:
    explicit MxVoiceAndTigerente(MxSqliteVault* vault, QObject* parent = nullptr);
    ~MxVoiceAndTigerente() override;

    QString clockLabel() const { return m_clockLabel; }
    bool speaking() const { return m_speaking; }
    bool recording() const { return m_recording; }
    bool recordingClip() const { return m_recordingClip; }
    QString recordingClipSource() const { return m_recordingClipSource; }
    bool downloadingVoice() const { return m_downloadingVoice; }
    QString voiceStatus() const { return m_voiceStatus; }

    bool tigerenteActive() const { return m_tigerenteActive; }
    void setTigerenteActive(bool on);
    bool dwellClickEnabled() const { return m_dwellClickEnabled; }
    void setDwellClickEnabled(bool on);
    int dwellMs() const { return m_dwellMs; }
    void setDwellMs(int ms);
    QString speechLang() const { return m_speechLang; }
    void setSpeechLang(const QString& lang);
    QVariantList quickVoices() const { return m_quickVoices; }

    QVariantList availableVoices() const { return m_availableVoices; }
    QString activeVoiceId() const { return m_activeVoiceId; }
    void setActiveVoiceId(const QString& voiceId);
    QString activeVoiceLabel() const;
    double speechRate() const { return m_speechRate; }
    void setSpeechRate(double rate);
    QString lastGeneratedWavPath() const { return m_lastGeneratedWavPath; }

    Q_INVOKABLE void reloadVoiceCatalog();
    Q_INVOKABLE void previewVoice(const QString& voiceId);
    Q_INVOKABLE void installVoiceModel(const QString& voiceId);
    Q_INVOKABLE QString synthesizeSampleWav(const QString& customText = QString());
    Q_INVOKABLE void toggleAudioClipRecording(const QString& sourceKind = QStringLiteral("mic"));
    Q_INVOKABLE void playLocalAudioFile(const QString& filePath);

    Q_INVOKABLE void speakText(const QString& text, const QString& langOverride = QString());
    Q_INVOKABLE void stopSpeaking();
    Q_INVOKABLE void toggleRecording();
    Q_INVOKABLE void triggerDwellClick(QObject* rootWinObj, double x, double y);
    Q_INVOKABLE bool installDesktopLauncher();

signals:
    void clockChanged();
    void voiceStateChanged();
    void tigerenteChanged();
    void voiceCatalogChanged();
    void transcriptReady(const QString& text);
    void audioClipCaptured(const QString& wavPath, const QString& label);

private:
    void updateClock();
    void rebuildQuickVoices();
    void transcribeWavFile(const QString& wavPath);
    QString loadGeminiKeyFromEnv() const;
    QString piperBinaryPath() const;
    QString voicesDirPath() const;
    QVariantMap findVoiceEntry(const QString& voiceId) const;
    void speakViaPiper(const QString& cleanText, const QVariantMap& voiceEntry);
    void speakViaFallback(const QString& cleanText, const QString& lang);

    MxSqliteVault* m_vault = nullptr;
    QNetworkAccessManager m_net;
    QProcess* m_ttsProc = nullptr;
    QProcess* m_recProc = nullptr;
    QProcess* m_clipProc = nullptr;
    QTimer m_clockTimer;
    QString m_clockLabel;
    bool m_speaking = false;
    bool m_recording = false;
    bool m_recordingClip = false;
    QString m_recordingClipSource;
    QString m_pendingClipPath;
    bool m_downloadingVoice = false;
    QString m_voiceStatus;
    bool m_tigerenteActive = false;
    bool m_dwellClickEnabled = true;
    int m_dwellMs = 1300;
    QString m_speechLang = QStringLiteral("de");
    QVariantList m_quickVoices;
    QVariantList m_availableVoices;
    QString m_activeVoiceId = QStringLiteral("de_DE-thorsten-high");
    double m_speechRate = 1.0;
    QString m_lastGeneratedWavPath;
};

} // namespace mx

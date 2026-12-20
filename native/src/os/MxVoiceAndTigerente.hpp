#pragma once

#include <QObject>
#include <QNetworkAccessManager>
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
    Q_PROPERTY(QString voiceStatus READ voiceStatus NOTIFY voiceStateChanged)
    Q_PROPERTY(bool tigerenteActive READ tigerenteActive WRITE setTigerenteActive NOTIFY tigerenteChanged)
    Q_PROPERTY(bool dwellClickEnabled READ dwellClickEnabled WRITE setDwellClickEnabled NOTIFY tigerenteChanged)
    Q_PROPERTY(int dwellMs READ dwellMs WRITE setDwellMs NOTIFY tigerenteChanged)
    Q_PROPERTY(QString speechLang READ speechLang WRITE setSpeechLang NOTIFY tigerenteChanged)
    Q_PROPERTY(QVariantList quickVoices READ quickVoices NOTIFY tigerenteChanged)

public:
    explicit MxVoiceAndTigerente(MxSqliteVault* vault, QObject* parent = nullptr);
    ~MxVoiceAndTigerente() override;

    QString clockLabel() const { return m_clockLabel; }
    bool speaking() const { return m_speaking; }
    bool recording() const { return m_recording; }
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

    Q_INVOKABLE void speakText(const QString& text, const QString& langOverride = QString());
    Q_INVOKABLE void stopSpeaking();
    Q_INVOKABLE void toggleRecording();
    Q_INVOKABLE void triggerDwellClick(QObject* rootWinObj, double x, double y);
    Q_INVOKABLE bool installDesktopLauncher();

signals:
    void clockChanged();
    void voiceStateChanged();
    void tigerenteChanged();
    void transcriptReady(const QString& text);

private:
    void updateClock();
    void rebuildQuickVoices();
    void transcribeWavFile(const QString& wavPath);
    QString loadGeminiKeyFromEnv() const;

    MxSqliteVault* m_vault = nullptr;
    QNetworkAccessManager m_net;
    QProcess* m_ttsProc = nullptr;
    QProcess* m_recProc = nullptr;
    QTimer m_clockTimer;
    QString m_clockLabel;
    bool m_speaking = false;
    bool m_recording = false;
    QString m_voiceStatus;
    bool m_tigerenteActive = false;
    bool m_dwellClickEnabled = true;
    int m_dwellMs = 1300;
    QString m_speechLang = QStringLiteral("de");
    QVariantList m_quickVoices;
};

} // namespace mx

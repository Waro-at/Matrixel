#pragma once

#include <QObject>
#include <QSocketNotifier>
#include <QString>
#include <QStringList>
#include <sys/types.h>

namespace mx {

/**
 * Echtes Linux-Kernel Pseudo-Terminal (forkpty / /dev/pts/N) ohne Browser/HTTP-Brücke.
 * Null-Polling-Architektur über QSocketNotifier am Non-Blocking Master-FD.
 */
class MxPtyTerminal : public QObject {
    Q_OBJECT
    Q_PROPERTY(QString outputText READ outputText NOTIFY outputChanged)
    Q_PROPERTY(QString ptyDevice READ ptyDevice NOTIFY sessionChanged)
    Q_PROPERTY(int shellPid READ shellPid NOTIFY sessionChanged)
    Q_PROPERTY(bool running READ running NOTIFY sessionChanged)
    Q_PROPERTY(QString currentTitle READ currentTitle NOTIFY titleChanged)

public:
    explicit MxPtyTerminal(QObject* parent = nullptr);
    ~MxPtyTerminal() override;

    QString outputText() const { return m_renderedCache; }
    QString ptyDevice() const { return m_ptyDevice; }
    int shellPid() const { return static_cast<int>(m_childPid); }
    bool running() const { return m_masterFd >= 0 && m_childPid > 0; }
    QString currentTitle() const { return m_currentTitle; }

    Q_INVOKABLE void startShell(const QString& workingDir = QString());
    Q_INVOKABLE void sendCommand(const QString& commandLine);
    Q_INVOKABLE void sendRaw(const QString& rawSequence);
    Q_INVOKABLE void sendCtrlC();
    Q_INVOKABLE void clearScreen();
    Q_INVOKABLE void resizeTerminal(int cols, int rows);
    Q_INVOKABLE QString homePath() const;
    Q_INVOKABLE QString heimatPath() const;
    Q_INVOKABLE QString repoPath() const;

signals:
    void outputChanged();
    void sessionChanged();
    void titleChanged();

private:
    void closePty();
    void onMasterReadable();
    void processIncomingUtf8(const QString& chunk);
    void rebuildCache();

    int m_masterFd {-1};
    pid_t m_childPid {-1};
    QSocketNotifier* m_notifier {nullptr};
    QString m_ptyDevice;
    QString m_currentTitle {QStringLiteral("bash")};
    QByteArray m_utf8Carry;
    QStringList m_lines;
    QString m_currentLine;
    QString m_renderedCache;
    int m_cols {110};
    int m_rows {32};

    enum class EscState { Normal, EscIntro, CsiSeq, OscSeq };
    EscState m_escState {EscState::Normal};
    QString m_csiBuffer;
    QString m_oscBuffer;
};

} // namespace mx

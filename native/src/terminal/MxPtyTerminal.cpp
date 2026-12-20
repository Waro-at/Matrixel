#include "terminal/MxPtyTerminal.hpp"

#include <QByteArray>
#include <QDir>
#include <QFileInfo>

#include <cerrno>
#include <csignal>
#include <cstring>
#include <fcntl.h>
#include <pty.h>
#include <sys/ioctl.h>
#include <sys/wait.h>
#include <termios.h>
#include <unistd.h>

namespace mx {

namespace {
constexpr int kMaxScrollbackLines = 500;
}

MxPtyTerminal::MxPtyTerminal(QObject* parent)
    : QObject(parent) {
    startShell(repoPath());
}

MxPtyTerminal::~MxPtyTerminal() {
    closePty();
}

QString MxPtyTerminal::homePath() const {
    return QDir::homePath();
}

QString MxPtyTerminal::heimatPath() const {
    const QString candidate = QDir::homePath() + QStringLiteral("/Matrixel-Heimat");
    return QFileInfo::exists(candidate) ? candidate : QDir::homePath();
}

QString MxPtyTerminal::repoPath() const {
    const QString candidate = QDir::homePath() + QStringLiteral("/Matrixel");
    return QFileInfo::exists(candidate) ? candidate : QDir::homePath();
}

void MxPtyTerminal::closePty() {
    if (m_notifier) {
        m_notifier->setEnabled(false);
        m_notifier->deleteLater();
        m_notifier = nullptr;
    }
    if (m_masterFd >= 0) {
        ::close(m_masterFd);
        m_masterFd = -1;
    }
    if (m_childPid > 0) {
        ::kill(m_childPid, SIGHUP);
        int status = 0;
        ::waitpid(m_childPid, &status, WNOHANG);
        m_childPid = -1;
    }
}

void MxPtyTerminal::startShell(const QString& workingDir) {
    closePty();
    m_lines.clear();
    m_currentLine.clear();
    m_escState = EscState::Normal;

    struct winsize ws {};
    ws.ws_col = static_cast<unsigned short>(m_cols);
    ws.ws_row = static_cast<unsigned short>(m_rows);

    char ptyNameBuf[256] = {0};
    int masterFd = -1;
    const pid_t pid = ::forkpty(&masterFd, ptyNameBuf, nullptr, &ws);

    if (pid < 0) {
        m_lines.append(QStringLiteral("❌ forkpty() fehlgeschlagen: ") + QString::fromLocal8Bit(::strerror(errno)));
        rebuildCache();
        emit outputChanged();
        emit sessionChanged();
        return;
    }

    if (pid == 0) {
        // Kind-Prozess: Echte interaktive Login-Shell auf Kernel-PTY
        const QString targetDir = (!workingDir.isEmpty() && QFileInfo(workingDir).isDir())
            ? workingDir
            : QDir::homePath();
        const QByteArray dirBytes = targetDir.toLocal8Bit();
        if (::chdir(dirBytes.constData()) != 0) {
            const QByteArray homeBytes = QDir::homePath().toLocal8Bit();
            if (::chdir(homeBytes.constData()) != 0) {}
        }

        ::setenv("TERM", "xterm-256color", 1);
        ::setenv("COLORTERM", "truecolor", 1);
        ::setenv("MATRIXEL_NATIVE_PTY", "1", 1);

        const char* shellEnv = ::getenv("SHELL");
        const char* shellBin = (shellEnv && *shellEnv) ? shellEnv : "/bin/bash";
        ::execlp(shellBin, shellBin, "--rcfile", "/etc/bash.bashrc", "-i", static_cast<char*>(nullptr));
        ::execlp("/bin/bash", "bash", "-i", static_cast<char*>(nullptr));
        ::_exit(127);
    }

    // Eltern-Prozess: Non-blocking Master-FD + 0%-Idle QSocketNotifier
    m_masterFd = masterFd;
    m_childPid = pid;
    m_ptyDevice = QString::fromLocal8Bit(ptyNameBuf);

    const int flags = ::fcntl(m_masterFd, F_GETFL, 0);
    if (flags >= 0) {
        ::fcntl(m_masterFd, F_SETFL, flags | O_NONBLOCK);
    }

    m_notifier = new QSocketNotifier(m_masterFd, QSocketNotifier::Read, this);
    connect(m_notifier, &QSocketNotifier::activated, this, &MxPtyTerminal::onMasterReadable);

    m_lines.append(QStringLiteral("⚡ Matrixel C++20 Kernel-PTY aktiv · %1 · PID %2 · Startordner: %3")
                       .arg(m_ptyDevice)
                       .arg(m_childPid)
                       .arg(workingDir.isEmpty() ? QDir::homePath() : workingDir));
    rebuildCache();
    emit outputChanged();
    emit sessionChanged();
}

void MxPtyTerminal::onMasterReadable() {
    if (m_masterFd < 0) {
        return;
    }

    char buf[8192];
    bool gotAny = false;
    while (true) {
        const ssize_t n = ::read(m_masterFd, buf, sizeof(buf));
        if (n > 0) {
            gotAny = true;
            m_utf8Carry.append(buf, static_cast<qsizetype>(n));
        } else if (n == 0) {
            closePty();
            m_lines.append(QStringLiteral("\n[Prozess beendet — Klicke auf 🔄 Neue Shell zum Neustart]"));
            rebuildCache();
            emit outputChanged();
            emit sessionChanged();
            return;
        } else {
            if (errno == EAGAIN || errno == EWOULDBLOCK) {
                break;
            }
            closePty();
            emit sessionChanged();
            return;
        }
    }

    if (gotAny && !m_utf8Carry.isEmpty()) {
        const QString decoded = QString::fromUtf8(m_utf8Carry);
        m_utf8Carry.clear();
        processIncomingUtf8(decoded);
        rebuildCache();
        emit outputChanged();
    }
}

void MxPtyTerminal::processIncomingUtf8(const QString& chunk) {
    for (int i = 0; i < chunk.size(); ++i) {
        const QChar ch = chunk.at(i);
        const ushort u = ch.unicode();

        if (m_escState == EscState::Normal) {
            if (u == 0x1B) { // ESC
                m_escState = EscState::EscIntro;
                continue;
            }
            if (u == '\r') {
                // Wagenrücklauf: falls danach kein '\n' folgt, überschreibt die Zeile (Fortschrittsbalken/Prompt)
                if (i + 1 < chunk.size() && chunk.at(i + 1) == QLatin1Char('\n')) {
                    continue;
                }
                m_currentLine.clear();
                continue;
            }
            if (u == '\n') {
                m_lines.append(m_currentLine);
                m_currentLine.clear();
                while (m_lines.size() > kMaxScrollbackLines) {
                    m_lines.removeFirst();
                }
                continue;
            }
            if (u == '\b' || u == 0x7F) {
                if (!m_currentLine.isEmpty()) {
                    m_currentLine.chop(1);
                }
                continue;
            }
            if (u == '\a') { // Bell ignorieren
                continue;
            }
            if (u == '\t') {
                m_currentLine.append(QStringLiteral("    "));
                continue;
            }
            if (u >= 0x20) {
                m_currentLine.append(ch);
            }
        } else if (m_escState == EscState::EscIntro) {
            if (ch == QLatin1Char('[')) {
                m_escState = EscState::CsiSeq;
                m_csiBuffer.clear();
            } else if (ch == QLatin1Char(']')) {
                m_escState = EscState::OscSeq;
                m_oscBuffer.clear();
            } else {
                m_escState = EscState::Normal;
            }
        } else if (m_escState == EscState::CsiSeq) {
            m_csiBuffer.append(ch);
            if (u >= 0x40 && u <= 0x7E) {
                // Endzeichen einer CSI-Sequenz (z. B. 'm' für Farbe, 'J' für Clear, 'K' für Zeilenende löschen)
                if (ch == QLatin1Char('J') && m_csiBuffer.contains(QLatin1Char('2'))) {
                    m_lines.clear();
                    m_currentLine.clear();
                } else if (ch == QLatin1Char('K')) {
                    // Erase in line (Prompt-Bereinigung)
                }
                m_escState = EscState::Normal;
            }
        } else if (m_escState == EscState::OscSeq) {
            if (u == 0x07) { // BEL beendet OSC (z. B. Fenstertitel)
                const int semi = m_oscBuffer.indexOf(QLatin1Char(';'));
                if (semi >= 0) {
                    m_currentTitle = m_oscBuffer.mid(semi + 1).trimmed();
                    emit titleChanged();
                }
                m_escState = EscState::Normal;
            } else if (u == 0x1B && i + 1 < chunk.size() && chunk.at(i + 1) == QLatin1Char('\\')) {
                ++i;
                m_escState = EscState::Normal;
            } else {
                m_oscBuffer.append(ch);
            }
        }
    }
}

void MxPtyTerminal::rebuildCache() {
    if (m_lines.isEmpty()) {
        m_renderedCache = m_currentLine;
    } else if (m_currentLine.isEmpty()) {
        m_renderedCache = m_lines.join(QLatin1Char('\n'));
    } else {
        m_renderedCache = m_lines.join(QLatin1Char('\n')) + QLatin1Char('\n') + m_currentLine;
    }
}

void MxPtyTerminal::sendCommand(const QString& commandLine) {
    sendRaw(commandLine + QLatin1Char('\n'));
}

void MxPtyTerminal::sendRaw(const QString& rawSequence) {
    if (m_masterFd < 0) {
        return;
    }
    const QByteArray bytes = rawSequence.toUtf8();
    const ssize_t written = ::write(m_masterFd, bytes.constData(), static_cast<size_t>(bytes.size()));
    (void)written;
}

void MxPtyTerminal::sendCtrlC() {
    sendRaw(QString(QChar(0x03)));
}

void MxPtyTerminal::clearScreen() {
    m_lines.clear();
    m_currentLine.clear();
    rebuildCache();
    emit outputChanged();
    sendRaw(QStringLiteral("\x0c"));
}

void MxPtyTerminal::resizeTerminal(int cols, int rows) {
    if (cols < 20 || rows < 5) {
        return;
    }
    m_cols = cols;
    m_rows = rows;
    if (m_masterFd >= 0) {
        struct winsize ws {};
        ws.ws_col = static_cast<unsigned short>(m_cols);
        ws.ws_row = static_cast<unsigned short>(m_rows);
        (void)::ioctl(m_masterFd, TIOCSWINSZ, &ws);
    }
}

} // namespace mx

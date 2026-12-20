#include "compositor/MxWaylandAppLauncher.hpp"
#include <QProcessEnvironment>
#include <QStandardPaths>
#include <algorithm>

namespace mx {

MxWaylandAppLauncher::MxWaylandAppLauncher(const QString& waylandSocket, QObject* parent)
    : QObject(parent), m_waylandSocket(waylandSocket) {}

MxWaylandAppLauncher::~MxWaylandAppLauncher() {
    terminateAll();
}

int MxWaylandAppLauncher::runningCount() const {
    int count = 0;
    for (const auto& proc : m_processes) {
        if (proc && proc->state() != QProcess::NotRunning) {
            ++count;
        }
    }
    return count;
}

bool MxWaylandAppLauncher::launchApp(const QString& program, const QStringList& args) {
    const QString resolved = QStandardPaths::findExecutable(program);
    if (resolved.isEmpty()) {
        m_lastStatus = QStringLiteral("Programm nicht gefunden: %1").arg(program);
        emit statusChanged();
        return false;
    }

    auto proc = std::make_unique<QProcess>(this);
    QProcessEnvironment env = QProcessEnvironment::systemEnvironment();

    // Zwingt GTK3/GTK4, Qt & LibreOffice direkt in unseren Matrixel-Wayland-Compositor!
    env.insert(QStringLiteral("WAYLAND_DISPLAY"), m_waylandSocket);
    env.insert(QStringLiteral("GDK_BACKEND"), QStringLiteral("wayland"));
    env.insert(QStringLiteral("QT_QPA_PLATFORM"), QStringLiteral("wayland"));
    env.insert(QStringLiteral("MOZ_ENABLE_WAYLAND"), QStringLiteral("1"));
    env.insert(QStringLiteral("SAL_USE_VCLPLUGIN"), QStringLiteral("gtk3"));
    env.remove(QStringLiteral("DISPLAY")); // Kein Ausbrechen auf den alten X11-Desktop!

    proc->setProcessEnvironment(env);
    proc->setProgram(resolved);
    proc->setArguments(args);
    proc->setStandardInputFile(QProcess::nullDevice());

    QProcess* rawPtr = proc.get();
    connect(rawPtr, &QProcess::finished, this, [this]() {
        cleanupFinished();
        emit processesChanged();
    });
    connect(rawPtr, &QProcess::errorOccurred, this, [this, program](QProcess::ProcessError) {
        m_lastStatus = QStringLiteral("Fehler beim Start von %1").arg(program);
        emit statusChanged();
        emit processesChanged();
    });

    proc->start();
    m_lastStatus = QStringLiteral("Echte Linux-App auf %1 gestartet: %2").arg(m_waylandSocket, program);
    m_processes.push_back(std::move(proc));

    emit statusChanged();
    emit processesChanged();
    return true;
}

void MxWaylandAppLauncher::cleanupFinished() {
    m_processes.erase(
        std::remove_if(m_processes.begin(), m_processes.end(),
            [](const std::unique_ptr<QProcess>& p) {
                return !p || p->state() == QProcess::NotRunning;
            }),
        m_processes.end()
    );
}

void MxWaylandAppLauncher::terminateAll() {
    for (auto& proc : m_processes) {
        if (proc && proc->state() != QProcess::NotRunning) {
            proc->terminate();
            if (!proc->waitForFinished(800)) {
                proc->kill();
            }
        }
    }
    m_processes.clear();
}

} // namespace mx

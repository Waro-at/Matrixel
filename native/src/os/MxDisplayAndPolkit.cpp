#include "os/MxDisplayAndPolkit.hpp"

#include <QGuiApplication>
#include <QProcess>
#include <QScreen>
#include <QVariantMap>
#include <QWindow>

namespace mx {

MxDisplayAndPolkit::MxDisplayAndPolkit(QObject* parent) : QObject(parent) {
    connect(qGuiApp, &QGuiApplication::screenAdded, this, [this](QScreen*) { refreshScreens(); });
    connect(qGuiApp, &QGuiApplication::screenRemoved, this, [this](QScreen*) { refreshScreens(); });
    refreshScreens();
}

void MxDisplayAndPolkit::attachMainWindow(QQuickWindow* win) {
    m_window = win;
}

void MxDisplayAndPolkit::refreshScreens() {
    m_screens.clear();
    const auto list = QGuiApplication::screens();
    for (int i = 0; i < list.size(); ++i) {
        const QScreen* s = list.at(i);
        const QRect g = s->geometry();
        QVariantMap m;
        m.insert(QStringLiteral("index"), i);
        m.insert(QStringLiteral("name"), s->name());
        m.insert(QStringLiteral("resolution"), QStringLiteral("%1×%2").arg(g.width()).arg(g.height()));
        m.insert(QStringLiteral("refreshHz"), qRound(s->refreshRate()));
        m.insert(QStringLiteral("scale"), s->devicePixelRatio());
        m.insert(QStringLiteral("summary"),
                 QStringLiteral("🖥️ %1 · %2×%3 @ %4 Hz")
                     .arg(s->name()).arg(g.width()).arg(g.height()).arg(qRound(s->refreshRate())));
        m_screens.push_back(m);
    }
    emit screensChanged();
}

void MxDisplayAndPolkit::moveWindowToScreen(int screenIndex) {
    if (!m_window) return;
    const auto list = QGuiApplication::screens();
    if (screenIndex < 0 || screenIndex >= list.size()) return;
    QScreen* target = list.at(screenIndex);
    m_window->setScreen(target);
    const QRect avail = target->availableGeometry();
    m_window->setPosition(avail.topLeft() + QPoint(30, 30));
}

void MxDisplayAndPolkit::setFullscreenKiosk(bool enabled) {
    if (m_fullscreenKiosk == enabled) return;
    m_fullscreenKiosk = enabled;
    if (m_window) {
        if (enabled) m_window->showFullScreen();
        else m_window->showNormal();
    }
    emit kioskChanged();
}

void MxDisplayAndPolkit::runPolkitSystemCheck() {
    if (m_polkitBusy) return;
    m_polkitBusy = true;
    m_polkitStatus = QStringLiteral("🛡️ Polkit-Autorisierung läuft (System-Dialog)…");
    emit polkitStatusChanged();

    auto* proc = new QProcess(this);
    connect(proc, &QProcess::finished, this, [this, proc](int exitCode, QProcess::ExitStatus) {
        m_polkitBusy = false;
        const QString out = QString::fromUtf8(proc->readAllStandardOutput()).trimmed();
        if (exitCode == 0) {
            m_polkitStatus = QStringLiteral("✅ Polkit verifiziert: ") + (out.isEmpty() ? QStringLiteral("root OK") : out);
        } else {
            m_polkitStatus = QStringLiteral("ℹ️ Polkit abgebrochen / nicht bestätigt (Code %1)").arg(exitCode);
        }
        emit polkitStatusChanged();
        proc->deleteLater();
    });
    proc->start(QStringLiteral("pkexec"), {QStringLiteral("/usr/bin/id"), QStringLiteral("-un")});
}

} // namespace mx

#include "core/MxUmschichtungsController.hpp"
#include <QDir>
#include <QFile>
#include <QLocalSocket>
#include <algorithm>
#include <cmath>
#include <unistd.h>

namespace mx {

MxUmschichtungsController::MxUmschichtungsController(MxSqliteVault* vault, QObject* parent)
    : QObject(parent)
    , m_vault(vault) {
    m_toastTimer.setSingleShot(true);
    m_toastTimer.setInterval(2600);
    connect(&m_toastTimer, &QTimer::timeout, this, [this]() {
        m_osToastMessage.clear();
        emit toastChanged();
    });

    if (m_vault) {
        m_sidebarWidth = std::clamp(m_vault->getSetting(QStringLiteral("ui.sidebarWidth"), QStringLiteral("272")).toInt(), 190, 480);
        m_leftDockRatio = std::clamp(m_vault->getSetting(QStringLiteral("ui.leftDockRatio"), QStringLiteral("0.30")).toDouble(), 0.18, 0.55);
        m_rightDockRatio = std::clamp(m_vault->getSetting(QStringLiteral("ui.rightDockRatio"), QStringLiteral("0.34")).toDouble(), 0.18, 0.60);
        m_chatSnapRatio = std::clamp(m_vault->getSetting(QStringLiteral("ui.chatSnapRatio"), QStringLiteral("0.52")).toDouble(), 0.24, 1.00);
        m_chatSheetCollapsed = (m_vault->getSetting(QStringLiteral("ui.chatSheetCollapsed"), QStringLiteral("1")) == QStringLiteral("1"));
        m_chatPillEdge = m_vault->getSetting(QStringLiteral("ui.chatPillEdge"), QStringLiteral("bottom"));
        if (m_chatPillEdge != QStringLiteral("top") && m_chatPillEdge != QStringLiteral("bottom")
            && m_chatPillEdge != QStringLiteral("left") && m_chatPillEdge != QStringLiteral("right")) {
            m_chatPillEdge = QStringLiteral("bottom");
        }
        m_chatPillRatio = std::clamp(m_vault->getSetting(QStringLiteral("ui.chatPillRatio"), QStringLiteral("0.50")).toDouble(), 0.08, 0.92);
        m_focusMode = m_vault->getSetting(QStringLiteral("ui.focusMode"), QStringLiteral("0")).toInt();
        if (m_focusMode != 0 && m_focusMode != 1 && m_focusMode != 4) m_focusMode = 0;
        m_atelierTabOpen = (m_vault->getSetting(QStringLiteral("ui.atelierTabOpen"), QStringLiteral("1")) == QStringLiteral("1"));
        m_sidebarOpen = (m_vault->getSetting(QStringLiteral("ui.sidebarOpen"), QStringLiteral("1")) == QStringLiteral("1"));
        m_terminalUnlocked = false;
        m_vault->setSetting(QStringLiteral("sec.terminalUnlocked"), QStringLiteral("0"));
    }

    // Wayland-Socket Kollisions- & Stale-Schutz (verhindert SIGABRT/qAbort beim Neustart!)
    const QString runtimeDir = qEnvironmentVariable("XDG_RUNTIME_DIR", QStringLiteral("/run/user/%1").arg(::getuid()));
    for (int idx = 0; idx < 16; ++idx) {
        const QString cand = QStringLiteral("wayland-matrixel-%1").arg(idx);
        const QString sockPath = runtimeDir + QLatin1Char('/') + cand;
        if (!QFile::exists(sockPath)) {
            m_waylandSocketName = cand;
            break;
        }
        QLocalSocket probe;
        probe.connectToServer(sockPath);
        if (probe.waitForConnected(80)) {
            probe.disconnectFromServer();
            continue; // Eine andere Instanz haelt diesen Socket wirklich offen -> naechsten freien Slot nehmen!
        }
        // Verwaister Socket nach Crash/Kill -> sauber wegraeumen
        QFile::remove(sockPath);
        QFile::remove(sockPath + QStringLiteral(".lock"));
        m_waylandSocketName = cand;
        break;
    }
}

void MxUmschichtungsController::setSidebarWidth(int px) {
    const int clamped = std::clamp(px, 190, 480);
    if (m_sidebarWidth == clamped) return;
    m_sidebarWidth = clamped;
    if (m_vault) m_vault->setSetting(QStringLiteral("ui.sidebarWidth"), QString::number(m_sidebarWidth));
    emit layoutChanged();
}

void MxUmschichtungsController::setLeftDockRatio(double ratio) {
    const double c = std::clamp(ratio, 0.18, 0.55);
    if (std::abs(m_leftDockRatio - c) < 0.002) return;
    m_leftDockRatio = c;
    if (m_vault) m_vault->setSetting(QStringLiteral("ui.leftDockRatio"), QString::number(m_leftDockRatio, 'f', 3));
    emit layoutChanged();
}

void MxUmschichtungsController::setRightDockRatio(double ratio) {
    const double c = std::clamp(ratio, 0.18, 0.60);
    if (std::abs(m_rightDockRatio - c) < 0.002) return;
    m_rightDockRatio = c;
    if (m_vault) m_vault->setSetting(QStringLiteral("ui.rightDockRatio"), QString::number(m_rightDockRatio, 'f', 3));
    emit layoutChanged();
}

void MxUmschichtungsController::setChatSnapRatio(double ratio) {
    const double c = std::clamp(ratio, 0.24, 1.00);
    if (std::abs(m_chatSnapRatio - c) < 0.002) return;
    m_chatSnapRatio = c;
    if (m_vault) m_vault->setSetting(QStringLiteral("ui.chatSnapRatio"), QString::number(m_chatSnapRatio, 'f', 3));
    emit layoutChanged();
}

void MxUmschichtungsController::setChatSheetCollapsed(bool collapsed) {
    if (m_chatSheetCollapsed == collapsed) return;
    m_chatSheetCollapsed = collapsed;
    if (m_vault) m_vault->setSetting(QStringLiteral("ui.chatSheetCollapsed"), m_chatSheetCollapsed ? QStringLiteral("1") : QStringLiteral("0"));
    emit layoutChanged();
}

void MxUmschichtungsController::setChatPillEdge(const QString& edge) {
    QString clean = edge;
    if (clean != QStringLiteral("top") && clean != QStringLiteral("bottom")
        && clean != QStringLiteral("left") && clean != QStringLiteral("right")) {
        clean = QStringLiteral("bottom");
    }
    if (m_chatPillEdge == clean) return;
    m_chatPillEdge = clean;
    if (m_vault) m_vault->setSetting(QStringLiteral("ui.chatPillEdge"), m_chatPillEdge);
    emit layoutChanged();
}

void MxUmschichtungsController::setChatPillRatio(double ratio) {
    const double c = std::clamp(ratio, 0.08, 0.92);
    if (std::abs(m_chatPillRatio - c) < 0.001) return;
    m_chatPillRatio = c;
    if (m_vault) m_vault->setSetting(QStringLiteral("ui.chatPillRatio"), QString::number(m_chatPillRatio, 'f', 3));
    emit layoutChanged();
}

void MxUmschichtungsController::snapChatPillToNearestEdge(double normX, double normY) {
    const double nx = std::clamp(normX, 0.0, 1.0);
    const double ny = std::clamp(normY, 0.0, 1.0);
    const double dTop = ny;
    const double dBottom = 1.0 - ny;
    const double dLeft = nx;
    const double dRight = 1.0 - nx;
    const double minD = std::min({dTop, dBottom, dLeft, dRight});
    if (minD == dBottom) setChatPillEdge(QStringLiteral("bottom"));
    else if (minD == dTop) setChatPillEdge(QStringLiteral("top"));
    else if (minD == dLeft) setChatPillEdge(QStringLiteral("left"));
    else setChatPillEdge(QStringLiteral("right"));
    setChatPillRatio(0.5);
}

void MxUmschichtungsController::openAtelierStage() {
    setAtelierTabOpen(true);
    setFocusMode(1);
}

void MxUmschichtungsController::closeAtelierStage() {
    setAtelierTabOpen(false);
    if (m_focusMode == 1) setFocusMode(0);
}

void MxUmschichtungsController::setFocusMode(int mode) {
    int clean = (mode == 1 || mode == 4) ? mode : 0;
    if (m_focusMode == clean) return;
    m_focusMode = clean;
    if (m_vault) m_vault->setSetting(QStringLiteral("ui.focusMode"), QString::number(m_focusMode));
    emit layoutChanged();
}

void MxUmschichtungsController::setAtelierTabOpen(bool open) {
    if (m_atelierTabOpen == open) return;
    m_atelierTabOpen = open;
    if (m_vault) m_vault->setSetting(QStringLiteral("ui.atelierTabOpen"), m_atelierTabOpen ? QStringLiteral("1") : QStringLiteral("0"));
    emit layoutChanged();
}

void MxUmschichtungsController::setSidebarOpen(bool open) {
    if (m_sidebarOpen == open) return;
    m_sidebarOpen = open;
    if (m_vault) m_vault->setSetting(QStringLiteral("ui.sidebarOpen"), m_sidebarOpen ? QStringLiteral("1") : QStringLiteral("0"));
    emit layoutChanged();
}

void MxUmschichtungsController::setActiveTileId(const QString& id) {
    if (m_activeTileId == id) return;
    m_activeTileId = id;
    emit layoutChanged();
}

void MxUmschichtungsController::showOsToast(const QString& msg) {
    m_osToastMessage = msg;
    emit toastChanged();
    m_toastTimer.start();
}

void MxUmschichtungsController::setKiLockRightColumn(bool locked) {
    if (m_kiLockRightColumn == locked) return;
    m_kiLockRightColumn = locked;
    emit securityChanged();
}

void MxUmschichtungsController::setTerminalUnlocked(bool unlocked) {
    if (m_terminalUnlocked == unlocked) return;
    m_terminalUnlocked = unlocked;
    if (m_vault && !m_terminalUnlocked) m_vault->setSetting(QStringLiteral("sec.terminalUnlocked"), QStringLiteral("0"));
    emit securityChanged();
}

} // namespace mx

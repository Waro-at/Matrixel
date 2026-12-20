#include "MxOsToolsEngine.hpp"
#include <QCoreApplication>
#include <QCryptographicHash>
#include <QFile>
#include <QGuiApplication>
#include <QJSEngine>
#include <QKeyEvent>
#include <QProcess>
#include <QThread>
#include <QQuickItem>
#include <QQuickWindow>
#include <QRegularExpression>
#include <QVariantMap>

namespace mx {

MxOsToolsEngine::MxOsToolsEngine(MxSqliteVault* vault, QObject* parent)
    : QObject(parent), m_vault(vault) {
    m_timer.setInterval(1000);
    connect(&m_timer, &QTimer::timeout, this, [this]() {
        if (m_remainingSec > 0) {
            --m_remainingSec;
            if (m_remainingSec == 0) {
                m_timer.stop();
                m_alarmRinging = true;
            }
            emit timerChanged();
        } else {
            m_timer.stop();
        }
    });
}

QString MxOsToolsEngine::timerLabel() const {
    const int mins = m_remainingSec / 60;
    const int secs = m_remainingSec % 60;
    return QStringLiteral("%1:%2")
        .arg(mins, 2, 10, QLatin1Char('0'))
        .arg(secs, 2, 10, QLatin1Char('0'));
}

void MxOsToolsEngine::startTimerMinutes(int minutes, const QString& note) {
    m_remainingSec = qMax(1, minutes) * 60;
    m_timerNote = note;
    m_alarmRinging = false;
    m_timer.start();
    emit timerChanged();
}

void MxOsToolsEngine::stopTimer() {
    m_timer.stop();
    m_remainingSec = 0;
    m_alarmRinging = false;
    emit timerChanged();
}

void MxOsToolsEngine::snooze5Min() {
    m_alarmRinging = false;
    m_remainingSec = 5 * 60;
    m_timer.start();
    emit timerChanged();
}

void MxOsToolsEngine::dismissAlarm() {
    m_alarmRinging = false;
    emit timerChanged();
}

void MxOsToolsEngine::refreshProcesses() {
    QProcess ps;
    ps.start(QStringLiteral("ps"), {QStringLiteral("-eo"), QStringLiteral("pid,pcpu,rss,comm"), QStringLiteral("--sort=-pcpu")});
    ps.waitForFinished(800);
    const QStringList lines = QString::fromUtf8(ps.readAllStandardOutput()).split(QLatin1Char('\n'), Qt::SkipEmptyParts);
    m_processes.clear();
    double sumCpu = 0.0;
    for (int i = 1; i < qMin(lines.size(), 19); ++i) {
        const QStringList cols = lines.at(i).simplified().split(QLatin1Char(' '));
        if (cols.size() < 4) continue;
        const double cpu = cols.at(1).toDouble();
        sumCpu += cpu;
        const double mb = cols.at(2).toLongLong() / 1024.0;
        QVariantMap row;
        row.insert(QStringLiteral("pid"), cols.at(0));
        row.insert(QStringLiteral("cpu"), QString::number(cpu, 'f', 1) + QStringLiteral("%"));
        row.insert(QStringLiteral("ram"), QString::number(mb, 'f', 0) + QStringLiteral(" MB"));
        row.insert(QStringLiteral("name"), cols.mid(3).join(QLatin1Char(' ')));
        m_processes.append(row);
    }
    m_cpuLoad = qMin(100.0, sumCpu / qMax(1, QThread::idealThreadCount()));

    QFile mem(QStringLiteral("/proc/meminfo"));
    if (mem.open(QIODevice::ReadOnly)) {
        qint64 totalKb = 0, availKb = 0;
        for (const QByteArray& line : mem.readAll().split('\n')) {
            if (line.startsWith("MemTotal:")) totalKb = line.simplified().split(' ').value(1).toLongLong();
            else if (line.startsWith("MemAvailable:")) availKb = line.simplified().split(' ').value(1).toLongLong();
        }
        if (totalKb > 0) {
            const double usedGb = (totalKb - availKb) / (1024.0 * 1024.0);
            const double totGb = totalKb / (1024.0 * 1024.0);
            m_ramSummary = QStringLiteral("%1 / %2 GB").arg(usedGb, 0, 'f', 1).arg(totGb, 0, 'f', 1);
        }
    }
    emit processesChanged();
}

QString MxOsToolsEngine::evaluateCalc(const QString& expression) {
    QString expr = expression.trimmed();
    expr.replace(QLatin1Char(','), QLatin1Char('.'));
    expr.replace(QStringLiteral("×"), QStringLiteral("*"));
    expr.replace(QStringLiteral("÷"), QStringLiteral("/"));
    static const QRegularExpression safeRe(QStringLiteral("^[0-9+\\-*/().%\\s]+$"));
    if (expr.isEmpty() || !safeRe.match(expr).hasMatch()) return QStringLiteral("Fehler");

    QJSEngine js;
    const QJSValue res = js.evaluate(expr);
    if (res.isError() || !res.isNumber()) return QStringLiteral("Fehler");
    const QString formatted = QString::number(res.toNumber(), 'g', 12);

    QVariantMap entry;
    entry.insert(QStringLiteral("expr"), expression.trimmed());
    entry.insert(QStringLiteral("result"), formatted);
    m_calcHistory.prepend(entry);
    while (m_calcHistory.size() > 25) m_calcHistory.removeLast();
    emit calcChanged();
    return formatted;
}

void MxOsToolsEngine::clearCalcHistory() {
    m_calcHistory.clear();
    emit calcChanged();
}

void MxOsToolsEngine::setMagnifierActive(bool on) {
    if (m_magnifierActive == on) return;
    m_magnifierActive = on;
    emit accessibilityChanged();
}

void MxOsToolsEngine::setMagnifierZoom(double z) {
    m_magnifierZoom = qBound(1.2, z, 2.5);
    emit accessibilityChanged();
}

void MxOsToolsEngine::setVirtualKeyboardVisible(bool v) {
    if (m_vkVisible == v) return;
    m_vkVisible = v;
    emit accessibilityChanged();
}

bool MxOsToolsEngine::hasPinConfigured() const {
    return m_vault && !m_vault->getSetting(QStringLiteral("os.appLockHash")).isEmpty();
}

void MxOsToolsEngine::configurePin(const QString& pin) {
    if (!m_vault) return;
    if (pin.trimmed().isEmpty()) {
        m_vault->setSetting(QStringLiteral("os.appLockHash"), QString());
        m_locked = false;
    } else {
        const QByteArray h = QCryptographicHash::hash(pin.trimmed().toUtf8(), QCryptographicHash::Sha256).toHex();
        m_vault->setSetting(QStringLiteral("os.appLockHash"), QString::fromLatin1(h));
    }
    emit lockChanged();
}

void MxOsToolsEngine::lockNow() {
    if (!hasPinConfigured()) return;
    m_locked = true;
    emit lockChanged();
}

bool MxOsToolsEngine::unlockWithPin(const QString& pin) {
    if (!m_vault) return true;
    const QString stored = m_vault->getSetting(QStringLiteral("os.appLockHash"));
    const QString check = QString::fromLatin1(QCryptographicHash::hash(pin.trimmed().toUtf8(), QCryptographicHash::Sha256).toHex());
    if (stored.isEmpty() || stored == check) {
        m_locked = false;
        emit lockChanged();
        return true;
    }
    return false;
}

void MxOsToolsEngine::sendVirtualKey(const QString& keyToken) {
    QWindow* win = QGuiApplication::focusWindow();
    if (!win) return;
    QObject* target = win->focusObject() ? win->focusObject() : win;
    if (keyToken == QStringLiteral("BACKSPACE")) {
        QKeyEvent ev(QEvent::KeyPress, Qt::Key_Backspace, Qt::NoModifier);
        QCoreApplication::sendEvent(target, &ev);
    } else if (keyToken == QStringLiteral("ENTER")) {
        QKeyEvent ev(QEvent::KeyPress, Qt::Key_Return, Qt::NoModifier, QStringLiteral("\n"));
        QCoreApplication::sendEvent(target, &ev);
    } else if (keyToken == QStringLiteral("SPACE")) {
        QKeyEvent ev(QEvent::KeyPress, Qt::Key_Space, Qt::NoModifier, QStringLiteral(" "));
        QCoreApplication::sendEvent(target, &ev);
    } else {
        QKeyEvent ev(QEvent::KeyPress, 0, Qt::NoModifier, keyToken);
        QCoreApplication::sendEvent(target, &ev);
    }
}

} // namespace mx

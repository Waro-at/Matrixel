#include "config/MxRootBroker.hpp"

#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QProcess>
#include <QRegularExpression>
#include <QUuid>
#include <atomic>
#include <sys/mman.h>

namespace mx {

MxRootBroker::MxRootBroker(QObject* parent) : QObject(parent) {
    m_tickTimer.setInterval(1000);
    connect(&m_tickTimer, &QTimer::timeout, this, [this]() {
        if (m_remainingSec > 0) {
            --m_remainingSec;
            if (m_remainingSec <= 0) {
                lockRootNow();
                return;
            }
            emit authChanged();
        }
    });
    loadBackupsIndex();
    refreshSystemState();
}

MxRootBroker::~MxRootBroker() {
    wipePassword();
}

void MxRootBroker::secureZero(void* ptr, size_t len) {
    if (!ptr || len == 0) return;
    volatile unsigned char* p = static_cast<volatile unsigned char*>(ptr);
    while (len-- > 0) {
        *p++ = 0;
    }
    std::atomic_signal_fence(std::memory_order_seq_cst);
}

void MxRootBroker::wipePassword() {
    if (!m_lockedPass.isEmpty()) {
        secureZero(m_lockedPass.data(), static_cast<size_t>(m_lockedPass.size()));
        if (m_isMlocked) {
            ::munlock(m_lockedPass.constData(), static_cast<size_t>(m_lockedPass.size()));
            m_isMlocked = false;
        }
        m_lockedPass.clear();
    }
    m_remainingSec = 0;
    m_tickTimer.stop();
}

QString MxRootBroker::readTrimmedFile(const QString& path) {
    QFile f(path);
    if (!f.open(QIODevice::ReadOnly | QIODevice::Text)) return {};
    return QString::fromUtf8(f.readAll()).trimmed();
}

bool MxRootBroker::isSafeIdentifier(const QString& token) {
    static const QRegularExpression re(QStringLiteral("^[A-Za-z0-9_.@-]{1,96}$"));
    return re.match(token).hasMatch();
}

QString MxRootBroker::backupDir() const {
    const QString p = QDir::homePath() + QStringLiteral("/.local/share/matrixel/root-backups");
    QDir().mkpath(p);
    QFile::setPermissions(p, QFileDevice::ReadOwner | QFileDevice::WriteOwner | QFileDevice::ExeOwner);
    return p;
}

bool MxRootBroker::unlockRoot(const QString& password, int durationMinutes) {
    wipePassword();
    if (password.isEmpty()) {
        m_statusText = QStringLiteral("⚠️ Bitte Sudo-Passwort eingeben.");
        emit statusChanged();
        return false;
    }

    QByteArray candidate = password.toUtf8();
    QProcess proc;
    proc.start(QStringLiteral("sudo"), {QStringLiteral("-S"), QStringLiteral("-k"), QStringLiteral("-p"), QString(), QStringLiteral("true")});
    if (!proc.waitForStarted(3000)) {
        secureZero(candidate.data(), static_cast<size_t>(candidate.size()));
        m_statusText = QStringLiteral("⚠️ sudo konnte nicht gestartet werden.");
        emit statusChanged();
        return false;
    }
    proc.write(candidate);
    proc.write("\n");
    proc.closeWriteChannel();
    proc.waitForFinished(5000);

    if (proc.exitStatus() != QProcess::NormalExit || proc.exitCode() != 0) {
        secureZero(candidate.data(), static_cast<size_t>(candidate.size()));
        m_statusText = QStringLiteral("❌ Sudo-Freigabe abgelehnt (Passwort falsch oder keine Berechtigung).");
        emit statusChanged();
        emit authChanged();
        return false;
    }

    m_lockedPass = candidate;
    secureZero(candidate.data(), static_cast<size_t>(candidate.size()));
    if (!m_lockedPass.isEmpty()) {
        m_isMlocked = (::mlock(m_lockedPass.constData(), static_cast<size_t>(m_lockedPass.size())) == 0);
    }
    const int mins = std::clamp(durationMinutes, 1, 60);
    m_remainingSec = mins * 60;
    m_tickTimer.start();

    m_statusText = m_isMlocked
        ? QStringLiteral("🔓 Root-RAM-Tresor aktiv (%1 Min. · mlock gegen Swap geschützt)").arg(mins)
        : QStringLiteral("🔓 Root-RAM-Tresor aktiv (%1 Min. · nur im flüchtigen RAM)").arg(mins);
    emit authChanged();
    emit statusChanged();
    refreshSystemState();
    return true;
}

void MxRootBroker::lockRootNow() {
    wipePassword();
    QProcess::execute(QStringLiteral("sudo"), {QStringLiteral("-k")});
    m_statusText = QStringLiteral("🔒 Root-Tresor gesperrt · Passwort per Zero-Wipe aus RAM gelöscht.");
    emit authChanged();
    emit statusChanged();
}

bool MxRootBroker::runSudoCommand(const QStringList& args, QString* stdOut, QString* stdErr, int timeoutMs) {
    if (!unlocked()) {
        m_statusText = QStringLiteral("🔒 Aktion benötigt Root-Freigabe – bitte zuerst Sudo-Tresor entsperren.");
        emit statusChanged();
        return false;
    }
    QProcess proc;
    QStringList fullArgs{QStringLiteral("-S"), QStringLiteral("-k"), QStringLiteral("-p"), QString()};
    fullArgs.append(args);
    proc.start(QStringLiteral("sudo"), fullArgs);
    if (!proc.waitForStarted(3000)) return false;
    proc.write(m_lockedPass);
    proc.write("\n");
    proc.closeWriteChannel();
    if (!proc.waitForFinished(timeoutMs)) {
        proc.kill();
        return false;
    }
    if (stdOut) *stdOut = QString::fromUtf8(proc.readAllStandardOutput()).trimmed();
    if (stdErr) *stdErr = QString::fromUtf8(proc.readAllStandardError()).trimmed();
    return proc.exitStatus() == QProcess::NormalExit && proc.exitCode() == 0;
}

QString MxRootBroker::createEtcBackup(const QString& targetPath, const QString& reason) {
    QFile src(targetPath);
    if (!src.exists()) return {};
    QByteArray raw;
    if (src.open(QIODevice::ReadOnly)) {
        raw = src.readAll();
        src.close();
    } else if (unlocked()) {
        QString out;
        if (runSudoCommand({QStringLiteral("cat"), targetPath}, &out)) raw = out.toUtf8() + '\n';
    }
    if (raw.isEmpty() && QFileInfo(targetPath).size() > 0) return {};

    const QString id = QDateTime::currentDateTime().toString(QStringLiteral("yyyyMMdd-HHmmss")) +
                       QStringLiteral("-") + QUuid::createUuid().toString(QUuid::Id128).left(6);
    const QString bakFile = backupDir() + QLatin1Char('/') + id + QStringLiteral(".bak");
    QFile out(bakFile);
    if (!out.open(QIODevice::WriteOnly | QIODevice::Truncate)) return {};
    out.write(raw);
    out.close();
    QFile::setPermissions(bakFile, QFileDevice::ReadOwner | QFileDevice::WriteOwner);

    QVariantMap entry{
        {QStringLiteral("id"), id},
        {QStringLiteral("targetPath"), targetPath},
        {QStringLiteral("reason"), reason},
        {QStringLiteral("createdAt"), QDateTime::currentDateTime().toString(QStringLiteral("dd.MM.yyyy HH:mm:ss"))},
        {QStringLiteral("backupFile"), bakFile}
    };
    m_backups.prepend(entry);
    while (m_backups.size() > 40) m_backups.removeLast();

    QFile idx(backupDir() + QStringLiteral("/index.json"));
    if (idx.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
        idx.write(QJsonDocument(QJsonArray::fromVariantList(m_backups)).toJson(QJsonDocument::Indented));
        idx.close();
        QFile::setPermissions(idx.fileName(), QFileDevice::ReadOwner | QFileDevice::WriteOwner);
    }
    emit backupsChanged();
    return id;
}

void MxRootBroker::loadBackupsIndex() {
    QFile idx(backupDir() + QStringLiteral("/index.json"));
    if (idx.open(QIODevice::ReadOnly)) {
        m_backups = QJsonDocument::fromJson(idx.readAll()).array().toVariantList();
    }
}

bool MxRootBroker::writeRootFileAtomic(const QString& targetPath, const QByteArray& content, const QString& modeOctal, const QString& reason) {
    if (!unlocked()) return false;
    createEtcBackup(targetPath, reason);

    const QString tmpPath = backupDir() + QStringLiteral("/stage-") + QUuid::createUuid().toString(QUuid::Id128).left(8) + QStringLiteral(".tmp");
    QFile tmp(tmpPath);
    if (!tmp.open(QIODevice::WriteOnly | QIODevice::Truncate)) return false;
    tmp.write(content);
    tmp.flush();
    tmp.close();
    QFile::setPermissions(tmpPath, QFileDevice::ReadOwner | QFileDevice::WriteOwner);

    QString err;
    const bool ok = runSudoCommand({QStringLiteral("install"), QStringLiteral("-D"), QStringLiteral("-m"), modeOctal, tmpPath, targetPath}, nullptr, &err);
    QFile::remove(tmpPath);
    if (!ok) {
        m_statusText = QStringLiteral("⚠️ Schreiben nach %1 fehlgeschlagen: %2").arg(targetPath, err);
        emit statusChanged();
    }
    return ok;
}

void MxRootBroker::refreshSystemState() {
    m_kernelRelease = readTrimmedFile(QStringLiteral("/proc/sys/kernel/osrelease"));
    const QString upRaw = readTrimmedFile(QStringLiteral("/proc/uptime")).section(QLatin1Char(' '), 0, 0);
    const qint64 upSec = static_cast<qint64>(upRaw.toDouble());
    m_uptimeText = QStringLiteral("%1 Std. %2 Min.").arg(upSec / 3600).arg((upSec % 3600) / 60);

    m_hostname = readTrimmedFile(QStringLiteral("/etc/hostname"));
    bool okSwap = false;
    const int sw = readTrimmedFile(QStringLiteral("/proc/sys/vm/swappiness")).toInt(&okSwap);
    if (okSwap) m_swappiness = sw;

    bool okIno = false;
    const int ino = readTrimmedFile(QStringLiteral("/proc/sys/fs/inotify/max_user_watches")).toInt(&okIno);
    if (okIno) m_inotifyWatches = ino;

    struct SvcDef { const char* unit; const char* title; const char* icon; };
    static const SvcDef kUnits[] = {
        {"matrixel.service",   "Matrixel Hintergrund-Dienst", "🦉"},
        {"ssh.service",        "OpenSSH Fernwartung",         "🔐"},
        {"tailscaled.service", "Tailscale Weltweit-Netz",     "🌍"},
        {"cups.service",       "CUPS Drucksystem (PIXMA)",    "🖨️"},
        {"bluetooth.service",  "BlueZ Bluetooth-Dienst",      "🎧"}
    };
    QVariantList list;
    for (const auto& u : kUnits) {
        const QString unit = QString::fromLatin1(u.unit);
        QProcess pAct;
        pAct.start(QStringLiteral("systemctl"), {QStringLiteral("is-active"), unit});
        pAct.waitForFinished(1200);
        const QString actState = QString::fromUtf8(pAct.readAllStandardOutput()).trimmed();

        QProcess pEn;
        pEn.start(QStringLiteral("systemctl"), {QStringLiteral("is-enabled"), unit});
        pEn.waitForFinished(1200);
        const QString enState = QString::fromUtf8(pEn.readAllStandardOutput()).trimmed();

        list.append(QVariantMap{
            {QStringLiteral("unit"), unit},
            {QStringLiteral("title"), QString::fromUtf8(u.title)},
            {QStringLiteral("icon"), QString::fromUtf8(u.icon)},
            {QStringLiteral("running"), actState == QStringLiteral("active")},
            {QStringLiteral("autostart"), enState == QStringLiteral("enabled")},
            {QStringLiteral("stateText"), actState.isEmpty() ? QStringLiteral("unbekannt") : actState}
        });
    }
    m_services = list;

    if (unlocked()) {
        QString ufwOut;
        if (runSudoCommand({QStringLiteral("ufw"), QStringLiteral("status")}, &ufwOut, nullptr, 3000)) {
            m_ufwActive = ufwOut.contains(QStringLiteral("Status: active"), Qt::CaseInsensitive) ||
                          ufwOut.contains(QStringLiteral("Status: aktiv"), Qt::CaseInsensitive);
        }
    }
    emit systemStateChanged();
}

bool MxRootBroker::setSystemHostname(const QString& newHostname) {
    const QString clean = newHostname.trimmed();
    if (!isSafeIdentifier(clean)) {
        m_statusText = QStringLiteral("⚠️ Ungültiger Hostname (nur Buchstaben, Ziffern, Bindestrich).");
        emit statusChanged();
        return false;
    }
    createEtcBackup(QStringLiteral("/etc/hostname"), QStringLiteral("Hostname ändern -> ") + clean);
    QString err;
    if (!runSudoCommand({QStringLiteral("hostnamectl"), QStringLiteral("set-hostname"), clean}, nullptr, &err)) {
        m_statusText = QStringLiteral("⚠️ hostnamectl fehlgeschlagen: %1").arg(err);
        emit statusChanged();
        return false;
    }
    m_statusText = QStringLiteral("✅ Hostname auf „%1“ gesetzt (Backup unter root-backups gesichert).").arg(clean);
    emit statusChanged();
    refreshSystemState();
    return true;
}

bool MxRootBroker::setKernelSysctlInt(const QString& sysctlKey, int value) {
    if (!isSafeIdentifier(sysctlKey)) return false;
    const QString kv = QStringLiteral("%1=%2").arg(sysctlKey).arg(value);
    QString err;
    if (!runSudoCommand({QStringLiteral("sysctl"), QStringLiteral("-w"), kv}, nullptr, &err)) {
        m_statusText = QStringLiteral("⚠️ sysctl %1 fehlgeschlagen: %2").arg(kv, err);
        emit statusChanged();
        return false;
    }

    const QString confPath = QStringLiteral("/etc/sysctl.d/99-matrixel.conf");
    QStringList lines;
    const QString existing = readTrimmedFile(confPath);
    bool replaced = false;
    if (!existing.isEmpty()) {
        for (const QString& ln : existing.split(QLatin1Char('\n'))) {
            if (ln.trimmed().startsWith(sysctlKey + QLatin1Char('=')) || ln.trimmed().startsWith(sysctlKey + QStringLiteral(" ="))) {
                lines.append(kv);
                replaced = true;
            } else {
                lines.append(ln);
            }
        }
    }
    if (!replaced) lines.append(kv);
    writeRootFileAtomic(confPath, (lines.join(QLatin1Char('\n')) + QLatin1Char('\n')).toUtf8(),
                        QStringLiteral("0644"), QStringLiteral("Kernel-Parameter ") + kv);

    m_statusText = QStringLiteral("✅ Kernel-Wert %1 live gesetzt & dauerhaft in 99-matrixel.conf verankert.").arg(kv);
    emit statusChanged();
    refreshSystemState();
    return true;
}

bool MxRootBroker::setSystemdServiceState(const QString& unitName, bool shouldRun, bool autostart) {
    if (!isSafeIdentifier(unitName)) return false;
    QString err;
    const QString actCmd = shouldRun ? QStringLiteral("start") : QStringLiteral("stop");
    const QString enCmd  = autostart ? QStringLiteral("enable") : QStringLiteral("disable");
    const bool ok1 = runSudoCommand({QStringLiteral("systemctl"), actCmd, unitName}, nullptr, &err);
    const bool ok2 = runSudoCommand({QStringLiteral("systemctl"), enCmd, unitName}, nullptr, &err);
    m_statusText = (ok1 && ok2)
        ? QStringLiteral("✅ Dienst %1 aktualisiert (%2 / %3).").arg(unitName, actCmd, enCmd)
        : QStringLiteral("⚠️ Dienst %1 Rückmeldung: %2").arg(unitName, err);
    emit statusChanged();
    refreshSystemState();
    return ok1;
}

bool MxRootBroker::setUfwEnabled(bool enabled) {
    QString err;
    const QString sub = enabled ? QStringLiteral("enable") : QStringLiteral("disable");
    const bool ok = runSudoCommand({QStringLiteral("ufw"), QStringLiteral("--force"), sub}, nullptr, &err);
    m_statusText = ok
        ? QStringLiteral("✅ Linux-Firewall (UFW): %1.").arg(enabled ? QStringLiteral("aktiviert") : QStringLiteral("deaktiviert"))
        : QStringLiteral("⚠️ UFW nicht verfügbar oder Fehler: %1").arg(err);
    emit statusChanged();
    refreshSystemState();
    return ok;
}

bool MxRootBroker::restoreRootBackup(const QString& backupId) {
    if (!unlocked()) return false;
    for (const QVariant& v : m_backups) {
        const QVariantMap m = v.toMap();
        if (m.value(QStringLiteral("id")).toString() != backupId) continue;
        const QString bakFile = m.value(QStringLiteral("backupFile")).toString();
        const QString target  = m.value(QStringLiteral("targetPath")).toString();
        if (!QFile::exists(bakFile) || target.isEmpty()) return false;
        QString err;
        const bool ok = runSudoCommand({QStringLiteral("install"), QStringLiteral("-m"), QStringLiteral("0644"), bakFile, target}, nullptr, &err);
        m_statusText = ok
            ? QStringLiteral("⏪ Systemdatei %1 aus Backup %2 wiederhergestellt.").arg(target, backupId)
            : QStringLiteral("⚠️ Wiederherstellung fehlgeschlagen: %1").arg(err);
        emit statusChanged();
        refreshSystemState();
        return ok;
    }
    return false;
}

} // namespace mx

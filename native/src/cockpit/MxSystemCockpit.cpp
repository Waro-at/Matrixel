#include "cockpit/MxSystemCockpit.hpp"

#include <QDBusConnection>
#include <QDBusInterface>
#include <QDBusReply>
#include <QDir>
#include <QFile>
#include <QHostAddress>
#include <QNetworkInterface>
#include <QProcess>
#include <QRegularExpression>
#include <QSysInfo>
#include <QTcpSocket>
#include <QThread>
#include <QUdpSocket>
#include <QVariant>

#include <cmath>

namespace mx {

namespace {
QString readFirstLineTrimmed(const QString& filePath) {
    QFile f(filePath);
    if (!f.open(QIODevice::ReadOnly | QIODevice::Text)) {
        return {};
    }
    return QString::fromUtf8(f.readLine()).trimmed();
}
} // namespace

MxSystemCockpit::MxSystemCockpit(QObject* parent)
    : QObject(parent)
    , m_cpuCores(qMax(1, QThread::idealThreadCount()))
    , m_kernelLabel(QSysInfo::prettyProductName() + QStringLiteral(" · Linux ") + QSysInfo::kernelVersion()) {

    discoverPrimaryGpuSysfs();
    updateKernelTelemetry();
    refreshDBusState();
    refreshTailscaleInterface();
    refreshAudioAsync();
    probeHeimPi();

    // Live-D-Bus-Signal von NetworkManager abonnieren (0 Polling für Kabel/WLAN-Wechsel!)
    QDBusConnection::systemBus().connect(
        QStringLiteral("org.freedesktop.NetworkManager"),
        QStringLiteral("/org/freedesktop/NetworkManager"),
        QStringLiteral("org.freedesktop.DBus.Properties"),
        QStringLiteral("PropertiesChanged"),
        this,
        SLOT(onDBusPropertiesChanged(QString, QVariantMap, QStringList))
    );

    connect(&m_telemetryTimer, &QTimer::timeout, this, &MxSystemCockpit::updateKernelTelemetry);
    m_telemetryTimer.start(1000);

    connect(&m_networkTimer, &QTimer::timeout, this, [this]() {
        refreshTailscaleInterface();
        refreshAudioAsync();
        probeHeimPi();
    });
    m_networkTimer.start(8000);
}

void MxSystemCockpit::discoverPrimaryGpuSysfs() {
    QDir drmDir(QStringLiteral("/sys/class/drm"));
    const QStringList cards = drmDir.entryList({QStringLiteral("card*")}, QDir::Dirs | QDir::NoDotAndDotDot);

    uint64_t bestVram = 0;
    for (const QString& card : cards) {
        if (card.contains(QLatin1Char('-'))) {
            continue; // Connector-Einträge wie card1-DP-1 überspringen
        }
        const QString devPath = drmDir.filePath(card + QStringLiteral("/device"));
        const uint64_t vramTotal = readFirstLineTrimmed(devPath + QStringLiteral("/mem_info_vram_total")).toULongLong();
        if (vramTotal >= bestVram && QFile::exists(devPath + QStringLiteral("/gpu_busy_percent"))) {
            bestVram = vramTotal;
            m_gpuDeviceDir = devPath;
        }
    }

    if (!m_gpuDeviceDir.isEmpty()) {
        m_vramTotalGb = std::round((static_cast<double>(bestVram) / (1024.0 * 1024.0 * 1024.0)) * 10.0) / 10.0;
        const QString ueventPath = m_gpuDeviceDir + QStringLiteral("/uevent");
        QFile uf(ueventPath);
        QString pciId;
        if (uf.open(QIODevice::ReadOnly | QIODevice::Text)) {
            const QString content = QString::fromUtf8(uf.readAll());
            for (const QString& line : content.split(QLatin1Char('\n'))) {
                if (line.startsWith(QStringLiteral("PCI_ID="))) {
                    pciId = line.mid(7).trimmed();
                }
            }
        }
        if (pciId.compare(QStringLiteral("1002:7550"), Qt::CaseInsensitive) == 0) {
            m_gpuLabel = QStringLiteral("AMD Radeon RX 9070 XT (%1 GB)").arg(m_vramTotalGb, 0, 'f', 0);
        } else if (m_vramTotalGb >= 1.0) {
            m_gpuLabel = QStringLiteral("DRM Vulkan GPU (%1 GB VRAM)").arg(m_vramTotalGb, 0, 'f', 1);
        }

        QDir hwmonRoot(m_gpuDeviceDir + QStringLiteral("/hwmon"));
        const QStringList hwmons = hwmonRoot.entryList({QStringLiteral("hwmon*")}, QDir::Dirs | QDir::NoDotAndDotDot);
        if (!hwmons.isEmpty()) {
            const QString cand = hwmonRoot.filePath(hwmons.first() + QStringLiteral("/temp1_input"));
            if (QFile::exists(cand)) {
                m_gpuTempFile = cand;
            }
        }
    }
}

void MxSystemCockpit::updateKernelTelemetry() {
    // 1) CPU-Auslastung aus /proc/stat Delta
    {
        QFile statFile(QStringLiteral("/proc/stat"));
        if (statFile.open(QIODevice::ReadOnly | QIODevice::Text)) {
            const QString firstLine = QString::fromUtf8(statFile.readLine());
            const QStringList parts = firstLine.simplified().split(QLatin1Char(' '));
            if (parts.size() >= 8 && parts.at(0) == QStringLiteral("cpu")) {
                uint64_t user = parts.at(1).toULongLong();
                uint64_t nice = parts.at(2).toULongLong();
                uint64_t system = parts.at(3).toULongLong();
                uint64_t idle = parts.at(4).toULongLong();
                uint64_t iowait = parts.at(5).toULongLong();
                uint64_t irq = parts.at(6).toULongLong();
                uint64_t softirq = parts.at(7).toULongLong();

                const uint64_t idleAll = idle + iowait;
                const uint64_t total = user + nice + system + idleAll + irq + softirq;
                const uint64_t totalDiff = total - m_prevCpuTotal;
                const uint64_t idleDiff = idleAll - m_prevCpuIdle;
                if (m_prevCpuTotal > 0 && totalDiff > 0) {
                    m_cpuPercent = static_cast<int>(std::clamp<uint64_t>(
                        ((totalDiff - idleDiff) * 100ULL) / totalDiff, 0ULL, 100ULL));
                }
                m_prevCpuTotal = total;
                m_prevCpuIdle = idleAll;
            }
        }
    }

    // 2) RAM aus /proc/meminfo
    {
        QFile memFile(QStringLiteral("/proc/meminfo"));
        if (memFile.open(QIODevice::ReadOnly | QIODevice::Text)) {
            uint64_t memTotalKb = 0;
            uint64_t memAvailKb = 0;
            const QStringList memLines = QString::fromUtf8(memFile.readAll()).split(QLatin1Char('\n'));
            for (const QString& line : memLines) {
                if (line.startsWith(QStringLiteral("MemTotal:"))) {
                    memTotalKb = line.simplified().split(QLatin1Char(' ')).value(1).toULongLong();
                } else if (line.startsWith(QStringLiteral("MemAvailable:"))) {
                    memAvailKb = line.simplified().split(QLatin1Char(' ')).value(1).toULongLong();
                }
                if (memTotalKb > 0 && memAvailKb > 0) {
                    break;
                }
            }
            if (memTotalKb > 0) {
                const uint64_t usedKb = (memTotalKb > memAvailKb) ? (memTotalKb - memAvailKb) : 0;
                m_ramTotalGb = std::round((static_cast<double>(memTotalKb) / (1024.0 * 1024.0)) * 10.0) / 10.0;
                m_ramUsedGb = std::round((static_cast<double>(usedKb) / (1024.0 * 1024.0)) * 10.0) / 10.0;
                m_ramPercent = static_cast<int>((usedKb * 100ULL) / memTotalKb);
            }
        }
    }

    // 3) GPU Sysfs (AMD/DRM direkt aus dem Kernel)
    if (!m_gpuDeviceDir.isEmpty()) {
        m_gpuPercent = readFirstLineTrimmed(m_gpuDeviceDir + QStringLiteral("/gpu_busy_percent")).toInt();
        const uint64_t vramUsed = readFirstLineTrimmed(m_gpuDeviceDir + QStringLiteral("/mem_info_vram_used")).toULongLong();
        m_vramUsedGb = std::round((static_cast<double>(vramUsed) / (1024.0 * 1024.0 * 1024.0)) * 100.0) / 100.0;
        if (!m_gpuTempFile.isEmpty()) {
            m_gpuTempC = readFirstLineTrimmed(m_gpuTempFile).toInt() / 1000;
        }
    }

    emit telemetryChanged();
}

void MxSystemCockpit::onDBusPropertiesChanged(const QString&, const QVariantMap&, const QStringList&) {
    refreshDBusState();
}

void MxSystemCockpit::refreshDBusState() {
    QDBusInterface nmIface(
        QStringLiteral("org.freedesktop.NetworkManager"),
        QStringLiteral("/org/freedesktop/NetworkManager"),
        QStringLiteral("org.freedesktop.NetworkManager"),
        QDBusConnection::systemBus()
    );

    if (nmIface.isValid()) {
        const uint conn = nmIface.property("Connectivity").toUInt();
        const QString type = nmIface.property("PrimaryConnectionType").toString();
        const QString medium = type.contains(QStringLiteral("wireless"))
            ? QStringLiteral("WLAN")
            : (type.contains(QStringLiteral("ethernet")) ? QStringLiteral("LAN-Ethernet") : type);
        if (conn == 4) {
            m_networkStatus = QStringLiteral("🟢 Verbunden (%1 · Vollzugriff via QtDBus)").arg(medium.isEmpty() ? QStringLiteral("Aktiv") : medium);
        } else if (conn >= 2) {
            m_networkStatus = QStringLiteral("🟡 Eingeschränkt (%1)").arg(medium);
        } else {
            m_networkStatus = QStringLiteral("🔴 Offline (QtDBus)");
        }
    } else {
        m_networkStatus = QStringLiteral("⚪ NetworkManager D-Bus nicht aktiv");
    }

    QDBusInterface ppIface(
        QStringLiteral("org.freedesktop.UPower.PowerProfiles"),
        QStringLiteral("/org/freedesktop/UPower/PowerProfiles"),
        QStringLiteral("org.freedesktop.UPower.PowerProfiles"),
        QDBusConnection::systemBus()
    );
    if (ppIface.isValid()) {
        const QString prof = ppIface.property("ActiveProfile").toString();
        if (!prof.isEmpty()) {
            m_powerProfile = prof;
        }
    }

    emit dbusStateChanged();
}

void MxSystemCockpit::setPowerProfile(const QString& profile) {
    QDBusInterface ppIface(
        QStringLiteral("org.freedesktop.UPower.PowerProfiles"),
        QStringLiteral("/org/freedesktop/UPower/PowerProfiles"),
        QStringLiteral("org.freedesktop.UPower.PowerProfiles"),
        QDBusConnection::systemBus()
    );
    if (ppIface.isValid() && ppIface.setProperty("ActiveProfile", profile)) {
        m_powerProfile = profile;
        m_lastActionStatus = QStringLiteral("⚡ Kernel-Energieprofil via QtDBus auf '%1' geschaltet").arg(profile);
        emit dbusStateChanged();
        emit actionStatusChanged();
    } else {
        m_lastActionStatus = QStringLiteral("⚠️ PowerProfile '%1' konnte nicht gesetzt werden (Polkit/Hardware)").arg(profile);
        emit actionStatusChanged();
    }
}

void MxSystemCockpit::refreshTailscaleInterface() {
    QString foundIp = QStringLiteral("nicht verbunden");
    const QNetworkInterface tsIface = QNetworkInterface::interfaceFromName(QStringLiteral("tailscale0"));
    if (tsIface.isValid() && (tsIface.flags() & QNetworkInterface::IsUp)) {
        for (const QNetworkAddressEntry& entry : tsIface.addressEntries()) {
            if (entry.ip().protocol() == QAbstractSocket::IPv4Protocol) {
                foundIp = entry.ip().toString();
                break;
            }
        }
    }
    if (foundIp != m_tailscaleIp) {
        m_tailscaleIp = foundIp;
        emit networkProbeChanged();
    }
}

void MxSystemCockpit::probeHeimPi() {
    auto checkHost = [this](const QString& host, quint16 port, bool isLan) {
        auto* sock = new QTcpSocket(this);
        QTimer::singleShot(900, sock, [sock]() {
            if (sock->state() != QAbstractSocket::ConnectedState) {
                sock->abort();
            }
        });
        connect(sock, &QTcpSocket::connected, this, [this, sock, isLan]() {
            if (isLan) m_piLanOnline = true; else m_piTailscaleOnline = true;
            emit networkProbeChanged();
            sock->disconnectFromHost();
            sock->deleteLater();
        });
        connect(sock, &QTcpSocket::errorOccurred, this, [this, sock, isLan](QAbstractSocket::SocketError) {
            if (isLan) m_piLanOnline = false; else m_piTailscaleOnline = false;
            emit networkProbeChanged();
            sock->deleteLater();
        });
        sock->connectToHost(host, port);
    };

    checkHost(QStringLiteral("192.168.0.145"), 3000, true);
    checkHost(QStringLiteral("100.122.208.56"), 3000, false);
}

void MxSystemCockpit::refreshAudioAsync() {
    auto* proc = new QProcess(this);
    connect(proc, &QProcess::finished, this, [this, proc](int exitCode, QProcess::ExitStatus) {
        if (exitCode == 0) {
            const QString out = QString::fromUtf8(proc->readAllStandardOutput()).trimmed();
            // Format: "Volume: 1.00" oder "Volume: 0.45 [MUTED]"
            static const QRegularExpression re(QStringLiteral("Volume:\\s*([0-9]+(?:\\.[0-9]+)?)"));
            const QRegularExpressionMatch m = re.match(out);
            if (m.hasMatch()) {
                const int vol = qRound(m.captured(1).toDouble() * 100.0);
                const bool muted = out.contains(QStringLiteral("MUTED"));
                if (vol != m_audioVolume || muted != m_audioMuted) {
                    m_audioVolume = vol;
                    m_audioMuted = muted;
                    emit audioChanged();
                }
            }
        }
        proc->deleteLater();
    });
    proc->start(QStringLiteral("wpctl"), {QStringLiteral("get-volume"), QStringLiteral("@DEFAULT_AUDIO_SINK@")});
}

void MxSystemCockpit::setAudioVolume(int percent) {
    const int clamped = std::clamp(percent, 0, 125);
    m_audioVolume = clamped;
    emit audioChanged();

    QProcess::startDetached(
        QStringLiteral("wpctl"),
        {QStringLiteral("set-volume"), QStringLiteral("@DEFAULT_AUDIO_SINK@"), QStringLiteral("%1%").arg(clamped)}
    );
    m_lastActionStatus = QStringLiteral("🔊 PipeWire-Lautstärke auf %1 % gesetzt").arg(clamped);
    emit actionStatusChanged();
}

void MxSystemCockpit::toggleAudioMute() {
    m_audioMuted = !m_audioMuted;
    emit audioChanged();

    QProcess::startDetached(
        QStringLiteral("wpctl"),
        {QStringLiteral("set-mute"), QStringLiteral("@DEFAULT_AUDIO_SINK@"), QStringLiteral("toggle")}
    );
    m_lastActionStatus = m_audioMuted
        ? QStringLiteral("🔇 Audio stummgeschaltet")
        : QStringLiteral("🔊 Audio wieder freigegeben");
    emit actionStatusChanged();
}

void MxSystemCockpit::sendWakeOnLan(const QString& macAddress, const QString& targetLabel) {
    QString clean = macAddress;
    clean = clean.remove(QLatin1Char(':')).remove(QLatin1Char('-')).trimmed();
    if (clean.size() != 12) {
        m_lastActionStatus = QStringLiteral("❌ Ungültige MAC-Adresse: ") + macAddress;
        emit actionStatusChanged();
        return;
    }

    QByteArray macBytes;
    macBytes.reserve(6);
    for (int i = 0; i < 12; i += 2) {
        bool ok = false;
        const char byteVal = static_cast<char>(clean.mid(i, 2).toUInt(&ok, 16));
        if (!ok) {
            return;
        }
        macBytes.append(byteVal);
    }

    // Echtes IEEE 802.3 Magic Packet: 6x 0xFF + 16x 6-Byte-MAC = 102 Bytes
    QByteArray packet(6, static_cast<char>(0xFF));
    for (int i = 0; i < 16; ++i) {
        packet.append(macBytes);
    }

    QUdpSocket udp;
    udp.writeDatagram(packet, QHostAddress::Broadcast, 9);
    udp.writeDatagram(packet, QHostAddress(QStringLiteral("192.168.0.255")), 9);

    m_lastActionStatus = QStringLiteral("⚡ Natives C++ UDP-Magic-Packet (102 B) an %1 (%2) gesendet!")
                             .arg(targetLabel, macAddress);
    emit actionStatusChanged();
}

} // namespace mx

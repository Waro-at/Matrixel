#include "ui/MxHardwareProfile.hpp"

#include <QDir>
#include <QFile>
#include <QRegularExpression>
#include <QSysInfo>
#include <QtGlobal>

namespace mx {

namespace {

bool hasActiveVulkanIcdJson() {
    for (const QString& dirPath : {QStringLiteral("/usr/share/vulkan/icd.d"),
                                   QStringLiteral("/etc/vulkan/icd.d"),
                                   QStringLiteral("/usr/local/share/vulkan/icd.d")}) {
        QDir d(dirPath);
        if (!d.exists()) continue;
        for (const QString& fn : d.entryList({QStringLiteral("*.json")}, QDir::Files)) {
            const QString low = fn.toLower();
            if (low.contains(QLatin1String("lvp_icd")) || low.contains(QLatin1String("lavapipe"))) continue;
            return true;
        }
    }
    return false;
}

} // namespace

MxHardwareProfile::MxHardwareProfile(QObject* parent) : QObject(parent) {
    probeSystem();
}

MxHardwareProfile::MxHardwareProfile(bool autoProbe, QObject* parent) : QObject(parent) {
    if (autoProbe) probeSystem();
}

void MxHardwareProfile::probeSystem() {
    const QString arch = QSysInfo::currentCpuArchitecture().trimmed().toLower();
    const bool isArm = arch.contains(QLatin1String("arm")) || arch.contains(QLatin1String("aarch64"));

    QString cpuModel;
    QFile fCpu(QStringLiteral("/proc/cpuinfo"));
    if (fCpu.open(QIODevice::ReadOnly)) {
        const QString txt = QString::fromUtf8(fCpu.readAll());
        for (const QString& line : txt.split(QLatin1Char('\n'))) {
            if (line.startsWith(QLatin1String("model name")) || line.startsWith(QLatin1String("Model"))) {
                const int idx = line.indexOf(QLatin1Char(':'));
                if (idx >= 0) {
                    cpuModel = line.mid(idx + 1).trimmed();
                    if (!cpuModel.isEmpty()) break;
                }
            }
        }
    }

    QString dtModel;
    QFile fDt(QStringLiteral("/sys/firmware/devicetree/base/model"));
    if (fDt.open(QIODevice::ReadOnly)) {
        dtModel = QString::fromUtf8(fDt.readAll()).replace(QChar::Null, QString()).trimmed();
    }

    m_memTotalMb = 8192;
    QFile fMem(QStringLiteral("/proc/meminfo"));
    if (fMem.open(QIODevice::ReadOnly)) {
        const QString txt = QString::fromUtf8(fMem.readAll());
        for (const QString& line : txt.split(QLatin1Char('\n'))) {
            if (line.startsWith(QLatin1String("MemTotal:"))) {
                QString digits;
                for (QChar ch : line) {
                    if (ch.isDigit()) digits.append(ch);
                }
                if (!digits.isEmpty()) {
                    const qint64 kb = digits.toLongLong();
                    if (kb > 0) m_memTotalMb = kb / 1024;
                }
                break;
            }
        }
    }

    QStringList drmDrivers;
    const QRegularExpression cardRe(QStringLiteral("^card[0-9]+$"));
    QDir drmDir(QStringLiteral("/sys/class/drm"));
    for (const QString& entry : drmDir.entryList(QDir::Dirs | QDir::NoDotAndDotDot)) {
        if (!cardRe.match(entry).hasMatch()) continue;
        QFile uev(drmDir.filePath(entry + QStringLiteral("/device/uevent")));
        if (uev.open(QIODevice::ReadOnly)) {
            const QString utxt = QString::fromUtf8(uev.readAll());
            for (const QString& ul : utxt.split(QLatin1Char('\n'))) {
                if (ul.startsWith(QLatin1String("DRIVER="))) {
                    const QString drv = ul.mid(7).trimmed().toLower();
                    if (!drv.isEmpty() && !drmDrivers.contains(drv)) drmDrivers.append(drv);
                    break;
                }
            }
        }
    }

    const QString drmJoined = drmDrivers.join(QLatin1Char(','));
    const QString hwCombined = (cpuModel + QLatin1Char(' ') + dtModel + QLatin1Char(' ') + drmJoined).toLower();
    const bool hasRealGpuDriver =
        drmDrivers.contains(QStringLiteral("amdgpu"))
        || drmDrivers.contains(QStringLiteral("nvidia"))
        || drmDrivers.contains(QStringLiteral("xe"))
        || drmDrivers.contains(QStringLiteral("i915"))
        || drmDrivers.contains(QStringLiteral("radeon"))
        || drmDrivers.contains(QStringLiteral("nouveau"));

    const bool isRaspberryOrVideoCore =
        hwCombined.contains(QLatin1String("raspberry"))
        || hwCombined.contains(QLatin1String("bcm271"))
        || hwCombined.contains(QLatin1String("videocore"))
        || drmDrivers.contains(QStringLiteral("vc4"))
        || drmDrivers.contains(QStringLiteral("v3d"));

    const bool isSoftwareOnlyDrm = !hasRealGpuDriver
        && (drmDrivers.contains(QStringLiteral("llvmpipe"))
            || drmDrivers.contains(QStringLiteral("softpipe"))
            || drmDrivers.contains(QStringLiteral("simpledrm"))
            || drmDrivers.contains(QStringLiteral("efidrm")));

    const bool isVideoCoreOrSoftware = isRaspberryOrVideoCore || isSoftwareOnlyDrm;

    const bool hasHighPerfVulkanGpu =
        (drmDrivers.contains(QStringLiteral("amdgpu"))
         || drmDrivers.contains(QStringLiteral("nvidia"))
         || drmDrivers.contains(QStringLiteral("xe"))
         || drmDrivers.contains(QStringLiteral("i915")))
        && hasActiveVulkanIcdJson();

    m_hwLabel = !cpuModel.isEmpty()
        ? cpuModel
        : (!dtModel.isEmpty() ? dtModel : (arch.isEmpty() ? QStringLiteral("Linux-Generic") : arch));
    m_gpuTag = drmJoined.isEmpty() ? QStringLiteral("generic-gpu") : drmJoined;

    int targetTier = 1; // Sicherer Fallback bei unbekannten/leeren GPU-Strings
    if (isVideoCoreOrSoftware || (isArm && m_memTotalMb <= 8192) || m_memTotalMb <= 4096) {
        targetTier = 0;
    } else if (hasHighPerfVulkanGpu && m_memTotalMb >= 12288) {
        targetTier = 2;
    }

    m_detectedTierIndex = targetTier;

    bool envOk = false;
    const int envTier = qEnvironmentVariableIntValue("MX_HW_TIER", &envOk);
    if (envOk && envTier >= 0 && envTier <= 2) {
        applyTierConfig(envTier, true);
    } else {
        applyTierConfig(targetTier, false);
    }
}

void MxHardwareProfile::applyTierConfig(int targetTier, bool isManualOverride) {
    const int clamped = qBound(0, targetTier, 2);
    const QString suffix = isManualOverride ? QStringLiteral(" [Override]") : QString();
    if (clamped == 0) {
        m_tierIndex = 0;
        m_tier = QStringLiteral("tier0-eco");
        m_enableGlowShaders = false;
        m_enableLiveBlur = false;
        m_enableHiDpiPatterns = false;
        m_textRenderType = QStringLiteral("qt");
        m_motionScale = 0.45;
        m_maxBlurRadius = 0;
        m_summary = QStringLiteral("Tier 0 · Eco (%1 · %2 · %3 MB RAM — 0 Blur, DPR 1.0)%4")
                        .arg(m_hwLabel, m_gpuTag).arg(m_memTotalMb).arg(suffix);
    } else if (clamped == 2) {
        m_tierIndex = 2;
        m_tier = QStringLiteral("tier2-vulkan");
        m_enableGlowShaders = true;
        m_enableLiveBlur = true;
        m_enableHiDpiPatterns = true;
        m_textRenderType = QStringLiteral("curve");
        m_motionScale = 1.0;
        m_maxBlurRadius = 32;
        m_summary = QStringLiteral("Tier 2 · Vulkan-Ultra (%1 · %2 · %3 GB RAM)%4")
                        .arg(m_hwLabel, m_gpuTag).arg(qMax<qint64>(1, m_memTotalMb / 1024)).arg(suffix);
    } else {
        m_tierIndex = 1;
        m_tier = QStringLiteral("tier1-standard");
        m_enableGlowShaders = false;
        m_enableLiveBlur = false;
        m_enableHiDpiPatterns = false;
        m_textRenderType = QStringLiteral("qt");
        m_motionScale = 1.0;
        m_maxBlurRadius = 14;
        m_summary = QStringLiteral("Tier 1 · Balanced-PC (%1 · %2 · %3 GB RAM)%4")
                        .arg(m_hwLabel, m_gpuTag).arg(qMax<qint64>(1, m_memTotalMb / 1024)).arg(suffix);
    }
}

void MxHardwareProfile::setTierOverride(int tier) {
    const int nextTier = (tier < 0 || tier > 2) ? m_detectedTierIndex : tier;
    const bool manual = (tier >= 0 && tier <= 2 && tier != m_detectedTierIndex);
    if (m_tierIndex == nextTier && m_summary.endsWith(QLatin1String("[Override]")) == manual) return;
    applyTierConfig(nextTier, manual);
    emit hardwareTierChanged();
}

int MxHardwareProfile::clampBlur(int requestedBlur) const {
    if (m_tierIndex == 0 || requestedBlur <= 0) return 0;
    return qBound(0, requestedBlur, m_maxBlurRadius);
}

} // namespace mx

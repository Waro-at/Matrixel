#include "ui/MxSoundEngine.hpp"
#include "vault/MxSqliteVault.hpp"

#include <QCoreApplication>
#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonDocument>
#include <QProcess>
#include <QStandardPaths>
#include <QtEndian>
#include <cmath>
#include <cstring>

namespace mx {

MxSoundEngine::MxSoundEngine(MxSqliteVault* vault, QObject* parent)
    : QObject(parent), m_vault(vault) {
    for (const QString& cand : {QStringLiteral("pw-play"), QStringLiteral("paplay"), QStringLiteral("aplay")}) {
        const QString found = QStandardPaths::findExecutable(cand);
        if (!found.isEmpty()) {
            m_audioPlayerBin = found;
            break;
        }
    }
    if (m_vault) {
        m_muted = m_vault->getSetting(QStringLiteral("sound.muted"), QStringLiteral("0")) == QLatin1String("1");
        bool ok = false;
        const double savedVol = m_vault->getSetting(QStringLiteral("sound.volume"), QStringLiteral("0.55")).toDouble(&ok);
        if (ok) m_volume = qBound(0.0, savedVol, 1.0);
    }
}

void MxSoundEngine::setActivePackId(const QString& packId) {
    const QString clean = packId.trimmed();
    if (m_activePackId == clean) return;
    m_activePackId = clean;
    emit soundChanged();
}

void MxSoundEngine::setActiveProfile(const QString& profileId) {
    const QString clean = profileId.trimmed().isEmpty() ? QStringLiteral("soft-wood") : profileId.trimmed();
    if (m_activeProfile == clean) return;
    m_activeProfile = clean;
    emit soundChanged();
}

void MxSoundEngine::setMuted(bool mute) {
    if (m_muted == mute) return;
    m_muted = mute;
    if (m_vault) m_vault->setSetting(QStringLiteral("sound.muted"), m_muted ? QStringLiteral("1") : QStringLiteral("0"));
    emit soundChanged();
}

void MxSoundEngine::setVolume(qreal vol) {
    const qreal clamped = qBound(0.0, vol, 1.0);
    if (qFuzzyCompare(m_volume, clamped)) return;
    m_volume = clamped;
    m_wavCache.clear();
    if (m_vault) m_vault->setSetting(QStringLiteral("sound.volume"), QString::number(m_volume, 'f', 2));
    emit soundChanged();
}

void MxSoundEngine::clearWaveCache() {
    m_wavCache.clear();
}

QString MxSoundEngine::findCustomWav(const QString& eventName) const {
    const QString home = QDir::homePath();
    const QString appDir = QCoreApplication::applicationDirPath();
    const QStringList designRoots = {
        home + QStringLiteral("/.local/share/matrixel/designs"),
        appDir + QStringLiteral("/../share/designs"),
        QStringLiteral("/usr/share/matrixel/designs")
    };
    if (!m_activePackId.isEmpty()) {
        for (const QString& root : designRoots) {
            for (const QString& sub : {m_activePackId, m_activePackId + QStringLiteral(".mxpack")}) {
                const QString cand = root + QLatin1Char('/') + sub + QStringLiteral("/sounds/") + eventName + QStringLiteral(".wav");
                if (QFileInfo::exists(cand)) return cand;
            }
        }
    }
    const QStringList soundRoots = {
        home + QStringLiteral("/.local/share/matrixel/sounds"),
        appDir + QStringLiteral("/../share/sounds"),
        QStringLiteral("/usr/share/matrixel/sounds")
    };
    for (const QString& root : soundRoots) {
        const QString cand = root + QLatin1Char('/') + m_activeProfile + QLatin1Char('/') + eventName + QStringLiteral(".wav");
        if (QFileInfo::exists(cand)) return cand;
    }
    return {};
}

QJsonObject MxSoundEngine::loadSoundSpecJson() const {
    const QString home = QDir::homePath();
    const QString appDir = QCoreApplication::applicationDirPath();
    QStringList cands;
    if (!m_activePackId.isEmpty()) {
        cands << home + QStringLiteral("/.local/share/matrixel/designs/") + m_activePackId + QStringLiteral("/sounds/soundpack.json")
              << home + QStringLiteral("/.local/share/matrixel/designs/") + m_activePackId + QStringLiteral(".mxpack/sounds/soundpack.json")
              << appDir + QStringLiteral("/../share/designs/") + m_activePackId + QStringLiteral("/sounds/soundpack.json")
              << appDir + QStringLiteral("/../share/designs/") + m_activePackId + QStringLiteral(".mxpack/sounds/soundpack.json");
    }
    const QString envShare = qEnvironmentVariable("MATRIXEL_SHARE_DIR").trimmed();
    if (!envShare.isEmpty()) cands << QDir::cleanPath(envShare + QStringLiteral("/sounds/")) + QLatin1Char('/') + m_activeProfile + QStringLiteral(".json");
    cands << home + QStringLiteral("/.local/share/matrixel/sounds/") + m_activeProfile + QStringLiteral(".json")
          << QStringLiteral("/home/matrixel/Matrixel/native/share/sounds/") + m_activeProfile + QStringLiteral(".json")
          << home + QStringLiteral("/Matrixel/native/share/sounds/") + m_activeProfile + QStringLiteral(".json")
          << appDir + QStringLiteral("/../share/sounds/") + m_activeProfile + QStringLiteral(".json")
          << appDir + QStringLiteral("/../share/sounds/soft-wood.json");

    for (const QString& path : cands) {
        QFile f(path);
        if (f.exists() && f.open(QIODevice::ReadOnly)) {
            const QJsonObject obj = QJsonDocument::fromJson(f.readAll()).object();
            if (!obj.isEmpty()) return obj;
        }
    }
    return {};
}

QByteArray MxSoundEngine::buildWaveFromEventSpec(const QJsonObject& evObj, double gainScale) {
    // Reiner, universeller Hüllkurven-Synthesizer aus JSON-Parametern (0 Profilnamen im Code!)
    const int sampleRate = 24000;
    const int durationMs = qBound(12, evObj.value(QStringLiteral("durationMs")).toInt(45), 600);
    const double freqStart = qBound(40.0, evObj.value(QStringLiteral("freqStart")).toDouble(440.0), 6000.0);
    const double freqEnd = qBound(40.0, evObj.value(QStringLiteral("freqEnd")).toDouble(freqStart), 6000.0);
    const double overtoneRatio = evObj.value(QStringLiteral("overtoneRatio")).toDouble(2.0);
    const double overtoneMix = qBound(0.0, evObj.value(QStringLiteral("overtoneMix")).toDouble(0.15), 1.0);
    const double noiseMix = qBound(0.0, evObj.value(QStringLiteral("noiseMix")).toDouble(0.0), 0.6);
    const double decay = qBound(1.5, evObj.value(QStringLiteral("decay")).toDouble(9.0), 40.0);
    const QString wave = evObj.value(QStringLiteral("wave")).toString(QStringLiteral("sine"));
    const double baseAmp = qBound(0.02, evObj.value(QStringLiteral("amp")).toDouble(0.28), 0.85) * gainScale;

    const int frames = std::max(120, (sampleRate * durationMs) / 1000);
    const quint32 dataBytes = static_cast<quint32>(frames * sizeof(qint16));
    QByteArray wav(44 + static_cast<int>(dataBytes), Qt::Uninitialized);
    char* p = wav.data();

    std::memcpy(p + 0, "RIFF", 4);
    qToLittleEndian<quint32>(36u + dataBytes, p + 4);
    std::memcpy(p + 8, "WAVEfmt ", 8);
    qToLittleEndian<quint32>(16u, p + 16);
    qToLittleEndian<quint16>(1u, p + 20);
    qToLittleEndian<quint16>(1u, p + 22);
    qToLittleEndian<quint32>(static_cast<quint32>(sampleRate), p + 24);
    qToLittleEndian<quint32>(static_cast<quint32>(sampleRate * 2), p + 28);
    qToLittleEndian<quint16>(2u, p + 32);
    qToLittleEndian<quint16>(16u, p + 34);
    std::memcpy(p + 36, "data", 4);
    qToLittleEndian<quint32>(dataBytes, p + 40);

    qint16* samples = reinterpret_cast<qint16*>(p + 44);
    double phase = 0.0;
    uint32_t rng = 0x9e3779b9u;
    for (int i = 0; i < frames; ++i) {
        const double progress = static_cast<double>(i) / frames;
        const double freq = freqStart + (freqEnd - freqStart) * progress;
        phase += (2.0 * M_PI * freq) / sampleRate;

        double osc = std::sin(phase);
        if (wave == QLatin1String("triangle")) {
            osc = (2.0 / M_PI) * std::asin(std::sin(phase));
        } else if (wave == QLatin1String("soft-square")) {
            osc = std::tanh(2.4 * std::sin(phase));
        }
        const double over = std::sin(phase * overtoneRatio) * overtoneMix;
        rng = rng * 1664525u + 1013904223u;
        const double white = ((static_cast<double>(rng & 0xFFFFu) / 32768.0) - 1.0) * noiseMix;

        const double attack = std::min(1.0, static_cast<double>(i) / 48.0);
        const double env = attack * std::exp(-decay * progress);
        const double val = qBound(-0.98, (osc * (1.0 - overtoneMix * 0.5) + over + white) * env * baseAmp, 0.98);
        qToLittleEndian<qint16>(static_cast<qint16>(val * 32760.0), samples + i);
    }
    return wav;
}

QString MxSoundEngine::ensureSynthesizedWav(const QString& eventName, int volumePercent) {
    const QString key = QStringLiteral("%1:%2:%3:%4").arg(m_activePackId, m_activeProfile, eventName).arg(volumePercent);
    auto it = m_wavCache.constFind(key);
    if (it != m_wavCache.cend() && QFileInfo::exists(it.value())) return it.value();

    const QJsonObject root = loadSoundSpecJson();
    const QJsonObject events = root.value(QStringLiteral("events")).toObject();
    QJsonObject evObj = events.value(eventName).toObject();
    if (evObj.isEmpty()) evObj = events.value(QStringLiteral("click")).toObject();
    if (evObj.isEmpty()) return {};

    const QString cacheDir = QDir::tempPath() + QStringLiteral("/mx-sounds");
    QDir().mkpath(cacheDir);
    QString safeKey = key;
    safeKey.replace(QLatin1Char(':'), QLatin1Char('_'));
    const QString outPath = cacheDir + QLatin1Char('/') + safeKey + QStringLiteral(".wav");

    QFile f(outPath);
    if (f.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
        f.write(buildWaveFromEventSpec(evObj, volumePercent / 100.0));
        f.close();
        m_wavCache.insert(key, outPath);
        return outPath;
    }
    return {};
}

void MxSoundEngine::playEvent(const QString& eventName) {
    if (m_muted || m_volume <= 0.01 || m_audioPlayerBin.isEmpty()
        || m_activeProfile == QLatin1String("silent") || m_activeProfile == QLatin1String("none")) return;
    const QString ev = eventName.trimmed();
    if (ev == QLatin1String("none") || ev.isEmpty()) return;

    const qint64 now = QDateTime::currentMSecsSinceEpoch();
    if (now - m_lastPlayMs < 30) return;
    m_lastPlayMs = now;

    QString wavPath = findCustomWav(ev);
    if (wavPath.isEmpty()) {
        wavPath = ensureSynthesizedWav(ev, qRound(m_volume * 100.0));
    }
    if (!wavPath.isEmpty()) {
        QProcess::startDetached(m_audioPlayerBin, {wavPath});
    }
}

void MxSoundEngine::playPreview() {
    m_lastPlayMs = 0;
    playEvent(QStringLiteral("preview"));
}

} // namespace mx

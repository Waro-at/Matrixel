#include "MxVoiceAndTigerente.hpp"
#include "../vault/MxSqliteVault.hpp"

#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QProcessEnvironment>
#include <QStandardPaths>
#include <QUrl>
#include <algorithm>

namespace mx {

QString MxVoiceAndTigerente::piperBinaryPath() const {
    const QString localBin = QDir::homePath() + QStringLiteral("/.local/share/matrixel/tts/piper/piper");
    if (QFileInfo::exists(localBin)) return localBin;
    const QString sysBin = QStandardPaths::findExecutable(QStringLiteral("piper"));
    return sysBin;
}

QString MxVoiceAndTigerente::voicesDirPath() const {
    const QString dir = QDir::homePath() + QStringLiteral("/.local/share/matrixel/tts/voices");
    QDir().mkpath(dir);
    return dir;
}

void MxVoiceAndTigerente::reloadVoiceCatalog() {
    QByteArray rawJson;
    const QStringList candidates = {
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/voices.json"),
        QDir::currentPath() + QStringLiteral("/native/share/system/voices.default.json"),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/system/voices.default.json"),
        QStringLiteral("/usr/share/matrixel/system/voices.default.json")
    };
    for (const QString& p : candidates) {
        QFile f(p);
        if (f.exists() && f.open(QIODevice::ReadOnly)) {
            rawJson = f.readAll();
            if (!rawJson.trimmed().isEmpty()) break;
        }
    }

    const QJsonObject root = QJsonDocument::fromJson(rawJson).object();
    const QJsonArray arr = root.value(QStringLiteral("voices")).toArray();
    const QString vDir = voicesDirPath();
    QVariantList list;

    for (const QJsonValue& val : arr) {
        const QJsonObject o = val.toObject();
        const QString id = o.value(QStringLiteral("id")).toString();
        const QString engine = o.value(QStringLiteral("engine")).toString(QStringLiteral("piper"));
        const QString modelFile = o.value(QStringLiteral("modelFile")).toString();
        const QString modelPath = modelFile.isEmpty() ? QString() : (vDir + QLatin1Char('/') + modelFile);
        const bool installed = (engine != QLatin1String("piper"))
            || (!modelPath.isEmpty() && QFileInfo::exists(modelPath) && QFileInfo::exists(modelPath + QStringLiteral(".json")));

        QVariantMap m;
        m.insert(QStringLiteral("id"), id);
        m.insert(QStringLiteral("engine"), engine);
        m.insert(QStringLiteral("lang"), o.value(QStringLiteral("lang")).toString(QStringLiteral("de")));
        m.insert(QStringLiteral("name"), o.value(QStringLiteral("name")).toString(id));
        m.insert(QStringLiteral("subtitle"), o.value(QStringLiteral("subtitle")).toString());
        m.insert(QStringLiteral("icon"), o.value(QStringLiteral("icon")).toString(QStringLiteral("🔊")));
        m.insert(QStringLiteral("modelFile"), modelFile);
        m.insert(QStringLiteral("modelPath"), modelPath);
        m.insert(QStringLiteral("downloadUrl"), o.value(QStringLiteral("downloadUrl")).toString());
        m.insert(QStringLiteral("installed"), installed);
        list.push_back(m);
    }

    // Automatisch alle weiteren lokal abgelegten .onnx-Stimmen im Ordner aufnehmen!
    const QFileInfoList localOnnx = QDir(vDir).entryInfoList({QStringLiteral("*.onnx")}, QDir::Files);
    for (const QFileInfo& fi : localOnnx) {
        const QString baseId = fi.completeBaseName();
        bool known = false;
        for (const QVariant& ex : list) {
            if (ex.toMap().value(QStringLiteral("id")).toString() == baseId) { known = true; break; }
        }
        if (!known && QFileInfo::exists(fi.absoluteFilePath() + QStringLiteral(".json"))) {
            QVariantMap m;
            m.insert(QStringLiteral("id"), baseId);
            m.insert(QStringLiteral("engine"), QStringLiteral("piper"));
            m.insert(QStringLiteral("lang"), baseId.left(2).toLower());
            m.insert(QStringLiteral("name"), baseId + QStringLiteral(" (Eigene Stimme)"));
            m.insert(QStringLiteral("subtitle"), QStringLiteral("Lokal im voices-Ordner erkannt"));
            m.insert(QStringLiteral("icon"), QStringLiteral("🎙️"));
            m.insert(QStringLiteral("modelFile"), fi.fileName());
            m.insert(QStringLiteral("modelPath"), fi.absoluteFilePath());
            m.insert(QStringLiteral("installed"), true);
            list.push_back(m);
        }
    }

    m_availableVoices = list;
    if (findVoiceEntry(m_activeVoiceId).isEmpty() && !m_availableVoices.isEmpty()) {
        for (const QVariant& v : m_availableVoices) {
            const QVariantMap vm = v.toMap();
            if (vm.value(QStringLiteral("installed")).toBool()) {
                m_activeVoiceId = vm.value(QStringLiteral("id")).toString();
                break;
            }
        }
    }
    emit voiceCatalogChanged();
}

QVariantMap MxVoiceAndTigerente::findVoiceEntry(const QString& voiceId) const {
    for (const QVariant& v : m_availableVoices) {
        const QVariantMap m = v.toMap();
        if (m.value(QStringLiteral("id")).toString() == voiceId) return m;
    }
    return {};
}

QString MxVoiceAndTigerente::activeVoiceLabel() const {
    const QVariantMap m = findVoiceEntry(m_activeVoiceId);
    if (!m.isEmpty()) return m.value(QStringLiteral("name")).toString();
    return m_activeVoiceId;
}

void MxVoiceAndTigerente::setActiveVoiceId(const QString& voiceId) {
    if (voiceId.trimmed().isEmpty() || m_activeVoiceId == voiceId) return;
    const QVariantMap entry = findVoiceEntry(voiceId);
    if (!entry.isEmpty() && !entry.value(QStringLiteral("installed")).toBool()) {
        installVoiceModel(voiceId);
        return;
    }
    m_activeVoiceId = voiceId;
    if (m_vault) m_vault->setSetting(QStringLiteral("tts.activeVoiceId"), m_activeVoiceId);
    emit voiceCatalogChanged();
}

void MxVoiceAndTigerente::setSpeechRate(double rate) {
    const double clamped = std::clamp(rate, 0.70, 1.45);
    if (qAbs(m_speechRate - clamped) < 0.01) return;
    m_speechRate = clamped;
    if (m_vault) m_vault->setSetting(QStringLiteral("tts.speechRate"), QString::number(m_speechRate, 'f', 2));
    emit voiceCatalogChanged();
}

void MxVoiceAndTigerente::previewVoice(const QString& voiceId) {
    const QVariantMap entry = findVoiceEntry(voiceId.isEmpty() ? m_activeVoiceId : voiceId);
    if (entry.isEmpty()) return;
    if (!entry.value(QStringLiteral("installed")).toBool()) {
        installVoiceModel(voiceId);
        return;
    }
    const QString prev = m_activeVoiceId;
    m_activeVoiceId = entry.value(QStringLiteral("id")).toString();
    if (m_vault) m_vault->setSetting(QStringLiteral("tts.activeVoiceId"), m_activeVoiceId);
    if (prev != m_activeVoiceId) emit voiceCatalogChanged();

    const QString lang = entry.value(QStringLiteral("lang"), QStringLiteral("de")).toString();
    const QString sample = (lang == QLatin1String("en"))
        ? QStringLiteral("Hello! Your local neural Matrixel voice is clear and ready.")
        : QStringLiteral("Hallo! Hier spricht deine klare, lokale Matrixel-Stimme – komplett auf deinem eigenen Rechner.");
    speakText(sample, lang);
}

void MxVoiceAndTigerente::installVoiceModel(const QString& voiceId) {
    if (m_downloadingVoice) return;
    const QVariantMap entry = findVoiceEntry(voiceId);
    const QString urlStr = entry.value(QStringLiteral("downloadUrl")).toString();
    const QString modelPath = entry.value(QStringLiteral("modelPath")).toString();
    if (urlStr.isEmpty() || modelPath.isEmpty()) return;

    m_downloadingVoice = true;
    m_voiceStatus = QStringLiteral("⬇️ Lade lokale Stimme herunter: ") + entry.value(QStringLiteral("name")).toString() + QStringLiteral(" …");
    emit voiceCatalogChanged();
    emit voiceStateChanged();

    auto* dlProc = new QProcess(this);
    const QString jsonUrl = urlStr + QStringLiteral(".json");
    const QString jsonPath = modelPath + QStringLiteral(".json");
    connect(dlProc, QOverload<int, QProcess::ExitStatus>::of(&QProcess::finished), this,
            [this, dlProc, voiceId, modelPath, jsonPath](int code, QProcess::ExitStatus) {
        dlProc->deleteLater();
        m_downloadingVoice = false;
        if (code == 0 && QFileInfo::exists(modelPath) && QFileInfo::exists(jsonPath)) {
            reloadVoiceCatalog();
            setActiveVoiceId(voiceId);
            m_voiceStatus = QStringLiteral("✅ Stimme installiert & aktiviert!");
            previewVoice(voiceId);
        } else {
            QFile::remove(modelPath);
            QFile::remove(jsonPath);
            m_voiceStatus = QStringLiteral("⚠️ Download der Stimme fehlgeschlagen.");
        }
        emit voiceCatalogChanged();
        emit voiceStateChanged();
    });
    dlProc->start(QStringLiteral("/bin/sh"), {
        QStringLiteral("-c"),
        QStringLiteral("curl -fsSL %1 -o %2 && curl -fsSL %3 -o %4")
            .arg(QStringLiteral("'") + urlStr + QStringLiteral("'"),
                 QStringLiteral("'") + modelPath + QStringLiteral("'"),
                 QStringLiteral("'") + jsonUrl + QStringLiteral("'"),
                 QStringLiteral("'") + jsonPath + QStringLiteral("'"))
    });
}

void MxVoiceAndTigerente::speakViaPiper(const QString& cleanText, const QVariantMap& voiceEntry) {
    const QString piperBin = piperBinaryPath();
    const QString piperDir = QFileInfo(piperBin).absolutePath();
    const QString modelPath = voiceEntry.value(QStringLiteral("modelPath")).toString();
    const QString outWav = QDir::tempPath() + QStringLiteral("/mx-tts-last.wav");
    const double lengthScale = std::clamp(1.0 / std::max(0.5, m_speechRate), 0.65, 1.50);

    m_ttsProc = new QProcess(this);
    QProcessEnvironment env = QProcessEnvironment::systemEnvironment();
    env.insert(QStringLiteral("LD_LIBRARY_PATH"),
               piperDir + QLatin1Char(':') + env.value(QStringLiteral("LD_LIBRARY_PATH")));
    m_ttsProc->setProcessEnvironment(env);

    QProcess* watched = m_ttsProc;
    connect(watched, QOverload<int, QProcess::ExitStatus>::of(&QProcess::finished), this,
            [this, watched, outWav](int, QProcess::ExitStatus) {
        if (QFileInfo::exists(outWav)) m_lastGeneratedWavPath = outWav;
        if (m_ttsProc == watched) {
            m_ttsProc->deleteLater();
            m_ttsProc = nullptr;
            m_speaking = false;
            m_voiceStatus.clear();
            emit voiceStateChanged();
        } else {
            watched->deleteLater();
        }
    });

    m_speaking = true;
    m_voiceStatus = QStringLiteral("🔊 ") + voiceEntry.value(QStringLiteral("name")).toString();
    emit voiceStateChanged();

    const QString playerCmd = !QStandardPaths::findExecutable(QStringLiteral("pw-play")).isEmpty()
        ? QStringLiteral("pw-play \"$WAV\"")
        : (!QStandardPaths::findExecutable(QStringLiteral("paplay")).isEmpty()
           ? QStringLiteral("paplay \"$WAV\"")
           : QStringLiteral("aplay -q \"$WAV\""));

    const QString shScript = QStringLiteral(
        "WAV=%1; rm -f \"$WAV\"; %2 --model %3 --length_scale %4 --output_file \"$WAV\" >/dev/null 2>&1 && %5")
        .arg(QStringLiteral("'") + outWav + QStringLiteral("'"),
             QStringLiteral("'") + piperBin + QStringLiteral("'"),
             QStringLiteral("'") + modelPath + QStringLiteral("'"),
             QString::number(lengthScale, 'f', 2),
             playerCmd);

    m_ttsProc->start(QStringLiteral("/bin/sh"), {QStringLiteral("-c"), shScript});
    if (m_ttsProc->waitForStarted(500)) {
        m_ttsProc->write((cleanText + QLatin1Char('\n')).toUtf8());
        m_ttsProc->closeWriteChannel();
    }
}

void MxVoiceAndTigerente::speakViaFallback(const QString& cleanText, const QString& lang) {
    m_ttsProc = new QProcess(this);
    QProcess* watched = m_ttsProc;
    connect(watched, QOverload<int, QProcess::ExitStatus>::of(&QProcess::finished), this,
            [this, watched](int, QProcess::ExitStatus) {
        if (m_ttsProc == watched) {
            m_ttsProc->deleteLater();
            m_ttsProc = nullptr;
            m_speaking = false;
            m_voiceStatus.clear();
            emit voiceStateChanged();
        } else {
            watched->deleteLater();
        }
    });
    m_speaking = true;
    m_voiceStatus = QStringLiteral("🔊 System-Synthesizer (") + lang.toUpper() + QLatin1Char(')');
    emit voiceStateChanged();

    const QString espeakBin = QStandardPaths::findExecutable(QStringLiteral("espeak-ng"));
    if (!espeakBin.isEmpty()) {
        const int wpm = qRound(165.0 * m_speechRate);
        m_ttsProc->start(espeakBin, {QStringLiteral("-v"), lang, QStringLiteral("-s"), QString::number(wpm), cleanText});
    } else {
        m_ttsProc->start(QStringLiteral("spd-say"), {
            QStringLiteral("-w"), QStringLiteral("-N"), QStringLiteral("matrixel"),
            QStringLiteral("-n"), QStringLiteral("tts"), QStringLiteral("-l"), lang, cleanText
        });
    }
}

QString MxVoiceAndTigerente::synthesizeSampleWav(const QString& customText) {
    const QVariantMap entry = findVoiceEntry(m_activeVoiceId);
    const QString sampleTxt = customText.trimmed().isEmpty()
        ? QStringLiteral("Hallo, das ist eine Stimmprobe meiner aktuellen Matrixel-Sprachausgabe zur Qualitätsprüfung.")
        : customText.trimmed().left(1200);
    const QString stamp = QDateTime::currentDateTime().toString(QStringLiteral("HHmmss"));
    const QString outDir = QDir::tempPath() + QStringLiteral("/mx-audio-clips");
    QDir().mkpath(outDir);
    const QString outWav = outDir + QStringLiteral("/stimmprobe-") + m_activeVoiceId + QLatin1Char('-') + stamp + QStringLiteral(".wav");

    if (entry.value(QStringLiteral("engine")).toString() == QLatin1String("piper")
        && entry.value(QStringLiteral("installed")).toBool()
        && QFileInfo::exists(piperBinaryPath())) {
        QProcess p;
        const QString piperBin = piperBinaryPath();
        QProcessEnvironment env = QProcessEnvironment::systemEnvironment();
        env.insert(QStringLiteral("LD_LIBRARY_PATH"), QFileInfo(piperBin).absolutePath() + QLatin1Char(':') + env.value(QStringLiteral("LD_LIBRARY_PATH")));
        p.setProcessEnvironment(env);
        p.start(piperBin, {
            QStringLiteral("--model"), entry.value(QStringLiteral("modelPath")).toString(),
            QStringLiteral("--length_scale"), QString::number(std::clamp(1.0 / std::max(0.5, m_speechRate), 0.65, 1.50), 'f', 2),
            QStringLiteral("--output_file"), outWav
        });
        if (p.waitForStarted(800)) {
            p.write((sampleTxt + QLatin1Char('\n')).toUtf8());
            p.closeWriteChannel();
            p.waitForFinished(8000);
        }
    } else {
        const QString espeakBin = QStandardPaths::findExecutable(QStringLiteral("espeak-ng"));
        if (!espeakBin.isEmpty()) {
            QProcess::execute(espeakBin, {QStringLiteral("-v"), m_speechLang, QStringLiteral("-w"), outWav, sampleTxt});
        }
    }

    if (QFileInfo::exists(outWav) && QFileInfo(outWav).size() > 256) {
        m_lastGeneratedWavPath = outWav;
        m_voiceStatus = QStringLiteral("📎 Stimmprobe als WAV im Chat-Anhang bereit!");
        emit voiceStateChanged();
        emit audioClipCaptured(outWav, QStringLiteral("TTS-Stimmprobe"));
        return outWav;
    }
    return {};
}

void MxVoiceAndTigerente::toggleAudioClipRecording(const QString& sourceKind) {
    if (m_recordingClip && m_clipProc) {
        m_clipProc->terminate();
        if (!m_clipProc->waitForFinished(900)) m_clipProc->kill();
        m_clipProc->deleteLater();
        m_clipProc = nullptr;
        const QString finishedPath = m_pendingClipPath;
        const QString srcKind = m_recordingClipSource;
        m_recordingClip = false;
        m_recordingClipSource.clear();
        m_pendingClipPath.clear();
        if (QFileInfo::exists(finishedPath) && QFileInfo(finishedPath).size() > 512) {
            m_lastGeneratedWavPath = finishedPath;
            m_voiceStatus = QStringLiteral("📎 Audio-Aufnahme in den Chat-Anhang gelegt!");
            emit voiceStateChanged();
            emit audioClipCaptured(finishedPath, srcKind == QLatin1String("system") ? QStringLiteral("Systemton") : QStringLiteral("Mikrofon"));
        } else {
            m_voiceStatus = QStringLiteral("⚠️ Aufnahme war leer oder zu kurz.");
            emit voiceStateChanged();
        }
        return;
    }

    const QString outDir = QDir::tempPath() + QStringLiteral("/mx-audio-clips");
    QDir().mkpath(outDir);
    const QString prefix = (sourceKind == QLatin1String("system")) ? QStringLiteral("systemton-") : QStringLiteral("mikrofon-");
    m_pendingClipPath = outDir + QLatin1Char('/') + prefix + QDateTime::currentDateTime().toString(QStringLiteral("HHmmss")) + QStringLiteral(".wav");
    QFile::remove(m_pendingClipPath);

    m_clipProc = new QProcess(this);
    const QString parecordBin = QStandardPaths::findExecutable(QStringLiteral("parecord"));
    if (sourceKind == QLatin1String("system") && !parecordBin.isEmpty()) {
        QProcess pactl;
        QProcessEnvironment env = QProcessEnvironment::systemEnvironment();
        env.insert(QStringLiteral("LANG"), QStringLiteral("C"));
        pactl.setProcessEnvironment(env);
        pactl.start(QStringLiteral("pactl"), {QStringLiteral("get-default-sink")});
        pactl.waitForFinished(600);
        const QString sink = QString::fromUtf8(pactl.readAllStandardOutput()).trimmed();
        const QString monitorSrc = sink.isEmpty() ? QStringLiteral("@DEFAULT_MONITOR@") : (sink + QStringLiteral(".monitor"));
        m_clipProc->start(parecordBin, {
            QStringLiteral("--device=") + monitorSrc,
            QStringLiteral("--file-format=wav"),
            QStringLiteral("--rate=22050"),
            QStringLiteral("--channels=1"),
            m_pendingClipPath
        });
    } else if (!parecordBin.isEmpty()) {
        m_clipProc->start(parecordBin, {
            QStringLiteral("--file-format=wav"),
            QStringLiteral("--rate=22050"),
            QStringLiteral("--channels=1"),
            m_pendingClipPath
        });
    } else {
        m_clipProc->start(QStringLiteral("arecord"), {
            QStringLiteral("-q"), QStringLiteral("-f"), QStringLiteral("S16_LE"),
            QStringLiteral("-r"), QStringLiteral("22050"), QStringLiteral("-c"), QStringLiteral("1"),
            m_pendingClipPath
        });
    }

    if (!m_clipProc->waitForStarted(700)) {
        m_clipProc->deleteLater();
        m_clipProc = nullptr;
        m_voiceStatus = QStringLiteral("⚠️ Audio-Aufnahme konnte nicht gestartet werden.");
        emit voiceStateChanged();
        return;
    }
    m_recordingClip = true;
    m_recordingClipSource = sourceKind;
    m_voiceStatus = (sourceKind == QLatin1String("system"))
        ? QStringLiteral("🔴 Nimmt PC-Systemton auf … (Klick zum Übergeben an den Chat)")
        : QStringLiteral("🔴 Nimmt Mikrofon-Probe auf … (Klick zum Übergeben an den Chat)");
    emit voiceStateChanged();
}

void MxVoiceAndTigerente::playLocalAudioFile(const QString& filePath) {
    if (!QFileInfo::exists(filePath)) return;
    stopSpeaking();
    const QString pwPlay = QStandardPaths::findExecutable(QStringLiteral("pw-play"));
    if (!pwPlay.isEmpty()) {
        QProcess::startDetached(pwPlay, {filePath});
    } else {
        QProcess::startDetached(QStringLiteral("aplay"), {QStringLiteral("-q"), filePath});
    }
}

} // namespace mx

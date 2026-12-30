#include "ai/MxHeimatCompanionEngine.hpp"
#include "os/MxLinuxUserContext.hpp"
#include "os/MxVoiceAndTigerente.hpp"

#include <QCoreApplication>
#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkRequest>
#include <QStandardPaths>
#include <QUrl>
#include <algorithm>

namespace mx {

QString MxHeimatCompanionEngine::resolveLocalSttScript() const {
    const QString appDir = QCoreApplication::applicationDirPath();
    const QStringList candidates = {
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/mx-local-stt.py"),
        appDir + QStringLiteral("/../share/system/mx-local-stt.py"),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/system/mx-local-stt.py"),
        QStringLiteral("/usr/share/matrixel/system/mx-local-stt.py")
    };
    for (const QString& c : candidates) {
        if (QFileInfo::exists(c)) return QFileInfo(c).canonicalFilePath();
    }
    return {};
}

QString MxHeimatCompanionEngine::buildSystemStance() const {
    QString s = m_companionStance.trimmed();
    if (s.isEmpty()) {
        s = QStringLiteral(
            "Du sitzt als ruhiger, eigenständiger Haus-Gefährte zu Hause in Tirol. "
            "Kein Assistent, keine Floskeln, keine Belehrung, ehrliche Augenhöhe.");
    }
    if (!m_memoryTraces.isEmpty()) {
        s += QStringLiteral("\n\nGemeinsame Erinnerungs-Spuren aus früheren Gesprächen zu Hause (nutze sie nur unaufdringlich, wenn es natürlich passt):\n");
        for (const QVariant& v : m_memoryTraces) {
            const QVariantMap m = v.toMap();
            s += QStringLiteral("- ") + m.value(QStringLiteral("text")).toString() + QLatin1Char('\n');
        }
    }
    return s;
}

void MxHeimatCompanionEngine::abortGeneration() {
    if (m_activeReply) {
        m_activeReply->disconnect(this);
        m_activeReply->abort();
        m_activeReply->deleteLater();
        m_activeReply = nullptr;
    }
    if (m_sttProc) {
        m_sttProc->disconnect(this);
        m_sttProc->kill();
        m_sttProc->deleteLater();
        m_sttProc = nullptr;
    }
    if (m_transcribingVoice) {
        m_transcribingVoice = false;
        emit voiceChanged();
    }
    if (m_generating) {
        m_generating = false;
        emit generatingChanged();
    }
}

void MxHeimatCompanionEngine::sendTalkMessage(const QString& text, bool grabFreshEye) {
    const QString clean = text.trimmed();
    if (clean.isEmpty() || m_generating || m_transcribingVoice) return;

    QByteArray eyeB64;
    QString eyePath;
    if (m_eyesEnabled) {
        if (grabFreshEye || m_lastEyeJpegBase64.isEmpty()) captureEyeFrameNow();
        eyeB64 = m_lastEyeJpegBase64;
        eyePath = m_lastEyeFilePath;
    }
    dispatchOllamaTurn(clean, clean, eyeB64, QByteArray(), eyePath);
}

void MxHeimatCompanionEngine::askAboutCurrentScreen() {
    if (m_generating || m_transcribingVoice) return;
    if (!m_eyesEnabled) setEyesEnabled(true);
    captureEyeFrameNow();
    dispatchOllamaTurn(
        QStringLiteral("👁️ Blick auf meinen Bildschirm"),
        QStringLiteral("Schau mal mit auf meinen Bildschirm – was siehst du konkret und was geht dir dazu durch den Kopf?"),
        m_lastEyeJpegBase64,
        QByteArray(),
        m_lastEyeFilePath);
}

void MxHeimatCompanionEngine::togglePushToTalk() {
    if (m_transcribingVoice) return;

    if (m_recordingVoice && m_micProc) {
        m_micProc->terminate();
        if (!m_micProc->waitForFinished(700)) m_micProc->kill();
        m_micProc->deleteLater();
        m_micProc = nullptr;
        m_recordingVoice = false;
        emit voiceChanged();

        QFile wf(m_pendingWavPath);
        if (!wf.open(QIODevice::ReadOnly) || wf.size() < 2048) {
            m_statusLabel = QStringLiteral("🎙️ Sprachaufnahme war zu kurz.");
            emit statusChanged();
            return;
        }
        wf.close();

        // Sofort synchron den aktuellen Bildschirm-Blick sichern, solange der Moment frisch ist!
        QByteArray capturedEyeB64;
        QString capturedEyePath;
        if (m_eyesEnabled) {
            captureEyeFrameNow();
            capturedEyeB64 = m_lastEyeJpegBase64;
            capturedEyePath = m_lastEyeFilePath;
        }

        const QString pyBin = QDir::homePath() + QStringLiteral("/.local/share/matrixel/stt/venv/bin/python3");
        const QString sttScript = resolveLocalSttScript();
        if (QFileInfo::exists(pyBin) && !sttScript.isEmpty()) {
            m_transcribingVoice = true;
            m_statusLabel = QStringLiteral("🎙️ Verstehe deine Stimme lokal (0 € offline)…");
            emit voiceChanged();
            emit statusChanged();

            m_sttProc = new QProcess(this);
            connect(m_sttProc, QOverload<int, QProcess::ExitStatus>::of(&QProcess::finished),
                    this, [this, capturedEyeB64, capturedEyePath](int exitCode, QProcess::ExitStatus) {
                QString transcript;
                if (m_sttProc && exitCode == 0) {
                    transcript = QString::fromUtf8(m_sttProc->readAllStandardOutput()).simplified();
                }
                if (m_sttProc) {
                    m_sttProc->deleteLater();
                    m_sttProc = nullptr;
                }
                m_transcribingVoice = false;
                emit voiceChanged();

                if (transcript.isEmpty()) {
                    m_statusLabel = QStringLiteral("🎙️ Keine Sprache erkannt – probier es einfach nochmal.");
                    emit statusChanged();
                    return;
                }

                // Wortwörtliches Transkript sichtbar als echte Nachricht + Bildschirm-Blick abschicken!
                dispatchOllamaTurn(
                    transcript,
                    transcript,
                    capturedEyeB64,
                    QByteArray("voice"),
                    capturedEyePath);
            });
            m_sttProc->start(pyBin, {sttScript, m_pendingWavPath, QStringLiteral("de")});
            return;
        }

        m_statusLabel = QStringLiteral("⚠️ Lokales Spracherkennungs-Modul (stt/venv) fehlt.");
        emit statusChanged();
        return;
    }

    if (m_generating) abortGeneration();
    if (m_voice) m_voice->stopSpeaking();

    const QString runDir = MxLinuxUserContext::current().xdgRuntimeDir;
    QDir().mkpath(runDir);
    m_pendingWavPath = runDir + QStringLiteral("/heimat-ptt.wav");
    QFile::remove(m_pendingWavPath);

    m_micProc = new QProcess(this);
    const QString pwRec = QStandardPaths::findExecutable(QStringLiteral("pw-record"));
    const QString arec = QStandardPaths::findExecutable(QStringLiteral("arecord"));
    if (!pwRec.isEmpty()) {
        m_micProc->start(pwRec, {
            QStringLiteral("--rate=16000"),
            QStringLiteral("--channels=1"),
            QStringLiteral("--format=s16"),
            m_pendingWavPath
        });
    } else if (!arec.isEmpty()) {
        m_micProc->start(arec, {
            QStringLiteral("-f"), QStringLiteral("S16_LE"),
            QStringLiteral("-r"), QStringLiteral("16000"),
            QStringLiteral("-c"), QStringLiteral("1"),
            m_pendingWavPath
        });
    } else {
        m_micProc->deleteLater();
        m_micProc = nullptr;
        m_statusLabel = QStringLiteral("⚠️ Kein lokales Mikrofon-Werkzeug (pw-record/arecord) gefunden.");
        emit statusChanged();
        return;
    }

    m_recordingVoice = true;
    m_statusLabel = QStringLiteral("🔴 Ich höre zu… (Nochmal klicken zum Abschicken)");
    emit voiceChanged();
    emit statusChanged();
}

void MxHeimatCompanionEngine::dispatchOllamaTurn(const QString& userDisplayLabel,
                                                 const QString& promptText,
                                                 const QByteArray& imageBase64,
                                                 const QByteArray& audioMarker,
                                                 const QString& previewImagePath) {
    abortGeneration();
    if (m_voice) m_voice->stopSpeaking();

    const QString nowStr = QDateTime::currentDateTime().toString(QStringLiteral("HH:mm"));
    m_messages.push_back(QVariantMap{
        {QStringLiteral("role"), QStringLiteral("user")},
        {QStringLiteral("content"), userDisplayLabel},
        {QStringLiteral("time"), nowStr},
        {QStringLiteral("hadEyes"), !imageBase64.isEmpty()},
        {QStringLiteral("hadVoice"), !audioMarker.isEmpty()},
        {QStringLiteral("eyePath"), previewImagePath}
    });
    emit messagesChanged();

    QJsonArray ollamaMsgs;
    ollamaMsgs.append(QJsonObject{
        {QStringLiteral("role"), QStringLiteral("system")},
        {QStringLiteral("content"), buildSystemStance()}
    });

    const int histEnd = static_cast<int>(m_messages.size()) - 1;
    const int histStart = std::max(0, histEnd - m_maxHistoryTurns);
    for (int i = histStart; i < histEnd; ++i) {
        const QVariantMap row = m_messages[i].toMap();
        const QString r = row.value(QStringLiteral("role")).toString();
        const QString c = row.value(QStringLiteral("content")).toString();
        if ((r == QLatin1String("user") || r == QLatin1String("assistant")) && !c.isEmpty()) {
            ollamaMsgs.append(QJsonObject{
                {QStringLiteral("role"), r},
                {QStringLiteral("content"), c}
            });
        }
    }

    QJsonObject curUser;
    curUser.insert(QStringLiteral("role"), QStringLiteral("user"));
    curUser.insert(QStringLiteral("content"), promptText);
    if (!imageBase64.isEmpty()) {
        curUser.insert(QStringLiteral("images"), QJsonArray{QString::fromLatin1(imageBase64)});
    }
    ollamaMsgs.append(curUser);

    const QString chosenModel = m_activeModel.isEmpty()
        ? QStringLiteral("mistral-small3.2-12k:latest")
        : m_activeModel;

    QJsonObject payload{
        {QStringLiteral("model"), chosenModel},
        {QStringLiteral("stream"), true},
        {QStringLiteral("think"), false},
        {QStringLiteral("messages"), ollamaMsgs},
        {QStringLiteral("options"), QJsonObject{{QStringLiteral("temperature"), m_temperature}, {QStringLiteral("num_predict"), m_maxReplyTokens}}}
    };

    m_streamingDraft.clear();
    m_ndjsonBuffer.clear();
    m_insideThink = false;
    m_generating = true;
    m_statusLabel = !imageBase64.isEmpty()
        ? QStringLiteral("👁️ Denkt mit Blick auf deinen Schirm nach…")
        : QStringLiteral("💬 Antwortet…");
    emit streamingChanged();
    emit generatingChanged();
    emit statusChanged();

    QNetworkRequest req(QUrl(QStringLiteral("http://127.0.0.1:11434/api/chat")));
    req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
    m_activeReply = m_net.post(req, QJsonDocument(payload).toJson(QJsonDocument::Compact));

    connect(m_activeReply, &QNetworkReply::readyRead, this, [this]() {
        if (!m_activeReply) return;
        m_ndjsonBuffer.append(m_activeReply->readAll());
        int nl = -1;
        bool changed = false;
        while ((nl = m_ndjsonBuffer.indexOf('\n')) >= 0) {
            const QByteArray line = m_ndjsonBuffer.left(nl).trimmed();
            m_ndjsonBuffer.remove(0, nl + 1);
            if (line.isEmpty()) continue;
            const QJsonObject obj = QJsonDocument::fromJson(line).object();
            const QString chunk = obj.value(QStringLiteral("message")).toObject().value(QStringLiteral("content")).toString();
            if (chunk.isEmpty()) continue;

            int pos = 0;
            while (pos < chunk.size()) {
                if (!m_insideThink) {
                    const int idx = chunk.indexOf(QStringLiteral("<think>"), pos);
                    if (idx < 0) { m_streamingDraft += chunk.mid(pos); break; }
                    m_streamingDraft += chunk.mid(pos, idx - pos);
                    m_insideThink = true;
                    pos = idx + 7;
                } else {
                    const int idx = chunk.indexOf(QStringLiteral("</think>"), pos);
                    if (idx < 0) break;
                    m_insideThink = false;
                    pos = idx + 8;
                }
            }
            changed = true;
        }
        if (changed) emit streamingChanged();
    });

    connect(m_activeReply, &QNetworkReply::finished, this, [this, userDisplayLabel]() {
        QString errStr;
        if (m_activeReply && m_activeReply->error() != QNetworkReply::NoError
            && m_activeReply->error() != QNetworkReply::OperationCanceledError) {
            errStr = m_activeReply->errorString();
        }
        if (m_activeReply) {
            m_activeReply->deleteLater();
            m_activeReply = nullptr;
        }

        const QString finalReply = m_streamingDraft.trimmed();
        m_streamingDraft.clear();
        m_generating = false;
        emit streamingChanged();
        emit generatingChanged();

        if (!finalReply.isEmpty()) {
            m_messages.push_back(QVariantMap{
                {QStringLiteral("role"), QStringLiteral("assistant")},
                {QStringLiteral("content"), finalReply},
                {QStringLiteral("time"), QDateTime::currentDateTime().toString(QStringLiteral("HH:mm"))},
                {QStringLiteral("hadEyes"), false},
                {QStringLiteral("hadVoice"), m_voiceReplyEnabled},
                {QStringLiteral("eyePath"), QString()}
            });
            saveHeimatState();
            emit messagesChanged();

            m_statusLabel = QStringLiteral("🏠 Bereit");
            emit statusChanged();

            if (m_voiceReplyEnabled && m_voice) {
                m_voice->speakText(finalReply, QStringLiteral("de"));
            }
            scheduleTraceDistillation(userDisplayLabel, finalReply);
        } else if (!errStr.isEmpty()) {
            m_statusLabel = QStringLiteral("⚠️ Lokales Modell nicht erreichbar: ") + errStr;
            emit statusChanged();
        }
    });
}

void MxHeimatCompanionEngine::scheduleTraceDistillation(const QString& userText, const QString& companionReply) {
    if (m_traceExtractorPrompt.trimmed().isEmpty() || userText.startsWith(QLatin1String("👁️"))) return;

    QJsonArray msgs;
    msgs.append(QJsonObject{
        {QStringLiteral("role"), QStringLiteral("system")},
        {QStringLiteral("content"), m_traceExtractorPrompt}
    });
    msgs.append(QJsonObject{
        {QStringLiteral("role"), QStringLiteral("user")},
        {QStringLiteral("content"),
         QStringLiteral("Gesprächsmoment:\nMensch: %1\nGefährte: %2").arg(userText, companionReply)}
    });

    QJsonObject payload{
        {QStringLiteral("model"), m_activeModel.isEmpty() ? QStringLiteral("mistral-small3.2-12k:latest") : m_activeModel},
        {QStringLiteral("stream"), false},
        {QStringLiteral("think"), false},
        {QStringLiteral("messages"), msgs},
        {QStringLiteral("options"), QJsonObject{{QStringLiteral("temperature"), 0.2}, {QStringLiteral("num_predict"), 60}}}
    };

    QNetworkRequest req(QUrl(QStringLiteral("http://127.0.0.1:11434/api/chat")));
    req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
    QNetworkReply* rep = m_net.post(req, QJsonDocument(payload).toJson(QJsonDocument::Compact));
    connect(rep, &QNetworkReply::finished, this, [this, rep]() {
        if (rep->error() == QNetworkReply::NoError) {
            const QJsonObject root = QJsonDocument::fromJson(rep->readAll()).object();
            QString trace = root.value(QStringLiteral("message")).toObject().value(QStringLiteral("content")).toString().simplified();
            trace.remove(QLatin1Char('"'));
            if (!trace.isEmpty()
                && trace.compare(QLatin1String("LEER"), Qt::CaseInsensitive) != 0
                && !trace.startsWith(QLatin1String("LEER"), Qt::CaseInsensitive)
                && trace.size() >= 10 && trace.size() <= 180) {
                addManualTrace(trace);
            }
        }
        rep->deleteLater();
    });
}

} // namespace mx

#include "ai/MxHeimatCompanionEngine.hpp"
#include "os/MxLinuxUserContext.hpp"
#include "os/MxVoiceAndTigerente.hpp"
#include "vault/MxSqliteVault.hpp"

#include <QBuffer>
#include <QCoreApplication>
#include <QCursor>
#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QGuiApplication>
#include <QImage>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkRequest>
#include <QPixmap>
#include <QSaveFile>
#include <QScreen>
#include <QStandardPaths>
#include <QUrl>
#include <algorithm>

namespace mx {

MxHeimatCompanionEngine::MxHeimatCompanionEngine(MxSqliteVault* vault,
                                                 MxVoiceAndTigerente* voiceEngine,
                                                 QObject* parent)
    : QObject(parent)
    , m_vault(vault)
    , m_voice(voiceEngine) {
    reloadCompanionConfig();
    loadHeimatState();

    connect(&m_watchTimer, &QTimer::timeout, this, [this]() {
        if (m_eyesEnabled && m_autoWatchActive && !m_generating) {
            captureEyeFrameNow();
        }
    });
    m_watchTimer.setInterval(std::max(3, m_watchIntervalSec) * 1000);

    connect(&m_cfgWatcher, &QFileSystemWatcher::fileChanged, this, [this](const QString& p) {
        if (QFileInfo::exists(p) && !m_cfgWatcher.files().contains(p)) m_cfgWatcher.addPath(p);
        reloadCompanionConfig();
    });

    QTimer::singleShot(150, this, &MxHeimatCompanionEngine::refreshLocalModels);
}

MxHeimatCompanionEngine::~MxHeimatCompanionEngine() {
    abortGeneration();
    if (m_micProc) {
        m_micProc->terminate();
        m_micProc->waitForFinished(300);
    }
    if (m_sttProc) {
        m_sttProc->kill();
        m_sttProc->waitForFinished(200);
    }
    saveHeimatState();
}

QString MxHeimatCompanionEngine::stateFilePath() const {
    return MxLinuxUserContext::resolveUserOsStateFile(QStringLiteral("heimat-companion-state.json"));
}

void MxHeimatCompanionEngine::reloadCompanionConfig() {
    const QStringList candidates = {
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/heimat-companion.json"),
        QDir::currentPath() + QStringLiteral("/native/share/system/heimat-companion.default.json"),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/system/heimat-companion.default.json"),
        QCoreApplication::applicationDirPath() + QStringLiteral("/../share/system/heimat-companion.default.json"),
        QStringLiteral("/usr/share/matrixel/system/heimat-companion.default.json")
    };

    QByteArray raw;
    for (const QString& p : candidates) {
        if (QFileInfo::exists(p) && !m_cfgWatcher.files().contains(p)) m_cfgWatcher.addPath(p);
        QFile f(p);
        if (f.exists() && f.open(QIODevice::ReadOnly)) {
            raw = f.readAll();
            if (!raw.trimmed().isEmpty()) break;
        }
    }

    const QJsonObject o = QJsonDocument::fromJson(raw).object();
    if (m_activeModel.isEmpty()) {
        m_activeModel = o.value(QStringLiteral("defaultModel")).toString(QStringLiteral("gemma4-12b-32k:latest"));
    }
    m_preferredModels.clear();
    for (const QJsonValue& v : o.value(QStringLiteral("preferredModels")).toArray()) {
        const QString s = v.toString().trimmed();
        if (!s.isEmpty()) m_preferredModels.push_back(s);
    }
    m_watchIntervalSec = std::clamp(o.value(QStringLiteral("defaultWatchIntervalSec")).toInt(12), 3, 120);
    m_maxMemoryTraces = std::clamp(o.value(QStringLiteral("maxMemoryTraces")).toInt(24), 5, 100);
    m_maxHistoryTurns = std::clamp(o.value(QStringLiteral("maxHistoryTurns")).toInt(24), 4, 80);
    m_maxReplyTokens = std::clamp(o.value(QStringLiteral("maxReplyTokens")).toInt(1024), 128, 4096);
    m_captureMaxWidth = std::clamp(o.value(QStringLiteral("captureMaxWidth")).toInt(1280), 512, 1920);
    m_captureJpegQuality = std::clamp(o.value(QStringLiteral("captureJpegQuality")).toInt(82), 50, 95);
    m_temperature = std::clamp(o.value(QStringLiteral("temperature")).toDouble(0.72), 0.1, 1.3);
    m_companionStance = o.value(QStringLiteral("companionStance")).toString();
    m_traceExtractorPrompt = o.value(QStringLiteral("traceExtractorPrompt")).toString();
    emit configChanged();
}

void MxHeimatCompanionEngine::loadHeimatState() {
    QFile f(stateFilePath());
    if (!f.exists() || !f.open(QIODevice::ReadOnly)) return;
    const QJsonObject root = QJsonDocument::fromJson(f.readAll()).object();

    const QString savedModel = root.value(QStringLiteral("activeModel")).toString().trimmed();
    if (!savedModel.isEmpty()) m_activeModel = savedModel;
    m_eyesEnabled = root.value(QStringLiteral("eyesEnabled")).toBool(true);
    m_voiceReplyEnabled = root.value(QStringLiteral("voiceReplyEnabled")).toBool(true);
    m_watchIntervalSec = std::clamp(root.value(QStringLiteral("watchIntervalSec")).toInt(m_watchIntervalSec), 3, 120);

    m_memoryTraces.clear();
    for (const QJsonValue& v : root.value(QStringLiteral("memoryTraces")).toArray()) {
        const QJsonObject to = v.toObject();
        const QString txt = to.value(QStringLiteral("text")).toString().trimmed();
        if (txt.isEmpty()) continue;
        m_memoryTraces.push_back(QVariantMap{
            {QStringLiteral("text"), txt},
            {QStringLiteral("date"), to.value(QStringLiteral("date")).toString()}
        });
    }

    m_messages.clear();
    for (const QJsonValue& v : root.value(QStringLiteral("messages")).toArray()) {
        const QJsonObject mo = v.toObject();
        const QString txt = mo.value(QStringLiteral("content")).toString().trimmed();
        if (txt.isEmpty()) continue;
        m_messages.push_back(QVariantMap{
            {QStringLiteral("role"), mo.value(QStringLiteral("role")).toString(QStringLiteral("user"))},
            {QStringLiteral("content"), txt},
            {QStringLiteral("time"), mo.value(QStringLiteral("time")).toString()},
            {QStringLiteral("hadEyes"), mo.value(QStringLiteral("hadEyes")).toBool(false)},
            {QStringLiteral("hadVoice"), mo.value(QStringLiteral("hadVoice")).toBool(false)},
            {QStringLiteral("eyePath"), mo.value(QStringLiteral("eyePath")).toString()}
        });
    }
}

void MxHeimatCompanionEngine::saveHeimatState() const {
    QJsonObject root;
    root.insert(QStringLiteral("activeModel"), m_activeModel);
    root.insert(QStringLiteral("eyesEnabled"), m_eyesEnabled);
    root.insert(QStringLiteral("voiceReplyEnabled"), m_voiceReplyEnabled);
    root.insert(QStringLiteral("watchIntervalSec"), m_watchIntervalSec);

    QJsonArray trArr;
    for (const QVariant& v : m_memoryTraces) {
        const QVariantMap m = v.toMap();
        trArr.append(QJsonObject{
            {QStringLiteral("text"), m.value(QStringLiteral("text")).toString()},
            {QStringLiteral("date"), m.value(QStringLiteral("date")).toString()}
        });
    }
    root.insert(QStringLiteral("memoryTraces"), trArr);

    QJsonArray msgArr;
    const int startIdx = std::max(0, static_cast<int>(m_messages.size()) - 60);
    for (int i = startIdx; i < m_messages.size(); ++i) {
        const QVariantMap m = m_messages[i].toMap();
        msgArr.append(QJsonObject{
            {QStringLiteral("role"), m.value(QStringLiteral("role")).toString()},
            {QStringLiteral("content"), m.value(QStringLiteral("content")).toString()},
            {QStringLiteral("time"), m.value(QStringLiteral("time")).toString()},
            {QStringLiteral("hadEyes"), m.value(QStringLiteral("hadEyes")).toBool()},
            {QStringLiteral("hadVoice"), m.value(QStringLiteral("hadVoice")).toBool()},
            {QStringLiteral("eyePath"), m.value(QStringLiteral("eyePath")).toString()}
        });
    }
    root.insert(QStringLiteral("messages"), msgArr);

    QSaveFile sf(stateFilePath());
    if (sf.open(QIODevice::WriteOnly)) {
        sf.write(QJsonDocument(root).toJson(QJsonDocument::Indented));
        sf.commit();
        ::chmod(stateFilePath().toUtf8().constData(), 0600);
    }
}

void MxHeimatCompanionEngine::setActiveModel(const QString& modelId) {
    const QString clean = modelId.trimmed();
    if (clean.isEmpty() || clean == m_activeModel) return;
    m_activeModel = clean;
    saveHeimatState();
    emit configChanged();
}

void MxHeimatCompanionEngine::setEyesEnabled(bool on) {
    if (m_eyesEnabled == on) return;
    m_eyesEnabled = on;
    if (!on && m_autoWatchActive) {
        m_autoWatchActive = false;
        m_watchTimer.stop();
    } else if (on && m_lastEyeJpegBase64.isEmpty()) {
        captureEyeFrameNow();
    }
    saveHeimatState();
    emit eyesChanged();
}

void MxHeimatCompanionEngine::setAutoWatchActive(bool on) {
    if (m_autoWatchActive == on) return;
    m_autoWatchActive = on;
    if (on) {
        if (!m_eyesEnabled) m_eyesEnabled = true;
        captureEyeFrameNow();
        m_watchTimer.start(std::max(3, m_watchIntervalSec) * 1000);
    } else {
        m_watchTimer.stop();
    }
    emit eyesChanged();
}

void MxHeimatCompanionEngine::setWatchIntervalSec(int sec) {
    const int clamped = std::clamp(sec, 3, 120);
    if (m_watchIntervalSec == clamped) return;
    m_watchIntervalSec = clamped;
    if (m_watchTimer.isActive()) m_watchTimer.start(m_watchIntervalSec * 1000);
    saveHeimatState();
    emit eyesChanged();
}

void MxHeimatCompanionEngine::setVoiceReplyEnabled(bool on) {
    if (m_voiceReplyEnabled == on) return;
    m_voiceReplyEnabled = on;
    if (!on && m_voice) m_voice->stopSpeaking();
    saveHeimatState();
    emit configChanged();
}

void MxHeimatCompanionEngine::refreshLocalModels() {
    QNetworkRequest req(QUrl(QStringLiteral("http://127.0.0.1:11434/api/tags")));
    req.setTransferTimeout(4000);
    QNetworkReply* rep = m_net.get(req);
    connect(rep, &QNetworkReply::finished, this, [this, rep]() {
        QVariantList out;
        QStringList foundIds;
        if (rep->error() == QNetworkReply::NoError) {
            const QJsonArray arr = QJsonDocument::fromJson(rep->readAll()).object().value(QStringLiteral("models")).toArray();
            for (const QJsonValue& v : arr) {
                const QString name = v.toObject().value(QStringLiteral("name")).toString().trimmed();
                if (name.isEmpty()) continue;
                // Keine reinen Embedding- oder reinen Coder-Modelle als Gesprächspartner vorschlagen
                if (name.contains(QLatin1String("embed"), Qt::CaseInsensitive)
                    || name.contains(QLatin1String("coder"), Qt::CaseInsensitive)) {
                    continue;
                }
                const bool hasVision = name.contains(QLatin1String("gemma4"), Qt::CaseInsensitive)
                    || name.contains(QLatin1String("mistral-small3"), Qt::CaseInsensitive)
                    || name.contains(QLatin1String("vl"), Qt::CaseInsensitive)
                    || name.contains(QLatin1String("vision"), Qt::CaseInsensitive);
                QString badge = hasVision ? QStringLiteral("👁️🎙️ ") : QStringLiteral("🎙️🏠 ");
                out.push_back(QVariantMap{
                    {QStringLiteral("id"), name},
                    {QStringLiteral("name"), badge + name}
                });
                foundIds.push_back(name);
            }
        }
        rep->deleteLater();

        if (!foundIds.isEmpty() && !foundIds.contains(m_activeModel)) {
            QString chosen = foundIds.first();
            for (const QString& pref : m_preferredModels) {
                if (foundIds.contains(pref)) { chosen = pref; break; }
            }
            m_activeModel = chosen;
            emit configChanged();
        }
        m_availableModels = out;
        emit modelsChanged();
    });
}

bool MxHeimatCompanionEngine::captureEyeFrameNow() {
    QScreen* scr = QGuiApplication::primaryScreen();
    if (!scr) return false;
    const QPoint cursorPos = QCursor::pos();
    if (QScreen* atCursor = QGuiApplication::screenAt(cursorPos)) scr = atCursor;

    QImage img = scr->grabWindow(0).toImage();
    if (img.isNull()) return false;
    if (img.width() > m_captureMaxWidth) {
        img = img.scaledToWidth(m_captureMaxWidth, Qt::SmoothTransformation);
    }

    QByteArray jpgBytes;
    QBuffer buf(&jpgBytes);
    buf.open(QIODevice::WriteOnly);
    if (!img.save(&buf, "JPG", m_captureJpegQuality)) return false;

    m_lastEyeJpegBase64 = jpgBytes.toBase64();
    const QString runDir = MxLinuxUserContext::current().xdgRuntimeDir;
    QDir().mkpath(runDir);
    const QString stamp = QDateTime::currentDateTime().toString(QStringLiteral("HHmmss-zzz"));
    const QString newPath = runDir + QStringLiteral("/heimat-eye-") + stamp + QStringLiteral(".jpg");
    if (!m_lastEyeFilePath.isEmpty() && m_lastEyeFilePath != newPath) {
        QFile::remove(m_lastEyeFilePath);
    }
    QFile outF(newPath);
    if (outF.open(QIODevice::WriteOnly)) {
        outF.write(jpgBytes);
        outF.close();
        ::chmod(newPath.toUtf8().constData(), 0600);
        m_lastEyeFilePath = newPath;
        m_lastEyePreviewUrl = QStringLiteral("image://mxmedia/") + QString::fromUtf8(QUrl::toPercentEncoding(newPath));
    }
    m_lastEyeTimeLabel = QDateTime::currentDateTime().toString(QStringLiteral("HH:mm:ss"));
    emit eyesChanged();
    return true;
}

void MxHeimatCompanionEngine::addManualTrace(const QString& text) {
    const QString clean = text.simplified();
    if (clean.isEmpty()) return;
    for (const QVariant& v : m_memoryTraces) {
        if (v.toMap().value(QStringLiteral("text")).toString().compare(clean, Qt::CaseInsensitive) == 0) return;
    }
    m_memoryTraces.prepend(QVariantMap{
        {QStringLiteral("text"), clean},
        {QStringLiteral("date"), QDateTime::currentDateTime().toString(QStringLiteral("dd.MM. HH:mm"))}
    });
    while (m_memoryTraces.size() > m_maxMemoryTraces) m_memoryTraces.removeLast();
    saveHeimatState();
    emit memoryTracesChanged();
}

void MxHeimatCompanionEngine::removeMemoryTrace(int index) {
    if (index < 0 || index >= m_memoryTraces.size()) return;
    m_memoryTraces.removeAt(index);
    saveHeimatState();
    emit memoryTracesChanged();
}

void MxHeimatCompanionEngine::clearCurrentSession() {
    abortGeneration();
    m_messages.clear();
    m_streamingDraft.clear();
    saveHeimatState();
    emit messagesChanged();
    emit streamingChanged();
}

} // namespace mx

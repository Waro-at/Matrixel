#include "MxVoiceAndTigerente.hpp"
#include "../vault/MxSqliteVault.hpp"

#include <QCoreApplication>
#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QLocale>
#include <QMouseEvent>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QQuickWindow>
#include <QRegularExpression>
#include <QStandardPaths>
#include <QUrl>

namespace mx {

MxVoiceAndTigerente::MxVoiceAndTigerente(MxSqliteVault* vault, QObject* parent)
    : QObject(parent), m_vault(vault) {
    if (m_vault) {
        m_tigerenteActive = m_vault->getSetting(QStringLiteral("tigerente.active"), QStringLiteral("false")) == QStringLiteral("true");
        m_dwellClickEnabled = m_vault->getSetting(QStringLiteral("tigerente.dwell"), QStringLiteral("true")) != QStringLiteral("false");
        m_dwellMs = qBound(700, m_vault->getSetting(QStringLiteral("tigerente.dwellMs"), QStringLiteral("1300")).toInt(), 3000);
        m_speechLang = m_vault->getSetting(QStringLiteral("tigerente.lang"), QStringLiteral("de"));
    }
    rebuildQuickVoices();
    updateClock();
    connect(&m_clockTimer, &QTimer::timeout, this, &MxVoiceAndTigerente::updateClock);
    m_clockTimer.start(15000);
}

MxVoiceAndTigerente::~MxVoiceAndTigerente() {
    stopSpeaking();
    if (m_recProc) {
        m_recProc->terminate();
        m_recProc->waitForFinished(300);
    }
}

void MxVoiceAndTigerente::updateClock() {
    const QLocale deLoc(QLocale::German, QLocale::Austria);
    const QString next = deLoc.toString(QDateTime::currentDateTime(), QStringLiteral("ddd dd.MM. · HH:mm"));
    if (next != m_clockLabel) {
        m_clockLabel = next;
        emit clockChanged();
    }
}

void MxVoiceAndTigerente::setTigerenteActive(bool on) {
    if (m_tigerenteActive == on) return;
    m_tigerenteActive = on;
    if (m_vault) m_vault->setSetting(QStringLiteral("tigerente.active"), on ? QStringLiteral("true") : QStringLiteral("false"));
    emit tigerenteChanged();
}

void MxVoiceAndTigerente::setDwellClickEnabled(bool on) {
    if (m_dwellClickEnabled == on) return;
    m_dwellClickEnabled = on;
    if (m_vault) m_vault->setSetting(QStringLiteral("tigerente.dwell"), on ? QStringLiteral("true") : QStringLiteral("false"));
    emit tigerenteChanged();
}

void MxVoiceAndTigerente::setDwellMs(int ms) {
    const int clamped = qBound(700, ms, 3000);
    if (m_dwellMs == clamped) return;
    m_dwellMs = clamped;
    if (m_vault) m_vault->setSetting(QStringLiteral("tigerente.dwellMs"), QString::number(clamped));
    emit tigerenteChanged();
}

void MxVoiceAndTigerente::setSpeechLang(const QString& lang) {
    if (m_speechLang == lang || lang.isEmpty()) return;
    m_speechLang = lang;
    if (m_vault) m_vault->setSetting(QStringLiteral("tigerente.lang"), lang);
    rebuildQuickVoices();
    emit tigerenteChanged();
}

void MxVoiceAndTigerente::rebuildQuickVoices() {
    // 6-Sprachen "Meine Stimme" (0 € offline via Speech-Dispatcher, inkl. Betreuer-Deutsch!)
    struct Phrase { const char* icon; const char* de; const char* en; const char* it; const char* tr; };
    const Phrase items[] = {
        {"😊", "Mir geht es gut!", "I am feeling good!", "Sto bene!", "İyiyim!"},
        {"🙋", "Ich brauche bitte kurz Hilfe.", "I need a little help please.", "Ho bisogno di aiuto per favore.", "Biraz yardıma ihtiyacım var."},
        {"🥤", "Ich habe Durst, bitte etwas zu trinken.", "I am thirsty, water please.", "Ho sete, acqua per favore.", "Susadım, lütfen su."},
        {"📖", "Bitte lies mir eine Geschichte vor!", "Please read me a story!", "Leggimi una storia per favore!", "Lütfen bana bir hikaye oku!"},
        {"💛", "Danke schön, das freut mich sehr!", "Thank you very much!", "Grazie mille!", "Çok teşekkür ederim!"},
        {"😴", "Ich möchte mich ein wenig ausruhen.", "I would like to rest a bit.", "Vorrei riposare un po'.", "Biraz dinlenmek istiyorum."}
    };

    QVariantList list;
    for (const auto& p : items) {
        QString localTxt = QString::fromUtf8(p.de);
        if (m_speechLang == QStringLiteral("en")) localTxt = QString::fromUtf8(p.en);
        else if (m_speechLang == QStringLiteral("it")) localTxt = QString::fromUtf8(p.it);
        else if (m_speechLang == QStringLiteral("tr")) localTxt = QString::fromUtf8(p.tr);

        QVariantMap m;
        m.insert(QStringLiteral("icon"), QString::fromUtf8(p.icon));
        m.insert(QStringLiteral("text"), localTxt);
        m.insert(QStringLiteral("careDe"), QString::fromUtf8(p.de));
        list.append(m);
    }
    m_quickVoices = list;
}

void MxVoiceAndTigerente::speakText(const QString& text, const QString& langOverride) {
    stopSpeaking();
    QString clean = text;
    clean.remove(QRegularExpression(QStringLiteral("[`#*_~>\\[\\]]")));
    clean = clean.trimmed().left(1800);
    if (clean.isEmpty()) return;

    const QString lang = langOverride.isEmpty() ? m_speechLang : langOverride;
    m_ttsProc = new QProcess(this);
    connect(m_ttsProc, QOverload<int, QProcess::ExitStatus>::of(&QProcess::finished), this, [this](int, QProcess::ExitStatus) {
        m_speaking = false;
        m_voiceStatus.clear();
        if (m_ttsProc) {
            m_ttsProc->deleteLater();
            m_ttsProc = nullptr;
        }
        emit voiceStateChanged();
    });

    m_speaking = true;
    m_voiceStatus = QStringLiteral("🔊 Liest lokal vor (") + lang.toUpper() + QStringLiteral(") …");
    emit voiceStateChanged();
    QProcess* watchedProc = m_ttsProc;
    QTimer::singleShot(1800, watchedProc, [this, watchedProc]() {
        if (m_ttsProc == watchedProc && watchedProc->state() != QProcess::NotRunning) {
            watchedProc->kill();
        }
    });
    m_ttsProc->start(QStringLiteral("spd-say"), {QStringLiteral("-l"), lang, clean});
}

void MxVoiceAndTigerente::stopSpeaking() {
    if (m_ttsProc) {
        m_ttsProc->kill();
        m_ttsProc->waitForFinished(80);
        m_ttsProc->deleteLater();
        m_ttsProc = nullptr;
    }
    if (m_speaking) {
        m_speaking = false;
        m_voiceStatus.clear();
        emit voiceStateChanged();
    }
}

void MxVoiceAndTigerente::toggleRecording() {
    const QString wavPath = QStringLiteral("/tmp/mx-native-voice.wav");
    if (m_recording && m_recProc) {
        m_recProc->terminate();
        if (!m_recProc->waitForFinished(800)) m_recProc->kill();
        m_recProc->deleteLater();
        m_recProc = nullptr;
        m_recording = false;
        m_voiceStatus = QStringLiteral("🎙️ Transkribiere Spracheingabe …");
        emit voiceStateChanged();
        transcribeWavFile(wavPath);
        return;
    }

    QFile::remove(wavPath);
    m_recProc = new QProcess(this);
    m_recProc->start(QStringLiteral("arecord"),
                     {QStringLiteral("-q"), QStringLiteral("-f"), QStringLiteral("S16_LE"),
                      QStringLiteral("-r"), QStringLiteral("16000"), QStringLiteral("-c"), QStringLiteral("1"), wavPath});
    if (!m_recProc->waitForStarted(600)) {
        m_voiceStatus = QStringLiteral("⚠️ Kein Mikrofon via PipeWire/ALSA gefunden.");
        m_recProc->deleteLater();
        m_recProc = nullptr;
        emit voiceStateChanged();
        return;
    }
    m_recording = true;
    m_voiceStatus = QStringLiteral("🔴 Aufnahme läuft … (Nochmal 🎙️ klicken zum Übernehmen)");
    emit voiceStateChanged();
}

QString MxVoiceAndTigerente::loadGeminiKeyFromEnv() const {
    const QString envKey = qEnvironmentVariable("GEMINI_API_KEY");
    if (!envKey.isEmpty()) return envKey;
    QFile f(QDir::homePath() + QStringLiteral("/Matrixel/.env"));
    if (f.open(QIODevice::ReadOnly)) {
        const QStringList lines = QString::fromUtf8(f.readAll()).split(QLatin1Char('\n'));
        for (const QString& l : lines) {
            const QString t = l.trimmed();
            if (t.startsWith(QStringLiteral("GEMINI_API_KEY="))) {
                QString v = t.mid(15).trimmed();
                if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith('\'') && v.endsWith('\''))) {
                    v = v.mid(1, v.size() - 2);
                }
                return v;
            }
        }
    }
    return {};
}

void MxVoiceAndTigerente::transcribeWavFile(const QString& wavPath) {
    QFile f(wavPath);
    if (!f.open(QIODevice::ReadOnly) || f.size() < 1024) {
        m_voiceStatus = QStringLiteral("⚠️ Aufnahme zu kurz.");
        emit voiceStateChanged();
        return;
    }
    const QByteArray b64 = f.readAll().toBase64();
    const QString apiKey = loadGeminiKeyFromEnv();
    if (apiKey.isEmpty()) {
        m_voiceStatus = QStringLiteral("⚠️ Kein Audio-Transkriptions-Schlüssel in .env gefunden.");
        emit voiceStateChanged();
        return;
    }

    QJsonObject inlineData{{QStringLiteral("mime_type"), QStringLiteral("audio/wav")},
                           {QStringLiteral("data"), QString::fromLatin1(b64)}};
    QJsonArray parts;
    parts.append(QJsonObject{{QStringLiteral("inline_data"), inlineData}});
    parts.append(QJsonObject{{QStringLiteral("text"), QStringLiteral("Transkribiere diese deutschsprachige Spracheingabe exakt wörtlich ohne Zusatzkommentar.")}});
    QJsonArray contents;
    contents.append(QJsonObject{{QStringLiteral("role"), QStringLiteral("user")}, {QStringLiteral("parts"), parts}});
    QJsonObject body{{QStringLiteral("contents"), contents}};

    const QUrl url(QStringLiteral("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=") + apiKey);
    QNetworkRequest req(url);
    req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
    req.setTransferTimeout(25000);

    QNetworkReply* rep = m_net.post(req, QJsonDocument(body).toJson(QJsonDocument::Compact));
    connect(rep, &QNetworkReply::finished, this, [this, rep]() {
        if (rep->error() == QNetworkReply::NoError) {
            const QJsonObject root = QJsonDocument::fromJson(rep->readAll()).object();
            const QJsonArray cands = root.value(QStringLiteral("candidates")).toArray();
            QString txt;
            if (!cands.isEmpty()) {
                const QJsonArray p = cands.first().toObject().value(QStringLiteral("content")).toObject().value(QStringLiteral("parts")).toArray();
                if (!p.isEmpty()) txt = p.first().toObject().value(QStringLiteral("text")).toString().trimmed();
            }
            if (!txt.isEmpty()) {
                m_voiceStatus = QStringLiteral("🎙️ Spracheingabe übernommen!");
                emit transcriptReady(txt);
            } else {
                m_voiceStatus = QStringLiteral("🎙️ Keine Sprache erkannt.");
            }
        } else {
            m_voiceStatus = QStringLiteral("⚠️ Transkription fehlgeschlagen.");
        }
        rep->deleteLater();
        emit voiceStateChanged();
    });
}

void MxVoiceAndTigerente::triggerDwellClick(QObject* rootWinObj, double x, double y) {
    auto* win = qobject_cast<QQuickWindow*>(rootWinObj);
    if (!win) return;
    const QPointF localPos(x, y);
    const QPointF globalPos = win->mapToGlobal(localPos.toPoint());
    QMouseEvent pressEv(QEvent::MouseButtonPress, localPos, globalPos, Qt::LeftButton, Qt::LeftButton, Qt::NoModifier);
    QMouseEvent releaseEv(QEvent::MouseButtonRelease, localPos, globalPos, Qt::LeftButton, Qt::NoButton, Qt::NoModifier);
    QCoreApplication::sendEvent(win, &pressEv);
    QCoreApplication::sendEvent(win, &releaseEv);
}

bool MxVoiceAndTigerente::installDesktopLauncher() {
    const QString appDir = QStandardPaths::writableLocation(QStandardPaths::ApplicationsLocation);
    QDir().mkpath(appDir);
    const QString binPath = QFile::exists(QStringLiteral("/usr/bin/matrixel-native"))
        ? QStringLiteral("/usr/bin/matrixel-native")
        : (QDir::homePath() + QStringLiteral("/Matrixel/native/bin/matrixel-native"));
    const QString iconPath = QFile::exists(QStringLiteral("/usr/share/icons/hicolor/512x512/apps/matrixel-native.png"))
        ? QStringLiteral("matrixel-native")
        : (QDir::homePath() + QStringLiteral("/Matrixel/public/pwa-512x512.png"));

    const QString desktopEntry = QStringLiteral(
        "[Desktop Entry]\n"
        "Type=Application\n"
        "Version=1.0\n"
        "Name=Matrixel Native OS (C++20)\n"
        "Comment=100% Browserfreies KI-Betriebssystem (C++20 · Qt6 · Vulkan · Wayland)\n"
        "Exec=%1\n"
        "Icon=%2\n"
        "Terminal=false\n"
        "Categories=System;Utility;Development;\n"
        "StartupWMClass=matrixel-native\n").arg(binPath, iconPath);

    QFile f1(appDir + QStringLiteral("/matrixel-native.desktop"));
    if (f1.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
        f1.write(desktopEntry.toUtf8());
        f1.setPermissions(QFileDevice::ReadOwner | QFileDevice::WriteOwner | QFileDevice::ExeOwner
                          | QFileDevice::ReadGroup | QFileDevice::ReadOther);
    }
    const QString deskDir = QStandardPaths::writableLocation(QStandardPaths::DesktopLocation);
    if (!deskDir.isEmpty() && QDir(deskDir).exists()) {
        QFile f2(deskDir + QStringLiteral("/Matrixel-Native-OS.desktop"));
        if (f2.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
            f2.write(desktopEntry.toUtf8());
            f2.setPermissions(QFileDevice::ReadOwner | QFileDevice::WriteOwner | QFileDevice::ExeOwner
                              | QFileDevice::ReadGroup | QFileDevice::ExeGroup | QFileDevice::ReadOther | QFileDevice::ExeOther);
        }
    }
    m_voiceStatus = QStringLiteral("✅ Starter im Linux-Menü & auf dem Schreibtisch angelegt!");
    emit voiceStateChanged();
    return true;
}

} // namespace mx

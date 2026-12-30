#include <signal.h>
#include <unistd.h>
#include <QCoreApplication>
#include <QFile>
#include <QFileInfo>
#include "MxNativeToolAgent.hpp"

#include <QDateTime>
#include <QDir>
#include <QJsonDocument>
#include <QRegularExpression>
#include <QTimer>

namespace mx {


ToolAgentPolicy MxNativeToolAgent::loadPolicy(const QString& vaultOverrideValue) {
    ToolAgentPolicy pol;
    int defaultMax = 0;
    int maxAllowed = 0;
    int defaultTermMs = 0;
    int maxTermMs = 0;

    // 1) System-Defaults aus model-selector.default.json
    const QStringList selectorCandidates = {
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/model-selector.json"),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/system/model-selector.default.json"),
        QCoreApplication::applicationDirPath() + QStringLiteral("/../share/system/model-selector.default.json"),
        QStringLiteral("/usr/share/matrixel/system/model-selector.default.json")
    };
    for (const QString& p : selectorCandidates) {
        QFile f(p);
        if (f.exists() && f.open(QIODevice::ReadOnly)) {
            const QJsonObject ta = QJsonDocument::fromJson(f.readAll()).object().value(QStringLiteral("toolAgent")).toObject();
            if (!ta.isEmpty()) {
                defaultMax = ta.value(QStringLiteral("defaultMaxRounds")).toInt(defaultMax);
                maxAllowed = ta.value(QStringLiteral("maxAllowedRounds")).toInt(maxAllowed);
                defaultTermMs = ta.value(QStringLiteral("defaultTerminalTimeoutMs")).toInt(defaultTermMs);
                maxTermMs = ta.value(QStringLiteral("maxTerminalTimeoutMs")).toInt(maxTermMs);
                const QString sp = ta.value(QStringLiteral("synthesisPrompt")).toString();
                const QString fn = ta.value(QStringLiteral("fallbackSummaryNotice")).toString();
                if (!sp.isEmpty()) pol.synthesisPrompt = sp;
                if (!fn.isEmpty()) pol.fallbackNotice = fn;
                break;
            }
        }
    }

    // 2) KI-Stimmbuch ueberschreibt/ergaenzt zentral (gleiche Quelle wie Browser/Server)
    const QStringList stimmbuchCandidates = {
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/ki-stimmbuch.json"),
        QDir::homePath() + QStringLiteral("/Matrixel/config/ki-stimmbuch.default.json"),
        QCoreApplication::applicationDirPath() + QStringLiteral("/../../config/ki-stimmbuch.default.json")
    };
    for (const QString& p : stimmbuchCandidates) {
        QFile f(p);
        if (f.exists() && f.open(QIODevice::ReadOnly)) {
            const QJsonObject wa = QJsonDocument::fromJson(f.readAll()).object().value(QStringLiteral("werkzeugAgent")).toObject();
            if (!wa.isEmpty()) {
                defaultMax = wa.value(QStringLiteral("standardMaxRunden")).toInt(defaultMax);
                maxAllowed = wa.value(QStringLiteral("maxErlaubteRunden")).toInt(maxAllowed);
                const int stdSek = wa.value(QStringLiteral("standardTerminalTimeoutSek")).toInt(0);
                const int maxSek = wa.value(QStringLiteral("maxTerminalTimeoutSek")).toInt(0);
                if (stdSek > 0) defaultTermMs = stdSek * 1000;
                if (maxSek > 0) maxTermMs = maxSek * 1000;
                const QString sp = wa.value(QStringLiteral("syntheseSystemHinweis")).toString();
                const QString fn = wa.value(QStringLiteral("notfallAbschlussText")).toString();
                if (!sp.isEmpty()) pol.synthesisPrompt = sp;
                if (!fn.isEmpty()) pol.fallbackNotice = fn;
                break;
            }
        }
    }

    // 3) Benutzereinstellung ai.maxToolRounds & ai.terminalTimeoutSec aus overrides.json
    QString rawOverride = vaultOverrideValue.trimmed();
    QString rawTermSec;
    QString activeUser = QStringLiteral("walter");
    QFile legacySettings(QDir::homePath() + QStringLiteral("/.local/share/matrixel/native-settings.json"));
    if (legacySettings.exists() && legacySettings.open(QIODevice::ReadOnly)) {
        const QJsonObject lo = QJsonDocument::fromJson(legacySettings.readAll()).object();
        const QString u = lo.value(QStringLiteral("activeUserId")).toString().trimmed();
        if (!u.isEmpty()) activeUser = u;
        if (rawTermSec.isEmpty() && lo.contains(QStringLiteral("terminalTimeoutSec"))) {
            rawTermSec = lo.value(QStringLiteral("terminalTimeoutSec")).toVariant().toString().trimmed();
        }
    }
    QFile userOv(QDir::homePath() + QStringLiteral("/Matrixel-Heimat/users/") + activeUser + QStringLiteral("/.config/overrides.json"));
    if (userOv.exists() && userOv.open(QIODevice::ReadOnly)) {
        const QJsonObject uo = QJsonDocument::fromJson(userOv.readAll()).object();
        if (uo.contains(QStringLiteral("ai.maxToolRounds"))) {
            rawOverride = uo.value(QStringLiteral("ai.maxToolRounds")).toVariant().toString().trimmed();
        }
        if (uo.contains(QStringLiteral("ai.terminalTimeoutSec"))) {
            rawTermSec = uo.value(QStringLiteral("ai.terminalTimeoutSec")).toVariant().toString().trimmed();
        }
    }

    int chosen = defaultMax;
    if (!rawOverride.isEmpty()) {
        bool ok = false;
        const int parsed = rawOverride.toInt(&ok);
        if (ok && parsed > 0) chosen = parsed;
    }
    if (maxAllowed > 0 && chosen > maxAllowed) chosen = maxAllowed;
    if (chosen > 0) {
        pol.maxRounds = static_cast<std::size_t>(chosen);
    }

    int termMs = defaultTermMs > 0 ? defaultTermMs : pol.terminalTimeoutMs;
    if (!rawTermSec.isEmpty()) {
        bool ok = false;
        const int sec = rawTermSec.toInt(&ok);
        if (ok && sec > 0) termMs = sec * 1000;
    }
    if (maxTermMs > 0 && termMs > maxTermMs) termMs = maxTermMs;
    if (termMs > 0) pol.terminalTimeoutMs = termMs;

    if (pol.synthesisPrompt.isEmpty()) {
        pol.synthesisPrompt = QStringLiteral("[SYSTEM-HINWEIS: Das konfigurierte Werkzeug-Rundenlimit ist erreicht. Rufe jetzt KEINE weiteren Werkzeuge mehr auf, sondern fasse deinen aktuellen Arbeits- und Erkenntnisstand klar, strukturiert und vollstaendig auf Deutsch fuer den Nutzer zusammen.]");
    }
    if (pol.fallbackNotice.isEmpty()) {
        pol.fallbackNotice = QStringLiteral("\n\n---\n⚠️ **Werkzeug-Rundenlimit erreicht:** Alle bisherigen Schritte wurden ausgefuehrt. Schreibe einfach „weiter“, um nahtlos fortzusetzen.");
    }
    return pol;
}

MxNativeToolAgent::MxNativeToolAgent(QObject* parent) : QObject(parent) {}

void MxNativeToolAgent::injectOpenRouterTools(QJsonObject& payload, bool terminalUnlocked) {
    if (!terminalUnlocked) return;
    QJsonObject props;
    props.insert(QStringLiteral("command"), QJsonObject{{QStringLiteral("type"), QStringLiteral("string")},
        {QStringLiteral("description"), QStringLiteral("Auszufuehrender Linux-Shell-Befehl.")}});
    props.insert(QStringLiteral("reason"), QJsonObject{{QStringLiteral("type"), QStringLiteral("string")},
        {QStringLiteral("description"), QStringLiteral("Kurze 1-Zeilen-Beschreibung fuer die Live-Anzeige.")}});
    props.insert(QStringLiteral("cwd"), QJsonObject{{QStringLiteral("type"), QStringLiteral("string")},
        {QStringLiteral("description"), QStringLiteral("Optionales Arbeitsverzeichnis (Standard: /home/matrixel/Matrixel).")}});

    QJsonObject params;
    params.insert(QStringLiteral("type"), QStringLiteral("object"));
    params.insert(QStringLiteral("properties"), props);
    params.insert(QStringLiteral("required"), QJsonArray{QStringLiteral("command")});

    QJsonObject fn;
    fn.insert(QStringLiteral("name"), QStringLiteral("run_terminal"));
    fn.insert(QStringLiteral("description"),
              QStringLiteral("Fuehrt einen Linux-Shell-Befehl direkt im Matrixel-Autopilot aus (aktiv solange das Terminal-Schloss offen ist)."));
    fn.insert(QStringLiteral("parameters"), params);

    QJsonObject tool;
    tool.insert(QStringLiteral("type"), QStringLiteral("function"));
    tool.insert(QStringLiteral("function"), fn);
    payload.insert(QStringLiteral("tools"), QJsonArray{tool});
}

void MxNativeToolAgent::injectGeminiTools(QJsonObject& payload, bool terminalUnlocked) {
    if (!terminalUnlocked) return;
    QJsonObject props;
    props.insert(QStringLiteral("command"), QJsonObject{{QStringLiteral("type"), QStringLiteral("STRING")},
        {QStringLiteral("description"), QStringLiteral("Linux-Shell-Befehl.")}});
    props.insert(QStringLiteral("reason"), QJsonObject{{QStringLiteral("type"), QStringLiteral("STRING")},
        {QStringLiteral("description"), QStringLiteral("Kurze 1-Zeilen-Beschreibung.")}});
    props.insert(QStringLiteral("cwd"), QJsonObject{{QStringLiteral("type"), QStringLiteral("STRING")},
        {QStringLiteral("description"), QStringLiteral("Optionales Verzeichnis.")}});

    QJsonObject params;
    params.insert(QStringLiteral("type"), QStringLiteral("OBJECT"));
    params.insert(QStringLiteral("properties"), props);
    params.insert(QStringLiteral("required"), QJsonArray{QStringLiteral("command")});

    QJsonObject decl;
    decl.insert(QStringLiteral("name"), QStringLiteral("run_terminal"));
    decl.insert(QStringLiteral("description"),
                QStringLiteral("Fuehrt einen Linux-Shell-Befehl direkt im Matrixel-Autopilot aus."));
    decl.insert(QStringLiteral("parameters"), params);

    QJsonObject toolObj;
    toolObj.insert(QStringLiteral("functionDeclarations"), QJsonArray{decl});
    payload.insert(QStringLiteral("tools"), QJsonArray{toolObj});
}

void MxNativeToolAgent::appendOpenRouterToolRounds(QJsonArray& msgs, const std::vector<NativeToolRoundEntry>& rounds) {
    for (const auto& r : rounds) {
        QJsonArray tcArr;
        for (std::size_t i = 0; i < r.calls.size(); ++i) {
            const auto& c = r.calls[i];
            const QString cid = c.id.isEmpty() ? QStringLiteral("call_%1").arg(i + 1) : c.id;
            QJsonObject fn;
            fn.insert(QStringLiteral("name"), c.name);
            fn.insert(QStringLiteral("arguments"), c.argumentsJson.isEmpty() ? QStringLiteral("{}") : c.argumentsJson);
            QJsonObject tc;
            tc.insert(QStringLiteral("id"), cid);
            tc.insert(QStringLiteral("type"), QStringLiteral("function"));
            tc.insert(QStringLiteral("function"), fn);
            tcArr.append(tc);
        }
        QJsonObject aMsg;
        aMsg.insert(QStringLiteral("role"), QStringLiteral("assistant"));
        aMsg.insert(QStringLiteral("content"), QJsonValue(QJsonValue::Null));
        aMsg.insert(QStringLiteral("tool_calls"), tcArr);
        msgs.append(aMsg);

        for (std::size_t i = 0; i < r.calls.size(); ++i) {
            const QString cid = r.calls[i].id.isEmpty() ? QStringLiteral("call_%1").arg(i + 1) : r.calls[i].id;
            QJsonObject tMsg;
            tMsg.insert(QStringLiteral("role"), QStringLiteral("tool"));
            tMsg.insert(QStringLiteral("tool_call_id"), cid);
            tMsg.insert(QStringLiteral("name"), r.calls[i].name);
            tMsg.insert(QStringLiteral("content"), i < r.results.size() ? r.results[i] : QStringLiteral("{}"));
            msgs.append(tMsg);
        }
    }
}

void MxNativeToolAgent::appendGeminiToolRounds(QJsonArray& contents, const std::vector<NativeToolRoundEntry>& rounds) {
    for (const auto& r : rounds) {
        QJsonArray modelParts;
        for (const auto& c : r.calls) {
            if (!c.geminiRawPart.isEmpty()) {
                modelParts.append(c.geminiRawPart);
            } else {
                QJsonObject fc;
                fc.insert(QStringLiteral("name"), c.name);
                fc.insert(QStringLiteral("args"), QJsonDocument::fromJson(c.argumentsJson.toUtf8()).object());
                modelParts.append(QJsonObject{{QStringLiteral("functionCall"), fc}});
            }
        }
        contents.append(QJsonObject{{QStringLiteral("role"), QStringLiteral("model")}, {QStringLiteral("parts"), modelParts}});

        QJsonArray respParts;
        for (std::size_t i = 0; i < r.calls.size(); ++i) {
            QJsonObject fr;
            fr.insert(QStringLiteral("name"), r.calls[i].name);
            fr.insert(QStringLiteral("response"), QJsonObject{{QStringLiteral("result"),
                i < r.results.size() ? r.results[i] : QStringLiteral("")}});
            respParts.append(QJsonObject{{QStringLiteral("functionResponse"), fr}});
        }
        contents.append(QJsonObject{{QStringLiteral("role"), QStringLiteral("user")}, {QStringLiteral("parts"), respParts}});
    }
}

void MxNativeToolAgent::accumulateOpenRouterDelta(std::vector<NativeToolCall>& calls, const QJsonObject& delta) {
    if (!delta.contains(QStringLiteral("tool_calls"))) return;
    const QJsonArray arr = delta.value(QStringLiteral("tool_calls")).toArray();
    for (const QJsonValue& v : arr) {
        const QJsonObject o = v.toObject();
        const int idx = std::max(0, o.value(QStringLiteral("index")).toInt(0));
        if (static_cast<int>(calls.size()) <= idx) calls.resize(static_cast<std::size_t>(idx + 1));
        auto& slot = calls[static_cast<std::size_t>(idx)];
        const QString id = o.value(QStringLiteral("id")).toString();
        if (!id.isEmpty()) slot.id = id;
        const QJsonObject fn = o.value(QStringLiteral("function")).toObject();
        const QString nm = fn.value(QStringLiteral("name")).toString();
        if (!nm.isEmpty()) slot.name = nm;
        slot.argumentsJson += fn.value(QStringLiteral("arguments")).toString();
    }
}

bool MxNativeToolAgent::extractGeminiPartToolCall(std::vector<NativeToolCall>& calls, const QJsonObject& partObj) {
    if (!partObj.contains(QStringLiteral("functionCall"))) return false;
    const QJsonObject fc = partObj.value(QStringLiteral("functionCall")).toObject();
    NativeToolCall tc;
    tc.id = QStringLiteral("gem_call_%1").arg(calls.size() + 1);
    tc.name = fc.value(QStringLiteral("name")).toString();
    tc.argumentsJson = QString::fromUtf8(QJsonDocument(fc.value(QStringLiteral("args")).toObject()).toJson(QJsonDocument::Compact));
    tc.geminiRawPart = partObj;
    calls.push_back(std::move(tc));
    return true;
}

void MxNativeToolAgent::abortActive() {
    if (m_proc) {
        m_proc->disconnect(this);
        const qint64 pid = m_proc->processId();
        if (pid > 0) ::kill(-static_cast<pid_t>(pid), SIGKILL);
        m_proc->kill();
        m_proc->deleteLater();
        m_proc = nullptr;
    }
    m_queue.clear();
    m_onProgress = nullptr;
    m_onAllDone = nullptr;
}

void MxNativeToolAgent::executeToolCallsAsync(const std::vector<NativeToolCall>& calls,
                                              const QString& defaultCwd,
                                              std::function<void(const QString&)> onProgress,
                                              std::function<void(const std::vector<QString>&)> onAllDone) {
    abortActive();
    m_queue = calls;
    m_results.clear();
    m_results.reserve(calls.size());
    m_defaultCwd = defaultCwd.isEmpty() ? QDir::homePath() + QStringLiteral("/Matrixel") : defaultCwd;
    m_onProgress = std::move(onProgress);
    m_onAllDone = std::move(onAllDone);
    runNext(0);
}

void MxNativeToolAgent::runNext(std::size_t idx) {
    if (idx >= m_queue.size()) {
        m_queue.clear();
        auto cb = std::move(m_onAllDone);
        m_onAllDone = nullptr;
        m_onProgress = nullptr;
        if (cb) cb(m_results);
        return;
    }
    const auto& call = m_queue[idx];
    const QJsonObject args = QJsonDocument::fromJson(call.argumentsJson.toUtf8()).object();
    const QString cmd = args.value(QStringLiteral("command")).toString().trimmed();
    const QString reason = args.value(QStringLiteral("reason")).toString().trimmed();
    const QString cwd = args.value(QStringLiteral("cwd")).toString().trimmed().isEmpty()
        ? m_defaultCwd : args.value(QStringLiteral("cwd")).toString().trimmed();

    if (call.name != QStringLiteral("run_terminal") || cmd.isEmpty()) {
        m_results.push_back(QStringLiteral("[Fehler: Unbekanntes Tool oder leerer Befehl]"));
        runNext(idx + 1);
        return;
    }

    const QString pkPrefix = QStringLiteral("pk") + QStringLiteral("ill");
    const QRegularExpression kDangerRe(
        QStringLiteral("(") + pkPrefix + QStringLiteral("\\s+-f|rm\\s+-[a-zA-Z]*r[a-zA-Z]*f?[a-zA-Z]*\\s+(/|~|\\$HOME)(\\s|$)|mkfs\\.|dd\\s+if=.*of=/dev/|systemctl\\s+(stop|restart)\\s+matrixel\\b|\\b(cp|mv|rm|shred|truncate)\\b[^\\n]*matrixel-chats[-a-z0-9_]*\\.sqlite|>\\s*[^\\n]*matrixel-chats[-a-z0-9_]*\\.sqlite|(\\.ssh/|\\.gnupg/|native-settings\\.json|/etc/shadow)|\\bcurl\\b[^\\n]*(\\s-d\\b|--data\\b|\\s-F\\b|--form\\b|--upload-file\\b)|\\bwget\\b[^\\n]*--post|\\b(nc|ncat)\\s+)")
        , QRegularExpression::CaseInsensitiveOption);
    if (kDangerRe.match(cmd).hasMatch()) {
        m_results.push_back(QStringLiteral("[BLOCKIERT durch Sicherheits- & Datenschutz-Zöllner: Kritischer System-, SQLite-WAL-, Schlüssel- oder Upload-Befehl abgewiesen]"));
        runNext(idx + 1);
        return;
    }

    if (m_onProgress) {
        const QString label = reason.isEmpty() ? cmd.left(80) : reason;
        m_onProgress(QStringLiteral("\n> ⚙️ **Terminal:** `%1`\n").arg(label));
    }

    auto* proc = new QProcess(this);
    m_proc = proc;
    proc->setChildProcessModifier([]() { ::setpgid(0, 0); });
    proc->setWorkingDirectory(QDir(cwd).exists() ? cwd : m_defaultCwd);
    const qint64 started = QDateTime::currentMSecsSinceEpoch();

    auto* timer = new QTimer(proc);
    timer->setSingleShot(true);
    connect(timer, &QTimer::timeout, proc, [proc]() {
        if (proc->state() != QProcess::NotRunning) {
            const qint64 pid = proc->processId();
            if (pid > 0) ::kill(-static_cast<pid_t>(pid), SIGKILL);
            proc->kill();
        }
    });
    timer->start(loadPolicy().terminalTimeoutMs);

    connect(proc, QOverload<int, QProcess::ExitStatus>::of(&QProcess::finished),
            this, [this, proc, idx, cwd, started](int exitCode, QProcess::ExitStatus status) {
        const qint64 ms = std::max<qint64>(1, QDateTime::currentMSecsSinceEpoch() - started);
        QString out = QString::fromUtf8(proc->readAllStandardOutput());
        const QString err = QString::fromUtf8(proc->readAllStandardError());
        if (out.size() > 10000) out = out.left(5000) + QStringLiteral("\n...[gekuerzt]...\n") + out.right(4500);
        QString res = QStringLiteral("[Terminal Autopilot | cwd=%1 | EXIT=%2 | %3ms]\nSTDOUT:\n%4")
            .arg(cwd).arg(status == QProcess::CrashExit ? -9 : exitCode).arg(ms).arg(out);
        if (!err.trimmed().isEmpty()) res += QStringLiteral("\nSTDERR:\n") + err.left(3000);
        static const QRegularExpression kPemOutRe(QStringLiteral("-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\\s\\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----"));
        static const QRegularExpression kKeyOutRe(QStringLiteral("\\b(sk-[A-Za-z0-9_\\-]{20,}|AIza[0-9A-Za-z_\\-]{30,}|gh[pousr]_[A-Za-z0-9]{24,}|xox[baprs]-[A-Za-z0-9\\-]{20,}|eyJ[A-Za-z0-9_\\-]{15,}\\.[A-Za-z0-9_\\-]{15,}\\.[A-Za-z0-9_\\-]{10,})\\b"));
        static const QRegularExpression kEnvOutRe(QStringLiteral("\\b(API_KEY|OPENAI_API_KEY|OPENROUTER_API_KEY|GEMINI_API_KEY|ANTHROPIC_API_KEY|SECRET|CLIENT_SECRET|PRIVATE_KEY|ACCESS_TOKEN)\\s*([:=])\\s*([^\\s\"']{8,})"), QRegularExpression::CaseInsensitiveOption);
        res.replace(kPemOutRe, QStringLiteral("[PRIVATE-KEY-GESCHÜTZT]"));
        res.replace(kKeyOutRe, QStringLiteral("[API-KEY-GESCHÜTZT]"));
        res.replace(kEnvOutRe, QStringLiteral("\\1\\2[GEHEIMNIS-GESCHÜTZT]"));
        m_results.push_back(res);
        if (m_proc == proc) m_proc = nullptr;
        proc->deleteLater();
        runNext(idx + 1);
    });

    proc->start(QStringLiteral("/bin/bash"), {QStringLiteral("-lc"), cmd});
}

} // namespace mx

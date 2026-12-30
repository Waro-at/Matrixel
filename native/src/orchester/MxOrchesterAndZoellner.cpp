#include "MxOrchesterAndZoellner.hpp"
#include "../vault/MxSqliteVault.hpp"

#include <QDir>
#include <QElapsedTimer>
#include <QFile>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QRegularExpression>
#include <QUrl>

namespace mx {

MxOrchesterAndZoellner::MxOrchesterAndZoellner(MxSqliteVault* vault, QObject* parent)
    : QObject(parent), m_vault(vault) {
    if (m_vault) {
        m_zoellnerEnabled = m_vault->getSetting(QStringLiteral("zoellner.enabled"), QStringLiteral("true")) != QStringLiteral("false");
        m_maskedTotal = m_vault->getSetting(QStringLiteral("zoellner.maskedTotal"), QStringLiteral("0")).toInt();
    }
    reloadMusicians();
}

void MxOrchesterAndZoellner::setZoellnerEnabled(bool on) {
    if (m_zoellnerEnabled == on) return;
    m_zoellnerEnabled = on;
    if (m_vault) m_vault->setSetting(QStringLiteral("zoellner.enabled"), on ? QStringLiteral("true") : QStringLiteral("false"));
    m_lastNote = on
        ? QStringLiteral("🛡️ 0-ms Zöllner aktiv (schützt IBAN, Kreditkarten & Keys vor Cloud-Versand)")
        : QStringLiteral("⚠️ Zöllner pausiert (Prompts gehen ungefiltert an Cloud)");
    emit zoellnerChanged();
}

bool MxOrchesterAndZoellner::passesLuhn(const QString& digitsOnly) {
    if (digitsOnly.size() < 13 || digitsOnly.size() > 19) return false;
    int sum = 0;
    bool alt = false;
    for (int i = digitsOnly.size() - 1; i >= 0; --i) {
        const QChar c = digitsOnly.at(i);
        if (!c.isDigit()) return false;
        int n = c.digitValue();
        if (alt) {
            n *= 2;
            if (n > 9) n -= 9;
        }
        sum += n;
        alt = !alt;
    }
    return (sum % 10) == 0;
}

QString MxOrchesterAndZoellner::scrubPromptForCloud(const QString& input) {
    if (!m_zoellnerEnabled || input.isEmpty()) return input;
    QString out = input;
    int hits = 0;

    // 0. Private SSH-/PEM-Schlüsselblöcke
    static const QRegularExpression pemRe(
        QStringLiteral("-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\\s\\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----"));
    if (pemRe.match(out).hasMatch()) {
        out.replace(pemRe, QStringLiteral("[PRIVATE-KEY-GESCHÜTZT]"));
        ++hits;
    }

    // 0b. JWTs & explizite ENV-Secrets
    static const QRegularExpression jwtRe(
        QStringLiteral("\\beyJ[A-Za-z0-9_\\-]{15,}\\.[A-Za-z0-9_\\-]{15,}\\.[A-Za-z0-9_\\-]{10,}\\b"));
    if (jwtRe.match(out).hasMatch()) {
        out.replace(jwtRe, QStringLiteral("[TOKEN-GESCHÜTZT]"));
        ++hits;
    }
    static const QRegularExpression envSecRe(
        QStringLiteral("\\b(API_KEY|OPENAI_API_KEY|OPENROUTER_API_KEY|GEMINI_API_KEY|ANTHROPIC_API_KEY|SECRET|CLIENT_SECRET|PRIVATE_KEY|ACCESS_TOKEN)\\s*([:=])\\s*([^\\s\"']{8,})"),
        QRegularExpression::CaseInsensitiveOption);
    if (envSecRe.match(out).hasMatch()) {
        out.replace(envSecRe, QStringLiteral("\\1\\2[GEHEIMNIS-GESCHÜTZT]"));
        ++hits;
    }

    // 1. API-Keys & geheime Tokens (OpenAI/OpenRouter sk-..., Google AIza..., GitHub ghp_...)
    static const QRegularExpression keyRe(
        QStringLiteral("\\b(sk-[A-Za-z0-9_\\-]{20,}|AIza[0-9A-Za-z_\\-]{30,}|ghp_[A-Za-z0-9]{25,}|xox[baprs]-[A-Za-z0-9\\-]{20,})\\b"));
    QRegularExpressionMatchIterator itKey = keyRe.globalMatch(out);
    QStringList foundKeys;
    while (itKey.hasNext()) foundKeys.append(itKey.next().captured(0));
    for (const QString& k : foundKeys) {
        out.replace(k, QStringLiteral("[API-KEY-GESCHÜTZT]"));
        ++hits;
    }

    // 2. Europäische IBANs (AT, DE, CH, IT, FR, ES, NL ...)
    static const QRegularExpression ibanRe(
        QStringLiteral("\\b[A-Z]{2}\\d{2}(?:[ ]?[0-9A-Z]{4}){3,7}(?:[ ]?[0-9A-Z]{1,3})?\\b"));
    QRegularExpressionMatchIterator itIban = ibanRe.globalMatch(out);
    QStringList foundIbans;
    while (itIban.hasNext()) {
        const QString cand = itIban.next().captured(0);
        const QString compact = QString(cand).remove(QLatin1Char(' '));
        if (compact.size() >= 15 && compact.size() <= 34) foundIbans.append(cand);
    }
    for (const QString& ib : foundIbans) {
        out.replace(ib, QStringLiteral("[IBAN-GESCHÜTZT]"));
        ++hits;
    }

    // 3. Echte Kreditkartennummern (13–19 Ziffern mit Luhn-Prüfsumme, linear ohne Backtracking!)
    static const QRegularExpression ccRe(QStringLiteral("\\b\\d(?:[ -]?\\d){12,18}\\b"));
    QRegularExpressionMatchIterator itCc = ccRe.globalMatch(out);
    QStringList foundCards;
    while (itCc.hasNext()) {
        const QString raw = itCc.next().captured(0);
        QString digits = raw;
        digits.remove(QLatin1Char(' ')).remove(QLatin1Char('-'));
        if (passesLuhn(digits)) foundCards.append(raw);
    }
    for (const QString& cc : foundCards) {
        out.replace(cc, QStringLiteral("[KARTE-GESCHÜTZT]"));
        ++hits;
    }

    if (hits > 0) {
        m_maskedTotal += hits;
        if (m_vault) m_vault->setSetting(QStringLiteral("zoellner.maskedTotal"), QString::number(m_maskedTotal));
        m_lastNote = QStringLiteral("🛡️ Zöllner hat gerade %1 sensible Angabe(n) vor Cloud-Versand geschützt!").arg(hits);
        emit zoellnerChanged();
    }
    return out;
}

void MxOrchesterAndZoellner::reloadMusicians() {
    // Liest Modelle aus ki-stimmbuch.json oder nutzt verfügbare lokale Ollama-Modelle (0 Konstanten-Zwang!)
    QString defaultLocalModel;
    const QString stimmbuchPath = QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/ki-stimmbuch.json");
    QJsonObject roleMap;
    QFile f(stimmbuchPath);
    if (f.open(QIODevice::ReadOnly)) {
        const QJsonObject root = QJsonDocument::fromJson(f.readAll()).object();
        roleMap = root.value(QStringLiteral("musikerModelle")).toObject();
    }

    QNetworkRequest req(QUrl(QStringLiteral("http://127.0.0.1:11434/api/tags")));
    req.setTransferTimeout(1500);
    QNetworkReply* rep = m_net.get(req);
    connect(rep, &QNetworkReply::finished, this, [this, rep, roleMap]() {
        QStringList ollamaModels;
        if (rep->error() == QNetworkReply::NoError) {
            const QJsonArray arr = QJsonDocument::fromJson(rep->readAll()).object().value(QStringLiteral("models")).toArray();
            for (const QJsonValue& v : arr) {
                const QString n = v.toObject().value(QStringLiteral("name")).toString();
                if (!n.isEmpty() && !n.contains(QStringLiteral("embed"), Qt::CaseInsensitive)) {
                    ollamaModels.append(n);
                }
            }
        }
        rep->deleteLater();

        const QString fallback = ollamaModels.isEmpty() ? QStringLiteral("(Ollama offline)") : ollamaModels.first();
        auto pick = [&](const QString& key, const QString& preferSub) {
            const QString cfg = roleMap.value(key).toString();
            if (!cfg.isEmpty() && ollamaModels.contains(cfg)) return cfg;
            for (const QString& m : ollamaModels) {
                if (m.contains(preferSub, Qt::CaseInsensitive)) return m;
            }
            return fallback;
        };

        struct RoleDef { const char* id; const char* icon; const char* title; const char* hint; const char* sub; };
        const RoleDef defs[] = {
            {"hausgeist", "⚡", "Hausgeist (Schnell-Helfer)", "Kurze Zusammenfassungen, Übersetzungen & Alltags-Fleiß", "gemma"},
            {"baumeister", "🛠️", "Baumeister & Code-Lotse", "Lokale Code-Prüfung, Regex, Shell & C++/TS-Analyse", "coder"},
            {"gedaechtnis", "🧠", "Gedächtnis-Pfleger", "Fakten verdichten & Stichpunkte extrahieren", "coder"},
            {"bibliothekar", "📚", "Haus-Bibliothekar", "Texte gliedern, Kapitel & Struktur aufbauen", "qwen"},
            {"zoellner", "🛡️", "Datenschutz-Zöllner", "Sensible Klarnamen/Daten lokal anonymisieren", "gemma"}
        };

        QVariantList list;
        for (const auto& d : defs) {
            QVariantMap m;
            m.insert(QStringLiteral("id"), QString::fromUtf8(d.id));
            m.insert(QStringLiteral("icon"), QString::fromUtf8(d.icon));
            m.insert(QStringLiteral("title"), QString::fromUtf8(d.title));
            m.insert(QStringLiteral("hint"), QString::fromUtf8(d.hint));
            m.insert(QStringLiteral("model"), pick(QString::fromUtf8(d.id), QString::fromUtf8(d.sub)));
            m.insert(QStringLiteral("online"), !ollamaModels.isEmpty());
            list.append(m);
        }
        m_musicians = list;
        emit musiciansChanged();
    });
}

void MxOrchesterAndZoellner::delegateScoreSheet(const QString& roleId, const QString& scoreSheet, const QString& inputText) {
    if (m_busy || scoreSheet.trimmed().isEmpty()) return;

    QString modelName;
    QString title = roleId;
    for (const QVariant& v : m_musicians) {
        const QVariantMap m = v.toMap();
        if (m.value(QStringLiteral("id")).toString() == roleId) {
            modelName = m.value(QStringLiteral("model")).toString();
            title = m.value(QStringLiteral("icon")).toString() + QStringLiteral(" ") + m.value(QStringLiteral("title")).toString();
            break;
        }
    }
    if (modelName.isEmpty() || modelName.startsWith(QLatin1Char('('))) {
        m_lastResult = QStringLiteral("⚠️ Kein lokales Ollama-Modell auf 127.0.0.1:11434 aktiv.");
        emit stateChanged();
        return;
    }

    m_busy = true;
    m_activeRoleLabel = title + QStringLiteral(" · ") + modelName;
    m_lastResult = QStringLiteral("🎻 Lokaler 0-€-Musiker spielt Mini-Notenblatt …");
    emit stateChanged();

    QString fullPrompt = QStringLiteral("Mini-Notenblatt (Auftrag):\n") + scoreSheet.trimmed();
    if (!inputText.trimmed().isEmpty()) {
        fullPrompt += QStringLiteral("\n\nMaterial:\n") + inputText.trimmed();
    }

    QJsonObject body;
    body.insert(QStringLiteral("model"), modelName);
    body.insert(QStringLiteral("stream"), false);
    QJsonArray msgs;
    msgs.append(QJsonObject{{QStringLiteral("role"), QStringLiteral("system")},
                            {QStringLiteral("content"), QStringLiteral("Du bist ein präziser lokaler 0-€-Musiker im Matrixel-KI-Orchester. Antworte knapp, strukturiert und auf Deutsch.")}});
    msgs.append(QJsonObject{{QStringLiteral("role"), QStringLiteral("user")}, {QStringLiteral("content"), fullPrompt}});
    body.insert(QStringLiteral("messages"), msgs);

    QNetworkRequest req(QUrl(QStringLiteral("http://127.0.0.1:11434/api/chat")));
    req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
    req.setTransferTimeout(90000);

    QElapsedTimer timer;
    timer.start();
    QNetworkReply* rep = m_net.post(req, QJsonDocument(body).toJson(QJsonDocument::Compact));
    connect(rep, &QNetworkReply::finished, this, [this, rep, title, modelName, timer]() {
        m_busy = false;
        const double sec = timer.elapsed() / 1000.0;
        if (rep->error() == QNetworkReply::NoError) {
            const QJsonObject obj = QJsonDocument::fromJson(rep->readAll()).object();
            const QString ans = obj.value(QStringLiteral("message")).toObject().value(QStringLiteral("content")).toString().trimmed();
            m_lastResult = QStringLiteral("[%1 · Lokal 0,00 € · %2 · %3 s]\n\n%4")
                               .arg(title, modelName, QString::number(sec, 'f', 1), ans);
        } else {
            m_lastResult = QStringLiteral("⚠️ Musiker-Fehler: ") + rep->errorString();
        }
        rep->deleteLater();
        emit stateChanged();
    });
}

} // namespace mx

#include "memory/MxMemoryLlmCurator.hpp"
#include "ai/MxNativeAiEngine.hpp"
#include "os/MxOrchesterKatalog.hpp"
#include "orchester/MxOrchesterAndZoellner.hpp"

#include <QDir>
#include <QFile>
#include <QJsonArray>
#include <QJsonDocument>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QRegularExpression>
#include <algorithm>

namespace mx {

MxMemoryLlmCurator::MxMemoryLlmCurator(MxSqliteVault* vault,
                                       MxNativeAiEngine* aiEngine,
                                       MxOrchesterKatalog* orchesterKatalog,
                                       MxOrchesterAndZoellner* zoellner,
                                       QObject* parent)
    : QObject(parent)
    , m_vault(vault)
    , m_ai(aiEngine)
    , m_orchKat(orchesterKatalog)
    , m_zoellner(zoellner) {}

QString MxMemoryLlmCurator::effectiveModelId(const QString& stationId) const {
    if (m_orchKat) {
        const QString id = m_orchKat->effectiveModelForPult(stationId);
        if (!id.isEmpty()) return id;
    }
    return m_ai ? m_ai->activeModelId() : QString();
}

QString MxMemoryLlmCurator::effectiveModelLabel(const QString& stationId) const {
    if (m_orchKat) {
        const QString lbl = m_orchKat->effectiveLabelForPult(stationId);
        if (!lbl.isEmpty()) return lbl;
    }
    return QStringLiteral("🧠 Gedächtnis-Pfleger");
}

QJsonObject MxMemoryLlmCurator::loadStimmbuchSection(const QString& key) const {
    const QStringList paths = {
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/ki-stimmbuch.json"),
        QDir::homePath() + QStringLiteral("/Matrixel/config/ki-stimmbuch.default.json")
    };
    for (const QString& p : paths) {
        QFile f(p);
        if (f.exists() && f.open(QIODevice::ReadOnly)) {
            const QJsonObject root = QJsonDocument::fromJson(f.readAll()).object();
            if (root.contains(key)) return root.value(key).toObject();
        }
    }
    return {};
}

QString MxMemoryLlmCurator::stripNoiseAndMarkup(const QString& raw) {
    QString s = raw;
    static const QRegularExpression reTags(
        QStringLiteral("<(?:think|thinking_ampel|board_receipt|board_action|memory_db_action|os_action|personal_os_action|design_action|recall_archive)>[\\s\\S]*?</(?:think|thinking_ampel|board_receipt|board_action|memory_db_action|os_action|personal_os_action|design_action|recall_archive)>"),
        QRegularExpression::CaseInsensitiveOption);
    s.remove(reTags);
    static const QRegularExpression reDanglingThink(QStringLiteral("<think>[\\s\\S]*$"), QRegularExpression::CaseInsensitiveOption);
    s.remove(reDanglingThink);
    static const QRegularExpression reTermLine(QStringLiteral("(?m)^\\s*>\\s*⚙️\\s*\\*\\*Terminal:\\*\\*.*$"));
    s.remove(reTermLine);
    static const QRegularExpression reRoentgen(QStringLiteral("(?m)^\\s*(?:#\\d+\\s+\\[|🔬\\s*\\[UI-Röntgen).*$"));
    s.remove(reRoentgen);
    return s.trimmed();
}

QString MxMemoryLlmCurator::buildCleanOfflineChapterIndex(int firstMsgNr,
                                                          int lastMsgNr,
                                                          const std::vector<VaultMessageRow>& messages) {
    QStringList topics;
    QStringList attachments;
    for (const auto& m : messages) {
        const int nr = m.indexNr > 0 ? m.indexNr : firstMsgNr;
        for (const QVariant& dv : m.docAttachments) {
            const QVariantMap dm = dv.toMap();
            const QString fn = dm.value(QStringLiteral("fileName")).toString();
            if (!fn.isEmpty()) attachments << QStringLiteral("„%1“ (Msg #%2)").arg(fn).arg(nr);
        }
        if (!m.imagePaths.isEmpty()) {
            attachments << QStringLiteral("%1 Bild(er) (Msg #%2)").arg(m.imagePaths.size()).arg(nr);
        }
        QString clean = stripNoiseAndMarkup(m.content).simplified();
        if (clean.size() < 4 || clean == QLatin1String(".")) continue;
        if (clean.size() > 210) {
            int cut = clean.lastIndexOf(QLatin1Char(' '), 205);
            if (cut < 120) cut = 205;
            clean = clean.left(cut) + QStringLiteral("…");
        }
        const QString prefix = (m.role == QLatin1String("user"))
            ? QStringLiteral("Anliegen (#%1): ").arg(nr)
            : QStringLiteral("Ergebnis (#%1): ").arg(nr);
        topics << (prefix + clean);
        if (topics.size() >= 6) break;
    }
    QString out = QStringLiteral("Kapitel-Überblick Msg #%1–#%2:\n").arg(firstMsgNr).arg(lastMsgNr);
    if (!attachments.isEmpty()) {
        out += QStringLiteral("• Anhänge/Medien: ") + attachments.join(QStringLiteral(", ")) + QLatin1Char('\n');
    }
    for (const QString& t : topics) {
        out += QStringLiteral("• ") + t + QLatin1Char('\n');
    }
    return out.trimmed();
}

static QJsonObject parseLooseJsonObject(const QString& rawText) {
    QString s = rawText.trimmed();
    static const QRegularExpression reThink(QStringLiteral("<think>[\\s\\S]*?</think>"), QRegularExpression::CaseInsensitiveOption);
    s.remove(reThink);
    const int firstBrace = s.indexOf(QLatin1Char('{'));
    const int lastBrace = s.lastIndexOf(QLatin1Char('}'));
    if (firstBrace >= 0 && lastBrace > firstBrace) {
        const QByteArray slice = s.mid(firstBrace, lastBrace - firstBrace + 1).toUtf8();
        QJsonParseError pe;
        const QJsonDocument doc = QJsonDocument::fromJson(slice, &pe);
        if (pe.error == QJsonParseError::NoError && doc.isObject()) return doc.object();
    }
    return {};
}

void MxMemoryLlmCurator::runJsonOrTextPrompt(
    const QString& stationId,
    const QString& systemPrompt,
    const QString& userPrompt,
    double temperature,
    int maxTokens,
    std::function<void(bool ok, const QString& rawReply, const QString& modelLbl, const QString& err)> done) {

    const QString fullId = effectiveModelId(stationId);
    const QString modelLbl = effectiveModelLabel(stationId);
    if (!m_ai || !m_ai->catalog() || fullId.isEmpty()) {
        done(false, {}, modelLbl, QStringLiteral("Kein Modell für Gedächtnis-Station konfiguriert."));
        return;
    }
    NativeModelDescriptor desc = m_ai->catalog()->findModel(fullId);
    if (desc.provider.isEmpty()) {
        if (fullId.contains(QStringLiteral("::"))) {
            desc.provider = fullId.section(QStringLiteral("::"), 0, 0);
            desc.rawModelId = fullId.section(QStringLiteral("::"), 1);
        } else {
            desc.provider = QStringLiteral("openrouter");
            desc.rawModelId = fullId;
        }
    }

    QString safeUser = userPrompt;
    if (m_zoellner && desc.provider != QLatin1String("ollama")) {
        safeUser = m_zoellner->scrubPromptForCloud(safeUser);
    }

    if (desc.provider == QLatin1String("ollama")) {
        QString baseUrl = m_vault ? m_vault->getSetting(QStringLiteral("settings.ollamaUrl"), QStringLiteral("http://127.0.0.1:11434"))
                                  : QStringLiteral("http://127.0.0.1:11434");
        if (baseUrl.endsWith(QLatin1Char('/'))) baseUrl.chop(1);
        QNetworkRequest req(QUrl(baseUrl + QStringLiteral("/api/chat")));
        req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
        req.setTransferTimeout(45000);
        QJsonArray msgs{
            QJsonObject{{QStringLiteral("role"), QStringLiteral("system")}, {QStringLiteral("content"), systemPrompt}},
            QJsonObject{{QStringLiteral("role"), QStringLiteral("user")}, {QStringLiteral("content"), safeUser}}
        };
        QJsonObject body{
            {QStringLiteral("model"), desc.rawModelId},
            {QStringLiteral("stream"), false},
            {QStringLiteral("think"), false},
            {QStringLiteral("options"), QJsonObject{{QStringLiteral("temperature"), temperature}}},
            {QStringLiteral("messages"), msgs}
        };
        QNetworkReply* rep = m_net.post(req, QJsonDocument(body).toJson(QJsonDocument::Compact));
        connect(rep, &QNetworkReply::finished, this, [rep, done, modelLbl]() {
            const QByteArray raw = rep->readAll();
            const bool ok = (rep->error() == QNetworkReply::NoError);
            const QString txt = QJsonDocument::fromJson(raw).object()
                                    .value(QStringLiteral("message")).toObject()
                                    .value(QStringLiteral("content")).toString().trimmed();
            done(ok && !txt.isEmpty(), txt, modelLbl, ok ? QString() : rep->errorString());
            rep->deleteLater();
        });
        return;
    }

    const QString apiKey = m_ai->catalog()->apiKeyForProvider(desc.provider);
    if (apiKey.isEmpty()) {
        done(false, {}, modelLbl, QStringLiteral("Kein API-Schlüssel für Provider ") + desc.provider);
        return;
    }

    if (desc.provider == QLatin1String("gemini")) {
        const QUrl url(QStringLiteral("https://generativelanguage.googleapis.com/v1beta/models/")
                       + desc.rawModelId + QStringLiteral(":generateContent?key=") + apiKey);
        QNetworkRequest req(url);
        req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
        req.setTransferTimeout(45000);
        QJsonObject body{
            {QStringLiteral("systemInstruction"), QJsonObject{{QStringLiteral("parts"), QJsonArray{QJsonObject{{QStringLiteral("text"), systemPrompt}}}}}},
            {QStringLiteral("contents"), QJsonArray{QJsonObject{
                {QStringLiteral("role"), QStringLiteral("user")},
                {QStringLiteral("parts"), QJsonArray{QJsonObject{{QStringLiteral("text"), safeUser}}}}
            }}},
            {QStringLiteral("generationConfig"), QJsonObject{
                {QStringLiteral("temperature"), temperature},
                {QStringLiteral("maxOutputTokens"), maxTokens}
            }}
        };
        QNetworkReply* rep = m_net.post(req, QJsonDocument(body).toJson(QJsonDocument::Compact));
        connect(rep, &QNetworkReply::finished, this, [rep, done, modelLbl]() {
            const QJsonObject root = QJsonDocument::fromJson(rep->readAll()).object();
            QString txt;
            const QJsonArray parts = root.value(QStringLiteral("candidates")).toArray().first().toObject()
                                         .value(QStringLiteral("content")).toObject().value(QStringLiteral("parts")).toArray();
            for (const QJsonValue& pv : parts) {
                const QJsonObject po = pv.toObject();
                if (!po.value(QStringLiteral("thought")).toBool(false)) txt += po.value(QStringLiteral("text")).toString();
            }
            const bool ok = (rep->error() == QNetworkReply::NoError && !txt.trimmed().isEmpty());
            done(ok, txt.trimmed(), modelLbl, ok ? QString() : rep->errorString());
            rep->deleteLater();
        });
        return;
    }

    if (desc.provider == QLatin1String("anthropic")) {
        QNetworkRequest req(QUrl(QStringLiteral("https://api.anthropic.com/v1/messages")));
        req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
        req.setRawHeader("x-api-key", apiKey.toUtf8());
        req.setRawHeader("anthropic-version", "2023-06-01");
        req.setTransferTimeout(45000);
        QJsonObject body{
            {QStringLiteral("model"), desc.rawModelId},
            {QStringLiteral("max_tokens"), maxTokens},
            {QStringLiteral("temperature"), temperature},
            {QStringLiteral("system"), systemPrompt},
            {QStringLiteral("messages"), QJsonArray{QJsonObject{
                {QStringLiteral("role"), QStringLiteral("user")},
                {QStringLiteral("content"), safeUser}
            }}}
        };
        QNetworkReply* rep = m_net.post(req, QJsonDocument(body).toJson(QJsonDocument::Compact));
        connect(rep, &QNetworkReply::finished, this, [rep, done, modelLbl]() {
            const QJsonObject root = QJsonDocument::fromJson(rep->readAll()).object();
            QString txt;
            for (const QJsonValue& cv : root.value(QStringLiteral("content")).toArray()) {
                const QJsonObject co = cv.toObject();
                if (co.value(QStringLiteral("type")).toString() == QLatin1String("text")) txt += co.value(QStringLiteral("text")).toString();
            }
            const bool ok = (rep->error() == QNetworkReply::NoError && !txt.trimmed().isEmpty());
            done(ok, txt.trimmed(), modelLbl, ok ? QString() : rep->errorString());
            rep->deleteLater();
        });
        return;
    }

    QUrl endpoint(QStringLiteral("https://openrouter.ai/api/v1/chat/completions"));
    if (desc.provider == QLatin1String("openai")) endpoint = QUrl(QStringLiteral("https://api.openai.com/v1/chat/completions"));
    else if (desc.provider == QLatin1String("mistral")) endpoint = QUrl(QStringLiteral("https://api.mistral.com/v1/chat/completions"));

    QNetworkRequest req(endpoint);
    req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
    req.setRawHeader("Authorization", QByteArray("Bearer ") + apiKey.toUtf8());
    req.setTransferTimeout(45000);
    QJsonArray msgs{
        QJsonObject{{QStringLiteral("role"), QStringLiteral("system")}, {QStringLiteral("content"), systemPrompt}},
        QJsonObject{{QStringLiteral("role"), QStringLiteral("user")}, {QStringLiteral("content"), safeUser}}
    };
    QJsonObject body{
        {QStringLiteral("model"), desc.rawModelId},
        {QStringLiteral("temperature"), temperature},
        {QStringLiteral("max_tokens"), maxTokens},
        {QStringLiteral("messages"), msgs}
    };
    QNetworkReply* rep = m_net.post(req, QJsonDocument(body).toJson(QJsonDocument::Compact));
    connect(rep, &QNetworkReply::finished, this, [rep, done, modelLbl]() {
        const QJsonObject root = QJsonDocument::fromJson(rep->readAll()).object();
        const QString txt = root.value(QStringLiteral("choices")).toArray().first().toObject()
                                .value(QStringLiteral("message")).toObject()
                                .value(QStringLiteral("content")).toString().trimmed();
        const bool ok = (rep->error() == QNetworkReply::NoError && !txt.isEmpty());
        done(ok, txt, modelLbl, ok ? QString() : rep->errorString());
        rep->deleteLater();
    });
}

void MxMemoryLlmCurator::summarizeMessagesBlock(
    const MemoryDigestInput& input,
    std::function<void(const MemoryDigestResult&)> callback) {

    const QJsonObject cfg = loadStimmbuchSection(QStringLiteral("gedaechtnisVerdichter"));
    const int maxMsgChars = cfg.value(QStringLiteral("maxNachrichtZeichen")).toInt(2200);
    const double temp = cfg.value(QStringLiteral("temperatur")).toDouble(0.2);

    QString intro = cfg.value(QStringLiteral("einleitungAbschnitt")).toString(
        QStringLiteral("Erstelle für den Chat-Abschnitt [Msg {{firstIdx}}-{{lastIdx}}] ein semantisches Kapitel-Inhaltsverzeichnis."));
    intro.replace(QStringLiteral("{{firstIdx}}"), QString::number(input.firstMsgNr));
    intro.replace(QStringLiteral("{{lastIdx}}"), QString::number(input.lastMsgNr));

    const QString r1 = cfg.value(QStringLiteral("regelZusammenfassungAbschnitt")).toString();
    const QString r2 = cfg.value(QStringLiteral("regelProfilNormal")).toString();
    const QString r3 = cfg.value(QStringLiteral("regelVerboten")).toString();
    const QString rJson = cfg.value(QStringLiteral("jsonNachsatzExtern")).toString();

    const QString sysPrompt = intro + QStringLiteral("\n\n")
        + QStringLiteral("ZWECK DIESES INHALTSVERZEICHNISSES: Eine spätere KI muss anhand deiner Zusammenfassung inhaltlich interpretieren können, in welchen Nachrichten (#Nr) welches Thema, welche Entscheidung, welche Datei oder welcher Fehler besprochen wurde, um bei Bedarf gezielt die Original-Nachrichten aus dem Archiv nachzuladen.\n")
        + r1 + QStringLiteral("\n") + r2 + QStringLiteral("\n") + r3 + QStringLiteral("\n") + rJson;

    QStringList transcript;
    if (!input.currentRelationshipProfile.trimmed().isEmpty()) {
        transcript << QStringLiteral("[Bisheriges Beziehungs- & Stil-Profil]:\n") + input.currentRelationshipProfile.left(2000) + QStringLiteral("\n---");
    }
    for (const auto& m : input.messages) {
        const int nr = m.indexNr > 0 ? m.indexNr : input.firstMsgNr;
        const QString who = (m.role == QLatin1String("user")) ? QStringLiteral("Nutzer") : QStringLiteral("KI");
        QString attNote;
        for (const QVariant& dv : m.docAttachments) {
            const QVariantMap dm = dv.toMap();
            attNote += QStringLiteral(" [Anhang: %1 (%2)]").arg(dm.value(QStringLiteral("fileName")).toString(), dm.value(QStringLiteral("kind")).toString());
        }
        if (!m.imagePaths.isEmpty()) {
            attNote += QStringLiteral(" [%1 Bild-Anhang/Anhänge]").arg(m.imagePaths.size());
        }
        QString clean = stripNoiseAndMarkup(m.content);
        if (clean.size() > maxMsgChars) clean = clean.left(maxMsgChars) + QStringLiteral(" …");
        if (clean.isEmpty() && attNote.isEmpty()) continue;
        transcript << QStringLiteral("[Msg #%1 · %2]%3: %4").arg(nr).arg(who, attNote, clean);
    }

    runJsonOrTextPrompt(QStringLiteral("st.mem.ebene2"), sysPrompt, transcript.join(QStringLiteral("\n\n")), temp, 1400,
        [input, callback](bool ok, const QString& rawReply, const QString& modelLbl, const QString& err) {
            MemoryDigestResult res;
            res.modelLabel = modelLbl;
            if (ok) {
                const QJsonObject jo = parseLooseJsonObject(rawReply);
                res.summaryText = jo.value(QStringLiteral("summaryText")).toString().trimmed();
                res.updatedProfile = jo.value(QStringLiteral("updatedStyleAndFacts")).toString().trimmed();
                if (res.summaryText.isEmpty() && !rawReply.startsWith(QLatin1Char('{'))) {
                    res.summaryText = stripNoiseAndMarkup(rawReply);
                }
            }
            if (res.summaryText.isEmpty()) {
                res.summaryText = buildCleanOfflineChapterIndex(input.firstMsgNr, input.lastMsgNr, input.messages);
                res.error = err;
            }
            res.ok = true;
            callback(res);
        });
}

void MxMemoryLlmCurator::fuseEpochBlocks(
    int firstMsgNr,
    int lastMsgNr,
    const QStringList& childBlockEntries,
    const QString& currentProfile,
    std::function<void(const MemoryDigestResult&)> callback) {

    const QJsonObject cfg = loadStimmbuchSection(QStringLiteral("gedaechtnisVerdichter"));
    const double temp = cfg.value(QStringLiteral("temperatur")).toDouble(0.2);

    QString intro = cfg.value(QStringLiteral("einleitungKapitelFusion")).toString(
        QStringLiteral("Verschmelze die folgenden aufeinanderfolgenden Logbuch-Blöcke aus [Msg {{firstIdx}}-{{lastIdx}}] zu EINEM einzigen, informationsdichten Kapitel-Block."));
    intro.replace(QStringLiteral("{{firstIdx}}"), QString::number(firstMsgNr));
    intro.replace(QStringLiteral("{{lastIdx}}"), QString::number(lastMsgNr));

    const QString sysPrompt = intro + QStringLiteral("\n\n")
        + QStringLiteral("WICHTIG: Erzeuge kein verschachteltes Copy-Paste ('Sammel-Epoche aus Sammel-Epoche'), sondern ein klares, thematisch gegliedertes Kapitel-Inhaltsverzeichnis mit den zugehörigen Msg-Spannen (#Von–#Bis), Themen, Entscheidungen und Dateinamen, damit die KI später gezielt Original-Nachrichten nachschlagen kann.\n")
        + cfg.value(QStringLiteral("regelZusammenfassungFusion")).toString() + QStringLiteral("\n")
        + cfg.value(QStringLiteral("regelVerboten")).toString() + QStringLiteral("\n")
        + cfg.value(QStringLiteral("jsonNachsatzExtern")).toString();

    QString userText;
    if (!currentProfile.trimmed().isEmpty()) {
        userText += QStringLiteral("[Aktuelles Profil]:\n") + currentProfile.left(1600) + QStringLiteral("\n\n");
    }
    userText += QStringLiteral("[Zu verschmelzende Kapitel-Blöcke]:\n") + childBlockEntries.join(QStringLiteral("\n\n"));

    runJsonOrTextPrompt(QStringLiteral("st.mem.ebene2"), sysPrompt, userText, temp, 1600,
        [childBlockEntries, firstMsgNr, lastMsgNr, callback](bool ok, const QString& rawReply, const QString& modelLbl, const QString& err) {
            MemoryDigestResult res;
            res.modelLabel = modelLbl;
            if (ok) {
                const QJsonObject jo = parseLooseJsonObject(rawReply);
                res.summaryText = jo.value(QStringLiteral("summaryText")).toString().trimmed();
                res.updatedProfile = jo.value(QStringLiteral("updatedStyleAndFacts")).toString().trimmed();
                if (res.summaryText.isEmpty() && !rawReply.startsWith(QLatin1Char('{'))) {
                    res.summaryText = stripNoiseAndMarkup(rawReply);
                }
            }
            if (res.summaryText.isEmpty()) {
                res.summaryText = QStringLiteral("Kapitel-Epoche Msg #%1–#%2:\n%3")
                    .arg(firstMsgNr).arg(lastMsgNr)
                    .arg(childBlockEntries.join(QStringLiteral("\n")));
                res.error = err;
            }
            res.ok = true;
            callback(res);
        });
}

void MxMemoryLlmCurator::distillGlobalEssence(
    const QString& chatTitle,
    const QString& currentEssence,
    const std::vector<VaultMessageRow>& recentMessages,
    std::function<void(bool ok, const QString& updatedEssenz, const QString& modelLbl, const QString& err)> callback) {

    const QString sysPrompt = QStringLiteral(
        "Du bist der Ebene-3 Über-Gedächtnis-Kurator (st.mem.ebene3) von Matrixel OS.\n"
        "Aktualisiere die chatübergreifende Langzeit-Essenz anhand der neuen Erkenntnisse aus dem aktuellen Gespräch.\n"
        "Bewahre alle bestehenden dauerhaften Fakten, Architektur-Prinzipien und Vorlieben, ergänze echte neue Beschlüsse/Erkenntnisse prägnant auf Deutsch (max. 260 Wörter) und lasse kurzlebigen Kleinkram weg.\n"
        "Antworte direkt mit dem aktualisierten Essenz-Text ohne Einleitung.");

    QStringList parts;
    parts << QStringLiteral("[Bisherige Über-Gedächtnis-Essenz]:\n") + (currentEssence.trimmed().isEmpty() ? QStringLiteral("(noch leer)") : currentEssence);
    parts << QStringLiteral("\n[Aktuelles Gespräch „%1“]:").arg(chatTitle);
    const int n = static_cast<int>(recentMessages.size());
    for (int i = std::max(0, n - 14); i < n; ++i) {
        const auto& m = recentMessages[static_cast<size_t>(i)];
        const QString clean = stripNoiseAndMarkup(m.content).left(1200);
        if (!clean.isEmpty()) {
            parts << ((m.role == QLatin1String("user") ? QStringLiteral("Nutzer: ") : QStringLiteral("KI: ")) + clean);
        }
    }

    runJsonOrTextPrompt(QStringLiteral("st.mem.ebene3"), sysPrompt, parts.join(QStringLiteral("\n")), 0.2, 1200,
        [callback](bool ok, const QString& rawReply, const QString& modelLbl, const QString& err) {
            callback(ok && !rawReply.isEmpty(), stripNoiseAndMarkup(rawReply), modelLbl, err);
        });
}

} // namespace mx

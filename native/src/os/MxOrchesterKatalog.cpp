#include "MxOrchesterKatalog.hpp"
#include "../ai/MxNativeAiEngine.hpp"
#include "../ai/MxNativeModelCatalog.hpp"
#include "../cockpit/MxSystemCockpit.hpp"
#include "../vault/MxSqliteVault.hpp"
#include "MxVoiceAndTigerente.hpp"

#include <QDir>
#include <QElapsedTimer>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QRegularExpression>
#include <QSaveFile>

namespace mx {

MxOrchesterKatalog::MxOrchesterKatalog(
    MxSqliteVault* vault,
    MxNativeAiEngine* aiEngine,
    MxSystemCockpit* cockpit,
    MxVoiceAndTigerente* voice,
    QObject* parent)
    : QObject(parent)
    , m_vault(vault)
    , m_ai(aiEngine)
    , m_cockpit(cockpit)
    , m_voice(voice) {
    initSpecs();
    if (m_vault) {
        const QByteArray raw = m_vault->getSetting(QStringLiteral("orchester.assignments.v1"), QStringLiteral("{}")).toUtf8();
        m_assignments = QJsonDocument::fromJson(raw).object().toVariantMap();
    }
    if (m_ai && m_ai->catalog()) {
        connect(m_ai->catalog(), &MxNativeModelCatalog::catalogChanged, this, &MxOrchesterKatalog::rebuildLists);
    }
    if (m_cockpit) {
        connect(m_cockpit, &MxSystemCockpit::telemetryChanged, this, &MxOrchesterKatalog::hardwareUpdated);
    }
    reloadStimmbuch();
    rebuildLists();
}

void MxOrchesterKatalog::initSpecs() {
    m_specs = {
        // === 8 HAUPTBERUFE ===
        {QStringLiteral("hb.dirigent"), {}, QStringLiteral("dirigent"), QStringLiteral("🎩"),
         QStringLiteral("Dirigent"), QStringLiteral("Hauptgespräch, Strategie & Orchester-Führung"),
         QStringLiteral("chat"), false,
         QStringLiteral("Erkläre in einem prägnanten Satz, wie ein kluger Dirigent ein Orchester führt.")},
        {QStringLiteral("hb.bibliothekar"), {}, QStringLiteral("bibliothekar"), QStringLiteral("📚"),
         QStringLiteral("Haus-Bibliothekar"), QStringLiteral("Kapitel-Index & Wissenssuche über das gesamte Haus"),
         QStringLiteral("fast"), false,
         QStringLiteral("Bilde eine klare Kapitel-Überschrift (max. 5 Wörter) für Notizen zu Obstbäumen, Kompost und Hochbeet.")},
        {QStringLiteral("hb.gedaechtnis"), {}, QStringLiteral("gedaechtnis"), QStringLiteral("🧠"),
         QStringLiteral("Gedächtnis-Pfleger"), QStringLiteral("Verdichtet Gesprächsblöcke & pflegt den Faktenkern"),
         QStringLiteral("fast"), false,
         QStringLiteral("Verdichte auf maximal 8 Wörter: Unser Termin wurde auf Freitag 14 Uhr in Raum B verlegt.")},
        {QStringLiteral("hb.zoellner"), {}, QStringLiteral("zoellner"), QStringLiteral("🛡️"),
         QStringLiteral("Datenschutz-Zöllner (100 % Lokal)"), QStringLiteral("Zwingend lokal! Prüft IBAN, Luhn-Karten & Geheimnisse vor Cloud-Rufen"),
         QStringLiteral("local_guard"), true,
         QStringLiteral("Enthält 'IBAN AT61 1904 3002 3457 3201' vertrauliche Bankdaten? Antworte kurz mit JA und Grund.")},
        {QStringLiteral("hb.maler"), {}, QStringLiteral("maler"), QStringLiteral("🎨"),
         QStringLiteral("Atelier-Maler & Blick"), QStringLiteral("Bildgenerierung, Leuchttisch & multimodales Sehen (Vision)"),
         QStringLiteral("vision"), false,
         QStringLiteral("Beschreibe in 10 Wörtern ein warmes Aquarell einer Berghütte bei Sonnenaufgang.")},
        {QStringLiteral("hb.baumeister"), {}, QStringLiteral("baumeister"), QStringLiteral("🛠️"),
         QStringLiteral("Baumeister & Code"), QStringLiteral("Steckdosen-Apps, Architektur, C++20/TypeScript & Terminal-Lotse"),
         QStringLiteral("code"), false,
         QStringLiteral("Schreibe eine einzeilige TypeScript-Funktion: const summe = (a: number, b: number) => ...")},
        {QStringLiteral("hb.hausgeist"), {}, QStringLiteral("hausgeist"), QStringLiteral("⚡"),
         QStringLiteral("Flinker Hausgeist"), QStringLiteral("Chat-Titel, To-Do-Sortierung, Datei-Hilfe & Übersetzen"),
         QStringLiteral("fast"), false,
         QStringLiteral("Vergib einen freundlichen 3-Wort-Titel für ein Gespräch über Familienurlaub in Südtirol.")},
        {QStringLiteral("hb.stimme"), {}, QStringLiteral("stimme"), QStringLiteral("🗣️"),
         QStringLiteral("Stimme & Vorleser"), QStringLiteral("Sprachbefehle, Meine Stimme & Kinder-Geschichten"),
         QStringLiteral("fast"), false,
         QStringLiteral("Formuliere einen warmen, gut vorlesbaren Begrüßungssatz (max. 10 Wörter).")},

        // === EINZEL-STATIONEN IM COCKPIT ===
        // Dirigent (4)
        {QStringLiteral("st.chat.haupt"), QStringLiteral("hb.dirigent"), QStringLiteral("dirigent"), QStringLiteral("💬"),
         QStringLiteral("Haupt-Gespräch"), QStringLiteral("Standard-Chatfenster & Sofa-Rollo"), QStringLiteral("chat"), false, {}},
        {QStringLiteral("st.chat.konferenz"), QStringLiteral("hb.dirigent"), QStringLiteral("dirigent"), QStringLiteral("🟢"),
         QStringLiteral("Konferenz-Leitung"), QStringLiteral("Moderation im Multi-KI-Konferenzraum"), QStringLiteral("chat"), false, {}},
        {QStringLiteral("st.chat.webrecherche"), QStringLiteral("hb.dirigent"), QStringLiteral("dirigent"), QStringLiteral("🌐"),
         QStringLiteral("Tiefen-Webrecherche"), QStringLiteral("Quellenprüfung & Synthese bei Live-Websuche"), QStringLiteral("chat"), false, {}},
        {QStringLiteral("st.chat.philosoph"), QStringLiteral("hb.dirigent"), QStringLiteral("dirigent"), QStringLiteral("🌿"),
         QStringLiteral("Atelier-Philosoph"), QStringLiteral("Gedankenbuch & Skizzen-Rückseite"), QStringLiteral("chat"), false, {}},
        // Bibliothekar (4)
        {QStringLiteral("st.bib.kapitel"), QStringLiteral("hb.bibliothekar"), QStringLiteral("bibliothekar"), QStringLiteral("🗂️"),
         QStringLiteral("Kapitel-Gliederung"), QStringLiteral("Baut Kapitel-Register über lange Verläufe"), QStringLiteral("fast"), false, {}},
        {QStringLiteral("st.bib.dokumente"), QStringLiteral("hb.bibliothekar"), QStringLiteral("bibliothekar"), QStringLiteral("📄"),
         QStringLiteral("Dokumenten-Leser"), QStringLiteral("PDF-, Markdown- & Heimat-Dateianalyse"), QStringLiteral("fast"), false, {}},
        {QStringLiteral("st.bib.skizzen"), QStringLiteral("hb.bibliothekar"), QStringLiteral("bibliothekar"), QStringLiteral("📖"),
         QStringLiteral("Skizzen-Archivar"), QStringLiteral("Indexiert Skizzenbücher & Notizblätter"), QStringLiteral("vision"), false, {}},
        {QStringLiteral("st.bib.embedding"), QStringLiteral("hb.bibliothekar"), QStringLiteral("bibliothekar"), QStringLiteral("🧭"),
         QStringLiteral("Vektor-Kompass (Embedding)"), QStringLiteral("Semantische Ähnlichkeitssuche im Haus"), QStringLiteral("embed"), true, {}},
        // Gedächtnis (3)
        {QStringLiteral("st.mem.ebene2"), QStringLiteral("hb.gedaechtnis"), QStringLiteral("gedaechtnis"), QStringLiteral("🗜️"),
         QStringLiteral("Ebene-2 Block-Verdichter"), QStringLiteral("Komprimiert 10er-Gesprächsblöcke & Stilprofil"), QStringLiteral("fast"), false, {}},
        {QStringLiteral("st.mem.ebene3"), QStringLiteral("hb.gedaechtnis"), QStringLiteral("gedaechtnis"), QStringLiteral("🏛️"),
         QStringLiteral("Ebene-3 Über-Gedächtnis"), QStringLiteral("Destilliert globale Wissenskarten"), QStringLiteral("chat"), false, {}},
        {QStringLiteral("st.mem.thinking"), QStringLiteral("hb.gedaechtnis"), QStringLiteral("gedaechtnis"), QStringLiteral("🎚️"),
         QStringLiteral("Denktiefen-Regler"), QStringLiteral("Schätzt benötigte Denktiefe im Automatik-Modus"), QStringLiteral("fast"), false, {}},
        // Zöllner (3 — 100 % lokal!)
        {QStringLiteral("st.zoellner.cloudcheck"), QStringLiteral("hb.zoellner"), QStringLiteral("zoellner"), QStringLiteral("🔍"),
         QStringLiteral("Cloud-Ausgangsprüfer"), QStringLiteral("Prüft Prompts vor externem Cloud-Versand (100 % lokal)"), QStringLiteral("local_guard"), true, {}},
        {QStringLiteral("st.zoellner.suche"), QStringLiteral("hb.zoellner"), QStringLiteral("zoellner"), QStringLiteral("🕵️"),
         QStringLiteral("Suchanfragen-Anonymisierer"), QStringLiteral("Entfernt Klarnamen aus Web-Suchbegriffen (100 % lokal)"), QStringLiteral("local_guard"), true, {}},
        {QStringLiteral("st.zoellner.privat"), QStringLiteral("hb.zoellner"), QStringLiteral("zoellner"), QStringLiteral("🔒"),
         QStringLiteral("Privat-Raum-Wächter"), QStringLiteral("Blockiert vertrauliche Heimat-Pfade lokal"), QStringLiteral("local_guard"), true, {}},
        // Maler & Blick (4)
        {QStringLiteral("st.atelier.maler"), QStringLiteral("hb.maler"), QStringLiteral("maler"), QStringLiteral("🖼️"),
         QStringLiteral("Leinwand-Maler"), QStringLiteral("Erzeugt & variiert Bilder im Atelier"), QStringLiteral("vision"), false, {}},
        {QStringLiteral("st.atelier.vision"), QStringLiteral("hb.maler"), QStringLiteral("maler"), QStringLiteral("👁️"),
         QStringLiteral("Bild- & Screenshot-Blick"), QStringLiteral("Analysiert Fotos, Skizzen & Bildschirmfotos"), QStringLiteral("vision"), false, {}},
        {QStringLiteral("st.atelier.prompt"), QStringLiteral("hb.maler"), QStringLiteral("maler"), QStringLiteral("✨"),
         QStringLiteral("Bildwunsch-Veredler"), QStringLiteral("Verfeinert kurze Bildideen für den Leuchttisch"), QStringLiteral("fast"), false, {}},
        {QStringLiteral("st.skizze.kinder"), QStringLiteral("hb.maler"), QStringLiteral("maler"), QStringLiteral("🧚"),
         QStringLiteral("Kinder-Zauberstempel"), QStringLiteral("Verwandelt Kinder-Skizzen in freundliche Illustrationen"), QStringLiteral("vision"), false, {}},
        // Baumeister (5)
        {QStringLiteral("st.code.appschrank"), QStringLiteral("hb.baumeister"), QStringLiteral("baumeister"), QStringLiteral("🔌"),
         QStringLiteral("Steckdosen-App-Bauer"), QStringLiteral("Baut & pflegt .mxapp-Kapseln im App-Schrank"), QStringLiteral("code"), false, {}},
        {QStringLiteral("st.code.werkbank"), QStringLiteral("hb.baumeister"), QStringLiteral("baumeister"), QStringLiteral("🔧"),
         QStringLiteral("Architektur- & Code-Prüfer"), QStringLiteral("Trockendock-Analyse & Refactoring"), QStringLiteral("code"), false, {}},
        {QStringLiteral("st.code.terminal"), QStringLiteral("hb.baumeister"), QStringLiteral("baumeister"), QStringLiteral("💻"),
         QStringLiteral("Linux-Terminal-Lotse"), QStringLiteral("Erklärt & prüft Shell-Befehle für PC & Pi"), QStringLiteral("code"), false, {}},
        {QStringLiteral("st.code.bauteil"), QStringLiteral("hb.baumeister"), QStringLiteral("baumeister"), QStringLiteral("🎯"),
         QStringLiteral("UI-Bauteil-Inspektor"), QStringLiteral("Prüft Design-Tokens & Komponenten-Screenshots"), QStringLiteral("vision"), false, {}},
        {QStringLiteral("st.skizze.technik"), QStringLiteral("hb.baumeister"), QStringLiteral("baumeister"), QStringLiteral("📐"),
         QStringLiteral("Technik-Bemaßung"), QStringLiteral("Liest Maße & Werkstattskizzen"), QStringLiteral("code"), false, {}},
        // Hausgeist (5)
        {QStringLiteral("st.geist.titel"), QStringLiteral("hb.hausgeist"), QStringLiteral("hausgeist"), QStringLiteral("🏷️"),
         QStringLiteral("Gesprächs-Betitler"), QStringLiteral("Vergibt prägnante Kurztitel für neue Chats"), QStringLiteral("fast"), false, {}},
        {QStringLiteral("st.geist.todo"), QStringLiteral("hb.hausgeist"), QStringLiteral("hausgeist"), QStringLiteral("📌"),
         QStringLiteral("To-Do- & Pinwand-Helfer"), QStringLiteral("Strukturiert Aufgaben & Ideen-Tags"), QStringLiteral("fast"), false, {}},
        {QStringLiteral("st.geist.dateien"), QStringLiteral("hb.hausgeist"), QStringLiteral("hausgeist"), QStringLiteral("📁"),
         QStringLiteral("Dateimanager-Assistent"), QStringLiteral("Hilft beim Benennen & Aufräumen in Heimat"), QStringLiteral("fast"), false, {}},
        {QStringLiteral("st.geist.browser"), QStringLiteral("hb.hausgeist"), QStringLiteral("hausgeist"), QStringLiteral("📰"),
         QStringLiteral("Artikel-Zusammenfasser"), QStringLiteral("Fasst Webseiten im OS-Browser kurz zusammen"), QStringLiteral("fast"), false, {}},
        {QStringLiteral("st.geist.dolmetscher"), QStringLiteral("hb.hausgeist"), QStringLiteral("hausgeist"), QStringLiteral("🌍"),
         QStringLiteral("Haus-Dolmetscher"), QStringLiteral("Übersetzt Texte & Betreuer-Sätze zwischen Sprachen"), QStringLiteral("fast"), false, {}},
        // Stimme (3)
        {QStringLiteral("st.stimme.befehle"), QStringLiteral("hb.stimme"), QStringLiteral("stimme"), QStringLiteral("🎙️"),
         QStringLiteral("Sprachbefehls-Deuter"), QStringLiteral("Ordnet gesprochene Sätze dem OsCommandBus zu"), QStringLiteral("fast"), false, {}},
        {QStringLiteral("st.stimme.meinestimme"), QStringLiteral("hb.stimme"), QStringLiteral("stimme"), QStringLiteral("🐯"),
         QStringLiteral("Meine-Stimme-Begleiter"), QStringLiteral("6-sprachige Kommunikationshilfe (Tigerente)"), QStringLiteral("fast"), true, {}},
        {QStringLiteral("st.stimme.geschichten"), QStringLiteral("hb.stimme"), QStringLiteral("stimme"), QStringLiteral("📖"),
         QStringLiteral("Geschichten-Erzähler"), QStringLiteral("Erzählt kindgerechte Wunsch-Geschichten"), QStringLiteral("chat"), false, {}}
    };
}

void MxOrchesterKatalog::setStationSearch(const QString& q) {
    if (m_stationSearch == q) return;
    m_stationSearch = q;
    rebuildLists();
}

void MxOrchesterKatalog::setStationGroupFilter(const QString& g) {
    if (m_stationGroupFilter == g) return;
    m_stationGroupFilter = g;
    rebuildLists();
}

QString MxOrchesterKatalog::hardwareSummary() const {
    if (!m_cockpit) return QStringLiteral("Linux-GPU bereit");
    return QStringLiteral("%1 · VRAM %2 / %3 GB · RAM %4 / %5 GB · %6 lokale Ollama-Modelle")
        .arg(m_cockpit->gpuLabel())
        .arg(m_cockpit->vramUsedGb(), 0, 'f', 1)
        .arg(m_cockpit->vramTotalGb(), 0, 'f', 1)
        .arg(m_cockpit->ramUsedGb(), 0, 'f', 1)
        .arg(m_cockpit->ramTotalGb(), 0, 'f', 1)
        .arg(localModelCount());
}

int MxOrchesterKatalog::localModelCount() const {
    if (!m_ai || !m_ai->catalog()) return 0;
    int count = 0;
    const QVariantList all = m_ai->catalog()->filteredModels();
    for (const QVariant& v : all) {
        if (v.toMap().value(QStringLiteral("isLocal")).toBool()) ++count;
    }
    return count;
}

QString MxOrchesterKatalog::resolveEffectiveModel(const PultSpec& spec) const {
    const QString direct = m_assignments.value(spec.id).toString().trimmed();
    if (!direct.isEmpty()) {
        if (!spec.forceLocalOnly || direct.startsWith(QStringLiteral("ollama::"))) return direct;
    }
    if (!spec.parentId.isEmpty()) {
        for (const PultSpec& p : m_specs) {
            if (p.id == spec.parentId) return resolveEffectiveModel(p);
        }
    }
    if (spec.forceLocalOnly && m_ai && m_ai->catalog()) {
        const QVariantList all = m_ai->catalog()->filteredModels();
        for (const QVariant& v : all) {
            const QVariantMap m = v.toMap();
            if (m.value(QStringLiteral("isLocal")).toBool()) return m.value(QStringLiteral("id")).toString();
        }
        return QStringLiteral("ollama::lokal");
    }
    return m_ai ? m_ai->activeModelId() : QString();
}

QString MxOrchesterKatalog::effectiveModelForPult(const QString& pultId) const {
    for (const PultSpec& s : m_specs) {
        if (s.id == pultId) return resolveEffectiveModel(s);
    }
    for (const PultSpec& s : m_specs) {
        if (s.id == QLatin1String("hb.gedaechtnis")) return resolveEffectiveModel(s);
    }
    return m_ai ? m_ai->activeModelId() : QString();
}

QString MxOrchesterKatalog::effectiveLabelForPult(const QString& pultId) const {
    return formatModelLabel(effectiveModelForPult(pultId));
}

QString MxOrchesterKatalog::formatModelLabel(const QString& fullId) const {
    if (fullId.isEmpty()) return QStringLiteral("Standard-KI");
    if (m_ai && m_ai->catalog()) {
        const NativeModelDescriptor d = m_ai->catalog()->findModel(fullId);
        if (!d.displayName.isEmpty()) {
            return (d.provider == QLatin1String("ollama") ? QStringLiteral("🏠 ") : QStringLiteral("☁️ ")) + d.displayName;
        }
    }
    return fullId;
}

void MxOrchesterKatalog::rebuildLists() {
    m_hauptberufe.clear();
    m_filteredStationen.clear();
    const QString q = m_stationSearch.trimmed().toLower();

    for (const PultSpec& s : m_specs) {
        const QString direct = m_assignments.value(s.id).toString().trimmed();
        const QString eff = resolveEffectiveModel(s);
        QVariantMap row;
        row.insert(QStringLiteral("id"), s.id);
        row.insert(QStringLiteral("parentId"), s.parentId);
        row.insert(QStringLiteral("group"), s.group);
        row.insert(QStringLiteral("icon"), s.icon);
        row.insert(QStringLiteral("title"), s.title);
        row.insert(QStringLiteral("desc"), s.desc);
        row.insert(QStringLiteral("forceLocalOnly"), s.forceLocalOnly);
        row.insert(QStringLiteral("hasOverride"), !direct.isEmpty());
        row.insert(QStringLiteral("effectiveModelId"), eff);
        row.insert(QStringLiteral("effectiveModelLabel"), formatModelLabel(eff));
        row.insert(QStringLiteral("soundcheckResult"), m_soundcheckResults.value(s.id).toString());

        if (s.parentId.isEmpty()) {
            m_hauptberufe.push_back(row);
        } else {
            if (m_stationGroupFilter != QLatin1String("all") && s.group != m_stationGroupFilter) continue;
            if (!q.isEmpty() && !s.title.toLower().contains(q) && !s.desc.toLower().contains(q) && !s.id.toLower().contains(q)) continue;
            m_filteredStationen.push_back(row);
        }
    }
    emit catalogUpdated();
}

bool MxOrchesterKatalog::assignPultModel(const QString& pultId, const QString& modelFullId) {
    for (const PultSpec& s : m_specs) {
        if (s.id == pultId) {
            if (s.forceLocalOnly && !modelFullId.isEmpty() && !modelFullId.startsWith(QStringLiteral("ollama::"))) {
                return false; // Zöllner & Lokal-Wächter dürfen niemals in die Cloud!
            }
            if (modelFullId.trimmed().isEmpty()) m_assignments.remove(pultId);
            else m_assignments.insert(pultId, modelFullId.trimmed());
            if (pultId == QLatin1String("hb.dirigent") && m_ai && !modelFullId.trimmed().isEmpty()) {
                m_ai->setActiveModelId(modelFullId.trimmed());
            }
            if (m_vault) {
                m_vault->setSetting(
                    QStringLiteral("orchester.assignments.v1"),
                    QString::fromUtf8(QJsonDocument(QJsonObject::fromVariantMap(m_assignments)).toJson(QJsonDocument::Compact)));
            }
            rebuildLists();
            emit assignmentRecorded(QStringLiteral("%1 %2 → %3").arg(s.icon, s.title, formatModelLabel(modelFullId)));
            return true;
        }
    }
    return false;
}

void MxOrchesterKatalog::resetStationToParent(const QString& stationId) {
    assignPultModel(stationId, QString());
}

QString MxOrchesterKatalog::autoAssignOptimal() {
    if (!m_ai || !m_ai->catalog()) return QStringLiteral("Modellkatalog noch nicht bereit.");
    m_ai->catalog()->setProviderFilter(QStringLiteral("all"));
    m_ai->catalog()->setFilterQuery(QString());
    const QVariantList all = m_ai->catalog()->filteredModels();
    if (all.isEmpty()) return QStringLiteral("Keine Modelle gefunden – bitte Schlüssel oder Ollama prüfen.");

    QString bestLocal, bestCoderLocal, bestEmbedLocal, bestVision, bestChat, bestFast;
    for (const QVariant& v : all) {
        const QVariantMap m = v.toMap();
        const QString id = m.value(QStringLiteral("id")).toString();
        const QString low = id.toLower();
        const bool isLocal = m.value(QStringLiteral("isLocal")).toBool();
        if (isLocal) {
            if (low.contains(QStringLiteral("embed"))) {
                if (bestEmbedLocal.isEmpty()) bestEmbedLocal = id;
                continue;
            }
            if (bestLocal.isEmpty()) bestLocal = id;
            if (bestCoderLocal.isEmpty() && (low.contains(QStringLiteral("coder")) || low.contains(QStringLiteral("code")))) {
                bestCoderLocal = id;
            }
            if (bestFast.isEmpty()) bestFast = id;
        } else {
            if (bestChat.isEmpty()) bestChat = id;
            if (bestVision.isEmpty() && (low.contains(QStringLiteral("gemini")) || low.contains(QStringLiteral("gpt-4")) || low.contains(QStringLiteral("claude")) || low.contains(QStringLiteral("vl")))) {
                bestVision = id;
            }
        }
    }
    const QString primary = !bestChat.isEmpty() ? bestChat : bestLocal;
    const QString fast = !bestFast.isEmpty() ? bestFast : primary;
    const QString coder = !bestCoderLocal.isEmpty() ? bestCoderLocal : primary;
    const QString vision = !bestVision.isEmpty() ? bestVision : primary;

    if (!primary.isEmpty()) m_assignments[QStringLiteral("hb.dirigent")] = primary;
    if (!fast.isEmpty()) {
        m_assignments[QStringLiteral("hb.bibliothekar")] = fast;
        m_assignments[QStringLiteral("hb.gedaechtnis")] = fast;
        m_assignments[QStringLiteral("hb.hausgeist")] = fast;
        m_assignments[QStringLiteral("hb.stimme")] = fast;
    }
    if (!bestLocal.isEmpty()) m_assignments[QStringLiteral("hb.zoellner")] = bestLocal;
    if (!vision.isEmpty()) m_assignments[QStringLiteral("hb.maler")] = vision;
    if (!coder.isEmpty()) m_assignments[QStringLiteral("hb.baumeister")] = coder;
    if (!bestEmbedLocal.isEmpty()) m_assignments[QStringLiteral("st.bib.embedding")] = bestEmbedLocal;

    if (m_vault) {
        m_vault->setSetting(
            QStringLiteral("orchester.assignments.v1"),
            QString::fromUtf8(QJsonDocument(QJsonObject::fromVariantMap(m_assignments)).toJson(QJsonDocument::Compact)));
    }
    rebuildLists();
    emit assignmentRecorded(QStringLiteral("✨ KI-Orchester automatisch optimal besetzt"));
    return QStringLiteral("✨ Alle 8 Hauptberufe optimal anhand deiner Hardware & Schlüssel besetzt!");
}

void MxOrchesterKatalog::startOllamaPull(const QString& modelName) {
    const QString clean = modelName.trimmed();
    if (clean.isEmpty() || m_pullProc) return;
    m_pullProc = new QProcess(this);
    m_pullPercent = 2;
    m_pullStatusText = QStringLiteral("⏬ Lade %1 über Ollama herunter…").arg(clean);
    emit pullStateChanged();

    auto parseOut = [this, clean](const QByteArray& chunk) {
        const QString txt = QString::fromUtf8(chunk).replace(QRegularExpression(QStringLiteral("\\x1B\\[[0-9;?]*[A-Za-z]")), QString()).trimmed();
        if (txt.isEmpty()) return;
        const QRegularExpression pctRe(QStringLiteral("(\\d{1,3})%"));
        const auto match = pctRe.match(txt);
        if (match.hasMatch()) m_pullPercent = qBound(1, match.captured(1).toInt(), 100);
        const QStringList lines = txt.split(QLatin1Char('\n'), Qt::SkipEmptyParts);
        if (!lines.isEmpty()) m_pullStatusText = QStringLiteral("⏬ %1: %2").arg(clean, lines.last().left(90));
        emit pullStateChanged();
    };
    connect(m_pullProc, &QProcess::readyReadStandardOutput, this, [this, parseOut]() { parseOut(m_pullProc->readAllStandardOutput()); });
    connect(m_pullProc, &QProcess::readyReadStandardError, this, [this, parseOut]() { parseOut(m_pullProc->readAllStandardError()); });
    connect(m_pullProc, &QProcess::finished, this, [this, clean](int code, QProcess::ExitStatus) {
        m_pullProc->deleteLater();
        m_pullProc = nullptr;
        m_pullPercent = (code == 0) ? 100 : 0;
        m_pullStatusText = (code == 0)
            ? QStringLiteral("✅ %1 erfolgreich installiert!").arg(clean)
            : QStringLiteral("⚠️ Download von %1 beendet (Code %2).").arg(clean).arg(code);
        if (code == 0 && m_ai && m_ai->catalog()) m_ai->catalog()->refreshAll();
        emit pullStateChanged();
    });
    m_pullProc->start(QStringLiteral("ollama"), {QStringLiteral("pull"), clean});
}

void MxOrchesterKatalog::cancelOllamaPull() {
    if (!m_pullProc) return;
    m_pullProc->terminate();
    m_pullStatusText = QStringLiteral("⏹️ Ollama-Download abgebrochen.");
    emit pullStateChanged();
}

void MxOrchesterKatalog::runSoundcheck(const QString& pultId, bool speakAloud) {
    if (m_soundcheckBusy) return;
    PultSpec target;
    for (const PultSpec& s : m_specs) {
        if (s.id == pultId) { target = s; break; }
    }
    if (target.id.isEmpty()) return;
    QString prompt = target.soundcheckPrompt;
    if (prompt.isEmpty() && !target.parentId.isEmpty()) {
        for (const PultSpec& p : m_specs) if (p.id == target.parentId) prompt = p.soundcheckPrompt;
    }
    const QString eff = resolveEffectiveModel(target);
    m_soundcheckBusy = true;
    m_soundcheckTargetId = pultId;
    m_soundcheckResults[pultId] = QStringLiteral("🎵 3s-Soundcheck läuft auf %1…").arg(formatModelLabel(eff));
    rebuildLists();
    emit soundcheckChanged();

    auto timer = std::make_shared<QElapsedTimer>();
    timer->start();

    auto finishCheck = [this, pultId, speakAloud, timer](const QString& replyText, bool ok) {
        const qint64 ms = timer->elapsed();
        const QString clean = replyText.trimmed().left(220);
        m_soundcheckResults[pultId] = ok
            ? QStringLiteral("✅ (%1 ms): %2").arg(ms).arg(clean)
            : QStringLiteral("⚠️ %1").arg(clean);
        m_soundcheckBusy = false;
        m_soundcheckTargetId.clear();
        rebuildLists();
        emit soundcheckChanged();
        if (ok && speakAloud && m_voice) m_voice->speakText(clean);
    };

    if (eff.startsWith(QStringLiteral("ollama::"))) {
        const QString model = eff.mid(8);
        QString baseUrl = m_vault ? m_vault->getSetting(QStringLiteral("settings.ollamaUrl"), QStringLiteral("http://127.0.0.1:11434")) : QStringLiteral("http://127.0.0.1:11434");
        if (baseUrl.endsWith(QLatin1Char('/'))) baseUrl.chop(1);
        QNetworkRequest req(QUrl(baseUrl + QStringLiteral("/api/generate")));
        req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
        req.setTransferTimeout(9000);
        QJsonObject body{{QStringLiteral("model"), model}, {QStringLiteral("prompt"), prompt}, {QStringLiteral("stream"), false}};
        QNetworkReply* rep = m_net.post(req, QJsonDocument(body).toJson(QJsonDocument::Compact));
        connect(rep, &QNetworkReply::finished, this, [rep, finishCheck]() {
            const QByteArray raw = rep->readAll();
            const bool ok = (rep->error() == QNetworkReply::NoError);
            const QString resp = QJsonDocument::fromJson(raw).object().value(QStringLiteral("response")).toString();
            finishCheck(ok ? resp : rep->errorString(), ok && !resp.isEmpty());
            rep->deleteLater();
        });
        return;
    }

    const QString orKey = QString::fromUtf8(qgetenv("OPENROUTER_API_KEY")).trimmed();
    if (!orKey.isEmpty()) {
        const QString rawModel = eff.contains(QStringLiteral("::")) ? eff.section(QStringLiteral("::"), 1) : eff;
        QNetworkRequest req(QUrl(QStringLiteral("https://openrouter.ai/api/v1/chat/completions")));
        req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
        req.setRawHeader("Authorization", QByteArray("Bearer ") + orKey.toUtf8());
        req.setTransferTimeout(9000);
        QJsonArray msgs{QJsonObject{{QStringLiteral("role"), QStringLiteral("user")}, {QStringLiteral("content"), prompt}}};
        QJsonObject body{{QStringLiteral("model"), rawModel}, {QStringLiteral("messages"), msgs}, {QStringLiteral("max_tokens"), 80}};
        QNetworkReply* rep = m_net.post(req, QJsonDocument(body).toJson(QJsonDocument::Compact));
        connect(rep, &QNetworkReply::finished, this, [rep, finishCheck]() {
            const QJsonObject obj = QJsonDocument::fromJson(rep->readAll()).object();
            const QString content = obj.value(QStringLiteral("choices")).toArray().first().toObject()
                                        .value(QStringLiteral("message")).toObject().value(QStringLiteral("content")).toString();
            const bool ok = (rep->error() == QNetworkReply::NoError && !content.isEmpty());
            finishCheck(ok ? content : rep->errorString(), ok);
            rep->deleteLater();
        });
        return;
    }
    finishCheck(QStringLiteral("Kein lokales Ollama-Modell oder API-Schlüssel für dieses Pult aktiv."), false);
}

QString MxOrchesterKatalog::stimmbuchPath() const {
    return QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/ki-stimmbuch.json");
}

QString MxOrchesterKatalog::defaultStimmbuchTemplatePath() const {
    return QDir::homePath() + QStringLiteral("/Matrixel/config/ki-stimmbuch.default.json");
}

void MxOrchesterKatalog::reloadStimmbuch() {
    QFile sysFile(stimmbuchPath());
    if (!sysFile.exists() && QFile::exists(defaultStimmbuchTemplatePath())) {
        QDir().mkpath(QFileInfo(stimmbuchPath()).absolutePath());
        QFile::copy(defaultStimmbuchTemplatePath(), stimmbuchPath());
        QFile::setPermissions(stimmbuchPath(), QFileDevice::ReadOwner | QFileDevice::WriteOwner);
    }
    QFile f(sysFile.exists() ? stimmbuchPath() : defaultStimmbuchTemplatePath());
    if (f.open(QIODevice::ReadOnly)) {
        m_stimmbuchRawJson = QString::fromUtf8(f.readAll());
        f.close();
    } else {
        m_stimmbuchRawJson = QStringLiteral("{\n  \"schemaVersion\": 1,\n  \"rollen\": {}\n}");
    }

    m_stimmbuchRoles.clear();
    QJsonParseError err;
    const QJsonDocument doc = QJsonDocument::fromJson(m_stimmbuchRawJson.toUtf8(), &err);
    if (err.error == QJsonParseError::NoError && doc.isObject()) {
        const QJsonObject root = doc.object();
        const QJsonObject rolesObj = root.contains(QStringLiteral("rollen"))
            ? root.value(QStringLiteral("rollen")).toObject()
            : root.value(QStringLiteral("stimmen")).toObject();
        for (auto it = rolesObj.begin(); it != rolesObj.end(); ++it) {
            const QJsonObject r = it.value().toObject();
            QVariantMap item;
            item.insert(QStringLiteral("key"), it.key());
            item.insert(QStringLiteral("title"), r.value(QStringLiteral("titel")).toString(it.key()));
            item.insert(QStringLiteral("prompt"), r.value(QStringLiteral("systemPrompt")).toString(r.value(QStringLiteral("prompt")).toString()));
            item.insert(QStringLiteral("temperature"), r.value(QStringLiteral("temperature")).toDouble(0.3));
            m_stimmbuchRoles.push_back(item);
        }
        m_stimmbuchStatus = QStringLiteral("✅ KI-Stimmbuch aktiv (%1 Rollen · 0600 Hot-Reload)").arg(m_stimmbuchRoles.size());
    } else {
        m_stimmbuchStatus = QStringLiteral("⚠️ JSON-Prüfung: %1").arg(err.errorString());
    }
    emit stimmbuchChanged();
}

bool MxOrchesterKatalog::saveStimmbuchJson(const QString& jsonText) {
    QJsonParseError err;
    const QJsonDocument doc = QJsonDocument::fromJson(jsonText.toUtf8(), &err);
    if (err.error != QJsonParseError::NoError || !doc.isObject()) {
        m_stimmbuchStatus = QStringLiteral("❌ Ungültiges JSON: %1").arg(err.errorString());
        emit stimmbuchChanged();
        return false;
    }
    QDir().mkpath(QFileInfo(stimmbuchPath()).absolutePath());
    QSaveFile sf(stimmbuchPath());
    if (!sf.open(QIODevice::WriteOnly | QIODevice::Truncate)) return false;
    sf.write(doc.toJson(QJsonDocument::Indented));
    if (!sf.commit()) return false;
    QFile::setPermissions(stimmbuchPath(), QFileDevice::ReadOwner | QFileDevice::WriteOwner);
    reloadStimmbuch();
    emit assignmentRecorded(QStringLiteral("🎼 Linux KI-Stimmbuch gespeichert (0600)"));
    return true;
}

bool MxOrchesterKatalog::updateStimmbuchRole(const QString& roleKey, const QString& systemPrompt, double temperature) {
    QJsonDocument doc = QJsonDocument::fromJson(m_stimmbuchRawJson.toUtf8());
    QJsonObject root = doc.isObject() ? doc.object() : QJsonObject{};
    const QString containerKey = root.contains(QStringLiteral("stimmen")) && !root.contains(QStringLiteral("rollen"))
        ? QStringLiteral("stimmen")
        : QStringLiteral("rollen");
    QJsonObject roles = root.value(containerKey).toObject();
    QJsonObject r = roles.value(roleKey).toObject();
    if (r.contains(QStringLiteral("prompt")) && !r.contains(QStringLiteral("systemPrompt"))) r[QStringLiteral("prompt")] = systemPrompt;
    else r[QStringLiteral("systemPrompt")] = systemPrompt;
    r[QStringLiteral("temperature")] = temperature;
    roles[roleKey] = r;
    root[containerKey] = roles;
    return saveStimmbuchJson(QString::fromUtf8(QJsonDocument(root).toJson(QJsonDocument::Indented)));
}

bool MxOrchesterKatalog::resetStimmbuchToDefault() {
    QFile def(defaultStimmbuchTemplatePath());
    if (!def.open(QIODevice::ReadOnly)) return false;
    return saveStimmbuchJson(QString::fromUtf8(def.readAll()));
}

QVariantMap MxOrchesterKatalog::exportAssignmentsSnapshot() const { return m_assignments; }

void MxOrchesterKatalog::restoreAssignmentsSnapshot(const QVariantMap& snap) {
    m_assignments = snap;
    if (m_vault) {
        m_vault->setSetting(
            QStringLiteral("orchester.assignments.v1"),
            QString::fromUtf8(QJsonDocument(QJsonObject::fromVariantMap(m_assignments)).toJson(QJsonDocument::Compact)));
    }
    rebuildLists();
}

} // namespace mx

#include "os/MxPersonalOsAdapter.hpp"
#include "vault/MxSqliteVault.hpp"

#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonDocument>
#include <QJsonObject>
#include <algorithm>

namespace mx {

MxPersonalOsAdapter::MxPersonalOsAdapter(MxSqliteVault* vault, QObject* parent)
    : QObject(parent), m_vault(vault) {
    loadFromDisk();
}

QString MxPersonalOsAdapter::profileFilePath() const {
    return QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/human-os-profile.json");
}

QVariantMap MxPersonalOsAdapter::stateToMap(const MxHumanOsState& s) {
    return {
        {QStringLiteral("profileId"), s.profileId},
        {QStringLiteral("profileLabel"), s.profileLabel},
        {QStringLiteral("iconScale"), s.iconScale},
        {QStringLiteral("iconSpacingPx"), s.iconSpacingPx},
        {QStringLiteral("edgePillScale"), s.edgePillScale},
        {QStringLiteral("stripScale"), s.stripScale},
        {QStringLiteral("gridBlockScale"), s.gridBlockScale},
        {QStringLiteral("alwaysShowBeadIcons"), s.alwaysShowBeadIcons},
        {QStringLiteral("protectAccidentalClose"), s.protectAccidentalClose},
        {QStringLiteral("tremorDebounceMs"), s.tremorDebounceMs},
        {QStringLiteral("dwellClickMs"), s.dwellClickMs},
        {QStringLiteral("safeLeftRatio"), s.safeLeftRatio},
        {QStringLiteral("safeRightRatio"), s.safeRightRatio},
        {QStringLiteral("safeTopRatio"), s.safeTopRatio},
        {QStringLiteral("safeBottomRatio"), s.safeBottomRatio},
        {QStringLiteral("lastAiExplanation"), s.lastAiExplanation}
    };
}

MxHumanOsState MxPersonalOsAdapter::mapToState(const QVariantMap& m) {
    MxHumanOsState s;
    s.profileId = m.value(QStringLiteral("profileId"), s.profileId).toString();
    s.profileLabel = m.value(QStringLiteral("profileLabel"), s.profileLabel).toString();
    s.iconScale = std::clamp(m.value(QStringLiteral("iconScale"), 1.0).toDouble(), 0.9, 2.2);
    s.iconSpacingPx = std::clamp(m.value(QStringLiteral("iconSpacingPx"), 3).toInt(), 1, 20);
    s.edgePillScale = std::clamp(m.value(QStringLiteral("edgePillScale"), 1.0).toDouble(), 1.0, 2.4);
    s.stripScale = std::clamp(m.value(QStringLiteral("stripScale"), 1.0).toDouble(), 1.0, 2.4);
    s.gridBlockScale = std::clamp(m.value(QStringLiteral("gridBlockScale"), 1.0).toDouble(), 0.9, 2.1);
    s.alwaysShowBeadIcons = m.value(QStringLiteral("alwaysShowBeadIcons"), false).toBool();
    s.protectAccidentalClose = m.value(QStringLiteral("protectAccidentalClose"), false).toBool();
    s.tremorDebounceMs = std::clamp(m.value(QStringLiteral("tremorDebounceMs"), 0).toInt(), 0, 900);
    s.dwellClickMs = std::clamp(m.value(QStringLiteral("dwellClickMs"), 0).toInt(), 0, 3000);
    s.safeLeftRatio = std::clamp(m.value(QStringLiteral("safeLeftRatio"), 0.0).toDouble(), 0.0, 0.30);
    s.safeRightRatio = std::clamp(m.value(QStringLiteral("safeRightRatio"), 0.0).toDouble(), 0.0, 0.30);
    s.safeTopRatio = std::clamp(m.value(QStringLiteral("safeTopRatio"), 0.0).toDouble(), 0.0, 0.22);
    s.safeBottomRatio = std::clamp(m.value(QStringLiteral("safeBottomRatio"), 0.0).toDouble(), 0.0, 0.22);
    s.lastAiExplanation = m.value(QStringLiteral("lastAiExplanation")).toString();
    return s;
}

void MxPersonalOsAdapter::loadFromDisk() {
    QFile f(profileFilePath());
    if (f.exists() && f.open(QIODevice::ReadOnly)) {
        const QJsonObject obj = QJsonDocument::fromJson(f.readAll()).object();
        if (!obj.isEmpty()) {
            m_state = mapToState(obj.toVariantMap());
            return;
        }
    }
    if (m_vault) {
        const QString raw = m_vault->getSetting(QStringLiteral("os.humanProfileJson"));
        if (!raw.isEmpty()) {
            const QJsonObject obj = QJsonDocument::fromJson(raw.toUtf8()).object();
            if (!obj.isEmpty()) m_state = mapToState(obj.toVariantMap());
        }
    }
}

void MxPersonalOsAdapter::pushUndoSnapshot() {
    if (m_undoStack.size() >= 16) m_undoStack.erase(m_undoStack.begin());
    m_undoStack.push_back(m_state);
}

void MxPersonalOsAdapter::commitAndPersist(const QString& announceText) {
    if (!announceText.isEmpty()) m_state.lastAiExplanation = announceText;
    const QByteArray json = QJsonDocument(QJsonObject::fromVariantMap(stateToMap(m_state))).toJson(QJsonDocument::Indented);
    const QString path = profileFilePath();
    QDir().mkpath(QFileInfo(path).absolutePath());
    QFile f(path);
    if (f.open(QIODevice::WriteOnly | QIODevice::Truncate)) f.write(json);
    if (m_vault) m_vault->setSetting(QStringLiteral("os.humanProfileJson"), QString::fromUtf8(json));
    emit profileChanged();
    if (!announceText.isEmpty()) emit adaptationAnnounced(announceText);
}

QVariantList MxPersonalOsAdapter::availablePresets() const {
    return {
        QVariantMap{{QStringLiteral("id"), QStringLiteral("standard")},
                    {QStringLiteral("icon"), QStringLiteral("⚡")},
                    {QStringLiteral("title"), QStringLiteral("Standard (Unversehrt)")},
                    {QStringLiteral("desc"), QStringLiteral("Kompakte Profi-Dichte, volles 4×3-Raster, schnelle Maus")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("mild-tremor")},
                    {QStringLiteral("icon"), QStringLiteral("🤲")},
                    {QStringLiteral("title"), QStringLiteral("Leicht versehrt · Hand-Tremor")},
                    {QStringLiteral("desc"), QStringLiteral("Größere 1-Reihen-Icons, 260ms Zitter-Filter, ruhige Kacheln")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("stroke-left")},
                    {QStringLiteral("icon"), QStringLiteral("🧠")},
                    {QStringLiteral("title"), QStringLiteral("Schlaganfall · Linkes Sehfeld geschützt")},
                    {QStringLiteral("desc"), QStringLiteral("Arbeitsfläche rückt 14 % nach rechts ins gesunde Sehfeld, kein Fehlklick-✕")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("severe-spastic")},
                    {QStringLiteral("icon"), QStringLiteral("🧲")},
                    {QStringLiteral("title"), QStringLiteral("Schwere Spastik · Große Magnet-Steine")},
                    {QStringLiteral("desc"), QStringLiteral("Riesige Raster-Blöcke, große Pfeil-Pillen, Schließen-Schutz & 420ms Entprellung")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("gaze-dwell")},
                    {QStringLiteral("icon"), QStringLiteral("👁️")},
                    {QStringLiteral("title"), QStringLiteral("Ein-Augen- / Verweil-Steuerung (1,1 s)")},
                    {QStringLiteral("desc"), QStringLiteral("Alle Symbole groß & dauerhaft sichtbar, 1,1 s Anschauen löst sanft aus")}}
    };
}

void MxPersonalOsAdapter::applyPreset(const QString& presetId) {
    pushUndoSnapshot();
    MxHumanOsState next;
    if (presetId == QLatin1String("mild-tremor")) {
        next.profileId = presetId;
        next.profileLabel = QStringLiteral("Leicht versehrt (Tremor-Schutz)");
        next.iconScale = 1.32;
        next.iconSpacingPx = 7;
        next.edgePillScale = 1.40;
        next.stripScale = 1.35;
        next.gridBlockScale = 1.25;
        next.alwaysShowBeadIcons = true;
        next.protectAccidentalClose = false;
        next.tremorDebounceMs = 260;
        commitAndPersist(QStringLiteral("🤲 OS angepasst: Größere 1-Reihen-Symbole, mehr Trefferabstand und 260 ms Zitter-Entprellung aktiv."));
        return;
    }
    if (presetId == QLatin1String("stroke-left")) {
        next.profileId = presetId;
        next.profileLabel = QStringLiteral("Schlaganfall (Sehfeld Rechts + Schutz)");
        next.iconScale = 1.42;
        next.iconSpacingPx = 8;
        next.edgePillScale = 1.55;
        next.stripScale = 1.50;
        next.gridBlockScale = 1.42;
        next.alwaysShowBeadIcons = true;
        next.protectAccidentalClose = true;
        next.tremorDebounceMs = 300;
        next.safeLeftRatio = 0.14;
        commitAndPersist(QStringLiteral("🧠 OS angepasst: Linkes totes Sehfeld ausgespart (+14 % Rand), große Magnet-Blöcke und Schutz vor versehentlichem Schließen."));
        return;
    }
    if (presetId == QLatin1String("severe-spastic")) {
        next.profileId = presetId;
        next.profileLabel = QStringLiteral("Schwere Spastik (Riesen-Blöcke)");
        next.iconScale = 1.65;
        next.iconSpacingPx = 11;
        next.edgePillScale = 1.85;
        next.stripScale = 1.75;
        next.gridBlockScale = 1.68;
        next.alwaysShowBeadIcons = true;
        next.protectAccidentalClose = true;
        next.tremorDebounceMs = 420;
        commitAndPersist(QStringLiteral("🧲 OS angepasst: Maximale Magnet-Kacheln, breite Pfeil-Pillen, ✕-Schutz und 420 ms Spastik-Filter aktiv."));
        return;
    }
    if (presetId == QLatin1String("gaze-dwell")) {
        next.profileId = presetId;
        next.profileLabel = QStringLiteral("Verweil-Steuerung (1,1 s Anschauen)");
        next.iconScale = 1.70;
        next.iconSpacingPx = 12;
        next.edgePillScale = 1.90;
        next.stripScale = 1.80;
        next.gridBlockScale = 1.65;
        next.alwaysShowBeadIcons = true;
        next.protectAccidentalClose = true;
        next.tremorDebounceMs = 320;
        next.dwellClickMs = 1100;
        commitAndPersist(QStringLiteral("👁️ OS angepasst: Verweil-Klick (1,1 s Anschauen) auf allen Symbol-Reihen, dauerhaft sichtbare Icons und große Blöcke aktiv."));
        return;
    }
    m_state = next;
    commitAndPersist(QStringLiteral("⚡ OS auf Standard (Unversehrt) zurückgestellt."));
}

QString MxPersonalOsAdapter::adaptFromDescription(const QString& description) {
    const QString low = description.toLower();
    if (low.contains(QLatin1String("normal")) || low.contains(QLatin1String("standard")) || low.contains(QLatin1String("zurücksetzen")) || low.contains(QLatin1String("gesund"))) {
        applyPreset(QStringLiteral("standard"));
        return m_state.lastAiExplanation;
    }

    pushUndoSnapshot();
    MxHumanOsState s = m_state;
    s.profileId = QStringLiteral("custom");
    s.profileLabel = QStringLiteral("Persönlich KI-angepasst");
    QStringList changes;

    if (low.contains(QLatin1String("zitter")) || low.contains(QLatin1String("tremor")) || low.contains(QLatin1String("parkinson"))) {
        s.tremorDebounceMs = std::max(s.tremorDebounceMs, 320);
        s.iconScale = std::max(s.iconScale, 1.38);
        s.iconSpacingPx = std::max(s.iconSpacingPx, 8);
        s.alwaysShowBeadIcons = true;
        changes << QStringLiteral("Zitter-Filter (320 ms) & größere Reihen-Abstände");
    }
    if (low.contains(QLatin1String("spasti")) || low.contains(QLatin1String("lähm")) || low.contains(QLatin1String("schwer"))) {
        s.gridBlockScale = std::max(s.gridBlockScale, 1.65);
        s.iconScale = std::max(s.iconScale, 1.60);
        s.edgePillScale = std::max(s.edgePillScale, 1.80);
        s.stripScale = std::max(s.stripScale, 1.70);
        s.protectAccidentalClose = true;
        s.alwaysShowBeadIcons = true;
        s.tremorDebounceMs = std::max(s.tremorDebounceMs, 400);
        changes << QStringLiteral("große Magnet-Kacheln & Fehlklick-Schutz");
    }
    if (low.contains(QLatin1String("links")) && (low.contains(QLatin1String("seh")) || low.contains(QLatin1String("schlaganfall")) || low.contains(QLatin1String("blind")) || low.contains(QLatin1String("überseh")))) {
        s.safeLeftRatio = 0.15;
        s.alwaysShowBeadIcons = true;
        changes << QStringLiteral("linkes Sehfeld um 15 % nach rechts gerückt");
    }
    if (low.contains(QLatin1String("rechts")) && (low.contains(QLatin1String("seh")) || low.contains(QLatin1String("schlaganfall")) || low.contains(QLatin1String("blind")) || low.contains(QLatin1String("überseh")))) {
        s.safeRightRatio = 0.15;
        s.alwaysShowBeadIcons = true;
        changes << QStringLiteral("rechtes Sehfeld um 15 % nach links gerückt");
    }
    if (low.contains(QLatin1String("auge")) || low.contains(QLatin1String("blick")) || low.contains(QLatin1String("verweil")) || low.contains(QLatin1String("anschauen")) || low.contains(QLatin1String("ohne maus"))) {
        s.dwellClickMs = 1100;
        s.iconScale = std::max(s.iconScale, 1.65);
        s.iconSpacingPx = std::max(s.iconSpacingPx, 11);
        s.alwaysShowBeadIcons = true;
        s.protectAccidentalClose = true;
        changes << QStringLiteral("1,1 s Verweil-Klick ohne Maustaste");
    }
    if (low.contains(QLatin1String("schließ")) || low.contains(QLatin1String("zuklick")) || low.contains(QLatin1String("fehlklick"))) {
        s.protectAccidentalClose = true;
        changes << QStringLiteral("✕-Schließen in der schnellen Reihe gesichert");
    }
    if (low.contains(QLatin1String("groß")) || low.contains(QLatin1String("größer")) || low.contains(QLatin1String("sehschwach"))) {
        s.iconScale = std::clamp(s.iconScale + 0.28, 1.25, 2.0);
        s.gridBlockScale = std::clamp(s.gridBlockScale + 0.25, 1.25, 1.9);
        s.edgePillScale = std::max(s.edgePillScale, 1.55);
        s.alwaysShowBeadIcons = true;
        changes << QStringLiteral("Symbole & Fensterblöcke vergrößert");
    }

    if (changes.isEmpty()) {
        s.iconScale = std::max(s.iconScale, 1.35);
        s.iconSpacingPx = std::max(s.iconSpacingPx, 7);
        s.gridBlockScale = std::max(s.gridBlockScale, 1.30);
        s.alwaysShowBeadIcons = true;
        changes << QStringLiteral("ruhigere Symbol-Reihen & größere Trefferflächen");
    }

    m_state = s;
    const QString summary = QStringLiteral("🧬 Persönlicher OS-Umbau aktiv: ") + changes.join(QStringLiteral(", ")) + QLatin1Char('.');
    commitAndPersist(summary);
    return summary;
}

bool MxPersonalOsAdapter::applyAiJsonAction(const QString& jsonPayload) {
    const QJsonObject obj = QJsonDocument::fromJson(jsonPayload.toUtf8()).object();
    if (obj.isEmpty()) return false;
    const QString preset = obj.value(QStringLiteral("preset")).toString();
    if (!preset.isEmpty()) {
        applyPreset(preset);
        return true;
    }
    pushUndoSnapshot();
    QVariantMap merged = stateToMap(m_state);
    const QVariantMap patch = obj.toVariantMap();
    for (auto it = patch.begin(); it != patch.end(); ++it) merged.insert(it.key(), it.value());
    merged.insert(QStringLiteral("profileId"), QStringLiteral("custom"));
    if (!patch.contains(QStringLiteral("profileLabel"))) {
        merged.insert(QStringLiteral("profileLabel"), QStringLiteral("Persönlich KI-angepasst"));
    }
    m_state = mapToState(merged);
    const QString reason = obj.value(QStringLiteral("summary")).toString(QStringLiteral("🧬 KI hat das Betriebssystem persönlich angepasst."));
    commitAndPersist(reason);
    return true;
}

bool MxPersonalOsAdapter::undoLastAdaptation() {
    if (m_undoStack.empty()) return false;
    m_state = m_undoStack.back();
    m_undoStack.pop_back();
    commitAndPersist(QStringLiteral("↩ Letzte OS-Anpassung rückgängig gemacht."));
    return true;
}

void MxPersonalOsAdapter::resetToStandard() {
    applyPreset(QStringLiteral("standard"));
}

void MxPersonalOsAdapter::setIconScale(double v) { m_state.profileId = QStringLiteral("custom"); m_state.iconScale = std::clamp(v, 0.9, 2.2); commitAndPersist(); }
void MxPersonalOsAdapter::setIconSpacingPx(int v) { m_state.profileId = QStringLiteral("custom"); m_state.iconSpacingPx = std::clamp(v, 1, 20); commitAndPersist(); }
void MxPersonalOsAdapter::setEdgePillScale(double v) { m_state.profileId = QStringLiteral("custom"); m_state.edgePillScale = std::clamp(v, 1.0, 2.4); commitAndPersist(); }
void MxPersonalOsAdapter::setStripScale(double v) { m_state.profileId = QStringLiteral("custom"); m_state.stripScale = std::clamp(v, 1.0, 2.4); commitAndPersist(); }
void MxPersonalOsAdapter::setGridBlockScale(double v) { m_state.profileId = QStringLiteral("custom"); m_state.gridBlockScale = std::clamp(v, 0.9, 2.1); commitAndPersist(); }
void MxPersonalOsAdapter::setAlwaysShowBeadIcons(bool v) { m_state.profileId = QStringLiteral("custom"); m_state.alwaysShowBeadIcons = v; commitAndPersist(); }
void MxPersonalOsAdapter::setProtectAccidentalClose(bool v) { m_state.profileId = QStringLiteral("custom"); m_state.protectAccidentalClose = v; commitAndPersist(); }
void MxPersonalOsAdapter::setTremorDebounceMs(int v) { m_state.profileId = QStringLiteral("custom"); m_state.tremorDebounceMs = std::clamp(v, 0, 900); commitAndPersist(); }
void MxPersonalOsAdapter::setDwellClickMs(int v) { m_state.profileId = QStringLiteral("custom"); m_state.dwellClickMs = std::clamp(v, 0, 3000); commitAndPersist(); }
void MxPersonalOsAdapter::setSafeLeftRatio(double v) { m_state.profileId = QStringLiteral("custom"); m_state.safeLeftRatio = std::clamp(v, 0.0, 0.30); commitAndPersist(); }
void MxPersonalOsAdapter::setSafeRightRatio(double v) { m_state.profileId = QStringLiteral("custom"); m_state.safeRightRatio = std::clamp(v, 0.0, 0.30); commitAndPersist(); }
void MxPersonalOsAdapter::setSafeTopRatio(double v) { m_state.profileId = QStringLiteral("custom"); m_state.safeTopRatio = std::clamp(v, 0.0, 0.22); commitAndPersist(); }
void MxPersonalOsAdapter::setSafeBottomRatio(double v) { m_state.profileId = QStringLiteral("custom"); m_state.safeBottomRatio = std::clamp(v, 0.0, 0.22); commitAndPersist(); }

QString MxPersonalOsAdapter::buildSystemPromptDirective() const {
    return QStringLiteral(
        "\n[🧬 PERSÖNLICHER KI-OS-UMBAU (BARRIEREFREIHEIT & ERGONOMIE)]\n"
        "Aktives Profil: %1 (iconScale=%2, gridBlockScale=%3, tremorDebounceMs=%4, dwellClickMs=%5, safeLeftRatio=%6).\n"
        "Wenn der Nutzer körperliche/visuelle Bedürfnisse schildert (z. B. Tremor, Spastik, Schlaganfall-Sehfeld, Fehlklicks, Augensteuerung) "
        "oder dich bittet, das Betriebssystem persönlich anzupassen, gib am Ende deiner Antwort genau EINE Zeile aus:\n"
        "<personal_os_action>{\"iconScale\":1.45,\"iconSpacingPx\":9,\"gridBlockScale\":1.5,\"edgePillScale\":1.6,"
        "\"alwaysShowBeadIcons\":true,\"protectAccidentalClose\":true,\"tremorDebounceMs\":320,\"dwellClickMs\":0,"
        "\"safeLeftRatio\":0.0,\"safeRightRatio\":0.0,\"summary\":\"Kurze deutsche Zusammenfassung\"}</personal_os_action>\n"
        "Für Reset auf Normalzustand: <personal_os_action>{\"preset\":\"standard\"}</personal_os_action>\n")
        .arg(m_state.profileLabel)
        .arg(m_state.iconScale, 0, 'f', 2)
        .arg(m_state.gridBlockScale, 0, 'f', 2)
        .arg(m_state.tremorDebounceMs)
        .arg(m_state.dwellClickMs)
        .arg(m_state.safeLeftRatio, 0, 'f', 2);
}

} // namespace mx

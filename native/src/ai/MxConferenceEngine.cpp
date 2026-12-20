#include "MxConferenceEngine.hpp"

#include <QDateTime>
#include <QUuid>

namespace mx {

MxConferenceEngine::MxConferenceEngine(MxNativeModelCatalog* catalog, QObject* parent)
    : QObject(parent), m_catalog(catalog) {
    resetDefaultSeats();
    if (m_catalog) {
        connect(m_catalog, &MxNativeModelCatalog::catalogChanged, this, [this]() {
            if (m_seats.isEmpty()) resetDefaultSeats();
        });
    }
}

void MxConferenceEngine::setTotalRounds(int rounds) {
    const int clamped = qBound(1, rounds, 4);
    if (m_totalRounds == clamped) return;
    m_totalRounds = clamped;
    emit seatsChanged();
}

void MxConferenceEngine::resetDefaultSeats() {
    m_seats.clear();
    QString firstId = m_catalog ? m_catalog->firstAvailableModelId() : QString();
    QString secondId = firstId;
    QString thirdId = firstId;

    if (m_catalog) {
        const QVariantList models = m_catalog->filteredModels();
        for (const QVariant& v : models) {
            const QString id = v.toMap().value(QStringLiteral("id")).toString();
            if (secondId == firstId && id != firstId) secondId = id;
            else if (thirdId == firstId && id != firstId && id != secondId) { thirdId = id; break; }
        }
    }

    addSeat(QStringLiteral("🎻 Dirigent & Synthese"), firstId,
            QStringLiteral("Strukturiere das Thema präzise, wäge Argumente ab und fasse pragmatisch zusammen."));
    addSeat(QStringLiteral("🛠️ Uhrmacher & Kritiker"), secondId,
            QStringLiteral("Prüfe Machbarkeit, Architektur-Sauberkeit, Kantenfälle und nenne konkrete Verbesserungen."));
    addSeat(QStringLiteral("🌸 Kreativ- & Alltagsperspektive"), thirdId,
            QStringLiteral("Achte auf Schönheit, Bedienfreude im Alltag, Menschlichkeit und klare Verständlichkeit."));
}

void MxConferenceEngine::addSeat(const QString& roleTitle, const QString& modelFullId, const QString& personaHint) {
    if (m_seats.size() >= 5) return;
    const NativeModelDescriptor desc = m_catalog ? m_catalog->findModel(modelFullId) : NativeModelDescriptor{};
    QVariantMap seat;
    seat[QStringLiteral("roleTitle")] = roleTitle;
    seat[QStringLiteral("modelId")] = desc.fullId.isEmpty() ? modelFullId : desc.fullId;
    seat[QStringLiteral("modelName")] = desc.displayName.isEmpty() ? modelFullId : desc.displayName;
    seat[QStringLiteral("personaHint")] = personaHint;
    m_seats.append(seat);
    emit seatsChanged();
}

void MxConferenceEngine::removeSeat(int index) {
    if (index < 0 || index >= m_seats.size() || m_seats.size() <= 2) return;
    m_seats.removeAt(index);
    emit seatsChanged();
}

void MxConferenceEngine::setSeatModel(int index, const QString& modelFullId) {
    if (index < 0 || index >= m_seats.size() || !m_catalog) return;
    const NativeModelDescriptor desc = m_catalog->findModel(modelFullId);
    QVariantMap seat = m_seats[index].toMap();
    seat[QStringLiteral("modelId")] = desc.fullId;
    seat[QStringLiteral("modelName")] = desc.displayName;
    m_seats[index] = seat;
    emit seatsChanged();
}

void MxConferenceEngine::startConference(const QString& topic) {
    const QString cleanTopic = topic.trimmed();
    if (cleanTopic.isEmpty() || m_seats.isEmpty()) return;
    stopConference();
    m_topic = cleanTopic;
    m_transcript.clear();

    QVariantMap kickOff;
    kickOff[QStringLiteral("speaker")] = QStringLiteral("🎯 Konferenz-Leitfrage");
    kickOff[QStringLiteral("modelName")] = QStringLiteral("Runder Tisch (%1 Runden)").arg(m_totalRounds);
    kickOff[QStringLiteral("content")] = cleanTopic;
    kickOff[QStringLiteral("isHuman")] = true;
    m_transcript.append(kickOff);
    emit transcriptChanged();

    m_currentRound = 0;
    m_currentSeatIdx = -1;
    m_running = true;
    emit runningChanged();
    advanceNextSeat();
}

void MxConferenceEngine::injectHumanTurn(const QString& speakerName, const QString& message) {
    if (message.trimmed().isEmpty()) return;
    QVariantMap row;
    row[QStringLiteral("speaker")] = speakerName.trimmed().isEmpty() ? QStringLiteral("🦊 Zwischenruf") : speakerName;
    row[QStringLiteral("modelName")] = QStringLiteral("Live am Tisch");
    row[QStringLiteral("content")] = message.trimmed();
    row[QStringLiteral("isHuman")] = true;
    m_transcript.append(row);
    emit transcriptChanged();
}

void MxConferenceEngine::stopConference() {
    if (m_provider) {
        m_provider->abort();
        m_provider.reset();
    }
    m_running = false;
    m_activeSpeakerLabel.clear();
    emit runningChanged();
}

void MxConferenceEngine::clearTranscript() {
    stopConference();
    m_transcript.clear();
    emit transcriptChanged();
}

QString MxConferenceEngine::exportMarkdownTranscript() const {
    QStringList md;
    md << QStringLiteral("# 🎙️ Matrixel KI-Konferenz-Protokoll");
    md << QStringLiteral("");
    for (const QVariant& v : m_transcript) {
        const QVariantMap m = v.toMap();
        md << QStringLiteral("## %1 (%2)").arg(m.value(QStringLiteral("speaker")).toString(),
                                                m.value(QStringLiteral("modelName")).toString());
        md << m.value(QStringLiteral("content")).toString();
        md << QStringLiteral("\n---");
    }
    return md.join(QLatin1Char('\n'));
}

void MxConferenceEngine::advanceNextSeat() {
    if (!m_running || !m_catalog) return;

    ++m_currentSeatIdx;
    if (m_currentSeatIdx >= m_seats.size()) {
        m_currentSeatIdx = 0;
        ++m_currentRound;
    }
    if (m_currentRound >= m_totalRounds) {
        stopConference();
        return;
    }

    const QVariantMap seat = m_seats[m_currentSeatIdx].toMap();
    const NativeModelDescriptor desc = m_catalog->findModel(seat.value(QStringLiteral("modelId")).toString());
    if (desc.fullId.isEmpty()) {
        stopConference();
        return;
    }

    m_activeSpeakerLabel = QStringLiteral("Runde %1/%2 · %3 (%4)")
                               .arg(m_currentRound + 1)
                               .arg(m_totalRounds)
                               .arg(seat.value(QStringLiteral("roleTitle")).toString(), desc.displayName);
    emit runningChanged();

    QVariantMap liveTurn;
    liveTurn[QStringLiteral("speaker")] = seat.value(QStringLiteral("roleTitle")).toString();
    liveTurn[QStringLiteral("modelName")] = desc.displayName;
    liveTurn[QStringLiteral("content")] = QString();
    liveTurn[QStringLiteral("isHuman")] = false;
    m_transcript.append(liveTurn);
    const int turnIndex = m_transcript.size() - 1;
    emit transcriptChanged();

    if (desc.provider == QStringLiteral("ollama"))
        m_provider = std::make_unique<MxOllamaStreamProvider>(&m_net, this);
    else if (desc.provider == QStringLiteral("gemini"))
        m_provider = std::make_unique<MxGeminiStreamProvider>(&m_net, this);
    else
        m_provider = std::make_unique<MxOpenRouterStreamProvider>(&m_net, this);

    StreamTurnRequest req;
    req.model = desc;
    req.thinkingDepth = QStringLiteral("low");
    req.apiKey = (desc.provider == QStringLiteral("gemini")) ? m_catalog->geminiKey() : m_catalog->openRouterKey();
    req.systemPrompt = QStringLiteral(
        "Du sitzt in einer live moderierten Matrixel-KI-Konferenz auf dem Stuhl '%1'. "
        "Aufgabe: %2 Antworte prägnant auf Deutsch (max. 140 Wörter), beziehe dich direkt auf die Vorredner "
        "und bringe einen echten Mehrwert ohne Wiederholungen.")
        .arg(seat.value(QStringLiteral("roleTitle")).toString(),
             seat.value(QStringLiteral("personaHint")).toString());

    QString runningContext;
    for (int i = 0; i < turnIndex; ++i) {
        const QVariantMap row = m_transcript[i].toMap();
        runningContext += QStringLiteral("[%1]: %2\n\n")
                              .arg(row.value(QStringLiteral("speaker")).toString(),
                                   row.value(QStringLiteral("content")).toString());
    }
    VaultMessageRow userMsg;
    userMsg.id = QUuid::createUuid().toString(QUuid::WithoutBraces);
    userMsg.role = QStringLiteral("user");
    userMsg.content = runningContext + QStringLiteral("Bitte gib jetzt deinen Beitrag für Runde %1 ab.").arg(m_currentRound + 1);
    req.history.push_back(userMsg);

    connect(m_provider.get(), &IMxStreamProvider::deltaReceived, this,
            [this, turnIndex](const QString& contentDelta, const QString&) {
                if (turnIndex < 0 || turnIndex >= m_transcript.size() || contentDelta.isEmpty()) return;
                QVariantMap row = m_transcript[turnIndex].toMap();
                row[QStringLiteral("content")] = row.value(QStringLiteral("content")).toString() + contentDelta;
                m_transcript[turnIndex] = row;
                emit transcriptChanged();
            });

    connect(m_provider.get(), &IMxStreamProvider::streamFinished, this,
            [this, turnIndex](const QString& err) {
                if (!err.isEmpty() && turnIndex >= 0 && turnIndex < m_transcript.size()) {
                    QVariantMap row = m_transcript[turnIndex].toMap();
                    if (row.value(QStringLiteral("content")).toString().isEmpty())
                        row[QStringLiteral("content")] = QStringLiteral("⚠️ Hinweis: %1").arg(err);
                    m_transcript[turnIndex] = row;
                    emit transcriptChanged();
                }
                if (m_running) advanceNextSeat();
            });

    m_provider->startStream(req);
}

} // namespace mx

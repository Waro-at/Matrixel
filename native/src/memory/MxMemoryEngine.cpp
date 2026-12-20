#include "memory/MxMemoryEngine.hpp"
#include "ai/MxNativeAiEngine.hpp"
#include "os/MxOrchesterKatalog.hpp"

#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QSaveFile>
#include <algorithm>
#include <cmath>

namespace mx {

MxMemoryEngine::MxMemoryEngine(MxSqliteVault* vault,
                               MxNativeAiEngine* aiEngine,
                               MxOrchesterKatalog* orchesterKatalog,
                               QObject* parent)
    : QObject(parent)
    , m_vault(vault)
    , m_ai(aiEngine)
    , m_orchKat(orchesterKatalog) {
    const QString home = QDir::homePath();
    m_chatsDir = home + QStringLiteral("/Matrixel-Tresor/local-vault/v2/chats");
    m_vaultIndexPath = home + QStringLiteral("/Matrixel-Tresor/local-vault/v2/index.json");
    m_knowledgeJsonPath = home + QStringLiteral("/Matrixel-Tresor/ueber-gedaechtnis-db.json");

    loadMemorySettings();
    loadGlobalFromVaultJson();
    reloadCards();

    m_cacheTimer.setInterval(1000);
    connect(&m_cacheTimer, &QTimer::timeout, this, [this]() {
        const qint64 now = QDateTime::currentMSecsSinceEpoch();
        const int left = m_cacheExpiresAtMs > now
            ? static_cast<int>((m_cacheExpiresAtMs - now) / 1000)
            : 0;
        if (left != m_cacheSecondsLeft) {
            m_cacheSecondsLeft = left;
            emit cacheTickChanged();
        }
    });
    m_cacheTimer.start();

    if (m_ai) {
        connect(m_ai, &MxNativeAiEngine::activeConversationChanged,
                this, &MxMemoryEngine::reloadForActiveConversation);
        connect(m_ai, &MxNativeAiEngine::activeModelChanged,
                this, &MxMemoryEngine::reloadForActiveConversation);
        connect(m_ai, &MxNativeAiEngine::generatingChanged, this, [this]() {
            if (m_ai && !m_ai->generating()) {
                reloadForActiveConversation();
            }
        });
    }
    if (m_orchKat) {
        connect(m_orchKat, &MxOrchesterKatalog::catalogUpdated,
                this, &MxMemoryEngine::settingsChanged);
    }
    reloadForActiveConversation();
    markPromptCacheWarm();
}

void MxMemoryEngine::loadMemorySettings() {
    if (!m_vault) return;
    m_windowSize = std::clamp(m_vault->getSetting(QStringLiteral("mem.windowSize"), QStringLiteral("18")).toInt(), 6, 80);
    m_chunkSize = std::clamp(m_vault->getSetting(QStringLiteral("mem.chunkSize"), QStringLiteral("16")).toInt(), 6, 50);
    m_cacheRetentionMinutes = std::clamp(m_vault->getSetting(QStringLiteral("mem.cacheMinutes"), QStringLiteral("20")).toInt(), 0, 60);
    m_imageRetentionTurns = std::clamp(m_vault->getSetting(QStringLiteral("mem.imageTurns"), QStringLiteral("2")).toInt(), 0, 999);
    m_docRetentionTurns = std::clamp(m_vault->getSetting(QStringLiteral("mem.docTurns"), QStringLiteral("3")).toInt(), 0, 999);
}

void MxMemoryEngine::setWindowSize(int v) {
    v = std::clamp(v, 6, 80);
    if (m_windowSize == v) return;
    m_windowSize = v;
    if (m_vault) m_vault->setSetting(QStringLiteral("mem.windowSize"), QString::number(v));
    emit settingsChanged();
    reloadForActiveConversation();
}

void MxMemoryEngine::setChunkSize(int v) {
    v = std::clamp(v, 6, 50);
    if (m_chunkSize == v) return;
    m_chunkSize = v;
    if (m_vault) m_vault->setSetting(QStringLiteral("mem.chunkSize"), QString::number(v));
    emit settingsChanged();
    reloadForActiveConversation();
}

void MxMemoryEngine::setCacheRetentionMinutes(int v) {
    v = std::clamp(v, 0, 60);
    if (m_cacheRetentionMinutes == v) return;
    m_cacheRetentionMinutes = v;
    if (m_vault) m_vault->setSetting(QStringLiteral("mem.cacheMinutes"), QString::number(v));
    markPromptCacheWarm();
    emit settingsChanged();
}

void MxMemoryEngine::setImageRetentionTurns(int v) {
    v = std::clamp(v, 0, 999);
    if (m_imageRetentionTurns == v) return;
    m_imageRetentionTurns = v;
    if (m_vault) m_vault->setSetting(QStringLiteral("mem.imageTurns"), QString::number(v));
    emit settingsChanged();
    reloadForActiveConversation();
}

void MxMemoryEngine::setDocRetentionTurns(int v) {
    v = std::clamp(v, 0, 999);
    if (m_docRetentionTurns == v) return;
    m_docRetentionTurns = v;
    if (m_vault) m_vault->setSetting(QStringLiteral("mem.docTurns"), QString::number(v));
    emit settingsChanged();
    reloadForActiveConversation();
}

QString MxMemoryEngine::cacheTimerLabel() const {
    if (m_cacheRetentionMinutes <= 0) return QStringLiteral("Aus");
    if (m_cacheSecondsLeft <= 0) return QStringLiteral("Kalt (00:00)");
    const int mins = m_cacheSecondsLeft / 60;
    const int secs = m_cacheSecondsLeft % 60;
    return QStringLiteral("🔥 %1:%2").arg(mins, 2, 10, QLatin1Char('0')).arg(secs, 2, 10, QLatin1Char('0'));
}

void MxMemoryEngine::markPromptCacheWarm() {
    if (m_cacheRetentionMinutes <= 0) {
        m_cacheExpiresAtMs = 0;
        m_cacheSecondsLeft = 0;
    } else {
        m_cacheExpiresAtMs = QDateTime::currentMSecsSinceEpoch() + static_cast<qint64>(m_cacheRetentionMinutes) * 60000LL;
        m_cacheSecondsLeft = m_cacheRetentionMinutes * 60;
    }
    emit cacheTickChanged();
}

QString MxMemoryEngine::resolveCaretakerModelId() const {
    if (m_orchKat) {
        for (const QVariant& v : m_orchKat->hauptberufe()) {
            const QVariantMap m = v.toMap();
            if (m.value(QStringLiteral("id")).toString() == QLatin1String("hb.gedaechtnis")) {
                const QString mid = m.value(QStringLiteral("modelId")).toString();
                if (!mid.isEmpty()) return mid;
            }
        }
    }
    return QString();
}

QString MxMemoryEngine::caretakerModelLabel() const {
    if (m_orchKat) {
        for (const QVariant& v : m_orchKat->hauptberufe()) {
            const QVariantMap m = v.toMap();
            if (m.value(QStringLiteral("id")).toString() == QLatin1String("hb.gedaechtnis")) {
                const QString lbl = m.value(QStringLiteral("modelLabel")).toString();
                if (!lbl.isEmpty()) return lbl;
            }
        }
    }
    return QStringLiteral("🧠 Gedächtnis-Pfleger (KI-Orchester)");
}

void MxMemoryEngine::reloadForActiveConversation() {
    if (!m_vault) return;
    m_activeConvId = m_ai ? m_ai->activeConversationId() : QString();
    m_activeConvTitle = m_ai ? m_ai->activeConversationTitle() : QStringLiteral("Aktueller Chat");

    m_relationshipProfile.clear();
    m_summaryBlocks.clear();

    // 1. Pruefe SQLite-Override fuer diesen Chat
    const QString sqlMemJson = !m_activeConvId.isEmpty()
        ? m_vault->getSetting(QStringLiteral("conv.mem.") + m_activeConvId)
        : QString();

    auto parseMemObj = [this](const QJsonObject& mem) {
        m_relationshipProfile = mem.value(QStringLiteral("relationshipProfile")).toString();
        const QJsonArray arr = mem.value(QStringLiteral("summaryBlocks")).toArray();
        for (int i = 0; i < arr.size(); ++i) {
            const QJsonObject b = arr.at(i).toObject();
            m_summaryBlocks.push_back(QVariantMap{
                {QStringLiteral("id"), b.value(QStringLiteral("id")).toString(QStringLiteral("blk-%1").arg(i + 1))},
                {QStringLiteral("rangeLabel"), b.value(QStringLiteral("rangeLabel")).toString(
                    QStringLiteral("Msg %1–%2").arg(b.value(QStringLiteral("fromIndex")).toInt(i * 16 + 1))
                                              .arg(b.value(QStringLiteral("toIndex")).toInt((i + 1) * 16)))},
                {QStringLiteral("summary"), b.value(QStringLiteral("summary")).toString(b.value(QStringLiteral("text")).toString())},
                {QStringLiteral("fromIndex"), b.value(QStringLiteral("fromIndex")).toInt(0)},
                {QStringLiteral("toIndex"), b.value(QStringLiteral("toIndex")).toInt(0)}
            });
        }
    };

    if (!sqlMemJson.isEmpty()) {
        const QJsonDocument d = QJsonDocument::fromJson(sqlMemJson.toUtf8());
        if (d.isObject()) parseMemObj(d.object());
    } else if (!m_activeConvId.isEmpty()) {
        // 2. Direkt aus ~/Matrixel-Tresor/local-vault/v2/chats/<id>.json lesen (Walters 143+ echte Bloecke!)
        QFile cf(m_chatsDir + QLatin1Char('/') + m_activeConvId + QStringLiteral(".json"));
        if (cf.exists() && cf.open(QIODevice::ReadOnly)) {
            const QJsonDocument doc = QJsonDocument::fromJson(cf.readAll());
            cf.close();
            if (doc.isObject()) {
                parseMemObj(doc.object().value(QStringLiteral("memory")).toObject());
            }
        }
    }

    const std::vector<VaultMessageRow> msgs = !m_activeConvId.isEmpty()
        ? m_vault->loadMessages(m_activeConvId)
        : std::vector<VaultMessageRow>{};
    rebuildMetricsAndXray(msgs);
    emit memoryChanged();
}

void MxMemoryEngine::rebuildMetricsAndXray(const std::vector<VaultMessageRow>& msgs) {
    m_totalMessages = static_cast<int>(msgs.size());
    qint64 rawChars = 0;
    for (const auto& m : msgs) rawChars += m.content.size();
    m_approxPages = std::round((static_cast<double>(rawChars) / 1800.0) * 10.0) / 10.0;
    m_rawTokensApprox = std::max(1, static_cast<int>(rawChars / 4));

    m_liveWindowCount = std::min(m_totalMessages, m_windowSize);
    int maxCompressedIdx = 0;
    for (const QVariant& v : m_summaryBlocks) {
        maxCompressedIdx = std::max(maxCompressedIdx, v.toMap().value(QStringLiteral("toIndex")).toInt());
    }
    if (maxCompressedIdx == 0 && !m_summaryBlocks.isEmpty()) {
        maxCompressedIdx = static_cast<int>(m_summaryBlocks.size()) * m_chunkSize;
    }
    const int uncompressedOlder = std::max(0, m_totalMessages - m_liveWindowCount - maxCompressedIdx);
    m_pendingBufferCount = uncompressedOlder;

    // Perlenkette fuer Live-Fenster (letzte m_liveWindowCount Nachrichten)
    m_pearlChain.clear();
    const int startIdx = std::max(0, m_totalMessages - m_liveWindowCount);
    qint64 liveWindowChars = 0;
    for (int i = startIdx; i < m_totalMessages; ++i) {
        const auto& r = msgs[static_cast<size_t>(i)];
        liveWindowChars += r.content.size();
        QString snippet = r.content.simplified().left(72);
        m_pearlChain.push_back(QVariantMap{
            {QStringLiteral("seq"), i + 1},
            {QStringLiteral("indexNr"), r.indexNr},
            {QStringLiteral("msgId"), r.id},
            {QStringLiteral("role"), r.role},
            {QStringLiteral("snippet"), snippet}
        });
    }

    const QString sysPrompt = assembleLayeredSystemPrompt();
    const int sysTok = static_cast<int>(sysPrompt.size() / 4);
    const int winTok = static_cast<int>(liveWindowChars / 4);
    m_sentTokensApprox = std::max(1, sysTok + winTok);
    if (m_rawTokensApprox > m_sentTokensApprox && m_totalMessages > m_windowSize) {
        m_savedPercent = std::clamp(
            static_cast<int>(std::round((1.0 - static_cast<double>(m_sentTokensApprox) / static_cast<double>(m_rawTokensApprox)) * 100.0)),
            0, 99);
    } else {
        m_savedPercent = 0;
    }

    int cardsTok = 0;
    for (const QVariant& c : m_allCards) {
        const QVariantMap cm = c.toMap();
        if (cm.value(QStringLiteral("immerImPrompt")).toBool()) {
            cardsTok += (cm.value(QStringLiteral("titel")).toString().size()
                       + cm.value(QStringLiteral("kurzEssenz")).toString().size() + 6) / 4;
        }
    }
    int blocksTok = m_relationshipProfile.size() / 4;
    for (const QVariant& b : m_summaryBlocks) {
        blocksTok += b.toMap().value(QStringLiteral("summary")).toString().size() / 4;
    }
    const int globalTok = m_globalEnabled ? (m_coreEssence.size() + m_architectureDirective.size()) / 4 : 0;

    int ctxMax = 128000;
    if (m_ai && m_ai->catalog()) {
        const NativeModelDescriptor md = m_ai->catalog()->findModel(m_ai->activeModelId());
        if (md.contextLength >= 4096) {
            ctxMax = md.contextLength;
        } else if (md.provider == QStringLiteral("gemini") || md.rawModelId.contains(QStringLiteral("gemini"))) {
            ctxMax = 1048576;
        } else if (md.provider == QStringLiteral("ollama")) {
            ctxMax = 32768;
        }
    }
    m_activeContextLimit = ctxMax;

    m_turnGraphBars.clear();
    int turnNr = 0;
    for (int i = 0; i < m_totalMessages; ++i) {
        const auto& r = msgs[static_cast<size_t>(i)];
        if (r.role != QStringLiteral("assistant")) continue;
        ++turnNr;
        const int msgNo = i + 1;
        const int wStart = (msgNo > maxCompressedIdx)
            ? std::max(maxCompressedIdx, msgNo - m_windowSize)
            : std::max(0, msgNo - m_windowSize);
        qint64 wChars = 0;
        for (int j = wStart; j <= i; ++j) {
            wChars += msgs[static_cast<size_t>(j)].content.size() + msgs[static_cast<size_t>(j)].reasoning.size();
        }
        int compTokAtTurn = m_relationshipProfile.size() / 4;
        for (const QVariant& b : m_summaryBlocks) {
            const QVariantMap bm = b.toMap();
            if (bm.value(QStringLiteral("toIndex")).toInt() < msgNo) {
                compTokAtTurn += bm.value(QStringLiteral("summary")).toString().size() / 4;
            }
        }
        const int turnTok = std::max(250, sysTok + compTokAtTurn + static_cast<int>(wChars / 4));
        m_turnGraphBars.push_back(QVariantMap{
            {QStringLiteral("turn"), turnNr},
            {QStringLiteral("value"), turnTok},
            {QStringLiteral("label"), QStringLiteral("#") + QString::number(turnNr)}
        });
    }

    m_promptXray = QVariantMap{
        {QStringLiteral("globalTokens"), globalTok},
        {QStringLiteral("cardsTokens"), cardsTok},
        {QStringLiteral("blocksTokens"), blocksTok},
        {QStringLiteral("windowTokens"), winTok},
        {QStringLiteral("totalSentTokens"), m_sentTokensApprox},
        {QStringLiteral("rawChatTokens"), m_rawTokensApprox},
        {QStringLiteral("previewText"), sysPrompt.left(3600)}
    };
}

QString MxMemoryEngine::assembleLayeredSystemPrompt() const {
    QStringList out;
    out << QStringLiteral("Du bist Matrixel im nativen C++20/Qt6/Wayland-Betriebssystem (0 % Browser). Antworte präzise, direkt und strukturiert auf Deutsch. Formuliere auch dein internes Denken (<think>) vollständig auf Deutsch.");

    if (m_vault && !m_vault->unlockedTodoLists().isEmpty()) {
        out << QStringLiteral("\n=== FREIGEGEBENE TO-DO-LISTEN (TOKEN-SPAR-INDEX) ===");
        for (const QVariant& v : m_vault->unlockedTodoLists()) {
            const QVariantMap m = v.toMap();
            out << QStringLiteral("• \"") + m.value(QStringLiteral("name")).toString()
                   + QStringLiteral("\": ") + QString::number(m.value(QStringLiteral("openCount")).toInt())
                   + QStringLiteral(" offene Aufgaben");
        }
    }

    if (m_globalEnabled) {
        out << QStringLiteral("\n=== EBENE 3: CHAT-ÜBERGREIFENDES ÜBER-GEDÄCHTNIS ===");
        out << QStringLiteral("[🗄️ Über-Gedächtnis Wissens-Datenbank (1-Zeilen-Spar-Index)]");
        for (const QVariant& cv : m_allCards) {
            const QVariantMap cm = cv.toMap();
            if (!cm.value(QStringLiteral("immerImPrompt")).toBool()) continue;
            const QString ess = cm.value(QStringLiteral("kurzEssenz")).toString().trimmed();
            if (ess.isEmpty()) continue;
            out << QStringLiteral("• ") + cm.value(QStringLiteral("titel")).toString()
                   + (cm.value(QStringLiteral("gesperrt")).toBool() ? QStringLiteral(" [🔒]: ") : QStringLiteral(": "))
                   + ess;
        }
        if (!m_coreEssence.trimmed().isEmpty()) {
            out << QStringLiteral("\n[Übergreifende Essenz & Langzeit-Kern]\n") + m_coreEssence.trimmed();
        }
        if (!m_architectureDirective.trimmed().isEmpty()) {
            out << QStringLiteral("\n[Architektur-Direktive & System-Leitplanken]\n") + m_architectureDirective.trimmed();
        }
        if (!m_pinnedBlocks.isEmpty()) {
            out << QStringLiteral("\n[Angeheftete Wissensblöcke]");
            for (const QVariant& pv : m_pinnedBlocks) {
                out << QStringLiteral("📌 ") + pv.toMap().value(QStringLiteral("text")).toString();
            }
        }
    }

    if (!m_relationshipProfile.trimmed().isEmpty() || !m_summaryBlocks.isEmpty()) {
        out << QStringLiteral("\n=== EBENE 2: ZWEI-EBENEN-GEDÄCHTNIS (LANGZEIT-LOGBUCH DES CHATS) ===");
        if (!m_relationshipProfile.trimmed().isEmpty()) {
            out << QStringLiteral("[Beziehungs- & Stil-Profil]\n") + m_relationshipProfile.trimmed();
        }
        if (!m_summaryBlocks.isEmpty()) {
            out << QStringLiteral("\n[Komprimierte Gedächtnis-Blöcke]");
            const int totalB = static_cast<int>(m_summaryBlocks.size());
            const int startB = std::max(0, totalB - 12);
            if (startB > 0) {
                out << QStringLiteral("_(Ältere Blöcke 1–%1 im Tresor archiviert · %2 aktive Kernblöcke folgen)_").arg(startB).arg(totalB - startB);
            }
            for (int i = startB; i < totalB; ++i) {
                const QVariantMap bm = m_summaryBlocks.at(i).toMap();
                out << QStringLiteral("• ") + bm.value(QStringLiteral("rangeLabel")).toString()
                       + QStringLiteral(": ") + bm.value(QStringLiteral("summary")).toString();
            }
        }
    }
    return out.join(QLatin1Char('\n'));
}

std::vector<VaultMessageRow> MxMemoryEngine::sliceShortTermHistory(
    const std::vector<VaultMessageRow>& allWithoutPendingAssistant) const {
    const int n = static_cast<int>(allWithoutPendingAssistant.size());
    if (n == 0) return {};
    const int keep = std::clamp(m_windowSize, 2, 120);
    const int from = std::max(0, n - keep);

    std::vector<VaultMessageRow> sliced;
    sliced.reserve(static_cast<size_t>(n - from));
    int turnsFromEnd = (n - from) / 2 + 1;
    for (int i = from; i < n; ++i) {
        VaultMessageRow row = allWithoutPendingAssistant[static_cast<size_t>(i)];
        turnsFromEnd = std::max(0, (n - 1 - i) / 2);
        if (m_docRetentionTurns < 999 && turnsFromEnd >= m_docRetentionTurns && row.content.size() > 3800) {
            row.content = row.content.left(1800)
                + QStringLiteral("\n… [📎 Älterer Dokument-/Code-Block durch Dokumenten-Diät gekürzt]");
        }
        sliced.push_back(std::move(row));
    }
    return sliced;
}

void MxMemoryEngine::setRelationshipProfile(const QString& text) {
    if (m_relationshipProfile == text) return;
    m_relationshipProfile = text;
    saveConversationMemoryToDisk();
    emit memoryChanged();
}

void MxMemoryEngine::saveConversationMemoryToDisk() const {
    if (!m_vault || m_activeConvId.isEmpty()) return;
    QJsonObject mem;
    mem.insert(QStringLiteral("relationshipProfile"), m_relationshipProfile);
    QJsonArray arr;
    for (const QVariant& v : m_summaryBlocks) {
        const QVariantMap m = v.toMap();
        QJsonObject o;
        o.insert(QStringLiteral("id"), m.value(QStringLiteral("id")).toString());
        o.insert(QStringLiteral("rangeLabel"), m.value(QStringLiteral("rangeLabel")).toString());
        o.insert(QStringLiteral("summary"), m.value(QStringLiteral("summary")).toString());
        o.insert(QStringLiteral("fromIndex"), m.value(QStringLiteral("fromIndex")).toInt());
        o.insert(QStringLiteral("toIndex"), m.value(QStringLiteral("toIndex")).toInt());
        arr.append(o);
    }
    mem.insert(QStringLiteral("summaryBlocks"), arr);
    m_vault->setSetting(QStringLiteral("conv.mem.") + m_activeConvId,
                        QString::fromUtf8(QJsonDocument(mem).toJson(QJsonDocument::Compact)));
}

void MxMemoryEngine::compressNow() {
    if (!m_vault || m_activeConvId.isEmpty()) return;
    const auto msgs = m_vault->loadMessages(m_activeConvId);
    const int total = static_cast<int>(msgs.size());
    if (total <= m_windowSize) {
        m_statusBanner = QStringLiteral("ℹ️ Alle %1 Nachrichten passen noch ins aktive Kurzzeit-Fenster (%2).").arg(total).arg(m_windowSize);
        emit statusChanged();
        return;
    }
    int maxIdx = 0;
    for (const QVariant& v : m_summaryBlocks) maxIdx = std::max(maxIdx, v.toMap().value(QStringLiteral("toIndex")).toInt());
    if (maxIdx == 0 && !m_summaryBlocks.isEmpty()) maxIdx = static_cast<int>(m_summaryBlocks.size()) * m_chunkSize;

    const int cutEnd = std::min(total - m_windowSize, maxIdx + m_chunkSize);
    if (cutEnd <= maxIdx) {
        m_statusBanner = QStringLiteral("✅ Langzeit-Logbuch ist bereits auf dem neuesten Stand (%1 Blöcke).").arg(m_summaryBlocks.size());
        emit statusChanged();
        return;
    }

    QStringList digestParts;
    for (int i = maxIdx; i < cutEnd && i < total; ++i) {
        const auto& r = msgs[static_cast<size_t>(i)];
        const QString clean = r.content.simplified().left(160);
        if (!clean.isEmpty()) digestParts << (r.role == QLatin1String("user") ? QStringLiteral("Nutzer: ") : QStringLiteral("KI: ")) + clean;
    }
    const QString summaryText = digestParts.mid(0, 6).join(QStringLiteral(" · ")).left(620);
    const int fromOne = maxIdx + 1;
    const int toOne = cutEnd;
    m_summaryBlocks.push_back(QVariantMap{
        {QStringLiteral("id"), QStringLiteral("blk-%1").arg(QDateTime::currentMSecsSinceEpoch())},
        {QStringLiteral("rangeLabel"), QStringLiteral("Block Msg %1–%2").arg(fromOne).arg(toOne)},
        {QStringLiteral("summary"), summaryText},
        {QStringLiteral("fromIndex"), fromOne},
        {QStringLiteral("toIndex"), toOne}
    });
    saveConversationMemoryToDisk();
    rebuildMetricsAndXray(msgs);
    m_statusBanner = QStringLiteral("🗜️ Komprimiert: Msg %1–%2 als Block #%3 ins Langzeit-Logbuch übernommen (%4).")
        .arg(fromOne).arg(toOne).arg(m_summaryBlocks.size()).arg(caretakerModelLabel());
    emit memoryChanged();
    emit statusChanged();
}

void MxMemoryEngine::updateSummaryBlock(int index, const QString& newSummary) {
    if (index < 0 || index >= m_summaryBlocks.size()) return;
    QVariantMap m = m_summaryBlocks.at(index).toMap();
    m.insert(QStringLiteral("summary"), newSummary.trimmed());
    m_summaryBlocks[index] = m;
    saveConversationMemoryToDisk();
    reloadForActiveConversation();
}

void MxMemoryEngine::removeSummaryBlock(int index) {
    if (index < 0 || index >= m_summaryBlocks.size()) return;
    m_summaryBlocks.removeAt(index);
    saveConversationMemoryToDisk();
    reloadForActiveConversation();
}

void MxMemoryEngine::clearConversationMemory() {
    m_summaryBlocks.clear();
    m_relationshipProfile.clear();
    saveConversationMemoryToDisk();
    reloadForActiveConversation();
    m_statusBanner = QStringLiteral("🧹 Gesprächs-Logbuch für diesen Chat geleert (Nachrichten bleiben zu 100 % erhalten).");
    emit statusChanged();
}

} // namespace mx

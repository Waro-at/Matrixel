#include "../os/MxPersonalOsAdapter.hpp"
#include <QRegularExpression>
#include "memory/MxMemoryEngine.hpp"
#include "ai/MxNativeAiEngine.hpp"

#include <QBuffer>
#include <QClipboard>
#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QGuiApplication>
#include <QImage>
#include <QJsonArray>
#include <QJsonDocument>
#include <QPixmap>
#include <QRegularExpression>
#include <QScreen>
#include <QUuid>

namespace mx {

namespace {
bool isFileKiLockedOnDisk(const QString& absPath) {
    const QFileInfo fi(absPath);
    QFile lockFile(fi.absolutePath() + QStringLiteral("/.mx-ki-locks.json"));
    if (!lockFile.exists() || !lockFile.open(QIODevice::ReadOnly)) return false;
    const QJsonArray arr = QJsonDocument::fromJson(lockFile.readAll()).array();
    for (const QJsonValue& v : arr) {
        if (v.toString() == fi.fileName()) return true;
    }
    return false;
}
} // namespace

MxNativeAiEngine::MxNativeAiEngine(MxSqliteVault* vault, MxPtyTerminal* pty, QObject* parent)
    : QObject(parent)
    , m_vault(vault)
    , m_pty(pty)
    , m_catalog(vault, this) {
    m_activeModelId = m_vault->getSetting(QStringLiteral("ai.activeModel"), m_catalog.firstAvailableModelId());
    if (m_activeModelId.endsWith(QStringLiteral(":batch"))) {
        m_activeModelId = m_catalog.firstAvailableModelId();
        m_vault->setSetting(QStringLiteral("ai.activeModel"), m_activeModelId);
    }
    m_thinkingDepth = m_vault->getSetting(QStringLiteral("ai.thinkingDepth"), m_catalog.defaultThinkingDepth());
    if (!m_catalog.isValidThinkingDepth(m_thinkingDepth)) {
        m_thinkingDepth = m_catalog.defaultThinkingDepth();
    }
    m_catalog.setActiveModelForSort(m_activeModelId);

    connect(&m_catalog, &MxNativeModelCatalog::mainChatModelSelected, this, &MxNativeAiEngine::setActiveModelId);
    connect(&m_catalog, &MxNativeModelCatalog::mainChatThinkingChanged, this, &MxNativeAiEngine::setThinkingDepth);
    connect(&m_catalog, &MxNativeModelCatalog::slotsChanged, this, &MxNativeAiEngine::activeModelChanged);
    connect(&m_catalog, &MxNativeModelCatalog::catalogChanged, this, [this]() {
        if (m_activeModelId.isEmpty() || m_activeModelId.endsWith(QStringLiteral(":batch"))) {
            setActiveModelId(m_catalog.firstAvailableModelId());
        } else {
            emit activeModelChanged();
        }
    });

    m_sidebarDockSide = m_vault->getSetting(QStringLiteral("ui.sidebarDockSide"), QStringLiteral("left"));
    reloadWelcomeConfig();
    reloadConversationList();
    const QString savedConv = m_vault->getSetting(QStringLiteral("ai.lastConvId"));
    if (!savedConv.isEmpty()) selectConversation(savedConv);
    if (m_activeConvId.isEmpty() && !m_convModel.firstConversationId().isEmpty()) {
        selectConversation(m_convModel.firstConversationId());
    } else if (m_activeConvId.isEmpty()) {
        startWelcomeDraft();
    }
}

void MxNativeAiEngine::setActiveModelId(const QString& modelId) {
    if (modelId.isEmpty() || m_activeModelId == modelId) return;
    m_activeModelId = modelId;
    m_vault->setSetting(QStringLiteral("ai.activeModel"), modelId);
    m_catalog.setActiveModelForSort(modelId);
    emit activeModelChanged();
}

QString MxNativeAiEngine::activeModelLabel() const { return m_catalog.findModel(m_activeModelId).displayName; }
QString MxNativeAiEngine::activeModelBadge() const { return m_catalog.findModel(m_activeModelId).badge; }

void MxNativeAiEngine::setThinkingDepth(const QString& depth) {
    if (m_thinkingDepth == depth) return;
    m_thinkingDepth = depth;
    m_vault->setSetting(QStringLiteral("ai.thinkingDepth"), depth);
    emit thinkingDepthChanged();
}

void MxNativeAiEngine::reloadConversationList() {
    auto rows = m_vault->loadConversations(m_convFilter, false);
    for (const auto& r : rows) {
        if (r.id == m_activeConvId) m_activeConvTitle = r.title;
        if (r.id == m_prevConvId) m_prevConvTitle = r.title;
    }
    m_convModel.setRows(std::move(rows));
    m_folderTree = m_vault->buildFolderTree(m_convFilter);
    m_unfiledChats = m_vault->buildUnfiledList(m_convFilter);
    m_archivedChats = m_vault->buildArchivedList(m_convFilter);
    m_folderNames = m_vault->allFolderNames();
    emit sidebarTreeChanged();
}

void MxNativeAiEngine::reloadConversationsFromVault() {
    reloadConversationList();
    if (!m_activeConvId.isEmpty()) selectConversation(m_activeConvId);
}

void MxNativeAiEngine::selectConversation(const QString& convId) {
    if (convId.isEmpty()) return;
    if (!m_activeConvId.isEmpty() && m_activeConvId != convId) {
        m_prevConvId = m_activeConvId;
        m_prevConvTitle = m_activeConvTitle;
    }
    m_welcomeDraftActive = false;
    m_draftFolderName.clear();
    if (m_readyFinishedConvId == convId) m_readyFinishedConvId.clear();

    const auto msgs = m_vault->loadMessages(convId);
    if ( msgs.empty() && m_activeConvId != convId ) {
        // Bestehenden leeren Chat normal öffnen
    }
    m_activeConvId = convId;
    m_vault->setSetting(QStringLiteral("ai.lastConvId"), convId);
    m_msgModel.setMessages(msgs);
    reloadConversationList();
    emit activeConversationChanged();
}

void MxNativeAiEngine::createNewConversation() {
    startWelcomeDraft(QString());
}

void MxNativeAiEngine::deleteConversation(const QString& convId) {
    if (convId.isEmpty()) return;
    if (m_prevConvId == convId) {
        m_prevConvId.clear();
        m_prevConvTitle.clear();
    }
    m_vault->deleteConversation(convId);
    reloadConversationList();
    if (m_activeConvId == convId) {
        m_activeConvId.clear();
        if (!m_convModel.firstConversationId().isEmpty()) {
            selectConversation(m_convModel.firstConversationId());
        } else {
            startWelcomeDraft();
        }
    }
}

void MxNativeAiEngine::togglePinConversation(const QString& convId) {
    if (convId.isEmpty()) return;
    m_vault->togglePinConversation(convId);
    reloadConversationList();
}

void MxNativeAiEngine::filterConversations(const QString& query) {
    m_convFilter = query.trimmed();
    reloadConversationList();
}

void MxNativeAiEngine::splitChatUpTo(const QString& msgId) {
    if (m_activeConvId.isEmpty() || msgId.isEmpty()) return;
    const QString newId = m_vault->splitConversationUpTo(m_activeConvId, msgId);
    if (!newId.isEmpty()) {
        reloadConversationList();
        selectConversation(newId);
        m_statusText = QStringLiteral("✂️ Sauber abgespalten – neues Gespräch ohne Alt-Ballast geöffnet!");
        emit statusChanged();
    }
}

bool MxNativeAiEngine::attachFileForContext(const QString& filePath, bool isKiLocked) {
    if (isKiLocked || isFileKiLockedOnDisk(filePath)) {
        m_statusText = QStringLiteral("🔒 KI-Schloss aktiv: Datei ist für jeden KI-Zugriff gesperrt!");
        emit statusChanged();
        return false;
    }
    const QFileInfo fi(filePath);
    if (!fi.exists() || !fi.isFile()) {
        m_statusText = QStringLiteral("⚠️ Datei existiert nicht: ") + filePath;
        emit statusChanged();
        return false;
    }

    const QString ext = fi.suffix().toLower();
    const QStringList imgExts = {
        QStringLiteral("png"), QStringLiteral("jpg"), QStringLiteral("jpeg"),
        QStringLiteral("webp"), QStringLiteral("bmp")
    };
    if (imgExts.contains(ext)) {
        QImage img(filePath);
        if (img.isNull()) {
            m_statusText = QStringLiteral("⚠️ Bild konnte nicht dekodiert werden.");
            emit statusChanged();
            return false;
        }
        if (img.width() > 1600 || img.height() > 1600) {
            img = img.scaled(1600, 1600, Qt::KeepAspectRatio, Qt::SmoothTransformation);
        }
        QByteArray encoded;
        QBuffer buf(&encoded);
        buf.open(QIODevice::WriteOnly);
        if (!img.save(&buf, "WEBP", 86)) {
            encoded.clear();
            buf.seek(0);
            img.save(&buf, "PNG");
            m_attachedImageMime = QStringLiteral("image/png");
        } else {
            m_attachedImageMime = QStringLiteral("image/webp");
        }
        m_attachedImageBase64 = encoded.toBase64();
        m_attachedFileContent.clear();
        m_attachedFileLabel = QStringLiteral("🖼️ ") + fi.fileName()
            + QStringLiteral(" (%1×%2 · %3 KB Vision)").arg(img.width()).arg(img.height()).arg(encoded.size() / 1024);
        m_statusText = QStringLiteral("🖼️ Bild für Vision-KI im Rucksack: ") + fi.fileName();
        emit attachmentChanged();
        emit statusChanged();
        return true;
    }

    QFile f(filePath);
    if (!f.open(QIODevice::ReadOnly)) return false;
    const QByteArray raw = f.read(96 * 1024);
    if (raw.contains('\0')) {
        m_statusText = QStringLiteral("⚠️ Binärdatei – bitte Bild (.png/.webp/.jpg) oder Text-/Code-Datei anhängen.");
        emit statusChanged();
        return false;
    }
    m_attachedImageBase64.clear();
    m_attachedImageMime.clear();
    m_attachedFileLabel = QStringLiteral("📄 ") + fi.fileName()
        + QStringLiteral(" (") + QString::number(raw.size() / 1024.0, 'f', 1) + QStringLiteral(" KB)");
    m_attachedFileContent = QStringLiteral("\n\n[Lokale Datei im KI-Rucksack: ") + filePath + QStringLiteral("]\n```\n")
        + QString::fromUtf8(raw) + QStringLiteral("\n```");
    m_statusText = QStringLiteral("📎 Im KI-Rucksack bereit: ") + fi.fileName();
    emit attachmentChanged();
    emit statusChanged();
    return true;
}

bool MxNativeAiEngine::captureAndAttachScreenshot() {
    QScreen* scr = QGuiApplication::primaryScreen();
    if (!scr) return false;
    const QPixmap shot = scr->grabWindow(0);
    if (shot.isNull()) return false;

    const QString shotDir = QDir::homePath() + QStringLiteral("/Matrixel-Heimat/users/walter/Screenshots");
    QDir().mkpath(shotDir);
    const QString path = shotDir + QStringLiteral("/screenshot-")
        + QDateTime::currentDateTime().toString(QStringLiteral("yyyyMMdd-HHmmss")) + QStringLiteral(".webp");
    if (!shot.save(path, "WEBP", 85)) {
        const QString pngPath = path.left(path.size() - 5) + QStringLiteral(".png");
        if (!shot.save(pngPath, "PNG")) return false;
        return attachFileForContext(pngPath, false);
    }
    return attachFileForContext(path, false);
}

void MxNativeAiEngine::attachWindowContext(const QString& label, const QString& markdownContext) {
    m_attachedImageMime.clear();
    m_attachedImageBase64.clear();
    m_attachedFileLabel = label.trimmed().isEmpty() ? QStringLiteral("🪟 Fenster-Kontext") : label.trimmed();
    m_attachedFileContent = QStringLiteral("\n\n--- ANGEHÄNGTES MATRIXEL-OS FENSTER ---\n") + markdownContext + QStringLiteral("\n--- ENDE FENSTER-KONTEXT ---\n");
    m_statusText = QStringLiteral("🪟 Fenster im KI-Rucksack bereit: ") + m_attachedFileLabel;
    emit attachmentChanged();
    emit statusChanged();
}

void MxNativeAiEngine::clearAttachment() {
    m_attachedFileLabel.clear();
    m_attachedFileContent.clear();
    m_attachedImageMime.clear();
    m_attachedImageBase64.clear();
    emit attachmentChanged();
}

QVariantList MxNativeAiEngine::pickerQuickPlaces() const {
    const QString h = QDir::homePath();
    auto mk = [](const QString& lbl, const QString& p) {
        QDir().mkpath(p);
        QVariantMap m;
        m.insert(QStringLiteral("label"), lbl);
        m.insert(QStringLiteral("path"), p);
        return m;
    };
    return {
        mk(QStringLiteral("👤 Heimat"), h + QStringLiteral("/Matrixel-Heimat/users/walter")),
        mk(QStringLiteral("🏠 Gemeinsam"), h + QStringLiteral("/Matrixel-Heimat/Gemeinsam")),
        mk(QStringLiteral("🎨 Skizzen"), h + QStringLiteral("/Matrixel-Heimat/users/walter/Skizzen")),
        mk(QStringLiteral("📸 Screenshots"), h + QStringLiteral("/Matrixel-Heimat/users/walter/Screenshots")),
        mk(QStringLiteral("📥 Downloads"), h + QStringLiteral("/Downloads")),
        mk(QStringLiteral("⚙️ Matrixel-Repo"), h + QStringLiteral("/Matrixel"))
    };
}

QVariantList MxNativeAiEngine::browsePickerEntries(const QString& dirPath, const QString& filterMode) const {
    QVariantList out;
    QDir dir(dirPath.isEmpty() ? (QDir::homePath() + QStringLiteral("/Matrixel-Heimat/users/walter")) : dirPath);
    if (!dir.exists()) dir.setPath(QDir::homePath());

    const QFileInfoList list = dir.entryInfoList(
        QDir::AllEntries | QDir::NoDotAndDotDot,
        QDir::DirsFirst | QDir::IgnoreCase | QDir::Name);

    const QStringList imgExts = {QStringLiteral("png"), QStringLiteral("jpg"), QStringLiteral("jpeg"), QStringLiteral("webp"), QStringLiteral("bmp")};
    for (const QFileInfo& fi : list) {
        if (fi.fileName().startsWith(QLatin1Char('.'))) continue;
        const bool isDir = fi.isDir();
        const QString ext = fi.suffix().toLower();
        const bool isImg = imgExts.contains(ext);
        if (!isDir && filterMode == QStringLiteral("images") && !isImg) continue;
        if (!isDir && filterMode == QStringLiteral("docs") && isImg) continue;

        const bool locked = !isDir && isFileKiLockedOnDisk(fi.absoluteFilePath());
        QVariantMap m;
        m.insert(QStringLiteral("name"), fi.fileName());
        m.insert(QStringLiteral("path"), fi.absoluteFilePath());
        m.insert(QStringLiteral("isDir"), isDir);
        m.insert(QStringLiteral("isImage"), isImg);
        m.insert(QStringLiteral("kiLocked"), locked);
        m.insert(QStringLiteral("sizeLabel"), isDir ? QStringLiteral("Ordner") : QString::number(fi.size() / 1024.0, 'f', 1) + QStringLiteral(" KB"));
        m.insert(QStringLiteral("icon"), isDir ? QStringLiteral("📁") : (locked ? QStringLiteral("🔒") : (isImg ? QStringLiteral("🖼️") : QStringLiteral("📄"))));
        out.append(m);
        if (out.size() >= 250) break;
    }
    return out;
}

void MxNativeAiEngine::copyToClipboard(const QString& text) const {
    if (QClipboard* cb = QGuiApplication::clipboard()) cb->setText(text);
}

bool MxNativeAiEngine::executeSnippetInPty(const QString& bashCode, bool terminalUnlocked) {
    if (!terminalUnlocked) {
        m_statusText = QStringLiteral("🔒 PTY-Schloss ist verriegelt! Bitte oben rechts auf 🔓 klicken.");
        emit statusChanged();
        return false;
    }
    static const QRegularExpression dangerRe(
        QStringLiteral("(\\brm\\s+-rf\\s+/|\\bmkfs|\\bdd\\s+if=|\\bpkill\\s+-f\\b|\\bshutdown\\b|\\breboot\\b)"),
        QRegularExpression::CaseInsensitiveOption);
    if (dangerRe.match(bashCode).hasMatch()) {
        m_statusText = QStringLiteral("⛔ Sicherheits-Airbag: Kritischer Befehl wird nicht automatisch ans PTY übergeben!");
        emit statusChanged();
        return false;
    }
    if (!m_pty) return false;
    m_pty->sendCommand(bashCode.trimmed());
    m_statusText = QStringLiteral("💻 Befehl direkt an Kernel-PTY übergeben!");
    emit statusChanged();
    emit ptySwitchedRequested();
    return true;
}

void MxNativeAiEngine::sendPrompt(const QString& userText) {
    QString trimmed = userText.trimmed();
    if (trimmed.isEmpty() && !m_attachedImageBase64.isEmpty()) {
        trimmed = QStringLiteral("Bitte analysiere dieses angehängte Bild.");
    }
    if (trimmed.isEmpty() || generating()) return;
    if (m_welcomeDraftActive || m_activeConvId.isEmpty()) {
        QString firstTitle = trimmed.left(48);
        firstTitle.replace(QLatin1Char('\n'), QLatin1Char(' '));
        const QString cid = m_vault->createConversation(firstTitle, m_activeModelId, m_draftFolderName);
        m_welcomeDraftActive = false;
        m_draftFolderName.clear();
        m_activeConvId = cid;
        m_activeConvTitle = firstTitle;
        m_vault->setSetting(QStringLiteral("ai.lastConvId"), cid);
        m_msgModel.setMessages({});
    }

    QString payloadText = trimmed;
    const QString visMime = m_attachedImageMime;
    const QByteArray visB64 = m_attachedImageBase64;
    if (!m_attachedFileLabel.isEmpty() && !visB64.isEmpty()) {
        payloadText = QStringLiteral("[Angehängt: ") + m_attachedFileLabel + QStringLiteral("]\n") + payloadText;
    } else if (!m_attachedFileContent.isEmpty()) {
        payloadText += m_attachedFileContent;
    }
    clearAttachment();

    if (m_msgModel.rowCount() <= 1
        && (m_activeConvTitle.startsWith(QStringLiteral("Neues")) || m_activeConvTitle.startsWith(QStringLiteral("🏔️")))) {
        QString autoTitle = trimmed.left(46);
        autoTitle.replace(QLatin1Char('\n'), QLatin1Char(' '));
        m_vault->renameConversation(m_activeConvId, autoTitle);
    }

    VaultMessageRow userRow;
    userRow.id = QUuid::createUuid().toString(QUuid::WithoutBraces);
    userRow.convId = m_activeConvId;
    userRow.role = QStringLiteral("user");
    userRow.content = payloadText;
    userRow.createdAt = QDateTime::currentMSecsSinceEpoch();
    m_vault->insertOrUpdateMessage(userRow);
    m_msgModel.appendMessage(userRow);

    if (m_catalog.isSlotNoAi(QStringLiteral("chat.haupt"))) {
        m_statusText = QStringLiteral("0 Tokens · Lokal notiert");
        emit statusChanged();
        return;
    }

    const NativeModelDescriptor desc = m_catalog.findModel(m_activeModelId);
    if (m_orchester && desc.provider != QStringLiteral("ollama")) {
        payloadText = m_orchester->scrubPromptForCloud(payloadText);
        userRow.content = payloadText;
        m_vault->insertOrUpdateMessage(userRow);
    }
    m_liveAssistantRow = VaultMessageRow{};
    m_liveAssistantRow.id = QUuid::createUuid().toString(QUuid::WithoutBraces);
    m_liveAssistantRow.convId = m_activeConvId;
    m_liveAssistantRow.role = QStringLiteral("assistant");
    m_liveAssistantRow.modelLabel = desc.displayName;
    m_liveAssistantRow.createdAt = QDateTime::currentMSecsSinceEpoch() + 1;
    m_msgModel.appendMessage(m_liveAssistantRow);

    m_streamingConvId = m_activeConvId;
    m_readyFinishedConvId.clear();
    m_turnTimer.start();
    reloadConversationList();
    emit activeConversationChanged();
    startProviderForTurn(desc, visMime, visB64);
}

void MxNativeAiEngine::startProviderForTurn(const NativeModelDescriptor& desc, const QString& visMime, const QByteArray& visB64) {
    if (desc.provider == QStringLiteral("openrouter")) {
        m_activeProvider = std::make_unique<MxOpenRouterStreamProvider>(&m_net, this);
    } else if (desc.provider == QStringLiteral("gemini")) {
        m_activeProvider = std::make_unique<MxGeminiStreamProvider>(&m_net, this);
    } else {
        m_activeProvider = std::make_unique<MxOllamaStreamProvider>(&m_net, this);
    }

    connect(m_activeProvider.get(), &IMxStreamProvider::deltaReceived, this,
            [this](const QString& cDelta, const QString& rDelta) {
                m_liveAssistantRow.content += cDelta;
                m_liveAssistantRow.reasoning += rDelta;
                if (m_activeConvId == m_liveAssistantRow.convId) {
                    m_msgModel.updateLastAssistant(m_liveAssistantRow.content, m_liveAssistantRow.reasoning, m_turnTimer.elapsed());
                    emit streamChunkArrived();
                }
            });

    connect(m_activeProvider.get(), &IMxStreamProvider::streamFinished, this, [this](const QString& err) {
        m_liveAssistantRow.durationMs = m_turnTimer.isValid() ? m_turnTimer.elapsed() : 0;
        if (!err.isEmpty() && m_liveAssistantRow.content.isEmpty()) {
            m_liveAssistantRow.content = QStringLiteral("⚠️ Engine-Hinweis: ") + err;
        } else if (m_liveAssistantRow.content.isEmpty()) {
            m_liveAssistantRow.content = QStringLiteral("_(Abgebrochen oder leere Antwort)_");
        }
        if (m_activeConvId == m_liveAssistantRow.convId) {
            m_msgModel.updateLastAssistant(m_liveAssistantRow.content, m_liveAssistantRow.reasoning, m_liveAssistantRow.durationMs);
        } else {
            m_readyFinishedConvId = m_liveAssistantRow.convId;
        }
        m_vault->insertOrUpdateMessage(m_liveAssistantRow);
        m_streamingConvId.clear();
        emit generatingChanged();
        m_statusText = QStringLiteral("✅ Gesichert in SQLite3 WAL (")
            + QString::number(static_cast<double>(m_liveAssistantRow.durationMs) / 1000.0, 'f', 1) + QStringLiteral(" s)");
        if (m_personalOs && m_liveAssistantRow.content.contains(QLatin1String("<personal_os_action>"))) {
            static const QRegularExpression reAct(QStringLiteral("<personal_os_action>\\s*(\\{.*?\\})\\s*</personal_os_action>"),
                                                  QRegularExpression::DotMatchesEverythingOption);
            const QRegularExpressionMatch mAct = reAct.match(m_liveAssistantRow.content);
            if (mAct.hasMatch()) {
                m_personalOs->applyAiJsonAction(mAct.captured(1));
            }
        }
        emit statusChanged();
        reloadConversationList();
    });

    StreamTurnRequest turnReq;
    turnReq.model = desc;
    turnReq.systemPrompt = (m_memory ? m_memory->assembleLayeredSystemPrompt() : m_vault->buildCompactSystemPromptIndex(35))
        + (m_personalOs ? m_personalOs->buildSystemPromptDirective() : QString());
    turnReq.thinkingDepth = m_thinkingDepth;
    turnReq.apiKey = desc.provider == QStringLiteral("openrouter") ? m_catalog.openRouterKey() : m_catalog.geminiKey();
    turnReq.visionMimeType = visMime;
    turnReq.visionBase64 = visB64;

    const auto& all = m_msgModel.messages();
    if (!all.empty()) {
        std::vector<VaultMessageRow> rawHist(all.begin(), all.end() - 1);
        turnReq.history = m_memory ? m_memory->sliceShortTermHistory(rawHist) : std::move(rawHist);
    }
    if (m_memory) m_memory->markPromptCacheWarm();

    m_statusText = QStringLiteral("⚡ Streame live: ") + desc.displayName;
    emit statusChanged();
    m_activeProvider->startStream(turnReq);
    emit generatingChanged();
}

void MxNativeAiEngine::abortGeneration() {
    if (m_activeProvider) m_activeProvider->abort();
}

} // namespace mx

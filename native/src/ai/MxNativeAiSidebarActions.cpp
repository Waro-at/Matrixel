#include "vault/MxUnifiedSqliteDriver.hpp"
#include <QRegularExpression>
#include "os/MxLinuxUserContext.hpp"
#include <QSqlDatabase>
#include <QSqlQuery>
#include <QStandardPaths>
#include <QUrl>
#include <QDateTime>
#include "ai/MxNativeAiEngine.hpp"

#include <QCoreApplication>
#include <QDir>
#include <QDir>
#include <QFile>
#include <QPageSize>
#include <QPdfWriter>
#include <QStandardPaths>
#include <QTextDocument>
#include <QFileInfo>
#include <QJsonDocument>
#include <QJsonObject>
#include <QTimer>

namespace mx {


void MxNativeAiEngine::setSidebarViewMode(const QString& mode) {
    const QString norm = (mode == QStringLiteral("folders") || mode == QStringLiteral("archive"))
        ? mode : QStringLiteral("history");
    if (m_sidebarViewMode == norm) return;
    m_sidebarViewMode = norm;
    if (m_vault) m_vault->setSetting(QStringLiteral("ui.sidebarViewMode"), norm);
    emit sidebarDockChanged();
}

void MxNativeAiEngine::setSidebarSearchQuery(const QString& q) {
    if (m_sidebarSearchQuery == q) return;
    m_sidebarSearchQuery = q;
    filterConversations(q);
    emit sidebarDockChanged();
}

void MxNativeAiEngine::setSidebarDockSide(const QString& side) {
    const QString norm = (side == QStringLiteral("right")) ? QStringLiteral("right") : QStringLiteral("left");
    if (m_sidebarDockSide == norm) return;
    m_sidebarDockSide = norm;
    m_vault->setSetting(QStringLiteral("ui.sidebarDockSide"), norm);
    emit sidebarDockChanged();
}

void MxNativeAiEngine::startWelcomeDraft(const QString& folderName) {
    if (!m_vault) return;
    if (!m_activeConvId.isEmpty()) {
        m_prevConvId = m_activeConvId;
        m_prevConvTitle = m_activeConvTitle;
    }
    const QString cleanFolder = folderName.trimmed();
    m_welcomeDraftActive = false;
    m_draftFolderName = cleanFolder;
    if (!cleanFolder.isEmpty()) {
        const QString prefModel = m_vault->folderDefaultModel(cleanFolder);
        if (!prefModel.isEmpty()) setActiveModelId(prefModel);
    }
    const QString newId = m_vault->createConversation(
        QStringLiteral("Neuer Chat"), m_activeModelId, cleanFolder, QString());
    reloadConversationList();
    selectConversation(newId);
}

void MxNativeAiEngine::selectConversationAndJump(const QString& convId, int messageIndex) {
    selectConversation(convId);
    if (messageIndex >= 0) {
        QTimer::singleShot(35, this, [this, messageIndex]() {
            emit jumpToMessageRequested(messageIndex);
        });
    }
}

void MxNativeAiEngine::swapWithPreviousConversation() {
    if (m_prevConvId.isEmpty()) return;
    selectConversation(m_prevConvId);
}

void MxNativeAiEngine::renameConversation(const QString& convId, const QString& newTitle) {
    const QString clean = newTitle.trimmed();
    if (convId.isEmpty() || clean.isEmpty()) return;
    m_vault->renameConversation(convId, clean);
    if (m_activeConvId == convId) m_activeConvTitle = clean;
    reloadConversationList();
    emit activeConversationChanged();
}

void MxNativeAiEngine::duplicateConversation(const QString& convId) {
    if (convId.isEmpty()) return;
    const QString copyId = m_vault->duplicateConversation(convId);
    if (!copyId.isEmpty()) {
        reloadConversationList();
        selectConversation(copyId);
    }
}

void MxNativeAiEngine::toggleArchiveConversation(const QString& convId) {
    if (convId.isEmpty()) return;
    m_vault->toggleArchiveConversation(convId);
    reloadConversationList();
    if (m_activeConvId == convId) {
        if (!m_convModel.firstConversationId().isEmpty()) {
            selectConversation(m_convModel.firstConversationId());
        } else {
            startWelcomeDraft();
        }
    }
}

void MxNativeAiEngine::assignConversationFolder(const QString& convId, const QString& folderName) {
    if (convId.isEmpty()) return;
    m_vault->setConversationFolder(convId, folderName.trimmed());
    reloadConversationList();
}

void MxNativeAiEngine::splitConversationTail(const QString& convId) {
    if (convId.isEmpty()) return;
    const auto msgs = m_vault->loadMessages(convId);
    if (msgs.empty()) return;
    const QString newId = m_vault->splitConversationUpTo(convId, msgs.back().id);
    if (!newId.isEmpty()) {
        reloadConversationList();
        selectConversation(newId);
    }
}

bool MxNativeAiEngine::createChatFolder(const QString& folderName) {
    const bool ok = m_vault->createFolder(folderName);
    reloadConversationList();
    return ok;
}

bool MxNativeAiEngine::renameChatFolder(const QString& oldName, const QString& newName) {
    const bool ok = m_vault->renameFolder(oldName, newName);
    if (m_draftFolderName == oldName.trimmed()) m_draftFolderName = newName.trimmed();
    reloadConversationList();
    return ok;
}

bool MxNativeAiEngine::dissolveChatFolder(const QString& folderName) {
    const bool ok = m_vault->dissolveFolder(folderName);
    if (m_draftFolderName == folderName.trimmed()) m_draftFolderName.clear();
    reloadConversationList();
    return ok;
}

void MxNativeAiEngine::toggleChatFolderExpanded(const QString& folderName) {
    m_vault->toggleFolderExpanded(folderName);
    reloadConversationList();
}

void MxNativeAiEngine::setFolderPreferredModel(const QString& folderName, const QString& modelId) {
    m_vault->setFolderDefaultModel(folderName, modelId);
    reloadConversationList();
}

QString MxNativeAiEngine::exportConversation(const QString& convId, const QString& format) {
    if (convId.isEmpty()) return QString();
    if (format == QStringLiteral("json")) {
        const QString p = m_vault->exportConversationJson(convId);
        if (!p.isEmpty()) { m_statusText = QStringLiteral("💾 Chat als .json gesichert: ") + p; emit statusChanged(); }
        return p;
    }
    if (format == QStringLiteral("pdf")) {
        const QString md = m_vault->buildConversationMarkdown(convId);
        if (md.isEmpty()) return QString();
        QString dlDir = QStandardPaths::writableLocation(QStandardPaths::DownloadLocation);
        if (dlDir.isEmpty()) dlDir = QDir::homePath() + QStringLiteral("/Downloads");
        QDir().mkpath(dlDir);
        const QString outPath = dlDir + QStringLiteral("/matrixel-chat-") + convId.left(12) + QStringLiteral(".pdf");
        QPdfWriter writer(outPath);
        writer.setPageSize(QPageSize(QPageSize::A4));
        writer.setResolution(150);
        QTextDocument doc;
        doc.setMarkdown(md);
        doc.print(&writer);
        m_statusText = QStringLiteral("📄 Chat als PDF exportiert: ") + outPath;
        emit statusChanged();
        return outPath;
    }
    const QString p = m_vault->exportConversationMarkdown(convId);
    if (!p.isEmpty()) { m_statusText = QStringLiteral("📄 Chat als .md exportiert: ") + p; emit statusChanged(); }
    return p;
}

QString MxNativeAiEngine::importConversationJson(const QString& filePath) {
    if (!m_vault || filePath.trimmed().isEmpty()) return QString();
    const QString newId = m_vault->importConversationJsonFile(filePath.trimmed());
    if (!newId.isEmpty()) {
        reloadConversationList();
        selectConversation(newId);
        m_statusText = QStringLiteral("📥 Chat erfolgreich aus .json importiert!");
        emit statusChanged();
    } else {
        m_statusText = QStringLiteral("⚠️ Chat-Datei (.json) konnte nicht importiert werden.");
        emit statusChanged();
    }
    return newId;
}

QString MxNativeAiEngine::conversationMarkdown(const QString& convId) const {
    return m_vault->buildConversationMarkdown(convId);
}

void MxNativeAiEngine::triggerStarterPrompt(const QString& promptText) {
    emit insertStarterPromptRequested(promptText);
}

void MxNativeAiEngine::reloadWelcomeConfig() {
    const QStringList paths = {
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/welcome-screen.json"),
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/welcome-screen.default.json"),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/system/welcome-screen.default.json"),
        QCoreApplication::applicationDirPath() + QStringLiteral("/../share/system/welcome-screen.default.json"),
        QStringLiteral("/usr/share/matrixel/system/welcome-screen.default.json")
    };
    for (const QString& p : paths) {
        QFile f(p);
        if (f.exists() && f.open(QIODevice::ReadOnly)) {
            const QJsonObject obj = QJsonDocument::fromJson(f.readAll()).object();
            if (!obj.isEmpty()) {
                m_welcomeConfig = obj.toVariantMap();
                emit welcomeConfigChanged();
                return;
            }
        }
    }
}


void MxNativeAiEngine::splitChatFrom(const QString& msgId) {
    if (m_activeConvId.isEmpty() || msgId.isEmpty() || !m_vault) return;
    const QString newId = m_vault->splitConversationFrom(m_activeConvId, msgId);
    if (!newId.isEmpty()) {
        reloadConversationList();
        selectConversation(newId);
        m_statusText = QStringLiteral("✂️ Ab dieser Stelle in neuen Chat abgespalten!");
        emit statusChanged();
    }
}

void MxNativeAiEngine::deleteChatMessage(const QString& msgId) {
    if (m_activeConvId.isEmpty() || msgId.isEmpty() || !m_vault) return;
    if (m_vault->deleteSingleMessage(m_activeConvId, msgId)) {
        m_msgModel.setMessages(m_vault->loadMessages(m_activeConvId));
        reloadConversationList();
        m_statusText = QStringLiteral("🗑️ Nachricht aus Verlauf entfernt");
        emit statusChanged();
    }
}

void MxNativeAiEngine::regenerateFromMessage(const QString& msgId) {
    if (m_activeConvId.isEmpty() || msgId.isEmpty() || !m_vault || generating()) return;
    const auto msgs = m_vault->loadMessages(m_activeConvId);
    QString prevUserPrompt;
    QString prevUserMsgId;
    for (size_t i = 0; i < msgs.size(); ++i) {
        if (msgs[i].id == msgId) {
            for (int j = static_cast<int>(i) - 1; j >= 0; --j) {
                if (msgs[static_cast<size_t>(j)].role == QStringLiteral("user")) {
                    prevUserPrompt = msgs[static_cast<size_t>(j)].content;
                    prevUserMsgId = msgs[static_cast<size_t>(j)].id;
                    break;
                }
            }
            break;
        }
    }
    if (prevUserPrompt.trimmed().isEmpty()) return;
    m_vault->deleteSingleMessage(m_activeConvId, msgId);
    if (!prevUserMsgId.isEmpty()) m_vault->deleteSingleMessage(m_activeConvId, prevUserMsgId);
    m_msgModel.setMessages(m_vault->loadMessages(m_activeConvId));
    sendPrompt(prevUserPrompt);
}

void MxNativeAiEngine::quoteMessageIntoComposer(const QString& rawText) {
    QString clean = rawText.trimmed();
    if (clean.isEmpty()) return;
    if (clean.size() > 600) clean = clean.left(600).trimmed() + QStringLiteral(" …");
    clean.replace(QLatin1Char('\n'), QStringLiteral("\n> "));
    emit insertStarterPromptRequested(QStringLiteral("> ") + clean + QStringLiteral("\n\n"));
}


QVariantList MxNativeAiEngine::listImportableChatJsonFiles() const {
    QVariantList out;
    const QStringList dirs = {
        QDir::homePath() + QStringLiteral("/Downloads"),
        QDir::homePath() + QStringLiteral("/Matrixel-Tresor/Sicherheitskopien"),
        QDir::homePath() + QStringLiteral("/Matrixel-Tresor"),
        QDir::homePath() + QStringLiteral("/Dokumente")
    };
    QStringList seen;
    for (const QString& dPath : dirs) {
        QDir d(dPath);
        if (!d.exists()) continue;
        const QFileInfoList files = d.entryInfoList({QStringLiteral("*.json")}, QDir::Files, QDir::Time);
        for (const QFileInfo& fi : files) {
            const QString abs = fi.absoluteFilePath();
            if (seen.contains(abs)) continue;
            seen.push_back(abs);
            QVariantMap m;
            m.insert(QStringLiteral("fileName"), fi.fileName());
            m.insert(QStringLiteral("filePath"), abs);
            m.insert(QStringLiteral("sizeKb"), qMax(1, static_cast<int>(fi.size() / 1024)));
            out.push_back(m);
            if (out.size() >= 12) return out;
        }
    }
    return out;
}

QString MxNativeAiEngine::materializeChatImageRef(const QString& imgRef) const {
    QString clean = QUrl::fromPercentEncoding(imgRef.trimmed().toUtf8());
    if (clean.startsWith(QLatin1String("image://mxmedia/"))) {
        clean = QUrl::fromPercentEncoding(clean.mid(16).toUtf8());
    }
    const int qIdx = clean.indexOf(QLatin1Char('?'));
    if (qIdx >= 0) clean = clean.left(qIdx);
    if (clean.startsWith(QLatin1String("file://"))) clean = QUrl(clean).toLocalFile();
    if (!clean.startsWith(QLatin1Char('/')) && QFile::exists(QLatin1Char('/') + clean)) {
        clean = QLatin1Char('/') + clean;
    }
    if (QFile::exists(clean) && QFileInfo(clean).suffix().toLower() != QLatin1String("bin")) {
        return clean;
    }

    QByteArray raw;
    if (imgRef.trimmed().startsWith(QLatin1String("data:image/"), Qt::CaseInsensitive)) {
        const int comma = imgRef.indexOf(QLatin1Char(','));
        if (comma >= 0) raw = QByteArray::fromBase64(imgRef.mid(comma + 1).trimmed().toUtf8());
    } else if (QFile::exists(clean)) {
        QFile f(clean);
        if (f.open(QIODevice::ReadOnly)) raw = f.readAll();
    }
    QString lookupId = QFileInfo(clean).fileName().isEmpty() ? clean : QFileInfo(clean).fileName();
    if (lookupId.endsWith(QLatin1String(".bin"), Qt::CaseInsensitive)) lookupId.chop(4);

    if (raw.isEmpty()) {
        const QStringList vaultCandidates = {
            QDir::homePath() + QStringLiteral("/Matrixel-Tresor/local-vault/v2/media/") + lookupId + QStringLiteral(".bin"),
            QDir::homePath() + QStringLiteral("/Matrixel-Tresor/local-vault/v2/media/") + lookupId,
            QDir::homePath() + QStringLiteral("/Matrixel-Tresor/local-vault/v2/media/") + clean
        };
        for (const QString& vc : vaultCandidates) {
            if (QFile::exists(vc)) {
                QFile f(vc);
                if (f.open(QIODevice::ReadOnly)) { raw = f.readAll(); break; }
            }
        }
    }
    if (raw.isEmpty()) {
        const QString dbPath = QStandardPaths::writableLocation(QStandardPaths::GenericDataLocation)
                             + QStringLiteral("/matrixel/matrixel-chats.sqlite");
        if (QFile::exists(dbPath)) {
            const QString connName = QStringLiteral("mx_mat_img_conn");
            QSqlDatabase db = QSqlDatabase::contains(connName)
                ? QSqlDatabase::database(connName)
                : MxUnifiedSqliteDriver::addDatabase(connName);
            if (!db.isOpen()) { db.setDatabaseName(dbPath); db.open(); }
            if (db.isOpen()) {
                QSqlQuery q(db);
                q.prepare(QStringLiteral("SELECT data_b64, rel_path FROM media_attachments WHERE attachment_id = ? LIMIT 1"));
                q.addBindValue(lookupId);
                if (q.exec() && q.next()) {
                    const QString relP = q.value(1).toString().trimmed();
                    if (!relP.isEmpty() && QFile::exists(relP)) {
                        QFile rf(relP);
                        if (rf.open(QIODevice::ReadOnly)) raw = rf.readAll();
                    }
                    if (raw.isEmpty()) {
                        QString b64 = q.value(0).toString().trimmed();
                        const int comma = b64.indexOf(QLatin1Char(','));
                        if (comma >= 0) b64 = b64.mid(comma + 1);
                        raw = QByteArray::fromBase64(b64.toUtf8());
                    }
                }
            }
        }
    }
    if (raw.isEmpty()) return {};
    QString ext = QStringLiteral("png");
    if (raw.startsWith("\xFF\xD8\xFF")) ext = QStringLiteral("jpg");
    else if (raw.startsWith("RIFF") && raw.mid(8, 4) == "WEBP") ext = QStringLiteral("webp");
    else if (raw.startsWith("GIF8")) ext = QStringLiteral("gif");
    QString safeBase = lookupId;
    safeBase.replace(QRegularExpression(QStringLiteral("[^A-Za-z0-9._-]")), QStringLiteral("_"));
    const QString cacheDir = QStandardPaths::writableLocation(QStandardPaths::TempLocation) + QStringLiteral("/mx-chat-media");
    QDir().mkpath(cacheDir);
    const QString outPath = cacheDir + QStringLiteral("/%1.%2").arg(safeBase, ext);
    QFile outF(outPath);
    if (!outF.open(QIODevice::WriteOnly)) return {};
    outF.write(raw);
    outF.close();
    return outPath;
}

bool MxNativeAiEngine::isAnimatedMediaRef(const QString& imgRef) const {
    const QString trimmed = imgRef.trimmed();
    if (trimmed.isEmpty()) return false;
    if (trimmed.endsWith(QLatin1String(".gif"), Qt::CaseInsensitive)) return true;
    if (trimmed.startsWith(QLatin1String("data:image/gif"), Qt::CaseInsensitive)) return true;
    QString clean = QUrl::fromPercentEncoding(trimmed.toUtf8());
    if (clean.startsWith(QLatin1String("image://mxmedia/"))) clean = QUrl::fromPercentEncoding(clean.mid(16).toUtf8());
    if (clean.startsWith(QLatin1String("file://"))) clean = QUrl(clean).toLocalFile();
    if (clean.endsWith(QLatin1String(".gif"), Qt::CaseInsensitive)) return true;
    QString lookupId = QFileInfo(clean).fileName().isEmpty() ? clean : QFileInfo(clean).fileName();
    if (lookupId.endsWith(QLatin1String(".bin"), Qt::CaseInsensitive)) lookupId.chop(4);
    const QString binCandidate = QDir::homePath() + QStringLiteral("/Matrixel-Tresor/local-vault/v2/media/") + lookupId + QStringLiteral(".bin");
    const QString filePath = QFile::exists(clean) ? clean : binCandidate;
    if (QFile::exists(filePath)) {
        QFile f(filePath);
        if (f.open(QIODevice::ReadOnly)) return f.read(6).startsWith("GIF8");
    }
    const QString dbPath = QStandardPaths::writableLocation(QStandardPaths::GenericDataLocation)
                         + QStringLiteral("/matrixel/matrixel-chats.sqlite");
    if (!lookupId.isEmpty() && QFile::exists(dbPath)) {
        const QString connName = QStringLiteral("mx_mat_img_conn");
        QSqlDatabase db = QSqlDatabase::contains(connName)
            ? QSqlDatabase::database(connName)
            : MxUnifiedSqliteDriver::addDatabase(connName);
        if (!db.isOpen()) { db.setDatabaseName(dbPath); db.open(); }
        if (db.isOpen()) {
            QSqlQuery q(db);
            q.prepare(QStringLiteral("SELECT mime_type, substr(data_b64, 1, 24), rel_path FROM media_attachments WHERE attachment_id = ? LIMIT 1"));
            q.addBindValue(lookupId);
            if (q.exec() && q.next()) {
                const QString mime = q.value(0).toString().toLower();
                const QString b64Head = q.value(1).toString();
                const QString relP = q.value(2).toString();
                if (mime.contains(QLatin1String("gif")) || relP.endsWith(QLatin1String(".gif"), Qt::CaseInsensitive)
                    || b64Head.startsWith(QLatin1String("R0lGOD")) || b64Head.contains(QLatin1String("image/gif"))) {
                    return true;
                }
            }
        }
    }
    return false;
}

QString MxNativeAiEngine::resolveChatMediaUrl(const QString& imgRef) const {
    if (imgRef.trimmed().isEmpty()) return {};
    if (isAnimatedMediaRef(imgRef)) {
        const QString mat = materializeChatImageRef(imgRef);
        if (!mat.isEmpty() && QFile::exists(mat)) return QUrl::fromLocalFile(mat).toString();
    }
    return QStringLiteral("image://mxmedia/") + QString::fromUtf8(QUrl::toPercentEncoding(imgRef));
}

bool MxNativeAiEngine::saveChatImageToPath(const QString& imgRef, const QString& destFilePath) {
    const QString src = materializeChatImageRef(imgRef);
    if (src.isEmpty() || destFilePath.trimmed().isEmpty()) return false;
    QString dst = destFilePath.trimmed();
    const QString srcExt = QFileInfo(src).suffix().isEmpty() ? QStringLiteral("png") : QFileInfo(src).suffix();
    if (QFileInfo(dst).suffix().isEmpty()) dst += QLatin1Char('.') + srcExt;
    QDir().mkpath(QFileInfo(dst).absolutePath());
    if (QFile::exists(dst)) QFile::remove(dst);
    if (!QFile::copy(src, dst)) return false;
    m_statusText = QStringLiteral("💾 Bild gespeichert: ") + dst;
    emit statusChanged();
    return true;
}

QString MxNativeAiEngine::saveChatImageToDownloads(const QString& imgRef) {
    const QString src = materializeChatImageRef(imgRef);
    if (src.isEmpty()) {
        m_statusText = QStringLiteral("⚠️ Bildquelle konnte nicht aufgelöst werden.");
        emit statusChanged();
        return {};
    }
    QString dlDir = QStandardPaths::writableLocation(QStandardPaths::DownloadLocation);
    if (dlDir.trimmed().isEmpty()) dlDir = QDir::homePath() + QStringLiteral("/Downloads");
    QDir().mkpath(dlDir);
    const QString ext = QFileInfo(src).suffix().isEmpty() ? QStringLiteral("png") : QFileInfo(src).suffix();
    const QString base = QStringLiteral("matrixel-bild-%1").arg(
        QDateTime::currentDateTime().toString(QStringLiteral("yyyyMMdd-HHmmss")));
    QString dst = dlDir + QLatin1Char('/') + base + QLatin1Char('.') + ext;
    int n = 2;
    while (QFile::exists(dst)) {
        dst = dlDir + QStringLiteral("/%1-%2.%3").arg(base).arg(n++).arg(ext);
    }
    if (!QFile::copy(src, dst)) return {};
    m_statusText = QStringLiteral("💾 In ~/Downloads gespeichert: ") + QFileInfo(dst).fileName();
    emit statusChanged();
    return dst;
}

void MxNativeAiEngine::requestSaveChatImageDialog(const QString& imgRef) {
    saveChatImageToDownloads(imgRef);
}

QString MxNativeAiEngine::prepareChatImageForSketch(const QString& imgRef) {
    const QString src = materializeChatImageRef(imgRef);
    if (src.isEmpty()) return {};
    m_pendingSketchImagePath = src;
    emit sketchExternalImageRequested(src);
    return src;
}


QString MxNativeAiEngine::takePendingSketchImagePath() {
    const QString out = m_pendingSketchImagePath;
    m_pendingSketchImagePath.clear();
    return out;
}

QString MxNativeAiEngine::saveChatImageToPictures(const QString& imgRef) {
    return saveChatImageToDownloads(imgRef);
}

bool MxNativeAiEngine::hasSecretInText(const QString& text) const {
    if (text.size() < 14) return false;
    static const QRegularExpression reSecret(
        QStringLiteral("(sk-[A-Za-z0-9_-]{18,}|sk-or-v1-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{28,}|\\b[A-Z]{2}\\d{2}[A-Z0-9]{12,30}\\b)"));
    return reSecret.match(text).hasMatch();
}

QString MxNativeAiEngine::scrubSecretsInText(const QString& text) const {
    QString out = text;
    static const QRegularExpression reKey(
        QStringLiteral("(sk-[A-Za-z0-9_-]{18,}|sk-or-v1-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{28,})"));
    static const QRegularExpression reIban(QStringLiteral("\\b[A-Z]{2}\\d{2}[A-Z0-9]{12,30}\\b"));
    out.replace(reKey, QStringLiteral("[🛡️ API-SCHLÜSSEL GESCHÜTZT]"));
    out.replace(reIban, QStringLiteral("[🛡️ IBAN GESCHÜTZT]"));
    return out;
}

QString MxNativeAiEngine::computeSmartThinkingDepth(const QString& prompt) const {
    const QString low = prompt.trimmed().toLower();
    if (low.size() < 36 && !attachedIsImage() && m_pinnedFiles.isEmpty()) {
        static const QRegularExpression reQuick(QStringLiteral("^(ja|ok|okay|danke|passt|weiter|super|perfekt|gut|mach das|los)[!?. ]*$"));
        if (reQuick.match(low).hasMatch()) return QStringLiteral("low");
    }
    static const QRegularExpression reDeep(
        QStringLiteral("(architektur|konzept|warum|fehler|bug|crash|c\\+\\+|qml|cmake|sdk|refactor|überleg|durchdenk|prüfe|analyse|konferenz|sicherheit)"));
    if (prompt.size() > 260 || attachedIsImage() || !m_pinnedFiles.isEmpty() || reDeep.match(low).hasMatch()) {
        return QStringLiteral("high");
    }
    if (prompt.size() < 75) return QStringLiteral("low");
    return QStringLiteral("medium");
}


NativeModelDescriptor MxNativeAiEngine::resolveFallbackConductor(const QString& failedFullId) const {
    const NativeModelDescriptor failedDesc = m_catalog.findModel(failedFullId);
    const QString canonFailed = failedDesc.fullId.isEmpty() ? failedFullId : failedDesc.fullId;
    for (const QString& slotKey : {QStringLiteral("os.dirigent"), QStringLiteral("chat.haupt")}) {
        const QString candId = m_catalog.effectiveSlotModelId(slotKey, QStringLiteral("chat"));
        const NativeModelDescriptor c = m_catalog.findModel(candId);
        if (!c.fullId.isEmpty() && !c.rawModelId.isEmpty() && c.fullId != canonFailed) return c;
    }
    const QVariantList all = m_catalog.filteredModels();
    for (const bool wantLocal : {false, true}) {
        for (const auto& v : all) {
            const QVariantMap m = v.toMap();
            const QString fid = m.value(QStringLiteral("id"), m.value(QStringLiteral("fullId"))).toString();
            const NativeModelDescriptor d = m_catalog.findModel(fid);
            if (d.fullId.isEmpty() || d.rawModelId.isEmpty() || d.fullId == canonFailed) continue;
            if (!wantLocal && d.provider != failedDesc.provider && d.provider != QStringLiteral("ollama")) return d;
            if (wantLocal && d.provider == QStringLiteral("ollama")) return d;
        }
    }
    const NativeModelDescriptor firstD = m_catalog.findModel(m_catalog.firstAvailableModelId(QStringLiteral("chat")));
    return (!firstD.fullId.isEmpty() && !firstD.rawModelId.isEmpty() && firstD.fullId != canonFailed) ? firstD : NativeModelDescriptor{};
}
void MxNativeAiEngine::acceptFallbackRecommendation() {
    if (m_fallbackRecommendId.isEmpty()) return;
    m_catalog.selectSlotModel(QStringLiteral("chat.fenster"), m_fallbackRecommendId, true);
    m_activeModelId = m_fallbackRecommendId;
    m_statusText = QStringLiteral("✅ Empfehlung übernommen: ") + m_fallbackRecommendLabel;
    m_fallbackRecommendId.clear(); m_fallbackRecommendLabel.clear(); m_fallbackReason.clear();
    emit fallbackNoticeChanged(); emit statusChanged(); emit activeConversationChanged();
}
void MxNativeAiEngine::dismissFallbackRecommendation() {
    m_fallbackRecommendId.clear(); m_fallbackRecommendLabel.clear(); m_fallbackReason.clear();
    emit fallbackNoticeChanged();
}

} // namespace mx

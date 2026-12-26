#include "os/MxLinuxUserContext.hpp"
#include "ai/MxNativeAiEngine.hpp"

#include <QBuffer>
#include <QFileInfo>
#include <QImage>
#include <QClipboard>
#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QGuiApplication>
#include <QJsonArray>
#include <QJsonDocument>
#include <QPixmap>
#include <QRegularExpression>
#include <QScreen>

namespace mx {

namespace {
bool isFileKiLockedLocal(const QString& absPath) {
    const QFileInfo fi(absPath);
    QFile lockFile(fi.absolutePath() + QStringLiteral("/.mx-ki-locks.json"));
    if (!lockFile.exists() || !lockFile.open(QIODevice::ReadOnly)) return false;
    for (const QJsonValue& v : QJsonDocument::fromJson(lockFile.readAll()).array()) {
        if (v.toString() == fi.fileName()) return true;
    }
    return false;
}
} // namespace

bool MxNativeAiEngine::attachFileForContext(const QString& filePath, bool isKiLocked) {
    const QFileInfo fi(filePath);
    if (!fi.exists() || !fi.isFile()) {
        m_statusText = QStringLiteral("⚠️ Datei existiert nicht: ") + filePath;
        emit statusChanged();
        return false;
    }
    const bool diskLocked = isKiLocked || isFileKiLockedLocal(filePath);

    const QString ext = fi.suffix().toLower();
    const QStringList imgExts = {
        QStringLiteral("png"), QStringLiteral("jpg"), QStringLiteral("jpeg"),
        QStringLiteral("webp"), QStringLiteral("bmp")
    };
    if (imgExts.contains(ext)) {
        m_attachedFilePath = fi.absoluteFilePath();
        m_attachedIsImgFlag = true;
        m_attachedKiLocked = diskLocked;
        if (!rebuildImageAttachmentPayload()) {
            m_statusText = QStringLiteral("⚠️ Bild konnte nicht dekodiert werden.");
            emit statusChanged();
            return false;
        }
        m_statusText = m_attachedKiLocked
            ? (QStringLiteral("🔒 Bild gesperrt geladen (Pille im Bild klicken zum Freigeben): ") + fi.fileName())
            : (QStringLiteral("🖼️ Bild bereit für KI: ") + fi.fileName());
        emit attachmentChanged();
        emit statusChanged();
        return true;
    }

    if (diskLocked) {
        m_statusText = QStringLiteral("🔒 KI-Schloss aktiv: Datei ist für jeden KI-Zugriff gesperrt!");
        emit statusChanged();
        return false;
    }
    QFile f(filePath);
    if (!f.open(QIODevice::ReadOnly)) return false;
    const QByteArray raw = f.read(96 * 1024);
    if (raw.contains('\0')) {
        m_statusText = QStringLiteral("⚠️ Binärdatei – bitte Bild (.png/.webp/.jpg) oder Text-/Code-Datei anhängen.");
        emit statusChanged();
        return false;
    }
    m_attachedFilePath = fi.absoluteFilePath();
    m_attachedIsImgFlag = false;
    m_attachedKiLocked = false;
    m_attachedImageBase64.clear();
    m_attachedImageMime.clear();
    m_attachedIsImageFile = false;
    m_attachedFileLabel = QStringLiteral("📄 ") + fi.fileName()
        + QStringLiteral(" (") + QString::number(raw.size() / 1024.0, 'f', 1) + QStringLiteral(" KB)");
    m_attachedFileContent = QStringLiteral("\n\n[Lokale Datei im KI-Rucksack: ") + filePath + QStringLiteral("]\n```\n")
        + QString::fromUtf8(raw) + QStringLiteral("\n```");
    m_statusText = QStringLiteral("📎 Im KI-Rucksack bereit: ") + fi.fileName();
    emit attachmentChanged();
    emit statusChanged();
    return true;
}

void MxNativeAiEngine::toggleAttachmentKiLock() {
    if (m_attachedFileLabel.isEmpty()) return;
    m_attachedKiLocked = !m_attachedKiLocked;
    m_statusText = m_attachedKiLocked
        ? QStringLiteral("🔒 Bild für KI gesperrt – wird nicht übertragen.")
        : QStringLiteral("🔓 Bild für KI-Analyse freigegeben.");
    emit attachmentChanged();
    emit statusChanged();
}

void MxNativeAiEngine::toggleAttachmentOriginalSize() {
    if (!m_attachedIsImgFlag || m_attachedFilePath.isEmpty()) return;
    m_attachedOriginalSize = !m_attachedOriginalSize;
    rebuildImageAttachmentPayload();
    m_statusText = m_attachedOriginalSize
        ? QStringLiteral("📐 Bild wird in voller Originalgröße verwendet.")
        : QStringLiteral("⚡ Bild wird KI-gerecht komprimiert übertragen.");
    emit attachmentChanged();
    emit statusChanged();
}

bool MxNativeAiEngine::pasteClipboardImage() {
    QClipboard* cb = QGuiApplication::clipboard();
    if (!cb) return false;
    const QImage img = cb->image();
    if (img.isNull()) return false;
    const QString shotDir = MxLinuxUserContext::userHeimatSubdir(QStringLiteral("Screenshots"));
    QDir().mkpath(shotDir);
    const QString path = shotDir + QStringLiteral("/clipboard-")
        + QDateTime::currentDateTime().toString(QStringLiteral("yyyyMMdd-HHmmss")) + QStringLiteral(".png");
    if (!img.save(path, "PNG")) return false;
    return attachFileForContext(path, false);
}

bool MxNativeAiEngine::captureAndAttachScreenshot() {
    QScreen* scr = QGuiApplication::primaryScreen();
    if (!scr) return false;
    const QPixmap shot = scr->grabWindow(0);
    if (shot.isNull()) return false;

    const QString shotDir = MxLinuxUserContext::userHeimatSubdir(QStringLiteral("Screenshots"));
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
    m_attachedPath.clear();
    m_attachedIsImageFile = false;
    m_attachedKiLocked = false;
    m_attachedOriginalSize = false;
    m_attachedFileLabel.clear();
    m_attachedFileContent.clear();
    m_attachedImageMime.clear();
    m_attachedImageBase64.clear();
    m_attachedFilePath.clear();
    m_attachedIsImgFlag = false;
    m_attachedKiLocked = false;
    m_attachedOriginalSize = false;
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
        mk(QStringLiteral("👤 Heimat"), MxLinuxUserContext::userHeimatRoot()),
        mk(QStringLiteral("🏠 Gemeinsam"), h + QStringLiteral("/Matrixel-Heimat/Gemeinsam")),
        mk(QStringLiteral("🎨 Skizzen"), MxLinuxUserContext::userHeimatSubdir(QStringLiteral("Skizzen"))),
        mk(QStringLiteral("📸 Screenshots"), MxLinuxUserContext::userHeimatSubdir(QStringLiteral("Screenshots"))),
        mk(QStringLiteral("📥 Downloads"), h + QStringLiteral("/Downloads")),
        mk(QStringLiteral("⚙️ Matrixel-Repo"), h + QStringLiteral("/Matrixel"))
    };
}

QVariantList MxNativeAiEngine::browsePickerEntries(const QString& dirPath, const QString& filterMode) const {
    QVariantList out;
    QDir dir(dirPath.isEmpty() ? (MxLinuxUserContext::userHeimatRoot()) : dirPath);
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

        const bool locked = !isDir && isFileKiLockedLocal(fi.absoluteFilePath());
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



void MxNativeAiEngine::setComposerMode(const QString& mode) {
    const QString norm = (mode == QLatin1String("fokus")) ? QStringLiteral("fokus") : QStringLiteral("zentrale");
    if (m_composerMode == norm) return;
    m_composerMode = norm;
    if (m_vault) m_vault->setSetting(QStringLiteral("ui.composerMode"), m_composerMode);
    emit composerStateChanged();
}

void MxNativeAiEngine::setWebSearchMode(const QString& mode) {
    QString norm = mode.trimmed().toLower();
    if (norm == QLatin1String("auto")) norm = QStringLiteral("fast");
    if (norm != QLatin1String("off") && norm != QLatin1String("fast")
        && norm != QLatin1String("thorough") && norm != QLatin1String("deep")) {
        norm = QStringLiteral("off");
    }
    if (m_webSearchMode == norm) return;
    m_webSearchMode = norm;
    if (m_vault) m_vault->setSetting(QStringLiteral("ai.webSearchMode"), m_webSearchMode);
    emit composerStateChanged();
}

void MxNativeAiEngine::setAutoReadAloud(bool on) {
    if (m_autoReadAloud == on) return;
    m_autoReadAloud = on;
    if (m_vault) m_vault->setSetting(QStringLiteral("ai.autoReadAloud"), on ? QStringLiteral("true") : QStringLiteral("false"));
    emit composerStateChanged();
}

void MxNativeAiEngine::dismissTokenGuard() {
    if (m_tokenGuardHint.isEmpty()) return;
    m_tokenGuardHint.clear();
    m_tokenGuardSuggestedDepth.clear();
    emit composerStateChanged();
}

void MxNativeAiEngine::applyTokenGuardSuggestion() {
    if (!m_tokenGuardSuggestedDepth.isEmpty()) {
        setThinkingDepth(m_tokenGuardSuggestedDepth);
    }
    dismissTokenGuard();
}

void MxNativeAiEngine::requestJumpToMessage(int zeroBasedIndex) {
    emit jumpToMessageRequested(std::max(0, zeroBasedIndex));
}

QString MxNativeAiEngine::saveChatImageToPictures(const QString& srcPath) {
    if (srcPath.isEmpty() || !QFileInfo::exists(srcPath)) return {};
    const QString picDir = MxLinuxUserContext::userHeimatSubdir(QStringLiteral("Bilder"));
    QDir().mkpath(picDir);
    const QFileInfo fi(srcPath);
    const QString dst = picDir + QStringLiteral("/") + fi.fileName();
    if (QFileInfo(srcPath).absoluteFilePath() == QFileInfo(dst).absoluteFilePath()) return dst;
    QFile::remove(dst);
    return QFile::copy(srcPath, dst) ? dst : srcPath;
}

void MxNativeAiEngine::togglePinnedFile(const QString& absPath) {
    if (absPath.trimmed().isEmpty()) return;
    const QFileInfo fi(absPath);
    if (!fi.exists() || fi.isDir()) return;
    const QString clean = fi.absoluteFilePath();
    if (m_pinnedFiles.contains(clean)) {
        m_pinnedFiles.removeAll(clean);
    } else {
        if (m_pinnedFiles.size() >= 6) m_pinnedFiles.removeFirst();
        m_pinnedFiles.push_back(clean);
    }
    emit composerStateChanged();
}

void MxNativeAiEngine::clearPinnedFiles() {
    if (m_pinnedFiles.isEmpty()) return;
    m_pinnedFiles.clear();
    emit composerStateChanged();
}

QString MxNativeAiEngine::stepPromptHistory(int delta, const QString& currentDraft) {
    if (m_promptHistory.isEmpty()) return currentDraft;
    if (m_historyCursor < 0) {
        if (delta > 0) return currentDraft;
        m_historySavedDraft = currentDraft;
        m_historyCursor = m_promptHistory.size() - 1;
        return m_promptHistory.at(m_historyCursor);
    }
    const int next = m_historyCursor + delta;
    if (next < 0) {
        m_historyCursor = 0;
        return m_promptHistory.at(0);
    }
    if (next >= m_promptHistory.size()) {
        m_historyCursor = -1;
        return m_historySavedDraft;
    }
    m_historyCursor = next;
    return m_promptHistory.at(m_historyCursor);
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

void MxNativeAiEngine::reencodeAttachedImage() {
    if (m_attachedPath.isEmpty()) return;
    QImage img(m_attachedPath);
    if (img.isNull()) return;
    const QFileInfo fi(m_attachedPath);
    QByteArray raw;
    QBuffer buf(&raw);
    buf.open(QIODevice::WriteOnly);
    if (m_attachedOriginalSize) {
        img.save(&buf, "PNG");
        m_attachedImageMime = QStringLiteral("image/png");
    } else {
        if (img.width() > 1600 || img.height() > 1600)
            img = img.scaled(1600, 1600, Qt::KeepAspectRatio, Qt::SmoothTransformation);
        if (!img.save(&buf, "WEBP", 85)) { raw.clear(); buf.seek(0); img.save(&buf, "JPEG", 85); m_attachedImageMime = QStringLiteral("image/jpeg"); }
        else { m_attachedImageMime = QStringLiteral("image/webp"); }
    }
    m_attachedImageBase64 = m_attachedKiLocked ? QByteArray() : raw.toBase64();
    const QString modeStr = m_attachedOriginalSize ? QStringLiteral("Original ") : QStringLiteral("KI-komprimiert ");
    const QString lockStr = m_attachedKiLocked ? QStringLiteral("🔒 Gesperrt · ") : QStringLiteral("🔓 Freigegeben · ");
    m_attachedFileLabel = lockStr + modeStr + fi.fileName() + QStringLiteral(" (")
        + QString::number(img.width()) + QStringLiteral("×") + QString::number(img.height())
        + QStringLiteral(" · ") + QString::number(qMax(1, raw.size() / 1024)) + QStringLiteral(" KB)");
}
void MxNativeAiEngine::toggleAttachedKiLock() {
    if (!m_attachedIsImageFile) return;
    m_attachedKiLocked = !m_attachedKiLocked;
    reencodeAttachedImage();
    emit attachmentChanged();
}
void MxNativeAiEngine::toggleAttachedOriginalSize() {
    if (!m_attachedIsImageFile) return;
    m_attachedOriginalSize = !m_attachedOriginalSize;
    reencodeAttachedImage();
    emit attachmentChanged();
}
NativeModelDescriptor MxNativeAiEngine::resolveFallbackConductor(const QString& failedFullId) const {
    const QString condId = m_catalog.effectiveSlotModelId(QStringLiteral("os.dirigent"), QStringLiteral("chat"));
    if (!condId.isEmpty() && condId != failedFullId) {
        const NativeModelDescriptor c = m_catalog.findModel(condId);
        if (!c.fullId.isEmpty()) return c;
    }
    const QVariantList all = m_catalog.filteredModels();
    const NativeModelDescriptor failedDesc = m_catalog.findModel(failedFullId);
    for (const auto& v : all) {
        const QString fid = v.toMap().value(QStringLiteral("fullId")).toString();
        const NativeModelDescriptor d = m_catalog.findModel(fid);
        if (!d.fullId.isEmpty() && d.fullId != failedFullId && d.provider != failedDesc.provider && d.provider != QStringLiteral("ollama")) return d;
    }
    for (const auto& v : all) {
        const QString fid = v.toMap().value(QStringLiteral("fullId")).toString();
        const NativeModelDescriptor d = m_catalog.findModel(fid);
        if (!d.fullId.isEmpty() && d.fullId != failedFullId && d.provider == QStringLiteral("ollama")) return d;
    }
    const QString firstAny = m_catalog.firstAvailableModelId(QStringLiteral("chat"));
    if (!firstAny.isEmpty() && firstAny != failedFullId) return m_catalog.findModel(firstAny);
    return {};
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

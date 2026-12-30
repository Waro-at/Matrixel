#include <QMimeData>
#include "os/MxLinuxUserContext.hpp"
#include "ai/MxNativeAiEngine.hpp"
#include "ai/MxUniversalAttachmentDecoder.hpp"

#include <QBuffer>
#include <QClipboard>
#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QGuiApplication>
#include <QImage>
#include <QImageReader>
#include <QPainter>
#include <QUrl>
#include <QJsonArray>
#include <QJsonDocument>
#include <QPixmap>
#include <QRegularExpression>
#include <QScreen>
#include <QUuid>
#include <QVariantMap>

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

QString MxNativeAiEngine::attachedFileLabel() const {
    if (!m_attachments.empty()) return m_attachments.front().badgeLabel;
    return m_attachedFileLabel;
}
bool MxNativeAiEngine::attachedIsImage() const {
    for (const auto& it : m_attachments) if (it.isImage) return true;
    return false;
}
bool MxNativeAiEngine::attachedKiLocked() const {
    return !m_attachments.empty() ? m_attachments.front().kiLocked : m_attachedKiLocked;
}
bool MxNativeAiEngine::attachedOriginalSize() const {
    return !m_attachments.empty() ? (m_attachments.front().quality == QLatin1String("original")) : m_attachedOriginalSize;
}

QVariantList MxNativeAiEngine::attachmentItems() const {
    QVariantList out;
    for (size_t i = 0; i < m_attachments.size(); ++i) {
        const auto& it = m_attachments[i];
        QVariantMap m;
        m.insert(QStringLiteral("index"), static_cast<int>(i));
        m.insert(QStringLiteral("id"), it.id);
        m.insert(QStringLiteral("filePath"), it.filePath);
        m.insert(QStringLiteral("fileName"), it.fileName);
        m.insert(QStringLiteral("kind"), it.kind);
        m.insert(QStringLiteral("isImage"), it.isImage);
        m.insert(QStringLiteral("isAudio"), it.kind == QLatin1String("audio"));
        m.insert(QStringLiteral("isGif"), QFileInfo(it.filePath).suffix().compare(QLatin1String("gif"), Qt::CaseInsensitive) == 0);
        m.insert(QStringLiteral("kiLocked"), it.kiLocked);
        m.insert(QStringLiteral("quality"), it.quality);
        m.insert(QStringLiteral("previewUrl"), it.previewUrl);
        m.insert(QStringLiteral("badgeLabel"), it.badgeLabel);
        m.insert(QStringLiteral("sizeKb"), it.sizeKb);
        m.insert(QStringLiteral("dims"), (it.outW > 0 && it.outH > 0)
            ? QStringLiteral("%1×%2").arg(it.outW).arg(it.outH) : QString());
        const QString qShort = (it.quality == QLatin1String("compact")) ? QStringLiteral("Kompakt")
                             : (it.quality == QLatin1String("original")) ? QStringLiteral("Original")
                             : QStringLiteral("Standard");
        m.insert(QStringLiteral("qualityLabel"), qShort + QStringLiteral(" · %1 KB").arg(qMax(1, it.sizeKb)));
        out.push_back(m);
    }
    return out;
}

bool MxNativeAiEngine::rebuildPendingImageItem(PendingAttachmentItem& item) {
    const QString ext = QFileInfo(item.filePath).suffix().toLower();
    QImage img(item.filePath);
    if (img.isNull()) return false;
    item.origW = img.width();
    item.origH = img.height();

    if (ext == QLatin1String("gif")) {
        QFile rawF(item.filePath);
        if (!rawF.open(QIODevice::ReadOnly)) return false;
        const QByteArray rawGif = rawF.readAll();
        if (rawGif.isEmpty()) return false;
        item.rawBytes = rawGif; // Tresor behaelt immer das echte animierte GIF!
        item.outW = item.origW;
        item.outH = item.origH;
        if (item.quality != QLatin1String("compact") && rawGif.size() <= 6 * 1024 * 1024) {
            item.mimeType = QStringLiteral("image/gif");
            item.base64Payload = rawGif.toBase64();
            item.sizeKb = qMax(1, static_cast<int>(rawGif.size() / 1024));
        } else {
            QImageReader rdr(item.filePath);
            QVector<QImage> frames;
            for (QImage fr = rdr.read(); !fr.isNull() && frames.size() < 48; fr = rdr.read()) frames.push_back(fr);
            if (frames.size() >= 2) {
                const int cellW = qMin(720, item.origW), cellH = qMin(540, item.origH);
                QImage sheet(cellW * 2, cellH * 2, QImage::Format_ARGB32_Premultiplied);
                sheet.fill(QColor(18, 22, 28));
                QPainter pt(&sheet);
                const int idx[4] = {0, static_cast<int>(frames.size() / 3), static_cast<int>((frames.size() * 2) / 3), static_cast<int>(frames.size() - 1)};
                for (int k = 0; k < 4; ++k) {
                    const QImage sc = frames[idx[k]].scaled(cellW - 4, cellH - 4, Qt::KeepAspectRatio, Qt::SmoothTransformation);
                    pt.drawImage((k % 2) * cellW + (cellW - sc.width()) / 2, (k / 2) * cellH + (cellH - sc.height()) / 2, sc);
                }
                pt.end();
                img = sheet;
            }
            QByteArray webpBytes;
            QBuffer buf(&webpBytes);
            buf.open(QIODevice::WriteOnly);
            if (!img.save(&buf, "WEBP", 80)) { webpBytes.clear(); buf.seek(0); img.save(&buf, "PNG"); item.mimeType = QStringLiteral("image/png"); }
            else item.mimeType = QStringLiteral("image/webp");
            item.base64Payload = webpBytes.toBase64();
            item.sizeKb = qMax(1, static_cast<int>(webpBytes.size() / 1024));
        }
        item.previewUrl = QUrl::fromLocalFile(item.filePath).toString();
        item.badgeLabel = item.fileName + QStringLiteral(" (GIF %1×%2 · %3 KB)").arg(item.outW).arg(item.outH).arg(item.sizeKb);
        return true;
    }

    QByteArray encoded;
    if (item.quality == QLatin1String("original")) {
        QFile rawF(item.filePath);
        if (rawF.open(QIODevice::ReadOnly)) {
            encoded = rawF.readAll();
            item.mimeType = (ext == QLatin1String("png")) ? QStringLiteral("image/png")
                          : (ext == QLatin1String("webp")) ? QStringLiteral("image/webp") : QStringLiteral("image/jpeg");
            item.outW = item.origW; item.outH = item.origH;
        }
    } else {
        const int maxDim = (item.quality == QLatin1String("compact")) ? 1024 : 1600;
        const int webpQ = (item.quality == QLatin1String("compact")) ? 76 : 86;
        if (img.width() > maxDim || img.height() > maxDim) img = img.scaled(maxDim, maxDim, Qt::KeepAspectRatio, Qt::SmoothTransformation);
        item.outW = img.width(); item.outH = img.height();
        QBuffer buf(&encoded); buf.open(QIODevice::WriteOnly);
        if (img.save(&buf, "WEBP", webpQ)) item.mimeType = QStringLiteral("image/webp");
        else { encoded.clear(); buf.seek(0); img.save(&buf, "PNG"); item.mimeType = QStringLiteral("image/png"); }
    }
    if (encoded.isEmpty()) return false;
    item.rawBytes = encoded;
    item.base64Payload = encoded.toBase64();
    item.sizeKb = qMax(1, static_cast<int>(encoded.size() / 1024));
    item.previewUrl = QStringLiteral("image://mxmedia/") + item.filePath;
    const QString modeLbl = (item.quality == QLatin1String("original")) ? QStringLiteral("Original")
                          : (item.quality == QLatin1String("compact")) ? QStringLiteral("Kompakt") : QStringLiteral("Standard");
    item.badgeLabel = item.fileName + QStringLiteral(" (%1 %2×%3 · %4 KB)").arg(modeLbl).arg(item.outW).arg(item.outH).arg(item.sizeKb);
    return true;
}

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
        QStringLiteral("webp"), QStringLiteral("gif"), QStringLiteral("bmp")
    };
    if (imgExts.contains(ext)) {
        PendingAttachmentItem item;
        item.id = QUuid::createUuid().toString(QUuid::WithoutBraces);
        item.filePath = fi.absoluteFilePath();
        item.fileName = fi.fileName();
        item.kind = QStringLiteral("image");
        item.isImage = true;
        item.kiLocked = diskLocked;
        item.quality = QStringLiteral("standard");
        if (!rebuildPendingImageItem(item)) {
            m_statusText = QStringLiteral("⚠️ Bild konnte nicht dekodiert werden.");
            emit statusChanged();
            return false;
        }
        m_attachments.push_back(std::move(item));
        m_attachedFilePath = fi.absoluteFilePath();
        m_statusText = QStringLiteral("🖼️ %1 Anhang/Anhänge bereit").arg(m_attachments.size());
        emit attachmentChanged();
        emit statusChanged();
        return true;
    }

    const DecodedUniversalAttachment dec = MxUniversalAttachmentDecoder::decodeFile(fi.absoluteFilePath());
    if (!dec.ok) {
        m_statusText = QStringLiteral("⚠️ ") + (dec.errorMessage.isEmpty() ? QStringLiteral("Datei konnte nicht gelesen werden.") : dec.errorMessage);
        emit statusChanged();
        return false;
    }
    PendingAttachmentItem item;
    item.id = QUuid::createUuid().toString(QUuid::WithoutBraces);
    item.filePath = fi.absoluteFilePath();
    item.fileName = fi.fileName();
    item.kind = dec.kind;
    item.isImage = false;
    item.kiLocked = diskLocked;
    item.mimeType = dec.mimeType;
    item.audioFormat = dec.audioFormat;
    item.rawBytes = dec.rawBytes;
    item.base64Payload = dec.base64Payload;
    item.textContent = dec.textSummary;
    item.sizeKb = dec.sizeKb;
    item.badgeLabel = dec.badgeLabel.isEmpty() ? fi.fileName() : dec.badgeLabel;
    m_attachments.push_back(std::move(item));
    m_attachedFilePath = fi.absoluteFilePath();
    m_statusText = QStringLiteral("📎 %1 bereit (%2)").arg(item.badgeLabel, item.kind.toUpper());
    emit attachmentChanged();
    emit statusChanged();
    return true;
}

void MxNativeAiEngine::removeAttachmentAt(int index) {
    if (index < 0 || index >= static_cast<int>(m_attachments.size())) return;
    m_attachments.erase(m_attachments.begin() + index);
    emit attachmentChanged();
}

void MxNativeAiEngine::toggleAttachmentLockAt(int index) {
    if (index < 0 || index >= static_cast<int>(m_attachments.size())) return;
    auto& it = m_attachments[static_cast<size_t>(index)];
    it.kiLocked = !it.kiLocked;
    m_statusText = it.kiLocked
        ? QStringLiteral("🔒 Bild lokal gesperrt – wird nicht an die KI übertragen.")
        : QStringLiteral("🔓 Bild für KI-Analyse freigegeben.");
    emit attachmentChanged();
    emit statusChanged();
}

void MxNativeAiEngine::cycleAttachmentQualityAt(int index) {
    if (index < 0 || index >= static_cast<int>(m_attachments.size())) return;
    auto& it = m_attachments[static_cast<size_t>(index)];
    if (!it.isImage) return;
    const QString nxt = (it.quality == QLatin1String("standard")) ? QStringLiteral("original")
                      : (it.quality == QLatin1String("original")) ? QStringLiteral("compact")
                      : QStringLiteral("standard");
    setAttachmentQualityAt(index, nxt);
}

void MxNativeAiEngine::setAttachmentQualityAt(int index, const QString& quality) {
    if (index < 0 || index >= static_cast<int>(m_attachments.size())) return;
    auto& it = m_attachments[static_cast<size_t>(index)];
    if (!it.isImage) return;
    it.quality = quality;
    rebuildPendingImageItem(it);
    m_statusText = QStringLiteral("📐 Bildqualität: ") + it.badgeLabel;
    emit attachmentChanged();
    emit statusChanged();
}

void MxNativeAiEngine::toggleAttachmentKiLock() { toggleAttachmentLockAt(0); }
void MxNativeAiEngine::toggleAttachedKiLock() { toggleAttachmentLockAt(0); }
void MxNativeAiEngine::toggleAttachmentOriginalSize() { cycleAttachmentQualityAt(0); }
void MxNativeAiEngine::toggleAttachedOriginalSize() { cycleAttachmentQualityAt(0); }

static bool isImageUrlPath(const QString& p) {
    const QString ext = QFileInfo(p).suffix().toLower();
    return ext == QLatin1String("png") || ext == QLatin1String("jpg") || ext == QLatin1String("jpeg")
        || ext == QLatin1String("webp") || ext == QLatin1String("gif") || ext == QLatin1String("bmp");
}

bool MxNativeAiEngine::clipboardHasImage() const {
    QClipboard* cb = QGuiApplication::clipboard();
    if (!cb) return false;
    const QMimeData* md = cb->mimeData();
    if (!md) return false;
    if (md->hasImage()) return true;
    for (const QString& fmt : md->formats()) {
        if (fmt.startsWith(QLatin1String("image/"), Qt::CaseInsensitive)
                || fmt.contains(QLatin1String("qt-image"), Qt::CaseInsensitive)
                || fmt.contains(QLatin1String("pixmap"), Qt::CaseInsensitive)) {
            return true;
        }
    }
    if (md->hasUrls()) {
        for (const QUrl& u : md->urls()) {
            if (u.isLocalFile() && isImageUrlPath(u.toLocalFile())) return true;
        }
    }
    if (!md->hasText() && !cb->image().isNull()) return true;
    return false;
}

bool MxNativeAiEngine::pasteClipboardImage() {
    QClipboard* cb = QGuiApplication::clipboard();
    if (!cb) return false;
    const QMimeData* md = cb->mimeData();
    if (md && md->hasUrls()) {
        bool anyAdded = false;
        for (const QUrl& u : md->urls()) {
            if (u.isLocalFile() && isImageUrlPath(u.toLocalFile()) && QFile::exists(u.toLocalFile())) {
                if (attachFileForContext(u.toLocalFile(), false)) anyAdded = true;
            }
        }
        if (anyAdded) return true;
    }
    if (md && md->formats().contains(QStringLiteral("image/gif"))) {
        const QByteArray gifData = md->data(QStringLiteral("image/gif"));
        if (gifData.startsWith("GIF8")) {
            const QString shotDir = MxLinuxUserContext::userHeimatSubdir(QStringLiteral("Screenshots"));
            QDir().mkpath(shotDir);
            const QString gPath = shotDir + QStringLiteral("/clipboard-") + QDateTime::currentDateTime().toString(QStringLiteral("yyyyMMdd-HHmmss-zzz")) + QStringLiteral(".gif");
            QFile gf(gPath);
            if (gf.open(QIODevice::WriteOnly)) { gf.write(gifData); gf.close(); return attachFileForContext(gPath, false); }
        }
    }
    QImage img = cb->image();
    if (img.isNull() && md) {
        for (const QString& fmt : md->formats()) {
            if (fmt.startsWith(QLatin1String("image/"), Qt::CaseInsensitive)) {
                img.loadFromData(md->data(fmt));
                if (!img.isNull()) break;
            }
        }
    }
    if (img.isNull()) return false;
    const QString shotDir = MxLinuxUserContext::userHeimatSubdir(QStringLiteral("Screenshots"));
    QDir().mkpath(shotDir);
    const QString path = shotDir + QStringLiteral("/clipboard-")
        + QDateTime::currentDateTime().toString(QStringLiteral("yyyyMMdd-HHmmss-zzz")) + QStringLiteral(".png");
    if (!img.save(path, "PNG")) return false;
    const bool ok = attachFileForContext(path, false);
    if (ok) {
        m_statusText = QStringLiteral("📋 Screenshot aus Zwischenablage eingefügt");
        emit statusChanged();
    }
    return ok;
}

bool MxNativeAiEngine::captureAndAttachScreenshot() {
    QScreen* scr = QGuiApplication::primaryScreen();
    if (!scr) return false;
    const QPixmap shot = scr->grabWindow(0);
    if (shot.isNull()) return false;
    const QString shotDir = MxLinuxUserContext::userHeimatSubdir(QStringLiteral("Screenshots"));
    QDir().mkpath(shotDir);
    const QString path = shotDir + QStringLiteral("/screenshot-")
        + QDateTime::currentDateTime().toString(QStringLiteral("yyyyMMdd-HHmmss-zzz")) + QStringLiteral(".webp");
    if (!shot.save(path, "WEBP", 85)) {
        const QString pngPath = path.left(path.size() - 5) + QStringLiteral(".png");
        if (!shot.save(pngPath, "PNG")) return false;
        return attachFileForContext(pngPath, false);
    }
    return attachFileForContext(path, false);
}

void MxNativeAiEngine::attachWindowContext(const QString& label, const QString& markdownContext) {
    PendingAttachmentItem item;
    item.id = QUuid::createUuid().toString(QUuid::WithoutBraces);
    item.fileName = label.trimmed().isEmpty() ? QStringLiteral("🪟 Fenster-Kontext") : label.trimmed();
    item.badgeLabel = item.fileName;
    item.isImage = false;
    item.sizeKb = qMax(1, static_cast<int>(markdownContext.toUtf8().size() / 1024));
    item.textContent = QStringLiteral("\n\n--- ANGEHÄNGTES MATRIXEL-OS FENSTER ---\n") + markdownContext + QStringLiteral("\n--- ENDE FENSTER-KONTEXT ---\n");
    m_attachments.push_back(std::move(item));
    m_statusText = QStringLiteral("🪟 Fenster im KI-Rucksack bereit: ") + item.badgeLabel;
    emit attachmentChanged();
    emit statusChanged();
}

void MxNativeAiEngine::clearAttachment() {
    m_attachments.clear();
    m_attachedPath.clear();
    m_attachedFilePath.clear();
    m_attachedFileLabel.clear();
    m_attachedFileContent.clear();
    m_attachedImageMime.clear();
    m_attachedImageBase64.clear();
    m_attachedIsImageFile = false;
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

    const QStringList imgExts = {QStringLiteral("png"), QStringLiteral("jpg"), QStringLiteral("jpeg"), QStringLiteral("webp"), QStringLiteral("gif"), QStringLiteral("bmp")};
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

} // namespace mx

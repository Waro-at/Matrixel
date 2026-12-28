#include "MxNotesAndSyncEngine.hpp"
#include "../../core/MxCoreCrypto.hpp"
#include "../../core/MxSqlite3Api.hpp"

#include <QBuffer>
#include <QClipboard>
#include <QDateTime>
#include <QFile>
#include <QFileInfo>
#include <QGuiApplication>
#include <QImage>
#include <QImageReader>
#include <QMimeData>
#include <QUrl>
#include <QVariantMap>

namespace mx {

namespace {

struct EncodedAttachmentPayload {
    bool ok {false};
    QString fileName;
    QString mimeType;
    QByteArray rawBytes;
    QString errorMessage;
};

static EncodedAttachmentPayload encodeFromImage(const QImage& sourceImg, const QString& fallbackName) {
    EncodedAttachmentPayload out;
    if (sourceImg.isNull()) {
        out.errorMessage = QStringLiteral("⚠️ Bild ist leer.");
        return out;
    }
    QImage scaled = sourceImg;
    constexpr int kMaxEdge = 1600;
    if (scaled.width() > kMaxEdge || scaled.height() > kMaxEdge) {
        scaled = scaled.scaled(kMaxEdge, kMaxEdge, Qt::KeepAspectRatio, Qt::SmoothTransformation);
    }
    QByteArray encoded;
    QBuffer buf(&encoded);
    buf.open(QIODevice::WriteOnly);
    if (scaled.save(&buf, "WEBP", 84) && !encoded.isEmpty()) {
        out.mimeType = QStringLiteral("image/webp");
        out.fileName = fallbackName + QStringLiteral(".webp");
    } else {
        encoded.clear();
        buf.seek(0);
        if (!scaled.save(&buf, "PNG") || encoded.isEmpty()) {
            out.errorMessage = QStringLiteral("⚠️ Bild konnte nicht kodiert werden.");
            return out;
        }
        out.mimeType = QStringLiteral("image/png");
        out.fileName = fallbackName + QStringLiteral(".png");
    }
    out.rawBytes = encoded;
    out.ok = true;
    return out;
}

static EncodedAttachmentPayload decodePathOrDataUri(const QString& rawInput) {
    EncodedAttachmentPayload out;
    const QString trimmed = rawInput.trimmed();
    if (trimmed.isEmpty()) {
        out.errorMessage = QStringLiteral("⚠️ Kein Bildpfad angegeben.");
        return out;
    }

    // 1. Direkte Behandlung von data:image/...;base64,... OHNE QUrl (schützt '+' Zeichen!)
    if (trimmed.startsWith(QLatin1String("data:"), Qt::CaseInsensitive)) {
        const int commaPos = trimmed.indexOf(QLatin1Char(','));
        if (commaPos <= 5) {
            out.errorMessage = QStringLiteral("⚠️ Ungültige Bild-Daten-URI.");
            return out;
        }
        const QString header = trimmed.mid(5, commaPos - 5);
        const QByteArray b64 = trimmed.mid(commaPos + 1).trimmed().toUtf8();
        const QByteArray decoded = QByteArray::fromBase64(b64);
        if (decoded.isEmpty()) {
            out.errorMessage = QStringLiteral("⚠️ Base64-Bilddaten konnten nicht gelesen werden.");
            return out;
        }
        const QString mime = header.section(QLatin1Char(';'), 0, 0).trimmed().toLower();
        if (mime == QLatin1String("image/gif") || mime == QLatin1String("image/webp")) {
            out.ok = true;
            out.mimeType = mime;
            out.fileName = mime.endsWith(QLatin1String("gif")) ? QStringLiteral("skizze.gif") : QStringLiteral("skizze.webp");
            out.rawBytes = decoded;
            return out;
        }
        QImage img;
        if (!img.loadFromData(decoded)) {
            out.errorMessage = QStringLiteral("⚠️ Eingefügtes Bildformat nicht lesbar.");
            return out;
        }
        return encodeFromImage(img, QStringLiteral("skizze"));
    }

    // 2. Lokaler Dateipfad oder file:// URL
    QString localPath = trimmed;
    if (localPath.startsWith(QLatin1String("file://"), Qt::CaseInsensitive)) {
        localPath = QUrl(localPath).toLocalFile();
    }
    QFileInfo fi(localPath);
    if (!fi.exists() || !fi.isReadable()) {
        out.errorMessage = QStringLiteral("⚠️ Datei konnte nicht gelesen werden: ") + fi.fileName();
        return out;
    }

    // Animierte GIFs / fertige WebPs bis 6 MB verlustfrei als echte Bytes übernehmen (kein file:// Bruch!)
    const QString ext = fi.suffix().toLower();
    if ((ext == QLatin1String("gif") || ext == QLatin1String("webp")) && fi.size() <= 6 * 1024 * 1024) {
        QFile f(localPath);
        if (f.open(QIODevice::ReadOnly)) {
            out.rawBytes = f.readAll();
            if (!out.rawBytes.isEmpty()) {
                out.ok = true;
                out.mimeType = (ext == QLatin1String("gif")) ? QStringLiteral("image/gif") : QStringLiteral("image/webp");
                out.fileName = fi.fileName();
                return out;
            }
        }
    }

    QImageReader reader(localPath);
    reader.setAutoTransform(true);
    const QImage img = reader.read();
    if (img.isNull()) {
        out.errorMessage = QStringLiteral("⚠️ Bilddatei konnte nicht dekodiert werden.");
        return out;
    }
    return encodeFromImage(img, fi.completeBaseName().isEmpty() ? QStringLiteral("bild") : fi.completeBaseName());
}

} // namespace

QVariantList MxNotesAndSyncEngine::loadAttachmentsForOwner(const QString& ownerKind, const QString& ownerId) const {
    QVariantList list;
    if (!m_vault || ownerId.isEmpty()) return list;
    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return list;

    auto st = db.prepare(
        "SELECT attachment_id, file_name, mime_type, byte_size, data_b64 "
        "FROM media_attachments "
        "WHERE owner_kind = ?1 AND owner_id = ?2 AND deleted_at_ms IS NULL "
        "ORDER BY sort_order ASC, created_at_ms ASC;");
    st.bindText(1, ownerKind.toStdString());
    st.bindText(2, ownerId.toStdString());
    while (st.stepRow()) {
        const QString aid = QString::fromStdString(st.colText(0));
        const QString fname = QString::fromStdString(st.colText(1));
        const QString mime = QString::fromStdString(st.colText(2));
        const qint64 bsize = static_cast<qint64>(st.colInt64(3));
        const QString b64 = QString::fromStdString(st.colText(4));
        if (b64.isEmpty()) continue;

        const QString dataUrl = QStringLiteral("data:") + (mime.isEmpty() ? QStringLiteral("image/webp") : mime)
                              + QStringLiteral(";base64,") + b64;
        QVariantMap m;
        m.insert(QStringLiteral("id"), aid);
        m.insert(QStringLiteral("name"), fname);
        m.insert(QStringLiteral("mimeType"), mime);
        m.insert(QStringLiteral("byteSize"), bsize);
        m.insert(QStringLiteral("dataUrl"), dataUrl);
        list.push_back(m);
    }
    return list;
}

bool MxNotesAndSyncEngine::insertMediaAttachmentRow(const QString& ownerKind, const QString& ownerId, const QString& filePathOrUrl) {
    if (!m_vault || ownerId.trimmed().isEmpty()) return false;
    const EncodedAttachmentPayload enc = decodePathOrDataUri(filePathOrUrl);
    if (!enc.ok) {
        m_boardStatus = enc.errorMessage;
        emit boardChanged();
        return false;
    }

    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return false;

    const std::string aid = "att-" + mx::core::MxCoreCrypto::randomUuidV4().substr(0, 12);
    const std::string rawStd(enc.rawBytes.constData(), static_cast<size_t>(enc.rawBytes.size()));
    const std::string sha = mx::core::MxCoreCrypto::sha256Hex(rawStd);
    const std::string b64 = enc.rawBytes.toBase64().toStdString();
    const int64_t ts = static_cast<int64_t>(QDateTime::currentMSecsSinceEpoch());

    auto st = db.prepare(
        "INSERT INTO media_attachments(attachment_id, owner_kind, owner_id, file_name, mime_type, "
        "byte_size, sha256_hex, data_b64, rel_path, sort_order, created_at_ms, updated_at_ms, deleted_at_ms, row_rev) "
        "VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, '', "
        "(SELECT COALESCE(MAX(sort_order), -1) + 1 FROM media_attachments WHERE owner_kind = ?2 AND owner_id = ?3 AND deleted_at_ms IS NULL), "
        "?9, ?9, NULL, 1);");
    st.bindText(1, aid);
    st.bindText(2, ownerKind.toStdString());
    st.bindText(3, ownerId.trimmed().toStdString());
    st.bindText(4, enc.fileName.toStdString());
    st.bindText(5, enc.mimeType.toStdString());
    st.bindInt64(6, static_cast<int64_t>(enc.rawBytes.size()));
    st.bindText(7, sha);
    st.bindText(8, b64);
    st.bindInt64(9, ts);
    if (!st.stepDone()) return false;

    m_boardStatus = QStringLiteral("🖼️ Bild angehängt: ") + enc.fileName;
    notifyLocalSqlMutation();
    return true;
}

bool MxNotesAndSyncEngine::attachImageToNewTodo(const QString& title, const QString& filePathOrUrl) {
    if (!m_vault || m_activeCatId.isEmpty()) return false;
    const QString cleanTitle = title.trimmed().isEmpty() ? QStringLiteral("Bild-Aufgabe") : title.trimmed();
    addTodo(cleanTitle, false, QString());
    if (m_activeTodos.isEmpty()) return false;
    const QString newTodoId = m_activeTodos.first().toMap().value(QStringLiteral("id")).toString();
    return insertMediaAttachmentRow(QStringLiteral("todo"), newTodoId, filePathOrUrl);
}

bool MxNotesAndSyncEngine::attachImageToTodo(const QString& todoId, const QString& filePathOrUrl) {
    return insertMediaAttachmentRow(QStringLiteral("todo"), todoId, filePathOrUrl);
}

bool MxNotesAndSyncEngine::attachImageToNote(const QString& noteId, const QString& filePathOrUrl) {
    return insertMediaAttachmentRow(QStringLiteral("note"), noteId, filePathOrUrl);
}

static EncodedAttachmentPayload readClipboardAttachment() {
    EncodedAttachmentPayload out;
    const QClipboard* cb = QGuiApplication::clipboard();
    if (!cb || !cb->mimeData()) {
        out.errorMessage = QStringLiteral("⚠️ Zwischenablage ist leer.");
        return out;
    }
    const QMimeData* md = cb->mimeData();
    if (md->hasImage()) {
        const QImage img = qvariant_cast<QImage>(md->imageData());
        return encodeFromImage(img, QStringLiteral("zwischenablage"));
    }
    if (md->hasUrls() && !md->urls().isEmpty()) {
        return decodePathOrDataUri(md->urls().first().toString());
    }
    if (md->hasText() && !md->text().trimmed().isEmpty()) {
        return decodePathOrDataUri(md->text().trimmed());
    }
    out.errorMessage = QStringLiteral("⚠️ Kein Bild in der Zwischenablage gefunden.");
    return out;
}

bool MxNotesAndSyncEngine::pasteClipboardToTodo(const QString& todoId) {
    const EncodedAttachmentPayload enc = readClipboardAttachment();
    if (!enc.ok) {
        m_boardStatus = enc.errorMessage;
        emit boardChanged();
        return false;
    }
    const QString dataUri = QStringLiteral("data:") + enc.mimeType + QStringLiteral(";base64,")
                          + QString::fromLatin1(enc.rawBytes.toBase64());
    return insertMediaAttachmentRow(QStringLiteral("todo"), todoId, dataUri);
}

bool MxNotesAndSyncEngine::pasteClipboardToNote(const QString& noteId) {
    const EncodedAttachmentPayload enc = readClipboardAttachment();
    if (!enc.ok) {
        m_boardStatus = enc.errorMessage;
        emit boardChanged();
        return false;
    }
    const QString dataUri = QStringLiteral("data:") + enc.mimeType + QStringLiteral(";base64,")
                          + QString::fromLatin1(enc.rawBytes.toBase64());
    return insertMediaAttachmentRow(QStringLiteral("note"), noteId, dataUri);
}

void MxNotesAndSyncEngine::removeTodoAttachment(const QString& /*todoId*/, const QString& attId) {
    if (!m_vault || attId.trimmed().isEmpty()) return;
    mx::core::MxSqlDb db;
    if (!db.open(m_vault->dbPath().toStdString())) return;
    const int64_t ts = static_cast<int64_t>(QDateTime::currentMSecsSinceEpoch());
    auto st = db.prepare( "UPDATE media_attachments SET deleted_at_ms = ?2, updated_at_ms = ?2 WHERE attachment_id = ?1;");
    st.bindText(1, attId.trimmed().toStdString());
    st.bindInt64(2, ts);
    if (st.stepDone()) notifyLocalSqlMutation();
}

void MxNotesAndSyncEngine::removeNoteAttachment(const QString& /*noteId*/, const QString& attId) {
    removeTodoAttachment(QString(), attId);
}

} // namespace mx

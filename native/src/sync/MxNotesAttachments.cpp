#include "MxNotesAndSyncEngine.hpp"

#include <QBuffer>
#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QImage>
#include <QImageReader>
#include <QStandardPaths>
#include <QUrl>
#include <functional>

namespace mx {
namespace {
bool mutateActiveCategory(QJsonArray &cats, const QString &activeId, const std::function<void(QJsonObject &)> &fn)
{
    for (int i = 0; i < cats.size(); ++i) {
        QJsonObject c = cats[i].toObject();
        if (activeId.isEmpty() || c.value(QStringLiteral("id")).toString() == activeId) {
            fn(c);
            cats[i] = c;
            return true;
        }
    }
    return false;
}

QJsonObject encodeImageOrAnimatedFileToAttachment(const QString &rawPath)
{
    QString cleanPath = rawPath.trimmed();
    if (cleanPath.startsWith(QStringLiteral("file://"))) {
        cleanPath = QUrl(cleanPath).toLocalFile();
    }
    QFileInfo fi(cleanPath);
    if (!fi.exists() || !fi.isFile()) return {};

    const QString suffix = fi.suffix().toLower();
    QImageReader probe(cleanPath);
    const bool isAnimated = (suffix == QStringLiteral("gif")) || (probe.supportsAnimation() && probe.imageCount() > 1);

    if (isAnimated) {
        const QString mediaDir = QStandardPaths::writableLocation(QStandardPaths::GenericDataLocation)
            + QStringLiteral("/matrixel/notes-media");
        QDir().mkpath(mediaDir);
        const QString safeName = QStringLiteral("anim_%1_%2").arg(QDateTime::currentMSecsSinceEpoch()).arg(fi.fileName());
        const QString destPath = mediaDir + QLatin1Char('/') + safeName;
        QFile::copy(cleanPath, destPath);
        const QString fileUrl = QUrl::fromLocalFile(destPath).toString();
        return QJsonObject{
            {QStringLiteral("id"), QStringLiteral("att_%1").arg(QDateTime::currentMSecsSinceEpoch())},
            {QStringLiteral("name"), fi.fileName()},
            {QStringLiteral("mimeType"), suffix == QStringLiteral("gif") ? QStringLiteral("image/gif") : QStringLiteral("image/webp")},
            {QStringLiteral("animated"), true},
            {QStringLiteral("dataUrl"), fileUrl}
        };
    }

    QImage img(cleanPath);
    if (img.isNull()) return {};
    if (img.width() > 1440 || img.height() > 1440) {
        img = img.scaled(1440, 1440, Qt::KeepAspectRatio, Qt::SmoothTransformation);
    }
    QByteArray webpBytes;
    QBuffer buf(&webpBytes);
    buf.open(QIODevice::WriteOnly);
    if (!img.save(&buf, "WEBP", 84)) {
        webpBytes.clear();
        buf.seek(0);
        img.save(&buf, "PNG");
    }
    const QString mime = webpBytes.startsWith("RIFF") ? QStringLiteral("image/webp") : QStringLiteral("image/png");
    const QString dataUrl = QStringLiteral("data:%1;base64,%2").arg(mime, QString::fromLatin1(webpBytes.toBase64()));
    return QJsonObject{
        {QStringLiteral("id"), QStringLiteral("att_%1").arg(QDateTime::currentMSecsSinceEpoch())},
        {QStringLiteral("name"), fi.fileName()},
        {QStringLiteral("mimeType"), mime},
        {QStringLiteral("animated"), false},
        {QStringLiteral("dataUrl"), dataUrl}
    };
}

static bool applyCategoryMutation(QJsonObject &rawWrapper, const QString &activeId, const std::function<void(QJsonObject &)> &fn)
{
    const bool hasData = rawWrapper.contains(QStringLiteral("data"));
    QJsonObject boardObj = hasData ? rawWrapper.value(QStringLiteral("data")).toObject() : rawWrapper;
    QJsonArray cats = boardObj.value(QStringLiteral("categories")).toArray();
    if (!mutateActiveCategory(cats, activeId, fn)) return false;
    boardObj.insert(QStringLiteral("categories"), cats);
    if (hasData) rawWrapper.insert(QStringLiteral("data"), boardObj);
    else rawWrapper = boardObj;
    return true;
}
} // namespace

bool MxNotesAndSyncEngine::attachImageToTodo(const QString &todoId, const QString &filePath)
{
    const QJsonObject att = encodeImageOrAnimatedFileToAttachment(filePath);
    if (att.isEmpty() || todoId.trimmed().isEmpty()) return false;
    const bool hit = applyCategoryMutation(m_rawWrapper, m_activeCatId, [&](QJsonObject &cat) {
        QJsonArray todos = cat.value(QStringLiteral("todos")).toArray();
        for (int i = 0; i < todos.size(); ++i) {
            QJsonObject t = todos[i].toObject();
            if (t.value(QStringLiteral("id")).toString() == todoId) {
                QJsonArray atts = t.value(QStringLiteral("attachments")).toArray();
                atts.append(att);
                t.insert(QStringLiteral("attachments"), atts);
                todos[i] = t;
                break;
            }
        }
        cat.insert(QStringLiteral("todos"), todos);
    });
    if (!hit) return false;
    saveBoardAtomically(m_rawWrapper);
    rebuildBoardViews();
    emit boardChanged();
    return true;
}

void MxNotesAndSyncEngine::removeTodoAttachment(const QString &todoId, const QString &attId)
{
    const bool hit = applyCategoryMutation(m_rawWrapper, m_activeCatId, [&](QJsonObject &cat) {
        QJsonArray todos = cat.value(QStringLiteral("todos")).toArray();
        for (int i = 0; i < todos.size(); ++i) {
            QJsonObject t = todos[i].toObject();
            if (t.value(QStringLiteral("id")).toString() == todoId) {
                QJsonArray out;
                for (const QJsonValue &v : t.value(QStringLiteral("attachments")).toArray()) {
                    if (v.toObject().value(QStringLiteral("id")).toString() != attId) out.append(v);
                }
                t.insert(QStringLiteral("attachments"), out);
                todos[i] = t;
                break;
            }
        }
        cat.insert(QStringLiteral("todos"), todos);
    });
    if (!hit) return;
    saveBoardAtomically(m_rawWrapper);
    rebuildBoardViews();
    emit boardChanged();
}

bool MxNotesAndSyncEngine::attachImageToNote(const QString &noteId, const QString &filePath)
{
    const QJsonObject att = encodeImageOrAnimatedFileToAttachment(filePath);
    if (att.isEmpty() || noteId.trimmed().isEmpty()) return false;
    const bool hit = applyCategoryMutation(m_rawWrapper, m_activeCatId, [&](QJsonObject &cat) {
        QJsonArray notes = cat.value(QStringLiteral("notes")).toArray();
        for (int i = 0; i < notes.size(); ++i) {
            QJsonObject n = notes[i].toObject();
            if (n.value(QStringLiteral("id")).toString() == noteId) {
                QJsonArray atts = n.value(QStringLiteral("attachments")).toArray();
                atts.append(att);
                n.insert(QStringLiteral("attachments"), atts);
                notes[i] = n;
                break;
            }
        }
        cat.insert(QStringLiteral("notes"), notes);
    });
    if (!hit) return false;
    saveBoardAtomically(m_rawWrapper);
    rebuildBoardViews();
    emit boardChanged();
    return true;
}

void MxNotesAndSyncEngine::removeNoteAttachment(const QString &noteId, const QString &attId)
{
    const bool hit = applyCategoryMutation(m_rawWrapper, m_activeCatId, [&](QJsonObject &cat) {
        QJsonArray notes = cat.value(QStringLiteral("notes")).toArray();
        for (int i = 0; i < notes.size(); ++i) {
            QJsonObject n = notes[i].toObject();
            if (n.value(QStringLiteral("id")).toString() == noteId) {
                QJsonArray out;
                for (const QJsonValue &v : n.value(QStringLiteral("attachments")).toArray()) {
                    if (v.toObject().value(QStringLiteral("id")).toString() != attId) out.append(v);
                }
                n.insert(QStringLiteral("attachments"), out);
                notes[i] = n;
                break;
            }
        }
        cat.insert(QStringLiteral("notes"), notes);
    });
    if (!hit) return;
    saveBoardAtomically(m_rawWrapper);
    rebuildBoardViews();
    emit boardChanged();
}

void MxNotesAndSyncEngine::setNoteSortMode(const QString& m) {
    const QString norm = m.trimmed().isEmpty() ? QStringLiteral("custom") : m.trimmed();
    if (m_noteSortMode == norm) return;
    m_noteSortMode = norm;
    rebuildBoardViews();
    emit boardChanged();
}

void MxNotesAndSyncEngine::setNoteColor(const QString& noteId, const QString& colorKey) {
    if (noteId.isEmpty() || colorKey.isEmpty()) return;
    QJsonArray cats = m_rawWrapper.value(QStringLiteral("categories")).toArray();
    for (int ci = 0; ci < cats.size(); ++ci) {
        QJsonObject c = cats[ci].toObject();
        if (c.value(QStringLiteral("id")).toString() != activeCategoryId()) continue;
        QJsonArray notes = c.value(QStringLiteral("notes")).toArray();
        for (int ni = 0; ni < notes.size(); ++ni) {
            QJsonObject n = notes[ni].toObject();
            if (n.value(QStringLiteral("id")).toString() == noteId) {
                n[QStringLiteral("color")] = colorKey;
                n[QStringLiteral("updatedAt")] = QDateTime::currentMSecsSinceEpoch();
                notes[ni] = n;
                c[QStringLiteral("notes")] = notes;
                cats[ci] = c;
                m_rawWrapper[QStringLiteral("categories")] = cats;
                saveBoardAtomically(m_rawWrapper);
                rebuildBoardViews();
                emit boardChanged();
                return;
            }
        }
    }
}

void MxNotesAndSyncEngine::reorderNote(const QString& draggedNoteId, const QString& targetNoteId) {
    if (draggedNoteId.isEmpty() || targetNoteId.isEmpty() || draggedNoteId == targetNoteId) return;
    QJsonArray cats = m_rawWrapper.value(QStringLiteral("categories")).toArray();
    for (int ci = 0; ci < cats.size(); ++ci) {
        QJsonObject c = cats[ci].toObject();
        if (c.value(QStringLiteral("id")).toString() != activeCategoryId()) continue;
        QJsonArray notes = c.value(QStringLiteral("notes")).toArray();
        int fromIdx = -1, toIdx = -1;
        for (int i = 0; i < notes.size(); ++i) {
            const QString id = notes[i].toObject().value(QStringLiteral("id")).toString();
            if (id == draggedNoteId) fromIdx = i;
            if (id == targetNoteId) toIdx = i;
        }
        if (fromIdx < 0 || toIdx < 0) return;
        const QJsonValue moved = notes.takeAt(fromIdx);
        notes.insert(toIdx, moved);
        c[QStringLiteral("notes")] = notes;
        cats[ci] = c;
        m_rawWrapper[QStringLiteral("categories")] = cats;
        m_noteSortMode = QStringLiteral("custom");
        saveBoardAtomically(m_rawWrapper);
        rebuildBoardViews();
        emit boardChanged();
        return;
    }
}

void MxNotesAndSyncEngine::moveNoteStep(const QString& noteId, int delta) {
    QJsonArray cats = m_rawWrapper.value(QStringLiteral("categories")).toArray();
    for (int ci = 0; ci < cats.size(); ++ci) {
        QJsonObject c = cats[ci].toObject();
        if (c.value(QStringLiteral("id")).toString() != activeCategoryId()) continue;
        QJsonArray notes = c.value(QStringLiteral("notes")).toArray();
        for (int i = 0; i < notes.size(); ++i) {
            if (notes[i].toObject().value(QStringLiteral("id")).toString() == noteId) {
                const int target = qBound(0, i + delta, notes.size() - 1);
                if (target == i) return;
                const QJsonValue v = notes.takeAt(i);
                notes.insert(target, v);
                c[QStringLiteral("notes")] = notes;
                cats[ci] = c;
                m_rawWrapper[QStringLiteral("categories")] = cats;
                m_noteSortMode = QStringLiteral("custom");
                saveBoardAtomically(m_rawWrapper);
                rebuildBoardViews();
                emit boardChanged();
                return;
            }
        }
    }
}

void MxNotesAndSyncEngine::moveTodoStep(const QString& todoId, int delta) {
    QJsonArray cats = m_rawWrapper.value(QStringLiteral("categories")).toArray();
    for (int ci = 0; ci < cats.size(); ++ci) {
        QJsonObject c = cats[ci].toObject();
        if (c.value(QStringLiteral("id")).toString() != activeCategoryId()) continue;
        QJsonArray todos = c.value(QStringLiteral("todos")).toArray();
        for (int i = 0; i < todos.size(); ++i) {
            if (todos[i].toObject().value(QStringLiteral("id")).toString() == todoId) {
                const int target = qBound(0, i + delta, todos.size() - 1);
                if (target == i) return;
                const QJsonValue v = todos.takeAt(i);
                todos.insert(target, v);
                c[QStringLiteral("todos")] = todos;
                cats[ci] = c;
                m_rawWrapper[QStringLiteral("categories")] = cats;
                saveBoardAtomically(m_rawWrapper);
                rebuildBoardViews();
                emit boardChanged();
                return;
            }
        }
    }
}

void MxNotesAndSyncEngine::convertTodoToNote(const QString& todoId) {
    QJsonArray cats = m_rawWrapper.value(QStringLiteral("categories")).toArray();
    for (int ci = 0; ci < cats.size(); ++ci) {
        QJsonObject c = cats[ci].toObject();
        if (c.value(QStringLiteral("id")).toString() != activeCategoryId()) continue;
        QJsonArray todos = c.value(QStringLiteral("todos")).toArray();
        for (int i = 0; i < todos.size(); ++i) {
            const QJsonObject t = todos[i].toObject();
            if (t.value(QStringLiteral("id")).toString() == todoId) {
                todos.removeAt(i);
                QJsonArray notes = c.value(QStringLiteral("notes")).toArray();
                QJsonObject n;
                n[QStringLiteral("id")] = QStringLiteral("note-") + QString::number(QDateTime::currentMSecsSinceEpoch());
                n[QStringLiteral("title")] = t.value(QStringLiteral("text")).toString();
                n[QStringLiteral("content")] = t.value(QStringLiteral("description")).toString();
                n[QStringLiteral("color")] = QStringLiteral("amber");
                n[QStringLiteral("attachments")] = t.value(QStringLiteral("attachments")).toArray();
                n[QStringLiteral("updatedAt")] = QDateTime::currentMSecsSinceEpoch();
                notes.prepend(n);
                c[QStringLiteral("todos")] = todos;
                c[QStringLiteral("notes")] = notes;
                cats[ci] = c;
                m_rawWrapper[QStringLiteral("categories")] = cats;
                saveBoardAtomically(m_rawWrapper);
                rebuildBoardViews();
                emit boardChanged();
                return;
            }
        }
    }
}

void MxNotesAndSyncEngine::convertNoteToTodo(const QString& noteId) {
    QJsonArray cats = m_rawWrapper.value(QStringLiteral("categories")).toArray();
    for (int ci = 0; ci < cats.size(); ++ci) {
        QJsonObject c = cats[ci].toObject();
        if (c.value(QStringLiteral("id")).toString() != activeCategoryId()) continue;
        QJsonArray notes = c.value(QStringLiteral("notes")).toArray();
        for (int i = 0; i < notes.size(); ++i) {
            const QJsonObject n = notes[i].toObject();
            if (n.value(QStringLiteral("id")).toString() == noteId) {
                notes.removeAt(i);
                QJsonArray todos = c.value(QStringLiteral("todos")).toArray();
                QJsonObject t;
                t[QStringLiteral("id")] = QStringLiteral("todo-") + QString::number(QDateTime::currentMSecsSinceEpoch());
                t[QStringLiteral("text")] = n.value(QStringLiteral("title")).toString().isEmpty()
                    ? n.value(QStringLiteral("content")).toString().left(80)
                    : n.value(QStringLiteral("title")).toString();
                t[QStringLiteral("description")] = n.value(QStringLiteral("content")).toString();
                t[QStringLiteral("done")] = false;
                t[QStringLiteral("important")] = false;
                t[QStringLiteral("attachments")] = n.value(QStringLiteral("attachments")).toArray();
                t[QStringLiteral("createdAt")] = QDateTime::currentMSecsSinceEpoch();
                todos.prepend(t);
                c[QStringLiteral("notes")] = notes;
                c[QStringLiteral("todos")] = todos;
                cats[ci] = c;
                m_rawWrapper[QStringLiteral("categories")] = cats;
                saveBoardAtomically(m_rawWrapper);
                rebuildBoardViews();
                emit boardChanged();
                return;
            }
        }
    }
}

} // namespace mx

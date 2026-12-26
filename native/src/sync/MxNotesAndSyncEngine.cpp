#include "os/MxLinuxUserContext.hpp"
#include <algorithm>
#include <QBuffer>
#include <QFileInfo>
#include <QImage>
#include <QUrl>
#include "sync/MxNotesAndSyncEngine.hpp"

#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QJsonArray>
#include <QJsonDocument>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QSaveFile>
#include <QUuid>

namespace mx {

MxNotesAndSyncEngine::MxNotesAndSyncEngine(MxSqliteVault* vault, QObject* parent)
    : QObject(parent)
    , m_vault(vault) {
    m_boardPath = resolveBoardFilePath();
    if (!m_boardPath.isEmpty() && QFile::exists(m_boardPath)) {
        m_watcher.addPath(m_boardPath);
    }
    connect(&m_watcher, &QFileSystemWatcher::fileChanged, this, [this](const QString& p) {
        if (QFile::exists(p) && !m_watcher.files().contains(p)) m_watcher.addPath(p);
        reloadBoard();
    });
    reloadBoard();
    probeAndFetchPiConversations();
}

QString MxNotesAndSyncEngine::resolveBoardFilePath() const {
    const QString h = QDir::homePath();
    const QStringList candidates = {
        MxLinuxUserContext::resolveUserOsStateFile(QStringLiteral("notes-todo-board.json")),
        h + QStringLiteral("/Matrixel-Heimat/users/romana/.os-state/notes-todo-board.json"),
        h + QStringLiteral("/Matrixel-Heimat/Gemeinsam/.os-state/notes-todo-board.json")
    };
    for (const QString& c : candidates) {
        if (QFile::exists(c)) return c;
    }
    return candidates.first();
}

void MxNotesAndSyncEngine::setActiveCategoryId(const QString& cid) {
    if (m_activeCatId == cid || cid.isEmpty()) return;
    m_activeCatId = cid;
    rebuildBoardViews();
    emit boardChanged();
}

void MxNotesAndSyncEngine::setTodoFilter(const QString& f) {
    if (m_todoFilter == f) return;
    m_todoFilter = f;
    rebuildBoardViews();
    emit boardChanged();
}

void MxNotesAndSyncEngine::setSearchQuery(const QString& q) {
    if (m_searchQuery == q) return;
    m_searchQuery = q;
    rebuildBoardViews();
    emit boardChanged();
}

void MxNotesAndSyncEngine::setNoteColorFilter(const QString& c) {
    if (m_noteColorFilter == c) return;
    m_noteColorFilter = c;
    rebuildBoardViews();
    emit boardChanged();
}

void MxNotesAndSyncEngine::reloadBoard() {
    QFile f(m_boardPath);
    if (!f.exists() || !f.open(QIODevice::ReadOnly)) {
        m_boardStatus = QStringLiteral("Noch keine Board-Datei gefunden.");
        emit boardChanged();
        return;
    }
    m_rawWrapper = QJsonDocument::fromJson(f.readAll()).object();
    rebuildBoardViews();
    emit boardChanged();
}

void MxNotesAndSyncEngine::rebuildBoardViews() {
    m_categories.clear();
    m_totalOpen = 0;
    m_activeTodos.clear();
    m_activeNotes.clear();
    m_activeOpenCount = 0;
    m_activeDoneCount = 0;

    const QJsonObject boardData = m_rawWrapper.contains(QStringLiteral("data"))
        ? m_rawWrapper.value(QStringLiteral("data")).toObject()
        : m_rawWrapper;
    const QJsonArray cats = boardData.value(QStringLiteral("categories")).toArray();
    const QString needle = m_searchQuery.trimmed().toLower();

    int totalOpenAll = 0;
    for (const QJsonValue& cv : cats) {
        const QJsonObject co = cv.toObject();
        const QString cid = co.value(QStringLiteral("id")).toString();
        if (cid.isEmpty()) continue;
        if (m_activeCatId.isEmpty()) m_activeCatId = cid;

        const QJsonArray cTodos = co.value(QStringLiteral("todos")).toArray();
        const QJsonArray cNotes = co.value(QStringLiteral("notes")).toArray();

        int openCount = 0;
        int doneCount = 0;
        for (const QJsonValue& tv : cTodos) {
            if (tv.toObject().value(QStringLiteral("done")).toBool(false)) ++doneCount;
            else { ++openCount; ++totalOpenAll; }
        }

        const bool aiVis = co.contains(QStringLiteral("aiVisible")) ? co.value(QStringLiteral("aiVisible")).toBool(true)
                                                                    : !co.value(QStringLiteral("aiLocked")).toBool(false);
        QVariantMap cm;
        cm.insert(QStringLiteral("id"), cid);
        cm.insert(QStringLiteral("name"), co.value(QStringLiteral("name")).toString());
        cm.insert(QStringLiteral("icon"), co.value(QStringLiteral("icon")).toString(QStringLiteral("📋")));
        cm.insert(QStringLiteral("aiVisible"), aiVis);
        cm.insert(QStringLiteral("openCount"), openCount);
        cm.insert(QStringLiteral("noteCount"), cNotes.size());
        m_categories.append(cm);

        if (cid == m_activeCatId) {
            m_activeCatName = co.value(QStringLiteral("name")).toString();
            m_activeCatAiVisible = aiVis;
            m_activeOpenCount = openCount;
            m_activeDoneCount = doneCount;

            for (const QJsonValue& tv : cTodos) {
                const QJsonObject to = tv.toObject();
                const QString txt = to.value(QStringLiteral("text")).toString();
                const QString desc = to.value(QStringLiteral("description")).toString();
                const bool done = to.value(QStringLiteral("done")).toBool(false);
                const bool imp = to.value(QStringLiteral("important")).toBool(false);

                if (m_todoFilter == QStringLiteral("important") && !imp) continue;
                if (m_todoFilter == QStringLiteral("open") && done) continue;
                if (m_todoFilter == QStringLiteral("done") && !done) continue;
                if (m_todoFilter == QStringLiteral("ideas") && !txt.contains(QStringLiteral("💡")) && !txt.toLower().contains(QStringLiteral("idee"))) continue;
                if (m_todoFilter == QStringLiteral("bugs") && !txt.toLower().contains(QStringLiteral("fehler")) && !txt.toLower().contains(QStringLiteral("bug"))) continue;
                if (m_todoFilter == QStringLiteral("tests") && !txt.toLower().contains(QStringLiteral("test"))) continue;
                if (!needle.isEmpty() && !txt.toLower().contains(needle) && !desc.toLower().contains(needle)) continue;

                QVariantMap tm;
                tm.insert(QStringLiteral("id"), to.value(QStringLiteral("id")).toString());
                tm.insert(QStringLiteral("text"), txt);
                tm.insert(QStringLiteral("description"), desc);
                tm.insert(QStringLiteral("done"), done);
                tm.insert(QStringLiteral("important"), imp);
                QVariantList tAtts;
                for (const QJsonValue& av : to.value(QStringLiteral("attachments")).toArray()) {
                    const QJsonObject ao = av.toObject();
                    QVariantMap am;
                    am.insert(QStringLiteral("id"), ao.value(QStringLiteral("id")).toString());
                    am.insert(QStringLiteral("name"), ao.value(QStringLiteral("name")).toString(QStringLiteral("Bild")));
                    am.insert(QStringLiteral("dataUrl"), ao.value(QStringLiteral("dataUrl")).toString());
                    if (!am.value(QStringLiteral("dataUrl")).toString().isEmpty()) tAtts.append(am);
                }
                tm.insert(QStringLiteral("attachments"), tAtts);
                m_activeTodos.append(tm);
            }

            for (const QJsonValue& nv : cNotes) {
                const QJsonObject no = nv.toObject();
                const QString title = no.value(QStringLiteral("title")).toString();
                const QString content = no.value(QStringLiteral("content")).toString();
                const QString color = no.value(QStringLiteral("color")).toString(QStringLiteral("amber"));
                const bool pinned = no.value(QStringLiteral("pinned")).toBool(false);

                if (m_noteColorFilter == QStringLiteral("pinned") && !pinned) continue;
                if (m_noteColorFilter != QStringLiteral("all") && m_noteColorFilter != QStringLiteral("pinned") && color != m_noteColorFilter) continue;
                if (!needle.isEmpty() && !title.toLower().contains(needle) && !content.toLower().contains(needle)) continue;

                QVariantMap nm;
                nm.insert(QStringLiteral("id"), no.value(QStringLiteral("id")).toString());
                nm.insert(QStringLiteral("title"), title);
                nm.insert(QStringLiteral("content"), content);
                nm.insert(QStringLiteral("color"), color);
                nm.insert(QStringLiteral("pinned"), pinned);
                QVariantList nAtts;
                for (const QJsonValue& av : no.value(QStringLiteral("attachments")).toArray()) {
                    const QJsonObject ao = av.toObject();
                    QVariantMap am;
                    am.insert(QStringLiteral("id"), ao.value(QStringLiteral("id")).toString());
                    am.insert(QStringLiteral("name"), ao.value(QStringLiteral("name")).toString(QStringLiteral("Bild")));
                    am.insert(QStringLiteral("dataUrl"), ao.value(QStringLiteral("dataUrl")).toString());
                    if (!am.value(QStringLiteral("dataUrl")).toString().isEmpty()) nAtts.append(am);
                }
                nm.insert(QStringLiteral("attachments"), nAtts);
                m_activeNotes.append(nm);
            }
        }
    }
    m_boardStatus = QStringLiteral("%1 Listen · %2 offene Aufgaben im gesamten Haus").arg(m_categories.size()).arg(totalOpenAll);
}

bool MxNotesAndSyncEngine::saveBoardAtomically(const QJsonObject& rootWrapper) {
    QDir().mkpath(QFileInfo(m_boardPath).absolutePath());
    QSaveFile sf(m_boardPath);
    if (!sf.open(QIODevice::WriteOnly)) return false;
    sf.write(QJsonDocument(rootWrapper).toJson(QJsonDocument::Indented));
    if (!sf.commit()) return false;
    m_rawWrapper = rootWrapper;
    rebuildBoardViews();
    emit boardChanged();
    return true;
}

static QJsonObject mutateActiveCat(QJsonObject wrapper, const QString& activeCatId, const std::function<void(QJsonObject&)>& fn) {
    const bool wrapped = wrapper.contains(QStringLiteral("data"));
    QJsonObject bd = wrapped ? wrapper.value(QStringLiteral("data")).toObject() : wrapper;
    QJsonArray cats = bd.value(QStringLiteral("categories")).toArray();
    for (int i = 0; i < cats.size(); ++i) {
        QJsonObject co = cats.at(i).toObject();
        if (co.value(QStringLiteral("id")).toString() == activeCatId) {
            fn(co);
            co.insert(QStringLiteral("updatedAt"), QDateTime::currentMSecsSinceEpoch());
            cats.replace(i, co);
            break;
        }
    }
    bd.insert(QStringLiteral("categories"), cats);
    bd.insert(QStringLiteral("updatedAt"), QDateTime::currentMSecsSinceEpoch());
    if (wrapped) {
        wrapper.insert(QStringLiteral("data"), bd);
        wrapper.insert(QStringLiteral("updatedAt"), QDateTime::currentMSecsSinceEpoch());
        return wrapper;
    }
    return bd;
}

void MxNotesAndSyncEngine::addCategory(const QString& name, const QString& icon) {
    const QString trimmed = name.trimmed();
    if (trimmed.isEmpty()) return;
    const bool wrapped = m_rawWrapper.contains(QStringLiteral("data"));
    QJsonObject bd = wrapped ? m_rawWrapper.value(QStringLiteral("data")).toObject() : m_rawWrapper;
    QJsonArray cats = bd.value(QStringLiteral("categories")).toArray();
    const QString nid = QStringLiteral("cat_") + QUuid::createUuid().toString(QUuid::Id128).left(10);
    QJsonObject co;
    co.insert(QStringLiteral("id"), nid);
    co.insert(QStringLiteral("name"), trimmed);
    co.insert(QStringLiteral("icon"), icon.isEmpty() ? QStringLiteral("✨") : icon);
    co.insert(QStringLiteral("aiVisible"), true);
    co.insert(QStringLiteral("todos"), QJsonArray{});
    co.insert(QStringLiteral("notes"), QJsonArray{});
    co.insert(QStringLiteral("updatedAt"), QDateTime::currentMSecsSinceEpoch());
    cats.append(co);
    bd.insert(QStringLiteral("categories"), cats);
    QJsonObject w = m_rawWrapper;
    if (wrapped) w.insert(QStringLiteral("data"), bd); else w = bd;
    m_activeCatId = nid;
    saveBoardAtomically(w);
}

void MxNotesAndSyncEngine::toggleActiveCategoryAiLock() {
    saveBoardAtomically(mutateActiveCat(m_rawWrapper, m_activeCatId, [](QJsonObject& co) {
        const bool cur = co.contains(QStringLiteral("aiVisible")) ? co.value(QStringLiteral("aiVisible")).toBool(true) : true;
        co.insert(QStringLiteral("aiVisible"), !cur);
    }));
}

void MxNotesAndSyncEngine::toggleTodoDone(const QString& todoId) {
    saveBoardAtomically(mutateActiveCat(m_rawWrapper, m_activeCatId, [&](QJsonObject& co) {
        QJsonArray arr = co.value(QStringLiteral("todos")).toArray();
        for (int i = 0; i < arr.size(); ++i) {
            QJsonObject o = arr.at(i).toObject();
            if (o.value(QStringLiteral("id")).toString() == todoId) {
                o.insert(QStringLiteral("done"), !o.value(QStringLiteral("done")).toBool(false));
                o.insert(QStringLiteral("updatedAt"), QDateTime::currentMSecsSinceEpoch());
                arr.replace(i, o);
                break;
            }
        }
        co.insert(QStringLiteral("todos"), arr);
    }));
}

void MxNotesAndSyncEngine::toggleTodoImportant(const QString& todoId) {
    saveBoardAtomically(mutateActiveCat(m_rawWrapper, m_activeCatId, [&](QJsonObject& co) {
        QJsonArray arr = co.value(QStringLiteral("todos")).toArray();
        for (int i = 0; i < arr.size(); ++i) {
            QJsonObject o = arr.at(i).toObject();
            if (o.value(QStringLiteral("id")).toString() == todoId) {
                o.insert(QStringLiteral("important"), !o.value(QStringLiteral("important")).toBool(false));
                arr.replace(i, o);
                break;
            }
        }
        co.insert(QStringLiteral("todos"), arr);
    }));
}


void MxNotesAndSyncEngine::addTodo(const QString& text, bool important, const QString& description) {
    const QString trimmed = text.trimmed();
    if (trimmed.isEmpty()) return;
    saveBoardAtomically(mutateActiveCat(m_rawWrapper, m_activeCatId, [&](QJsonObject& co) {
        QJsonArray arr = co.value(QStringLiteral("todos")).toArray();
        QJsonObject o;
        o.insert(QStringLiteral("id"), QStringLiteral("td_") + QUuid::createUuid().toString(QUuid::Id128).left(10));
        o.insert(QStringLiteral("text"), trimmed);
        if (!description.trimmed().isEmpty()) o.insert(QStringLiteral("description"), description.trimmed());
        o.insert(QStringLiteral("done"), false);
        o.insert(QStringLiteral("important"), important);
        o.insert(QStringLiteral("createdAt"), QDateTime::currentMSecsSinceEpoch());
        o.insert(QStringLiteral("updatedAt"), QDateTime::currentMSecsSinceEpoch());
        arr.prepend(o);
        co.insert(QStringLiteral("todos"), arr);
    }));
}

void MxNotesAndSyncEngine::updateTodo(const QString& todoId, const QString& text, const QString& description) {
    const QString trimmed = text.trimmed();
    if (todoId.isEmpty() || trimmed.isEmpty()) return;
    saveBoardAtomically(mutateActiveCat(m_rawWrapper, m_activeCatId, [&](QJsonObject& co) {
        QJsonArray arr = co.value(QStringLiteral("todos")).toArray();
        for (int i = 0; i < arr.size(); ++i) {
            QJsonObject o = arr.at(i).toObject();
            if (o.value(QStringLiteral("id")).toString() == todoId) {
                o.insert(QStringLiteral("text"), trimmed);
                o.insert(QStringLiteral("description"), description.trimmed());
                o.insert(QStringLiteral("updatedAt"), QDateTime::currentMSecsSinceEpoch());
                arr.replace(i, o);
                break;
            }
        }
        co.insert(QStringLiteral("todos"), arr);
    }));
}

} // namespace mx

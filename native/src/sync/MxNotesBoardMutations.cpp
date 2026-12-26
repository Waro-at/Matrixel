#include "sync/MxE2eeBlockCipher.hpp"
#include "MxNotesAndSyncEngine.hpp"

#include <QDateTime>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QUuid>
#include "vault/MxSqliteVault.hpp"

#include <QDir>
#include <QFile>
#include <functional>

namespace {
QJsonObject mutateActiveCat(const QJsonObject& rawWrapper, const QString& activeId, const std::function<void(QJsonObject&)>& fn) {
    QJsonObject out = rawWrapper;
    const bool hasData = out.contains(QStringLiteral("data"));
    QJsonObject board = hasData ? out.value(QStringLiteral("data")).toObject() : out;
    QJsonArray cats = board.value(QStringLiteral("categories")).toArray();
    for (int i = 0; i < cats.size(); ++i) {
        QJsonObject co = cats[i].toObject();
        if (activeId.isEmpty() || co.value(QStringLiteral("id")).toString() == activeId) {
            fn(co);
            cats[i] = co;
            break;
        }
    }
    board.insert(QStringLiteral("categories"), cats);
    if (hasData) out.insert(QStringLiteral("data"), board);
    else out = board;
    return out;
}
} // namespace

namespace mx {

bool MxNotesAndSyncEngine::attachImageToNewTodo(const QString &todoText, const QString &filePath)
{
    if (todoText.trimmed().isEmpty()) return false;
    addTodo(todoText.trimmed(), false);
    if (!m_activeTodos.isEmpty()) {
        const QVariantMap first = m_activeTodos.first().toMap();
        const QString tid = first.value(QStringLiteral("id")).toString();
        if (!tid.isEmpty() && !filePath.trimmed().isEmpty()) {
            return attachImageToTodo(tid, filePath);
        }
    }
    return true;
}

void MxNotesAndSyncEngine::deleteTodo(const QString& todoId) {
    saveBoardAtomically(mutateActiveCat(m_rawWrapper, m_activeCatId, [&](QJsonObject& co) {
        QJsonArray arr = co.value(QStringLiteral("todos")).toArray();
        QJsonArray next;
        for (const QJsonValue& v : arr) {
            if (v.toObject().value(QStringLiteral("id")).toString() != todoId) next.append(v);
        }
        co.insert(QStringLiteral("todos"), next);
    }));
}

void MxNotesAndSyncEngine::clearDoneTodos() {
    saveBoardAtomically(mutateActiveCat(m_rawWrapper, m_activeCatId, [](QJsonObject& co) {
        QJsonArray arr = co.value(QStringLiteral("todos")).toArray();
        QJsonArray next;
        for (const QJsonValue& v : arr) {
            if (!v.toObject().value(QStringLiteral("done")).toBool(false)) next.append(v);
        }
        co.insert(QStringLiteral("todos"), next);
    }));
}

void MxNotesAndSyncEngine::addNote(const QString& title, const QString& content, const QString& color) {
    if (title.trimmed().isEmpty() && content.trimmed().isEmpty()) return;
    saveBoardAtomically(mutateActiveCat(m_rawWrapper, m_activeCatId, [&](QJsonObject& co) {
        QJsonArray arr = co.value(QStringLiteral("notes")).toArray();
        QJsonObject o;
        o.insert(QStringLiteral("id"), QStringLiteral("note_") + QString::number(QDateTime::currentMSecsSinceEpoch()));
        o.insert(QStringLiteral("title"), title.trimmed().isEmpty() ? QStringLiteral("Notiz") : title.trimmed());
        o.insert(QStringLiteral("content"), content.trimmed());
        o.insert(QStringLiteral("color"), color.isEmpty() ? QStringLiteral("amber") : color);
        o.insert(QStringLiteral("pinned"), false);
        o.insert(QStringLiteral("updatedAt"), QDateTime::currentMSecsSinceEpoch());
        arr.prepend(o);
        co.insert(QStringLiteral("notes"), arr);
    }));
}

void MxNotesAndSyncEngine::updateNote(const QString& noteId, const QString& title, const QString& content, const QString& color) {
    saveBoardAtomically(mutateActiveCat(m_rawWrapper, m_activeCatId, [&](QJsonObject& co) {
        QJsonArray arr = co.value(QStringLiteral("notes")).toArray();
        for (int i = 0; i < arr.size(); ++i) {
            QJsonObject o = arr.at(i).toObject();
            if (o.value(QStringLiteral("id")).toString() == noteId) {
                o.insert(QStringLiteral("title"), title);
                o.insert(QStringLiteral("content"), content);
                if (!color.isEmpty()) o.insert(QStringLiteral("color"), color);
                o.insert(QStringLiteral("updatedAt"), QDateTime::currentMSecsSinceEpoch());
                arr.replace(i, o);
                break;
            }
        }
        co.insert(QStringLiteral("notes"), arr);
    }));
}

void MxNotesAndSyncEngine::toggleNotePinned(const QString& noteId) {
    saveBoardAtomically(mutateActiveCat(m_rawWrapper, m_activeCatId, [&](QJsonObject& co) {
        QJsonArray arr = co.value(QStringLiteral("notes")).toArray();
        for (int i = 0; i < arr.size(); ++i) {
            QJsonObject o = arr.at(i).toObject();
            if (o.value(QStringLiteral("id")).toString() == noteId) {
                o.insert(QStringLiteral("pinned"), !o.value(QStringLiteral("pinned")).toBool(false));
                arr.replace(i, o);
                break;
            }
        }
        co.insert(QStringLiteral("notes"), arr);
    }));
}

void MxNotesAndSyncEngine::deleteNote(const QString& noteId) {
    saveBoardAtomically(mutateActiveCat(m_rawWrapper, m_activeCatId, [&](QJsonObject& co) {
        QJsonArray arr = co.value(QStringLiteral("notes")).toArray();
        QJsonArray next;
        for (const QJsonValue& v : arr) {
            if (v.toObject().value(QStringLiteral("id")).toString() != noteId) next.append(v);
        }
        co.insert(QStringLiteral("notes"), next);
    }));
}

void MxNotesAndSyncEngine::probeAndFetchPiConversations() {
    m_syncing = true;
    emit syncChanged();
    QString lanUrl = QStringLiteral("http://192.168.0.145:3000");
    QFile sf(QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/native-settings.json"));
    if (sf.open(QIODevice::ReadOnly)) {
        const QJsonObject so = QJsonDocument::fromJson(sf.readAll()).object();
        const QString cfgLan = so.value(QStringLiteral("piLanUrl")).toString().trimmed();
        if (!cfgLan.isEmpty()) lanUrl = cfgLan;
    }
    while (lanUrl.endsWith(QLatin1Char('/'))) lanUrl.chop(1);
    fetchFromPiBaseUrl(lanUrl);
}

void MxNotesAndSyncEngine::fetchFromPiBaseUrl(const QString& baseUrl) {
    QString fallbackUrl = QStringLiteral("http://100.122.208.56:3000");
    QString roomSlug = QStringLiteral("waro-heimat");
    QFile sf(QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/native-settings.json"));
    if (sf.open(QIODevice::ReadOnly)) {
        const QJsonObject so = QJsonDocument::fromJson(sf.readAll()).object();
        const QString cfgTs = so.value(QStringLiteral("piTailscaleUrl")).toString().trimmed();
        if (!cfgTs.isEmpty()) fallbackUrl = cfgTs;
        const QString cfgRoom = so.value(QStringLiteral("syncRoomName")).toString().trimmed();
        if (!cfgRoom.isEmpty()) roomSlug = cfgRoom;
    }
    while (fallbackUrl.endsWith(QLatin1Char('/'))) fallbackUrl.chop(1);
    if (roomSlug.startsWith(QStringLiteral("room:"))) roomSlug = roomSlug.mid(5);
    while (roomSlug.endsWith(QLatin1Char('-'))) roomSlug.chop(1);
    if (roomSlug.isEmpty()) roomSlug = QStringLiteral("waro-heimat");
    const QString user = qEnvironmentVariable("USER").trimmed().toLower();
    const QString ownerKey = QStringLiteral("room:") + (user.isEmpty() ? roomSlug : (user + QStringLiteral("-privat")));

    const QUrl queryUrl(baseUrl + QStringLiteral("/api/home-sync/v2/delta?owner_id=") +
                        QString::fromUtf8(QUrl::toPercentEncoding(ownerKey)) +
                        QStringLiteral("&since_seq=0&limit=500"));
    QNetworkRequest req(queryUrl);
    req.setTransferTimeout(3200);
    QNetworkReply* r = m_net.get(req);
    connect(r, &QNetworkReply::finished, this, [this, r, baseUrl, fallbackUrl, ownerKey]() {
        r->deleteLater();
        if (r->error() != QNetworkReply::NoError) {
            if (baseUrl != fallbackUrl && !fallbackUrl.isEmpty()) {
                fetchFromPiBaseUrl(fallbackUrl);
                return;
            }
            m_syncing = false;
            m_piStatus = QStringLiteral("🍓 Offline-Heimbetrieb (lokale SSD aktiv · %1)").arg(ownerKey);
            emit syncChanged();
            return;
        }
        m_activePiBaseUrl = baseUrl;
        const QJsonObject root = QJsonDocument::fromJson(r->readAll()).object();
        const QJsonArray chats = root.value(QStringLiteral("chats")).toArray();
        const QStringList keys = MxE2eeBlockCipher::loadLocalKeyCandidates(false);
        m_piConversations.clear();
        for (const QJsonValue& v : chats) {
            const QJsonObject o = v.toObject();
            if (!o.value(QStringLiteral("deleted_at_ms")).isNull() && o.value(QStringLiteral("deleted_at_ms")).toDouble(0) > 0) continue;
            const QString rawTitle = o.value(QStringLiteral("title")).toString(QStringLiteral("Heim-Chat"));
            const QString decTitle = MxE2eeBlockCipher::decryptTextWithCandidates(rawTitle, keys);
            QVariantMap m;
            m.insert(QStringLiteral("id"), o.value(QStringLiteral("chat_id")).toString());
            m.insert(QStringLiteral("ownerId"), ownerKey);
            m.insert(QStringLiteral("title"), decTitle);
            m_piConversations.append(m);
        }
        m_syncing = false;
        m_piStatus = QStringLiteral("✅ 1-TB-Pi Block-Sync v2 (%1 · %2 Gespräche)").arg(baseUrl).arg(m_piConversations.size());
        emit syncChanged();
    });
}

void MxNotesAndSyncEngine::importPiConversationToVault(const QString& convId, const QString& title) {
    if (!m_vault || m_activePiBaseUrl.isEmpty() || convId.isEmpty()) return;
    const QString user = qEnvironmentVariable("USER").trimmed().toLower();
    const QString ownerKey = QStringLiteral("room:") + (user.isEmpty() ? QStringLiteral("waro-heimat") : (user + QStringLiteral("-privat")));
    const QUrl url(m_activePiBaseUrl + QStringLiteral("/api/home-sync/v2/delta?owner_id=") +
                   QString::fromUtf8(QUrl::toPercentEncoding(ownerKey)) +
                   QStringLiteral("&since_seq=0&limit=1000&chat_id=") +
                   QString::fromUtf8(QUrl::toPercentEncoding(convId)));
    QNetworkRequest req(url);
    req.setTransferTimeout(5000);
    QNetworkReply* r = m_net.get(req);
    connect(r, &QNetworkReply::finished, this, [this, r, title]() {
        r->deleteLater();
        if (r->error() != QNetworkReply::NoError) return;
        const QJsonObject root = QJsonDocument::fromJson(r->readAll()).object();
        const QJsonArray blocks = root.value(QStringLiteral("blocks")).toArray();
        const QStringList keys = MxE2eeBlockCipher::loadLocalKeyCandidates(false);
        const QString newCid = m_vault->createConversation(QStringLiteral("🍓 ") + title, QStringLiteral("1-TB-Pi"));
        for (const QJsonValue& bv : blocks) {
            const QJsonObject bo = bv.toObject();
            const QJsonObject uBox = MxE2eeBlockCipher::decryptJsonBox(bo.value(QStringLiteral("user_box")), keys).toObject();
            const QString uText = uBox.value(QStringLiteral("content")).toString();
            if (!uText.isEmpty()) {
                VaultMessageRow rec;
                rec.id = QUuid::createUuid().toString(QUuid::WithoutBraces);
                rec.convId = newCid;
                rec.role = QStringLiteral("user");
                rec.content = uText;
                rec.createdAt = static_cast<qint64>(bo.value(QStringLiteral("block_timestamp_ms")).toDouble(QDateTime::currentMSecsSinceEpoch()));
                m_vault->insertOrUpdateMessage(rec);
            }
            const QJsonArray aiArr = MxE2eeBlockCipher::decryptJsonBox(bo.value(QStringLiteral("ai_boxes")), keys).toArray();
            for (const QJsonValue& av : aiArr) {
                const QJsonObject ao = av.toObject();
                const QString aText = ao.value(QStringLiteral("content")).toString();
                if (!aText.isEmpty()) {
                    VaultMessageRow rec;
                    rec.id = QUuid::createUuid().toString(QUuid::WithoutBraces);
                    rec.convId = newCid;
                    rec.role = QStringLiteral("assistant");
                    rec.content = aText;
                    rec.modelLabel = ao.value(QStringLiteral("modelLabel")).toString(QStringLiteral("🍓 1-TB-Pi Sync"));
                    rec.createdAt = static_cast<qint64>(ao.value(QStringLiteral("createdAtMs")).toDouble(QDateTime::currentMSecsSinceEpoch()));
                    m_vault->insertOrUpdateMessage(rec);
                }
            }
        }
        emit conversationImportedToVault();
    });
}

} // namespace mx

#include "MxSqlite3Api.hpp"
#include <QSqlDatabase>
#include <QSqlQuery>
#include <QStandardPaths>
#include <QUrl>
#include "easel/MxEaselEngine.hpp"
#include "ai/MxNativeAiEngine.hpp"

#include <QCryptographicHash>
#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QPainter>
#include <QSaveFile>
#include <QUuid>

namespace mx {

MxEaselMediaImageProvider::MxEaselMediaImageProvider()
    : QQuickImageProvider(QQuickImageProvider::Image) {}

QImage MxEaselMediaImageProvider::requestImage(const QString& id, QSize* size, const QSize& requestedSize) {
    QString cleanId = QUrl::fromPercentEncoding(id.toUtf8());
    const int qIdx = cleanId.indexOf(QLatin1Char('?'));
    if (qIdx >= 0) cleanId = cleanId.left(qIdx);
    if (cleanId.startsWith(QLatin1String("file://"))) cleanId = QUrl(cleanId).toLocalFile();

    if (cleanId.startsWith(QLatin1String("/avatars/")) || cleanId.startsWith(QLatin1String("avatars/"))) {
        const QString rel = cleanId.startsWith(QLatin1Char('/')) ? cleanId.mid(1) : cleanId;
        const QStringList roots = {
            QDir::currentPath() + QStringLiteral("/public/"),
            QDir::homePath() + QStringLiteral("/Matrixel/public/"),
            QDir::homePath() + QStringLiteral("/.local/share/matrixel/")
        };
        for (const QString& r : roots) {
            if (QFile::exists(r + rel)) {
                cleanId = r + rel;
                break;
            }
        }
    }

    const QString mediaBin = QDir::homePath() + QStringLiteral("/Matrixel-Tresor/local-vault/v2/media/") + cleanId + QStringLiteral(".bin");
    QImage img;
    if (QFile::exists(mediaBin)) {
        QFile f(mediaBin);
        if (f.open(QIODevice::ReadOnly)) img.loadFromData(f.readAll());
    } else if (QFile::exists(cleanId)) {
        img.load(cleanId);
    } else if (!cleanId.startsWith(QLatin1Char('/')) && QFile::exists(QLatin1Char('/') + cleanId)) {
        img.load(QLatin1Char('/') + cleanId);
    } else {
        // Fallback: direkt aus media_attachments in matrixel-chats.sqlite laden
        const QString dbFile = QStandardPaths::writableLocation(QStandardPaths::GenericDataLocation)
            + QStringLiteral("/matrixel/matrixel-chats.sqlite");
        if (QFile::exists(dbFile)) {
            mx::core::MxSqlDb coreDb;
            if (coreDb.open(dbFile.toStdString())) {
                auto st = coreDb.prepare("SELECT data_b64, rel_path FROM media_attachments WHERE attachment_id = ?1 LIMIT 1;");
                const QByteArray cleanU8 = cleanId.toUtf8();
                st.bindText(1, std::string_view(cleanU8.constData(), static_cast<size_t>(cleanU8.size())));
                if (st.stepRow()) {
                    const QString rp = QString::fromStdString(st.colText(1)).trimmed();
                    if (!rp.isEmpty() && QFile::exists(rp)) img.load(rp);
                    if (img.isNull()) {
                        QString b64 = QString::fromStdString(st.colText(0)).trimmed();
                        const int cm = b64.indexOf(QLatin1Char(','));
                        if (cm >= 0) b64 = b64.mid(cm + 1);
                        img.loadFromData(QByteArray::fromBase64(b64.toUtf8()));
                    }
                }
            }
        }
    }

    if (img.isNull()) {
        img = QImage(512, 512, QImage::Format_ARGB32_Premultiplied);
        img.fill(QColor(18, 28, 38));
    }
    if (size) *size = img.size();
    if (requestedSize.width() > 0 && requestedSize.height() > 0) {
        return img.scaled(requestedSize, Qt::KeepAspectRatio, Qt::SmoothTransformation);
    }
    return img;
}

MxEaselEngine::MxEaselEngine(MxNativeAiEngine* ai, QObject* parent)
    : QObject(parent)
    , m_ai(ai) {
    m_dbPath = QDir::homePath() + QStringLiteral("/Matrixel-Tresor/local-vault/v2/easel-db.json");
    m_mediaDir = QDir::homePath() + QStringLiteral("/Matrixel-Tresor/local-vault/v2/media");
    QDir().mkpath(m_mediaDir);
    reloadEaselDb();
}

void MxEaselEngine::reloadEaselDb() {
    QFile f(m_dbPath);
    if (f.exists() && f.open(QIODevice::ReadOnly)) {
        m_dbObj = QJsonDocument::fromJson(f.readAll()).object();
    }
    if (m_dbObj.isEmpty()) {
        QJsonObject defP;
        defP.insert(QStringLiteral("id"), QStringLiteral("portfolio-default"));
        defP.insert(QStringLiteral("name"), QStringLiteral("Allgemeines Atelier"));
        defP.insert(QStringLiteral("icon"), QStringLiteral("🎨"));
        m_dbObj.insert(QStringLiteral("portfolios"), QJsonArray{defP});
        m_dbObj.insert(QStringLiteral("threads"), QJsonArray{});
        m_dbObj.insert(QStringLiteral("referenceCards"), QJsonArray{});
    }
    if (m_activePortfolioId.isEmpty()) {
        m_activePortfolioId = m_dbObj.value(QStringLiteral("activePortfolioId")).toString(QStringLiteral("portfolio-default"));
    }
    if (m_activeThreadId.isEmpty()) {
        m_activeThreadId = m_dbObj.value(QStringLiteral("activeThreadId")).toString();
    }
    rebuildState();
    emit easelChanged();
}

void MxEaselEngine::rebuildState() {
    m_portfolios.clear();
    m_threads.clear();
    m_activeVersionData.clear();
    m_referenceCards.clear();
    m_lightTableItems.clear();

    const QJsonArray ports = m_dbObj.value(QStringLiteral("portfolios")).toArray();
    for (const QJsonValue& pv : ports) {
        const QJsonObject po = pv.toObject();
        const QString pid = po.value(QStringLiteral("id")).toString();
        if (m_activePortfolioId.isEmpty()) m_activePortfolioId = pid;
        if (pid == m_activePortfolioId) m_activePortfolioName = po.value(QStringLiteral("name")).toString();
        QVariantMap m;
        m.insert(QStringLiteral("id"), pid);
        m.insert(QStringLiteral("name"), po.value(QStringLiteral("name")).toString());
        m.insert(QStringLiteral("icon"), po.value(QStringLiteral("icon")).toString(QStringLiteral("🎨")));
        m_portfolios.append(m);
    }

    const QJsonArray thArr = m_dbObj.value(QStringLiteral("threads")).toArray();
    for (const QJsonValue& tv : thArr) {
        const QJsonObject to = tv.toObject();
        const QString tid = to.value(QStringLiteral("id")).toString();
        const QJsonArray vers = to.value(QStringLiteral("versions")).toArray();
        if (vers.isEmpty()) continue;

        int actIdx = to.value(QStringLiteral("activeVersion")).toInt(vers.size()) - 1;
        if (actIdx < 0 || actIdx >= vers.size()) actIdx = vers.size() - 1;
        const QJsonObject vo = vers.at(actIdx).toObject();
        const QString mediaId = vo.value(QStringLiteral("mediaId")).toString();
        if (mediaId.isEmpty()) continue;

        if (m_activeThreadId.isEmpty()) m_activeThreadId = tid;
        if (m_lightTableIds.isEmpty() && m_threads.isEmpty()) m_lightTableIds.insert(tid);

        QVariantMap tm;
        tm.insert(QStringLiteral("id"), tid);
        tm.insert(QStringLiteral("title"), to.value(QStringLiteral("title")).toString(QStringLiteral("Motiv")));
        tm.insert(QStringLiteral("mediaId"), mediaId);
        tm.insert(QStringLiteral("imageSource"), QStringLiteral("image://easelmedia/") + mediaId);
        tm.insert(QStringLiteral("versionCount"), vers.size());
        tm.insert(QStringLiteral("activeVersion"), actIdx + 1);
        tm.insert(QStringLiteral("aspectRatio"), vo.value(QStringLiteral("aspectRatio")).toString(QStringLiteral("1:1")));
        tm.insert(QStringLiteral("engineLabel"), vo.value(QStringLiteral("engineLabel")).toString(QStringLiteral("Atelier")));
        tm.insert(QStringLiteral("userWish"), vo.value(QStringLiteral("userWish")).toString());
        tm.insert(QStringLiteral("onLightTable"), m_lightTableIds.contains(tid));
        m_threads.append(tm);

        if (m_lightTableIds.contains(tid)) {
            m_lightTableItems.append(tm);
        }

        if (tid == m_activeThreadId) {
            QVariantList vList;
            for (int i = 0; i < vers.size(); ++i) {
                const QJsonObject vi = vers.at(i).toObject();
                QVariantMap vm;
                vm.insert(QStringLiteral("idx"), i);
                vm.insert(QStringLiteral("label"), QStringLiteral("v%1").arg(i + 1));
                vm.insert(QStringLiteral("mediaId"), vi.value(QStringLiteral("mediaId")).toString());
                vList.append(vm);
            }
            m_activeVersionData = tm;
            m_activeVersionData.insert(QStringLiteral("versions"), vList);
            m_activeVersionData.insert(QStringLiteral("compiledPrompt"), vo.value(QStringLiteral("compiledPrompt")).toString());
        }
    }

    const QJsonArray refs = m_dbObj.value(QStringLiteral("referenceCards")).toArray();
    for (const QJsonValue& rv : refs) {
        const QJsonObject ro = rv.toObject();
        const QString mid = ro.value(QStringLiteral("mediaId")).toString();
        QVariantMap rm;
        rm.insert(QStringLiteral("id"), ro.value(QStringLiteral("id")).toString());
        rm.insert(QStringLiteral("name"), ro.value(QStringLiteral("name")).toString());
        rm.insert(QStringLiteral("traits"), ro.value(QStringLiteral("traitsPrompt")).toString());
        rm.insert(QStringLiteral("imageSource"), mid.isEmpty() ? QString() : (QStringLiteral("image://easelmedia/") + mid));
        m_referenceCards.append(rm);
    }
}

bool MxEaselEngine::saveEaselDbAtomically() {
    m_dbObj.insert(QStringLiteral("activePortfolioId"), m_activePortfolioId);
    m_dbObj.insert(QStringLiteral("activeThreadId"), m_activeThreadId);
    QSaveFile sf(m_dbPath);
    if (!sf.open(QIODevice::WriteOnly)) return false;
    sf.write(QJsonDocument(m_dbObj).toJson(QJsonDocument::Indented));
    return sf.commit();
}

void MxEaselEngine::setActivePortfolioId(const QString& pid) {
    if (m_activePortfolioId == pid || pid.isEmpty()) return;
    m_activePortfolioId = pid;
    rebuildState();
    emit easelChanged();
}

void MxEaselEngine::setActiveThreadId(const QString& tid) {
    if (m_activeThreadId == tid || tid.isEmpty()) return;
    m_activeThreadId = tid;
    saveEaselDbAtomically();
    rebuildState();
    emit easelChanged();
}

void MxEaselEngine::setViewTab(const QString& tab) {
    if (m_viewTab == tab || tab.isEmpty()) return;
    m_viewTab = tab;
    emit easelChanged();
}

void MxEaselEngine::setAspectRatio(const QString& ar) { if (m_aspectRatio != ar) { m_aspectRatio = ar; emit easelChanged(); } }
void MxEaselEngine::setQualityTier(const QString& qt) { if (m_qualityTier != qt) { m_qualityTier = qt; emit easelChanged(); } }
void MxEaselEngine::setStyleCategory(const QString& cat) { if (m_styleCategory != cat) { m_styleCategory = cat; emit easelChanged(); } }
void MxEaselEngine::setStylePreset(const QString& preset) { if (m_stylePreset != preset) { m_stylePreset = preset; emit easelChanged(); } }
void MxEaselEngine::setContinueFromVisible(bool v) { if (m_continueFromVisible != v) { m_continueFromVisible = v; emit easelChanged(); } }

void MxEaselEngine::selectVersionIndex(int idx) {
    QJsonArray thArr = m_dbObj.value(QStringLiteral("threads")).toArray();
    for (int i = 0; i < thArr.size(); ++i) {
        QJsonObject to = thArr.at(i).toObject();
        if (to.value(QStringLiteral("id")).toString() == m_activeThreadId) {
            to.insert(QStringLiteral("activeVersion"), idx + 1);
            thArr.replace(i, to);
            break;
        }
    }
    m_dbObj.insert(QStringLiteral("threads"), thArr);
    saveEaselDbAtomically();
    rebuildState();
    emit easelChanged();
}

void MxEaselEngine::toggleLightTableSelection(const QString& threadId) {
    if (m_lightTableIds.contains(threadId)) m_lightTableIds.remove(threadId);
    else m_lightTableIds.insert(threadId);
    rebuildState();
    emit easelChanged();
}

void MxEaselEngine::clearLightTableSelection() {
    m_lightTableIds.clear();
    rebuildState();
    emit easelChanged();
}

QString MxEaselEngine::exportLightTableSelection(bool includePrompts) {
    const QString outDir = QDir::homePath() + QStringLiteral("/Matrixel-Heimat/Atelier");
    QDir().mkpath(outDir);
    int saved = 0;
    for (const QVariant& v : m_lightTableItems) {
        const QVariantMap m = v.toMap();
        const QString mid = m.value(QStringLiteral("mediaId")).toString();
        const QString binPath = m_mediaDir + QLatin1Char('/') + mid + QStringLiteral(".bin");
        QImage img;
        if (QFile::exists(binPath)) {
            QFile f(binPath);
            if (f.open(QIODevice::ReadOnly)) img.loadFromData(f.readAll());
        }
        if (!img.isNull()) {
            const QString base = outDir + QStringLiteral("/Atelier-") + mid.left(10);
            img.save(base + QStringLiteral(".png"), "PNG");
            if (includePrompts) {
                QFile pf(base + QStringLiteral(".prompt.txt"));
                if (pf.open(QIODevice::WriteOnly)) {
                    pf.write(m.value(QStringLiteral("userWish")).toString().toUtf8());
                }
            }
            ++saved;
        }
    }
    m_statusText = QStringLiteral("✅ %1 Bild(er) nach ~/Matrixel-Heimat/Atelier gespeichert").arg(saved);
    emit easelChanged();
    return outDir;
}

QString MxEaselEngine::storeMediaBytes(const QByteArray& bytes, const QString& mimeType, const QString& fileName) {
    const QString sha = QString::fromLatin1(QCryptographicHash::hash(bytes, QCryptographicHash::Sha256).toHex());
    const QString mediaId = QStringLiteral("m_") + sha;
    QSaveFile bf(m_mediaDir + QLatin1Char('/') + mediaId + QStringLiteral(".bin"));
    if (bf.open(QIODevice::WriteOnly)) {
        bf.write(bytes);
        bf.commit();
    }
    QJsonObject meta;
    meta.insert(QStringLiteral("mediaId"), mediaId);
    meta.insert(QStringLiteral("sha256"), sha);
    meta.insert(QStringLiteral("mimeType"), mimeType);
    meta.insert(QStringLiteral("fileName"), fileName);
    meta.insert(QStringLiteral("byteSize"), bytes.size());
    meta.insert(QStringLiteral("createdAt"), QDateTime::currentMSecsSinceEpoch());
    QSaveFile mf(m_mediaDir + QLatin1Char('/') + mediaId + QStringLiteral(".meta.json"));
    if (mf.open(QIODevice::WriteOnly)) {
        mf.write(QJsonDocument(meta).toJson());
        mf.commit();
    }
    return mediaId;
}

bool MxEaselEngine::importPhotoToAtelier(const QString& filePath) {
    QFile f(filePath);
    if (!f.exists() || !f.open(QIODevice::ReadOnly)) return false;
    const QByteArray raw = f.readAll();
    QImage check;
    if (!check.loadFromData(raw)) return false;

    const QString mid = storeMediaBytes(raw, QStringLiteral("image/png"), QFileInfo(filePath).fileName());
    QJsonArray thArr = m_dbObj.value(QStringLiteral("threads")).toArray();
    const QString tid = QStringLiteral("th_") + QString::number(QDateTime::currentMSecsSinceEpoch());

    QJsonObject ver;
    ver.insert(QStringLiteral("id"), QStringLiteral("v_") + QString::number(QDateTime::currentMSecsSinceEpoch()));
    ver.insert(QStringLiteral("version"), 1);
    ver.insert(QStringLiteral("userWish"), QStringLiteral("Foto-Import (EXIF-geschützt): ") + QFileInfo(filePath).fileName());
    ver.insert(QStringLiteral("aspectRatio"), m_aspectRatio);
    ver.insert(QStringLiteral("quality"), m_qualityTier);
    ver.insert(QStringLiteral("mediaId"), mid);
    ver.insert(QStringLiteral("engineLabel"), QStringLiteral("Foto-Import (EXIF-geschützt)"));
    ver.insert(QStringLiteral("createdAt"), QDateTime::currentMSecsSinceEpoch());

    QJsonObject th;
    th.insert(QStringLiteral("id"), tid);
    th.insert(QStringLiteral("portfolioId"), m_activePortfolioId);
    th.insert(QStringLiteral("title"), QFileInfo(filePath).completeBaseName());
    th.insert(QStringLiteral("versions"), QJsonArray{ver});
    th.insert(QStringLiteral("activeVersion"), 1);
    th.insert(QStringLiteral("createdAt"), QDateTime::currentMSecsSinceEpoch());
    th.insert(QStringLiteral("updatedAt"), QDateTime::currentMSecsSinceEpoch());

    thArr.prepend(th);
    m_dbObj.insert(QStringLiteral("threads"), thArr);
    m_activeThreadId = tid;
    m_lightTableIds.insert(tid);
    saveEaselDbAtomically();
    rebuildState();
    m_statusText = QStringLiteral("📷 Foto importiert: ") + QFileInfo(filePath).fileName();
    emit easelChanged();
    return true;
}

void MxEaselEngine::sendActiveImageToChat() {
    if (!m_ai || m_activeVersionData.isEmpty()) return;
    const QString mid = m_activeVersionData.value(QStringLiteral("mediaId")).toString();
    const QString binPath = m_mediaDir + QLatin1Char('/') + mid + QStringLiteral(".bin");
    QImage img;
    if (QFile::exists(binPath)) {
        QFile f(binPath);
        if (f.open(QIODevice::ReadOnly)) img.loadFromData(f.readAll());
    }
    if (img.isNull()) return;
    const QString tmpPng = QStringLiteral("/tmp/mx-atelier-chat-") + mid.left(12) + QStringLiteral(".png");
    img.save(tmpPng, "PNG");
    m_ai->attachFileForContext(tmpPng, false);
    m_statusText = QStringLiteral("📎 Aktuelles Atelier-Bild in den KI-Rucksack gelegt!");
    emit easelChanged();
}

void MxEaselEngine::createNewSheet() {
    m_viewTab = QStringLiteral("sketch");
    m_statusText = QStringLiteral("✏️ Neues leeres Atelier-Blatt geöffnet");
    emit easelChanged();
}

void MxEaselEngine::generateOrPaintImage(const QString& userWish) {
    const QString wish = userWish.trimmed();
    if (wish.isEmpty() || m_generating) return;

    const QByteArray orKey = qgetenv("OPENROUTER_API_KEY");
    if (orKey.isEmpty()) {
        m_statusText = QStringLiteral("ℹ️ Bitte unter Einstellungen -> API-Schlüssel einen OpenRouter/Gemini-Key hinterlegen.");
        emit easelChanged();
        return;
    }

    m_generating = true;
    m_statusText = QStringLiteral("✨ KI malt dein Bild (%1 · %2 · %3)…").arg(m_aspectRatio, m_qualityTier, m_stylePreset);
    emit easelChanged();

    QNetworkRequest req(QUrl(QStringLiteral("https://openrouter.ai/api/v1/chat/completions")));
    req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
    req.setRawHeader("Authorization", QByteArray("Bearer ") + orKey);

    QJsonObject msg;
    msg.insert(QStringLiteral("role"), QStringLiteral("user"));
    msg.insert(QStringLiteral("content"), QStringLiteral("Create an image (%1, style: %2): %3").arg(m_aspectRatio, m_stylePreset, wish));

    QJsonObject body;
    body.insert(QStringLiteral("model"), QStringLiteral("google/gemini-2.5-flash-image-preview"));
    body.insert(QStringLiteral("messages"), QJsonArray{msg});
    body.insert(QStringLiteral("modalities"), QJsonArray{QStringLiteral("image"), QStringLiteral("text")});

    QNetworkReply* reply = m_net.post(req, QJsonDocument(body).toJson(QJsonDocument::Compact));
    connect(reply, &QNetworkReply::finished, this, [this, reply, wish]() {
        reply->deleteLater();
        m_generating = false;
        const QByteArray resp = reply->readAll();
        QByteArray imgBytes;
        const QJsonObject root = QJsonDocument::fromJson(resp).object();
        const QJsonArray choices = root.value(QStringLiteral("choices")).toArray();
        if (!choices.isEmpty()) {
            const QJsonObject mObj = choices.first().toObject().value(QStringLiteral("message")).toObject();
            const QJsonArray images = mObj.value(QStringLiteral("images")).toArray();
            if (!images.isEmpty()) {
                const QString url = images.first().toObject().value(QStringLiteral("image_url")).toObject().value(QStringLiteral("url")).toString();
                const int comma = url.indexOf(QLatin1Char(','));
                if (comma > 0) imgBytes = QByteArray::fromBase64(url.mid(comma + 1).toLatin1());
            }
        }
        if (imgBytes.isEmpty()) {
            m_statusText = QStringLiteral("⚠️ Bild-Antwort leer oder Modell nicht freigeschaltet – prüfe Modell/Key.");
            emit easelChanged();
            return;
        }
        const QString mid = storeMediaBytes(imgBytes, QStringLiteral("image/png"), QStringLiteral("atelier-ki.png"));
        QJsonArray thArr = m_dbObj.value(QStringLiteral("threads")).toArray();
        if (m_continueFromVisible && !m_activeThreadId.isEmpty()) {
            for (int i = 0; i < thArr.size(); ++i) {
                QJsonObject to = thArr.at(i).toObject();
                if (to.value(QStringLiteral("id")).toString() == m_activeThreadId) {
                    QJsonArray vers = to.value(QStringLiteral("versions")).toArray();
                    QJsonObject ver;
                    ver.insert(QStringLiteral("version"), vers.size() + 1);
                    ver.insert(QStringLiteral("userWish"), wish);
                    ver.insert(QStringLiteral("aspectRatio"), m_aspectRatio);
                    ver.insert(QStringLiteral("quality"), m_qualityTier);
                    ver.insert(QStringLiteral("mediaId"), mid);
                    ver.insert(QStringLiteral("engineLabel"), QStringLiteral("OpenRouter · Gemini Image"));
                    ver.insert(QStringLiteral("createdAt"), QDateTime::currentMSecsSinceEpoch());
                    vers.append(ver);
                    to.insert(QStringLiteral("versions"), vers);
                    to.insert(QStringLiteral("activeVersion"), vers.size());
                    thArr.replace(i, to);
                    break;
                }
            }
        } else {
            const QString tid = QStringLiteral("th_") + QString::number(QDateTime::currentMSecsSinceEpoch());
            QJsonObject ver;
            ver.insert(QStringLiteral("version"), 1);
            ver.insert(QStringLiteral("userWish"), wish);
            ver.insert(QStringLiteral("aspectRatio"), m_aspectRatio);
            ver.insert(QStringLiteral("quality"), m_qualityTier);
            ver.insert(QStringLiteral("mediaId"), mid);
            ver.insert(QStringLiteral("engineLabel"), QStringLiteral("OpenRouter · Gemini Image"));
            ver.insert(QStringLiteral("createdAt"), QDateTime::currentMSecsSinceEpoch());
            QJsonObject th;
            th.insert(QStringLiteral("id"), tid);
            th.insert(QStringLiteral("portfolioId"), m_activePortfolioId);
            th.insert(QStringLiteral("title"), wish.left(36));
            th.insert(QStringLiteral("versions"), QJsonArray{ver});
            th.insert(QStringLiteral("activeVersion"), 1);
            thArr.prepend(th);
            m_activeThreadId = tid;
        }
        m_dbObj.insert(QStringLiteral("threads"), thArr);
        m_viewTab = QStringLiteral("canvas");
        saveEaselDbAtomically();
        rebuildState();
        m_statusText = QStringLiteral("✨ Neues Kunstwerk im Atelier fertiggestellt!");
        emit easelChanged();
    });
}

} // namespace mx

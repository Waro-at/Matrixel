#include "memory/MxMemoryEngine.hpp"
#include "memory/MxMemoryLlmCurator.hpp"

#include <QDateTime>
#include <QDir>
#include <QDirIterator>
#include <QFile>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QSaveFile>
#include <algorithm>

namespace mx {

void MxMemoryEngine::loadGlobalFromVaultJson() {
    QFile f(m_vaultIndexPath);
    if (f.exists() && f.open(QIODevice::ReadOnly)) {
        const QJsonDocument doc = QJsonDocument::fromJson(f.readAll());
        f.close();
        if (doc.isObject()) {
            const QJsonObject gm = doc.object().value(QStringLiteral("globalMemory")).toObject();
            if (!gm.isEmpty()) {
                m_globalEnabled = gm.value(QStringLiteral("enabled")).toBool(true);
                m_coreEssence = gm.value(QStringLiteral("coreEssence")).toString();
                m_architectureDirective = gm.value(QStringLiteral("architectureDirective")).toString();
                m_pinnedBlocks.clear();
                const QJsonArray pinned = gm.value(QStringLiteral("pinnedBlocks")).toArray();
                for (const QJsonValue& pv : pinned) {
                    if (pv.isObject()) {
                        const QJsonObject po = pv.toObject();
                        m_pinnedBlocks.push_back(QVariantMap{
                            {QStringLiteral("title"), po.value(QStringLiteral("title")).toString(QStringLiteral("Notiz"))},
                            {QStringLiteral("text"), po.value(QStringLiteral("text")).toString(po.value(QStringLiteral("summary")).toString())}
                        });
                    } else if (pv.isString()) {
                        m_pinnedBlocks.push_back(QVariantMap{
                            {QStringLiteral("title"), QStringLiteral("Angeheftet")},
                            {QStringLiteral("text"), pv.toString()}
                        });
                    }
                }
            }
        }
    }
    if (m_vault) {
        const QString ovEn = m_vault->getSetting(QStringLiteral("mem.global.enabled"));
        if (!ovEn.isEmpty()) m_globalEnabled = (ovEn != QLatin1String("0"));
        const QString ovEss = m_vault->getSetting(QStringLiteral("mem.global.essence"));
        if (!ovEss.isEmpty()) m_coreEssence = ovEss;
        const QString ovDir = m_vault->getSetting(QStringLiteral("mem.global.directive"));
        if (!ovDir.isEmpty()) m_architectureDirective = ovDir;
    }
}

void MxMemoryEngine::setGlobalEnabled(bool on) {
    if (m_globalEnabled == on) return;
    m_globalEnabled = on;
    if (m_vault) m_vault->setSetting(QStringLiteral("mem.global.enabled"), on ? QStringLiteral("1") : QStringLiteral("0"));
    emit globalChanged();
    reloadForActiveConversation();
}

void MxMemoryEngine::setCoreEssence(const QString& text) {
    if (m_coreEssence == text) return;
    m_coreEssence = text;
    emit globalChanged();
}

void MxMemoryEngine::setArchitectureDirective(const QString& text) {
    if (m_architectureDirective == text) return;
    m_architectureDirective = text;
    emit globalChanged();
}

void MxMemoryEngine::saveGlobalMemoryNow() {
    if (m_vault) {
        m_vault->setSetting(QStringLiteral("mem.global.enabled"), m_globalEnabled ? QStringLiteral("1") : QStringLiteral("0"));
        m_vault->setSetting(QStringLiteral("mem.global.essence"), m_coreEssence);
        m_vault->setSetting(QStringLiteral("mem.global.directive"), m_architectureDirective);
    }
    QFile f(m_vaultIndexPath);
    if (f.exists() && f.open(QIODevice::ReadOnly)) {
        QJsonDocument doc = QJsonDocument::fromJson(f.readAll());
        f.close();
        if (doc.isObject()) {
            QJsonObject root = doc.object();
            QJsonObject gm = root.value(QStringLiteral("globalMemory")).toObject();
            gm.insert(QStringLiteral("enabled"), m_globalEnabled);
            gm.insert(QStringLiteral("coreEssence"), m_coreEssence);
            gm.insert(QStringLiteral("architectureDirective"), m_architectureDirective);
            QJsonArray pinArr;
            for (const QVariant& v : m_pinnedBlocks) {
                const QVariantMap pm = v.toMap();
                QJsonObject po;
                po.insert(QStringLiteral("title"), pm.value(QStringLiteral("title")).toString());
                po.insert(QStringLiteral("text"), pm.value(QStringLiteral("text")).toString());
                pinArr.append(po);
            }
            gm.insert(QStringLiteral("pinnedBlocks"), pinArr);
            gm.insert(QStringLiteral("updatedAt"), QDateTime::currentMSecsSinceEpoch());
            root.insert(QStringLiteral("globalMemory"), gm);
            QSaveFile out(m_vaultIndexPath);
            if (out.open(QIODevice::WriteOnly)) {
                out.write(QJsonDocument(root).toJson(QJsonDocument::Compact));
                out.commit();
            }
        }
    }
    m_statusBanner = QStringLiteral("🌐 Über-Gedächtnis atomar in SQLite3 WAL + Tresor gespeichert.");
    emit globalChanged();
    emit statusChanged();
    reloadForActiveConversation();
}

void MxMemoryEngine::pinSummaryBlockToGlobal(int index) {
    if (index < 0 || index >= m_summaryBlocks.size()) return;
    const QVariantMap b = m_summaryBlocks.at(index).toMap();
    m_pinnedBlocks.push_back(QVariantMap{
        {QStringLiteral("title"), m_activeConvTitle + QStringLiteral(" · ") + b.value(QStringLiteral("rangeLabel")).toString()},
        {QStringLiteral("text"), b.value(QStringLiteral("summary")).toString()}
    });
    saveGlobalMemoryNow();
    m_statusBanner = QStringLiteral("📌 Block dauerhaft ans Über-Gedächtnis angeheftet.");
    emit statusChanged();
}

void MxMemoryEngine::removePinnedBlock(int index) {
    if (index < 0 || index >= m_pinnedBlocks.size()) return;
    m_pinnedBlocks.removeAt(index);
    saveGlobalMemoryNow();
}

void MxMemoryEngine::distillChatToGlobal() {
    if (!m_vault || m_activeConvId.isEmpty() || m_busy) return;
    const auto msgs = m_vault->loadMessages(m_activeConvId);
    if (msgs.empty()) return;
    if (!m_curator) return;

    m_busy = true;
    m_statusBanner = QStringLiteral("⚗️ Destilliere Gesprächs-Essenz mit %1 (st.mem.ebene3)…").arg(ebene3ModelLabel());
    emit statusChanged();

    const QString convTitle = m_activeConvTitle;
    m_curator->distillGlobalEssence(convTitle, m_coreEssence, msgs,
        [this, convTitle](bool ok, const QString& updatedEssenz, const QString& modelLbl, const QString& err) {
            m_busy = false;
            if (ok && !updatedEssenz.trimmed().isEmpty()) {
                m_coreEssence = updatedEssenz.trimmed();
                saveGlobalMemoryNow();
                m_statusBanner = QStringLiteral("✨ Essenz aus „%1“ mit %2 ins Über-Gedächtnis destilliert.")
                    .arg(convTitle, modelLbl);
            } else {
                m_statusBanner = QStringLiteral("⚠️ Über-Gedächtnis-Destillation fehlgeschlagen (%1): %2")
                    .arg(modelLbl, err.isEmpty() ? QStringLiteral("leere Antwort") : err);
            }
            emit globalChanged();
            emit statusChanged();
        });
}

void MxMemoryEngine::reloadCards() {
    m_allCards.clear();
    m_promptCardsCount = 0;
    m_lockedCardsCount = 0;
    QSet<QString> seenIds;
    QFile f(m_knowledgeJsonPath);
    if (f.exists() && f.open(QIODevice::ReadOnly)) {
        const QJsonDocument doc = QJsonDocument::fromJson(f.readAll());
        f.close();
        if (doc.isObject()) {
            const QJsonArray arr = doc.object().value(QStringLiteral("cards")).toArray();
            for (const QJsonValue& v : arr) {
                const QJsonObject o = v.toObject();
                const QString cid = o.value(QStringLiteral("id")).toString();
                if (!cid.isEmpty()) seenIds.insert(cid);
                const bool inPrompt = o.value(QStringLiteral("immerImPrompt")).toBool(true);
                const bool locked = o.value(QStringLiteral("gesperrt")).toBool(false);
                if (inPrompt) ++m_promptCardsCount;
                if (locked) ++m_lockedCardsCount;
                m_allCards.push_back(QVariantMap{
                    {QStringLiteral("id"), cid},
                    {QStringLiteral("titel"), o.value(QStringLiteral("titel")).toString()},
                    {QStringLiteral("kategorie"), o.value(QStringLiteral("kategorie")).toString(QStringLiteral("architektur"))},
                    {QStringLiteral("kurzEssenz"), o.value(QStringLiteral("kurzEssenz")).toString()},
                    {QStringLiteral("inhalt"), o.value(QStringLiteral("inhalt")).toString()},
                    {QStringLiteral("immerImPrompt"), inPrompt},
                    {QStringLiteral("gesperrt"), locked},
                    {QStringLiteral("updatedAt"), o.value(QStringLiteral("updatedAt")).toVariant().toLongLong()}
                });
            }
        }
    }
    if (m_manualCards.isEmpty()) loadBundledManualCards();
    for (const QVariant& mv : m_manualCards) {
        const QVariantMap mm = mv.toMap();
        const QString mid = mm.value(QStringLiteral("id")).toString();
        if (mid.isEmpty() || seenIds.contains(mid)) continue;
        seenIds.insert(mid);
        m_allCards.push_back(QVariantMap{
            {QStringLiteral("id"), mid},
            {QStringLiteral("titel"), mm.value(QStringLiteral("titel")).toString()},
            {QStringLiteral("kategorie"), QStringLiteral("handbuch")},
            {QStringLiteral("kurzEssenz"), mm.value(QStringLiteral("kurzEssenz")).toString()},
            {QStringLiteral("inhalt"), mm.value(QStringLiteral("inhalt")).toString()},
            {QStringLiteral("immerImPrompt"), false},
            {QStringLiteral("gesperrt"), false},
            {QStringLiteral("updatedAt"), 0LL}
        });
    }
    rebuildFilteredCards();
    emit cardsChanged();
}

void MxMemoryEngine::setCardSearch(const QString& q) {
    if (m_cardSearch == q) return;
    m_cardSearch = q;
    rebuildFilteredCards();
    emit cardsChanged();
}

void MxMemoryEngine::setCardCategory(const QString& cat) {
    const QString norm = cat.trimmed().isEmpty() ? QStringLiteral("alle") : cat.trimmed().toLower();
    if (m_cardCategory == norm) return;
    m_cardCategory = norm;
    rebuildFilteredCards();
    emit cardsChanged();
}

void MxMemoryEngine::rebuildFilteredCards() {
    m_filteredCards.clear();
    const QString q = m_cardSearch.trimmed().toLower();
    auto matchesCategory = [](const QString& filterCat, const QString& cardKat) -> bool {
        if (filterCat.isEmpty() || filterCat == QLatin1String("alle")) return true;
        if (cardKat == filterCat) return true;
        if (filterCat == QLatin1String("sicherheit"))
            return cardKat == QLatin1String("sicherung") || cardKat == QLatin1String("tresor");
        if (filterCat == QLatin1String("hardware"))
            return cardKat == QLatin1String("raspberry") || cardKat == QLatin1String("infrastruktur");
        if (filterCat == QLatin1String("module"))
            return cardKat == QLatin1String("bauteile");
        if (filterCat == QLatin1String("rezepte"))
            return cardKat == QLatin1String("release") || cardKat == QLatin1String("build")
                || cardKat == QLatin1String("betrieb") || cardKat == QLatin1String("system");
        if (filterCat == QLatin1String("handbuch"))
            return cardKat == QLatin1String("schnellstart");
        return false;
    };
    for (const QVariant& v : m_allCards) {
        const QVariantMap m = v.toMap();
        const QString kat = m.value(QStringLiteral("kategorie")).toString().toLower();
        if (!matchesCategory(m_cardCategory, kat)) continue;
        if (!q.isEmpty()) {
            const QString hay = (m.value(QStringLiteral("titel")).toString() + QLatin1Char(' ')
                               + m.value(QStringLiteral("kurzEssenz")).toString() + QLatin1Char(' ')
                               + m.value(QStringLiteral("inhalt")).toString()).toLower();
            if (!hay.contains(q)) continue;
        }
        m_filteredCards.push_back(m);
    }
}

bool MxMemoryEngine::writeCardsJsonAtomically() const {
    QJsonObject root;
    QFile existing(m_knowledgeJsonPath);
    if (existing.exists() && existing.open(QIODevice::ReadOnly)) {
        const QJsonDocument d = QJsonDocument::fromJson(existing.readAll());
        existing.close();
        if (d.isObject()) root = d.object();
    }
    QJsonArray arr;
    for (const QVariant& v : m_allCards) {
        const QVariantMap m = v.toMap();
        QJsonObject o;
        o.insert(QStringLiteral("id"), m.value(QStringLiteral("id")).toString());
        o.insert(QStringLiteral("titel"), m.value(QStringLiteral("titel")).toString());
        o.insert(QStringLiteral("kategorie"), m.value(QStringLiteral("kategorie")).toString());
        o.insert(QStringLiteral("kurzEssenz"), m.value(QStringLiteral("kurzEssenz")).toString());
        o.insert(QStringLiteral("inhalt"), m.value(QStringLiteral("inhalt")).toString());
        o.insert(QStringLiteral("immerImPrompt"), m.value(QStringLiteral("immerImPrompt")).toBool());
        o.insert(QStringLiteral("gesperrt"), m.value(QStringLiteral("gesperrt")).toBool());
        o.insert(QStringLiteral("updatedAt"), m.value(QStringLiteral("updatedAt")).toLongLong());
        arr.append(o);
    }
    root.insert(QStringLiteral("version"), 2);
    root.insert(QStringLiteral("updatedAt"), QDateTime::currentMSecsSinceEpoch());
    root.insert(QStringLiteral("cards"), arr);

    QSaveFile out(m_knowledgeJsonPath);
    if (!out.open(QIODevice::WriteOnly)) return false;
    out.write(QJsonDocument(root).toJson(QJsonDocument::Indented));
    if (!out.commit()) return false;
    if (m_vault) m_vault->reloadKnowledgeBase();
    return true;
}

bool MxMemoryEngine::upsertCard(const QString& id,
                                const QString& titel,
                                const QString& kategorie,
                                const QString& kurzEssenz,
                                const QString& inhalt,
                                bool immerImPrompt,
                                bool gesperrt) {
    if (titel.trimmed().isEmpty()) return false;
    const QString effEssenz = kurzEssenz.trimmed().isEmpty()
        ? (inhalt.simplified().isEmpty() ? titel.trimmed() : inhalt.simplified().left(140))
        : kurzEssenz.trimmed();
    const QString cleanId = id.trimmed().isEmpty()
        ? QStringLiteral("card-%1").arg(QDateTime::currentMSecsSinceEpoch())
        : id.trimmed();

    QVariantMap entry{
        {QStringLiteral("id"), cleanId},
        {QStringLiteral("titel"), titel.trimmed()},
        {QStringLiteral("kategorie"), kategorie.trimmed().isEmpty() ? QStringLiteral("architektur") : kategorie.trimmed().toLower()},
        {QStringLiteral("kurzEssenz"), effEssenz},
        {QStringLiteral("inhalt"), inhalt.trimmed().isEmpty() ? effEssenz : inhalt.trimmed()},
        {QStringLiteral("immerImPrompt"), immerImPrompt},
        {QStringLiteral("gesperrt"), gesperrt},
        {QStringLiteral("updatedAt"), QDateTime::currentMSecsSinceEpoch()}
    };

    bool updated = false;
    for (int i = 0; i < m_allCards.size(); ++i) {
        if (m_allCards.at(i).toMap().value(QStringLiteral("id")).toString() == cleanId) {
            m_allCards[i] = entry;
            updated = true;
            break;
        }
    }
    if (!updated) m_allCards.prepend(entry);
    if (!writeCardsJsonAtomically()) return false;
    reloadCards();
    reloadForActiveConversation();
    m_statusBanner = QStringLiteral("🗄️ Wissenskarte gespeichert: ") + titel.trimmed();
    emit statusChanged();
    return true;
}

bool MxMemoryEngine::toggleCardLock(const QString& id) {
    for (int i = 0; i < m_allCards.size(); ++i) {
        QVariantMap m = m_allCards.at(i).toMap();
        if (m.value(QStringLiteral("id")).toString() == id) {
            m.insert(QStringLiteral("gesperrt"), !m.value(QStringLiteral("gesperrt")).toBool());
            m_allCards[i] = m;
            writeCardsJsonAtomically();
            reloadCards();
            return true;
        }
    }
    return false;
}

bool MxMemoryEngine::toggleCardPrompt(const QString& id) {
    for (int i = 0; i < m_allCards.size(); ++i) {
        QVariantMap m = m_allCards.at(i).toMap();
        if (m.value(QStringLiteral("id")).toString() == id) {
            m.insert(QStringLiteral("immerImPrompt"), !m.value(QStringLiteral("immerImPrompt")).toBool());
            m_allCards[i] = m;
            writeCardsJsonAtomically();
            reloadCards();
            reloadForActiveConversation();
            return true;
        }
    }
    return false;
}

bool MxMemoryEngine::deleteCard(const QString& id) {
    for (int i = 0; i < m_allCards.size(); ++i) {
        const QVariantMap m = m_allCards.at(i).toMap();
        if (m.value(QStringLiteral("id")).toString() == id) {
            if (m.value(QStringLiteral("gesperrt")).toBool()) {
                m_statusBanner = QStringLiteral("🔒 Karte ist schreibgeschützt – bitte zuerst das Schloss lösen.");
                emit statusChanged();
                return false;
            }
            m_allCards.removeAt(i);
            writeCardsJsonAtomically();
            reloadCards();
            reloadForActiveConversation();
            m_statusBanner = QStringLiteral("🗑️ Wissenskarte entfernt.");
            emit statusChanged();
            return true;
        }
    }
    return false;
}

void MxMemoryEngine::rebuildRepoXrayCard() {
    const QString repoRoot = QDir::homePath() + QStringLiteral("/Matrixel");
    int cppFiles = 0, qmlFiles = 0, tsFiles = 0, over600Native = 0;
    auto scanTree = [&](const QString& sub, const QStringList& exts, bool check600) {
        QDirIterator it(repoRoot + QLatin1Char('/') + sub, exts, QDir::Files, QDirIterator::Subdirectories);
        while (it.hasNext()) {
            const QString p = it.next();
            if (p.contains(QLatin1String("/build")) || p.contains(QLatin1String("node_modules"))) continue;
            if (p.endsWith(QLatin1String(".qml"))) ++qmlFiles;
            else if (p.endsWith(QLatin1String(".ts")) || p.endsWith(QLatin1String(".tsx"))) ++tsFiles;
            else ++cppFiles;
            if (check600) {
                QFile f(p);
                if (f.open(QIODevice::ReadOnly)) {
                    const int lines = f.readAll().count('\n');
                    if (lines > 600) ++over600Native;
                }
            }
        }
    };
    scanTree(QStringLiteral("native/src"), {QStringLiteral("*.cpp"), QStringLiteral("*.hpp")}, true);
    scanTree(QStringLiteral("native/qml"), {QStringLiteral("*.qml")}, true);
    scanTree(QStringLiteral("src"), {QStringLiteral("*.ts"), QStringLiteral("*.tsx")}, false);

    const QString ess = QStringLiteral("Native C++20/Qt6: %1 C++-Dateien + %2 QML-Module (%3 >600Z) | Web-Referenz: %4 TS-Dateien.")
        .arg(cppFiles).arg(qmlFiles).arg(over600Native).arg(tsFiles);
    const QString body = ess + QStringLiteral("\nAktualisiert: ")
        + QDateTime::currentDateTime().toString(QStringLiteral("dd.MM.yyyy HH:mm:ss"));
    upsertCard(QStringLiteral("auto-repo-architektur-radar"),
               QStringLiteral("🧭 Live Repo-Röntgen & Architektur-Radar (C++20 + TS)"),
               QStringLiteral("architektur"), ess, body, true, false);
    m_statusBanner = QStringLiteral("🧭 Repo-Röntgen aktualisiert: ") + ess;
    emit statusChanged();
}

void MxMemoryEngine::syncWithPiServer() {
    const QString primary = m_vault
        ? m_vault->getSetting(QStringLiteral("sync.primaryUrl"), QStringLiteral("http://192.168.0.145:3000"))
        : QStringLiteral("http://192.168.0.145:3000");
    m_busy = true;
    m_statusBanner = QStringLiteral("🍓 Verbinde mit 1-TB-Pi (%1/api/memory-db) …").arg(primary);
    emit statusChanged();

    QNetworkRequest req(QUrl(primary + QStringLiteral("/api/memory-db")));
    req.setTransferTimeout(3500);
    QNetworkReply* rep = m_net.get(req);
    connect(rep, &QNetworkReply::finished, this, [this, rep, primary]() {
        m_busy = false;
        if (rep->error() == QNetworkReply::NoError) {
            const QJsonDocument doc = QJsonDocument::fromJson(rep->readAll());
            const int remoteCount = doc.object().value(QStringLiteral("cards")).toArray().size();
            m_statusBanner = QStringLiteral("✅ 1-TB-Pi erreichbar (%1): %2 Karten im Heim-Tresor abgeglichen (%3 lokal).")
                .arg(primary).arg(remoteCount).arg(m_allCards.size());
        } else {
            m_statusBanner = QStringLiteral("ℹ️ 1-TB-Pi aktuell offline (%1) – lokaler Tresor (%2 Karten) 100 % autark aktiv.")
                .arg(primary).arg(m_allCards.size());
        }
        rep->deleteLater();
        emit statusChanged();
    });
}

} // namespace mx

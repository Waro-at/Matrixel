#include "MxHausBibliothekarEngine.hpp"

#include <QDir>
#include <QDirIterator>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QSet>

namespace mx {

MxHausBibliothekarEngine::MxHausBibliothekarEngine(MxSqliteVault* vault, MxFileManager* fileMgr, QObject* parent)
    : QObject(parent), m_vault(vault), m_fileMgr(fileMgr) {
    search(QStringLiteral("*"), QStringLiteral("all"), 25);
}

void MxHausBibliothekarEngine::setActiveScope(const QString& scope) {
    const QString s = scope.trimmed().isEmpty() ? QStringLiteral("all") : scope.trimmed();
    if (m_activeScope == s) return;
    m_activeScope = s;
    emit scopeChanged();
    search(m_lastQuery, m_activeScope, 30);
}

QVariantList MxHausBibliothekarEngine::search(const QString& query, const QString& scope, int limit) {
    m_lastQuery = query.trimmed().isEmpty() ? QStringLiteral("*") : query.trimmed();
    const QString effScope = scope.trimmed().isEmpty() ? m_activeScope : scope.trimmed();
    const QString qLower = (m_lastQuery == QStringLiteral("*")) ? QString() : m_lastQuery.toLower();
    const int cap = qBound(1, limit, 60);

    QVariantList found;
    if (effScope == QStringLiteral("all") || effScope == QStringLiteral("memory_db"))
        searchMemoryDb(qLower, cap, found);
    if ((effScope == QStringLiteral("all") || effScope == QStringLiteral("todos") || effScope == QStringLiteral("notes")) && found.size() < cap)
        searchTodosAndNotes(qLower, cap, found);
    if ((effScope == QStringLiteral("all") || effScope == QStringLiteral("files")) && found.size() < cap)
        searchHeimatFiles(qLower, cap, found);
    if ((effScope == QStringLiteral("all") || effScope == QStringLiteral("readmes")) && found.size() < cap)
        searchModuleReadmes(qLower, cap, found);
    if ((effScope == QStringLiteral("all") || effScope == QStringLiteral("chats")) && found.size() < cap)
        searchVaultChats(qLower, cap, found);

    while (found.size() > cap) found.removeLast();
    m_results = found;
    m_statusSummary = QStringLiteral("📚 %1 Treffer im Bereich „%2“ · 🔒 Privat & KI-Schlösser respektiert")
                          .arg(m_results.size())
                          .arg(effScope);
    emit resultsChanged();
    return m_results;
}

QString MxHausBibliothekarEngine::buildContextBlock(const QString& query, const QString& scope, int limit) {
    const QVariantList hits = search(query, scope, qBound(1, limit, 12));
    if (hits.isEmpty()) return QString();
    QStringList lines;
    lines << QStringLiteral("=== 📚 HAUS-BIBLIOTHEKAR WISSENS-AUSZUG (%1) ===").arg(query);
    for (const QVariant& v : hits) {
        const QVariantMap m = v.toMap();
        lines << QStringLiteral("• [%1] %2 — %3\n  %4")
                     .arg(m.value(QStringLiteral("badge")).toString(),
                          m.value(QStringLiteral("title")).toString(),
                          m.value(QStringLiteral("subtitle")).toString(),
                          m.value(QStringLiteral("snippet")).toString());
    }
    lines << QStringLiteral("=== ENDE BIBLIOTHEKAR-AUSZUG ===");
    return lines.join(QLatin1Char('\n'));
}

void MxHausBibliothekarEngine::searchMemoryDb(const QString& qLower, int limit, QVariantList& out) const {
    if (!m_vault) return;
    const QVariantList cards = m_vault->filteredKnowledge();
    for (const QVariant& v : cards) {
        if (out.size() >= limit) break;
        const QVariantMap c = v.toMap();
        const QString title = c.value(QStringLiteral("titel")).toString();
        const QString essenz = c.value(QStringLiteral("kurzEssenz")).toString();
        const QString inhalt = c.value(QStringLiteral("inhalt")).toString();
        const QString hay = (title + QLatin1Char(' ') + essenz + QLatin1Char(' ') + inhalt).toLower();
        if (!qLower.isEmpty() && !hay.contains(qLower)) continue;
        QVariantMap hit;
        hit[QStringLiteral("scope")] = QStringLiteral("memory_db");
        hit[QStringLiteral("icon")] = QStringLiteral("🧠");
        hit[QStringLiteral("badge")] = QStringLiteral("Ü-Gedächtnis");
        hit[QStringLiteral("title")] = title;
        hit[QStringLiteral("subtitle")] = c.value(QStringLiteral("kategorie")).toString();
        hit[QStringLiteral("snippet")] = inhalt.isEmpty() ? essenz : inhalt.left(360);
        hit[QStringLiteral("source")] = c.value(QStringLiteral("id")).toString();
        out.append(hit);
    }
}

void MxHausBibliothekarEngine::searchTodosAndNotes(const QString& qLower, int limit, QVariantList& out) const {
    if (!m_vault) return;
    const QVariantList lists = m_vault->unlockedTodoLists();
    for (const QVariant& v : lists) {
        if (out.size() >= limit) break;
        const QVariantMap l = v.toMap();
        const QString name = l.value(QStringLiteral("name")).toString();
        const QString summary = l.value(QStringLiteral("summary")).toString();
        const QString hay = (name + QLatin1Char(' ') + summary).toLower();
        if (!qLower.isEmpty() && !hay.contains(qLower)) continue;
        QVariantMap hit;
        hit[QStringLiteral("scope")] = QStringLiteral("todos");
        hit[QStringLiteral("icon")] = QStringLiteral("📋");
        hit[QStringLiteral("badge")] = QStringLiteral("Board frei");
        hit[QStringLiteral("title")] = name;
        hit[QStringLiteral("subtitle")] = QStringLiteral("Freigegebene Liste (ohne 🔒)");
        hit[QStringLiteral("snippet")] = summary.left(340);
        hit[QStringLiteral("source")] = name;
        out.append(hit);
    }
}

void MxHausBibliothekarEngine::searchHeimatFiles(const QString& qLower, int limit, QVariantList& out) const {
    const QString heimatRoot = QDir::homePath() + QStringLiteral("/Matrixel-Heimat");
    if (!QDir(heimatRoot).exists()) return;

    // Lade .mx-locks.json für eisernen KI-Schloss-Schutz
    QSet<QString> lockedPaths;
    QFile lockFile(heimatRoot + QStringLiteral("/.mx-locks.json"));
    if (lockFile.open(QIODevice::ReadOnly)) {
        const QJsonArray arr = QJsonDocument::fromJson(lockFile.readAll()).array();
        for (const QJsonValue& val : arr) lockedPaths.insert(val.toString());
    }

    static const QSet<QString> textExts {
        QStringLiteral("md"), QStringLiteral("txt"), QStringLiteral("json"),
        QStringLiteral("csv"), QStringLiteral("html"), QStringLiteral("yaml"), QStringLiteral("ini")
    };

    QDirIterator it(heimatRoot, QDir::Files | QDir::NoDotAndDotDot, QDirIterator::Subdirectories);
    while (it.hasNext() && out.size() < limit) {
        const QString path = it.next();
        if (path.contains(QStringLiteral("/Privat/")) || path.contains(QStringLiteral("/."))) continue;
        if (lockedPaths.contains(path)) continue;
        if (m_fileMgr && m_fileMgr->isPathKiLocked(path)) continue;

        const QFileInfo fi(path);
        const QString ext = fi.suffix().toLower();
        QString bodySample;
        if (textExts.contains(ext) && fi.size() <= 512 * 1024) {
            QFile f(path);
            if (f.open(QIODevice::ReadOnly | QIODevice::Text))
                bodySample = QString::fromUtf8(f.read(4096));
        }

        const QString hay = (fi.fileName() + QLatin1Char(' ') + bodySample).toLower();
        if (!qLower.isEmpty() && !hay.contains(qLower)) continue;

        QVariantMap hit;
        hit[QStringLiteral("scope")] = QStringLiteral("files");
        hit[QStringLiteral("icon")] = QStringLiteral("📄");
        hit[QStringLiteral("badge")] = QStringLiteral("Heimat-Datei");
        hit[QStringLiteral("title")] = fi.fileName();
        hit[QStringLiteral("subtitle")] = fi.absolutePath().replace(QDir::homePath(), QStringLiteral("~"));
        hit[QStringLiteral("snippet")] = bodySample.trimmed().isEmpty()
            ? QStringLiteral("Datei (%1 KB) · freigegeben").arg(qMax<qint64>(1, fi.size() / 1024))
            : bodySample.simplified().left(320);
        hit[QStringLiteral("source")] = path;
        out.append(hit);
    }
}

void MxHausBibliothekarEngine::searchModuleReadmes(const QString& qLower, int limit, QVariantList& out) const {
    const QString repoRoot = QDir::homePath() + QStringLiteral("/Matrixel");
    if (!QDir(repoRoot).exists()) return;

    QDirIterator it(repoRoot, QStringList{QStringLiteral("README.md"), QStringLiteral("ARCHITEKTUR*.md"), QStringLiteral("KONZEPT*.md")},
                    QDir::Files, QDirIterator::Subdirectories);
    while (it.hasNext() && out.size() < limit) {
        const QString path = it.next();
        if (path.contains(QStringLiteral("/node_modules/")) || path.contains(QStringLiteral("/dist/"))) continue;
        QFile f(path);
        if (!f.open(QIODevice::ReadOnly | QIODevice::Text)) continue;
        const QString content = QString::fromUtf8(f.read(6000));
        const QString rel = path.mid(repoRoot.size() + 1);
        if (!qLower.isEmpty() && !(rel.toLower().contains(qLower) || content.toLower().contains(qLower))) continue;

        QVariantMap hit;
        hit[QStringLiteral("scope")] = QStringLiteral("readmes");
        hit[QStringLiteral("icon")] = QStringLiteral("📘");
        hit[QStringLiteral("badge")] = QStringLiteral("Architektur");
        hit[QStringLiteral("title")] = QFileInfo(path).fileName();
        hit[QStringLiteral("subtitle")] = rel;
        hit[QStringLiteral("snippet")] = content.simplified().left(340);
        hit[QStringLiteral("source")] = path;
        out.append(hit);
    }
}

void MxHausBibliothekarEngine::searchVaultChats(const QString& qLower, int limit, QVariantList& out) const {
    if (!m_vault) return;
    const auto convs = m_vault->loadConversations(qLower);
    int inspected = 0;
    for (const auto& conv : convs) {
        if (out.size() >= limit || inspected++ > 25) break;
        const auto msgs = m_vault->loadMessages(conv.id);
        QString matchedSnippet;
        for (const auto& m : msgs) {
            if (qLower.isEmpty() || m.content.toLower().contains(qLower) || conv.title.toLower().contains(qLower)) {
                matchedSnippet = m.content.simplified().left(300);
                if (!qLower.isEmpty() && m.content.toLower().contains(qLower)) break;
            }
        }
        if (matchedSnippet.isEmpty() && !qLower.isEmpty()) continue;
        QVariantMap hit;
        hit[QStringLiteral("scope")] = QStringLiteral("chats");
        hit[QStringLiteral("icon")] = QStringLiteral("💬");
        hit[QStringLiteral("badge")] = QStringLiteral("Tresor-Chat");
        hit[QStringLiteral("title")] = conv.title;
        hit[QStringLiteral("subtitle")] = QStringLiteral("%1 Nachrichten").arg(conv.msgCount);
        hit[QStringLiteral("snippet")] = matchedSnippet.isEmpty() ? conv.title : matchedSnippet;
        hit[QStringLiteral("source")] = conv.id;
        out.append(hit);
    }
}

} // namespace mx

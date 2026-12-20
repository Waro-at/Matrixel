#pragma once

#include "../files/MxFileManager.hpp"
#include "../vault/MxSqliteVault.hpp"
#include <QObject>
#include <QString>
#include <QVariantList>

namespace mx {

class MxHausBibliothekarEngine : public QObject {
    Q_OBJECT
    Q_PROPERTY(QVariantList results READ results NOTIFY resultsChanged)
    Q_PROPERTY(int resultCount READ resultCount NOTIFY resultsChanged)
    Q_PROPERTY(QString activeScope READ activeScope WRITE setActiveScope NOTIFY scopeChanged)
    Q_PROPERTY(QString statusSummary READ statusSummary NOTIFY resultsChanged)

public:
    explicit MxHausBibliothekarEngine(MxSqliteVault* vault, MxFileManager* fileMgr, QObject* parent = nullptr);

    QVariantList results() const { return m_results; }
    int resultCount() const { return m_results.size(); }
    QString activeScope() const { return m_activeScope; }
    void setActiveScope(const QString& scope);
    QString statusSummary() const { return m_statusSummary; }

    Q_INVOKABLE QVariantList search(const QString& query, const QString& scope = QString(), int limit = 30);
    Q_INVOKABLE QString buildContextBlock(const QString& query, const QString& scope = QStringLiteral("all"), int limit = 6);

signals:
    void resultsChanged();
    void scopeChanged();

private:
    void searchMemoryDb(const QString& qLower, int limit, QVariantList& out) const;
    void searchTodosAndNotes(const QString& qLower, int limit, QVariantList& out) const;
    void searchHeimatFiles(const QString& qLower, int limit, QVariantList& out) const;
    void searchModuleReadmes(const QString& qLower, int limit, QVariantList& out) const;
    void searchVaultChats(const QString& qLower, int limit, QVariantList& out) const;

    MxSqliteVault* m_vault {nullptr};
    MxFileManager* m_fileMgr {nullptr};
    QString m_activeScope {QStringLiteral("all")};
    QString m_lastQuery {QStringLiteral("*")};
    QString m_statusSummary {QStringLiteral("📚 Haus-Bibliothekar bereit · 🔒 KI-Schlösser aktiv geschützt")};
    QVariantList m_results;
};

} // namespace mx

#pragma once

#include "../vault/MxSqliteVault.hpp"
#include <QFileSystemWatcher>
#include <QJsonObject>
#include <QNetworkAccessManager>
#include <QObject>
#include <QVariantList>

namespace mx {

class MxNotesAndSyncEngine : public QObject {
    Q_OBJECT
    Q_PROPERTY(QVariantList categories READ categories NOTIFY boardChanged)
    Q_PROPERTY(QString activeCategoryId READ activeCategoryId WRITE setActiveCategoryId NOTIFY boardChanged)
    Q_PROPERTY(QString activeCategoryName READ activeCategoryName NOTIFY boardChanged)
    Q_PROPERTY(bool activeCategoryAiVisible READ activeCategoryAiVisible NOTIFY boardChanged)
    Q_PROPERTY(QVariantList activeTodos READ activeTodos NOTIFY boardChanged)
    Q_PROPERTY(QVariantList activeNotes READ activeNotes NOTIFY boardChanged)
    Q_PROPERTY(int activeOpenCount READ activeOpenCount NOTIFY boardChanged)
    Q_PROPERTY(int totalOpenCount READ totalOpenCount NOTIFY boardChanged)
    Q_PROPERTY(int openTodoCount READ totalOpenCount NOTIFY boardChanged)
    Q_PROPERTY(int activeDoneCount READ activeDoneCount NOTIFY boardChanged)
    Q_PROPERTY(QString todoFilter READ todoFilter WRITE setTodoFilter NOTIFY boardChanged)
    Q_PROPERTY(QString noteColorFilter READ noteColorFilter WRITE setNoteColorFilter NOTIFY boardChanged)
    Q_PROPERTY(QString noteSortMode READ noteSortMode WRITE setNoteSortMode NOTIFY boardChanged)
    Q_PROPERTY(QString searchQuery READ searchQuery WRITE setSearchQuery NOTIFY boardChanged)
    Q_PROPERTY(QString boardStatus READ boardStatus NOTIFY boardChanged)
    Q_PROPERTY(QString piEndpointStatus READ piEndpointStatus NOTIFY syncChanged)
    Q_PROPERTY(QVariantList piConversations READ piConversations NOTIFY syncChanged)
    Q_PROPERTY(bool syncing READ syncing NOTIFY syncChanged)

public:
    explicit MxNotesAndSyncEngine(MxSqliteVault* vault, QObject* parent = nullptr);

    QVariantList categories() const { return m_categories; }
    QString activeCategoryId() const { return m_activeCatId; }
    void setActiveCategoryId(const QString& cid);
    QString activeCategoryName() const { return m_activeCatName; }
    bool activeCategoryAiVisible() const { return m_activeCatAiVisible; }
    QVariantList activeTodos() const { return m_activeTodos; }
    QVariantList activeNotes() const { return m_activeNotes; }
    int activeOpenCount() const { return m_activeOpenCount; }
    int totalOpenCount() const { return m_totalOpen; }
    int activeDoneCount() const { return m_activeDoneCount; }

    QString todoFilter() const { return m_todoFilter; }
    QString noteColorFilter() const { return m_noteColorFilter; }
    void setNoteColorFilter(const QString& c);
    QString noteSortMode() const { return m_noteSortMode; }
    void setNoteSortMode(const QString& m);
    void setTodoFilter(const QString& f);
    QString searchQuery() const { return m_searchQuery; }
    void setSearchQuery(const QString& q);

    QString boardStatus() const { return m_boardStatus; }
    QString piEndpointStatus() const { return m_piStatus; }
    QVariantList piConversations() const { return m_piConversations; }
    bool syncing() const { return m_syncing; }

    Q_INVOKABLE void reloadBoard();
    Q_INVOKABLE void addCategory(const QString& name, const QString& icon = QStringLiteral("✨"));
    Q_INVOKABLE void toggleActiveCategoryAiLock();
    Q_INVOKABLE void toggleTodoDone(const QString& todoId);
    Q_INVOKABLE void toggleTodoImportant(const QString& todoId);
    Q_INVOKABLE void addTodo(const QString& text, bool important = false, const QString& description = QString());
    Q_INVOKABLE void updateTodo(const QString& todoId, const QString& text, const QString& description = QString());
    Q_INVOKABLE bool attachImageToNewTodo(const QString& title, const QString& filePath);
    Q_INVOKABLE bool attachImageToTodo(const QString& todoId, const QString& filePathOrUrl);
    Q_INVOKABLE void removeTodoAttachment(const QString& todoId, const QString& attId);
    Q_INVOKABLE void deleteTodo(const QString& todoId);
    Q_INVOKABLE void clearDoneTodos();
    Q_INVOKABLE void addNote(const QString& title, const QString& content, const QString& color = QStringLiteral("amber"));
    Q_INVOKABLE void updateNote(const QString& noteId, const QString& title, const QString& content, const QString& color);
    Q_INVOKABLE void toggleNotePinned(const QString& noteId);
    Q_INVOKABLE bool attachImageToNote(const QString& noteId, const QString& filePathOrUrl);
    Q_INVOKABLE void removeNoteAttachment(const QString& noteId, const QString& attId);
    Q_INVOKABLE void setNoteColor(const QString& noteId, const QString& colorKey);
    Q_INVOKABLE void reorderNote(const QString& draggedNoteId, const QString& targetNoteId);
    Q_INVOKABLE void moveNoteStep(const QString& noteId, int delta);
    Q_INVOKABLE void moveTodoStep(const QString& todoId, int delta);
    Q_INVOKABLE void convertTodoToNote(const QString& todoId);
    Q_INVOKABLE void convertNoteToTodo(const QString& noteId);
    Q_INVOKABLE void deleteNote(const QString& noteId);

    Q_INVOKABLE void probeAndFetchPiConversations();
    Q_INVOKABLE void importPiConversationToVault(const QString& convId, const QString& title);

signals:
    void boardChanged();
    void syncChanged();
    void conversationImportedToVault();

private:
    QString resolveBoardFilePath() const;
    bool saveBoardAtomically(const QJsonObject& rootWrapper);
    void rebuildBoardViews();
    void fetchFromPiBaseUrl(const QString& baseUrl);

    MxSqliteVault* m_vault {nullptr};
    QNetworkAccessManager m_net;
    QFileSystemWatcher m_watcher;

    QString m_boardPath;
    QJsonObject m_rawWrapper;
    QVariantList m_categories;
    QString m_activeCatId;
    QString m_activeCatName;
    bool m_activeCatAiVisible {true};
    QVariantList m_activeTodos;
    QVariantList m_activeNotes;
    int m_activeOpenCount {0};
    int m_activeDoneCount {0};
    int m_totalOpen {0};
    QString m_todoFilter {QStringLiteral("all")};
    QString m_searchQuery;
    QString m_noteSortMode = QStringLiteral("custom");
    QString m_noteColorFilter {QStringLiteral("all")};
    QString m_boardStatus;

    QString m_activePiBaseUrl;
    QString m_piStatus {QStringLiteral("🍓 Prüfe 1-TB-Pi (192.168.0.145 / Tailscale)…")};
    QVariantList m_piConversations;
    bool m_syncing {false};
};

} // namespace mx

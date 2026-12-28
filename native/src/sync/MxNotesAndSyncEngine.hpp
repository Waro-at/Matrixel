#pragma once

#include "../vault/MxSqliteVault.hpp"
#include "MxCoreNativeSyncClient.hpp"

#include <QObject>
#include <QTimer>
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
    Q_PROPERTY(QString syncAmpel READ syncAmpel NOTIFY syncChanged)
    Q_PROPERTY(int pendingOutboxCount READ pendingOutboxCount NOTIFY syncChanged)
    Q_PROPERTY(QVariantList piConversations READ piConversations NOTIFY syncChanged)
    Q_PROPERTY(bool syncing READ syncing NOTIFY syncChanged)
    Q_PROPERTY(bool syncPaused READ syncPaused WRITE setSyncPaused NOTIFY syncChanged)
    Q_PROPERTY(int syncIntervalSec READ syncIntervalSec WRITE setSyncIntervalSec NOTIFY syncChanged)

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
    void setTodoFilter(const QString& f);
    QString noteColorFilter() const { return m_noteColorFilter; }
    void setNoteColorFilter(const QString& c);
    QString noteSortMode() const { return m_noteSortMode; }
    void setNoteSortMode(const QString& m);
    QString searchQuery() const { return m_searchQuery; }
    void setSearchQuery(const QString& q);

    QString boardStatus() const { return m_boardStatus; }
    QString piEndpointStatus() const { return m_piStatus; }
    QString syncAmpel() const { return m_syncAmpel; }
    int pendingOutboxCount() const { return static_cast<int>(m_syncClient.pendingOutboxCount()); }
    QVariantList piConversations() const { return m_piConversations; }
    bool syncing() const { return m_syncing; }
    bool syncPaused() const { return m_syncPaused; }
    void setSyncPaused(bool paused);
    int syncIntervalSec() const { return m_syncIntervalSec; }
    void setSyncIntervalSec(int sec);

    Q_INVOKABLE void reloadBoard();
    Q_INVOKABLE void addCategory(const QString& name, const QString& icon = QStringLiteral("✨"));
    Q_INVOKABLE bool shareActiveCategoryWithUser(const QString& granteeUserId);
    Q_INVOKABLE void toggleActiveCategoryAiLock();
    Q_INVOKABLE void toggleTodoDone(const QString& todoId);
    Q_INVOKABLE void toggleTodoImportant(const QString& todoId);
    Q_INVOKABLE void addTodo(const QString& text, bool important = false, const QString& description = QString());
    Q_INVOKABLE void updateTodo(const QString& todoId, const QString& text, const QString& description = QString());
    Q_INVOKABLE bool attachImageToNewTodo(const QString& title, const QString& filePathOrUrl);
    Q_INVOKABLE bool attachImageToTodo(const QString& todoId, const QString& filePathOrUrl);
    Q_INVOKABLE bool pasteClipboardToTodo(const QString& todoId);
    Q_INVOKABLE void removeTodoAttachment(const QString& todoId, const QString& attId);
    Q_INVOKABLE void deleteTodo(const QString& todoId);
    Q_INVOKABLE void clearDoneTodos();

    Q_INVOKABLE void addNote(const QString& title, const QString& content, const QString& color = QStringLiteral("amber"));
    Q_INVOKABLE void updateNote(const QString& noteId, const QString& title, const QString& content, const QString& color);
    Q_INVOKABLE void toggleNotePinned(const QString& noteId);
    Q_INVOKABLE bool attachImageToNote(const QString& noteId, const QString& filePathOrUrl);
    Q_INVOKABLE bool pasteClipboardToNote(const QString& noteId);
    Q_INVOKABLE void removeNoteAttachment(const QString& noteId, const QString& attId);
    Q_INVOKABLE void setNoteColor(const QString& noteId, const QString& colorKey);
    Q_INVOKABLE void reorderNote(const QString& draggedNoteId, const QString& targetNoteId);
    Q_INVOKABLE void moveNoteStep(const QString& noteId, int delta);
    Q_INVOKABLE void moveTodoStep(const QString& todoId, int delta);
    Q_INVOKABLE void convertTodoToNote(const QString& todoId);
    Q_INVOKABLE void convertNoteToTodo(const QString& noteId);
    Q_INVOKABLE void deleteNote(const QString& noteId);

    Q_INVOKABLE void probeAndFetchPiConversations();
    Q_INVOKABLE void syncNow(bool forceFullSnapshot = false);
    Q_INVOKABLE void importPiConversationToVault(const QString& convId, const QString& title);
    Q_INVOKABLE QVariantList fetchHubUsersDirectory();
    Q_INVOKABLE QVariantList fetchPendingInvites();
    Q_INVOKABLE bool sendInviteToUser(const QString& targetUserId, const QString& targetKind = QStringLiteral("contact"), const QString& targetId = QString(), const QString& targetLabel = QString());
    Q_INVOKABLE bool respondToUserInvite(const QString& inviteId, bool accept = true);

signals:
    void boardChanged();
    void syncChanged();
    void conversationImportedToVault();

private:
    void configureSyncClientFromSettings();
    void rebuildBoardViews();
    void notifyLocalSqlMutation();
    QVariantList loadAttachmentsForOwner(const QString& ownerTable, const QString& ownerId) const;
    bool insertMediaAttachmentRow(const QString& ownerTable, const QString& ownerId, const QString& filePathOrUrl);

    MxSqliteVault* m_vault {nullptr};
    ::MxCoreNativeSyncClient m_syncClient;
    QTimer m_pushDebounce;
    QTimer m_periodicSync;

    QVariantList m_categories;
    QString m_activeCatId;
    QString m_activeCatName;
    QString m_activeCatSpaceId {QStringLiteral("private")};
    bool m_activeCatAiVisible {true};
    QVariantList m_activeTodos;
    QVariantList m_activeNotes;
    int m_activeOpenCount {0};
    int m_activeDoneCount {0};
    int m_totalOpen {0};
    QString m_todoFilter {QStringLiteral("all")};
    QString m_searchQuery;
    QString m_noteSortMode {QStringLiteral("custom")};
    QString m_noteColorFilter {QStringLiteral("all")};
    QString m_boardStatus;

    void applySyncTimerSchedule();

    QString m_piStatus {QStringLiteral("⏸ Heim-Sync pausiert (lokaler Betrieb)")};
    QString m_syncAmpel {QStringLiteral("off")};
    QVariantList m_piConversations;
    bool m_syncing {false};
    bool m_syncPaused {true};
    int m_syncIntervalSec {60};
    qint64 m_suppressAutoPushUntilMs {0};
};

} // namespace mx

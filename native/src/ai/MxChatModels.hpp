#pragma once

#include "../vault/MxSqliteVault.hpp"
#include <QAbstractListModel>
#include <vector>

namespace mx {

class MxConversationListModel : public QAbstractListModel {
    Q_OBJECT
    Q_PROPERTY(int count READ rowCount NOTIFY countChanged)

public:
    enum Roles {
        IdRole = Qt::UserRole + 1,
        TitleRole,
        ModelIdRole,
        FolderNameRole,
        ParentIdRole,
        MatchSnippetRole,
        MatchMsgIndexRole,
        PinnedRole,
        ArchivedRole,
        MsgCountRole,
        TimeLabelRole,
        TimeGroupRole,
        ShowGroupHeaderRole
    };

    explicit MxConversationListModel(QObject* parent = nullptr);

    int rowCount(const QModelIndex& parent = QModelIndex()) const override;
    QVariant data(const QModelIndex& index, int role = Qt::DisplayRole) const override;
    QHash<int, QByteArray> roleNames() const override;

    void setRows(std::vector<VaultConversationRow> rows);
    QString firstConversationId() const;

signals:
    void countChanged();

private:
    static QString computeTimeGroup(const VaultConversationRow& r);
    std::vector<VaultConversationRow> m_rows;
};

class MxMessageListModel : public QAbstractListModel {
    Q_OBJECT
    Q_PROPERTY(int count READ rowCount NOTIFY countChanged)
    Q_PROPERTY(int realCount READ realMessageCount NOTIFY countChanged)
    Q_PROPERTY(int uncompressedCount READ uncompressedMessageCount NOTIFY countChanged)

public:
    enum Roles {
        IdRole = Qt::UserRole + 1,
        RoleNameRole,
        ContentRole,
        ReasoningRole,
        ModelLabelRole,
        DurationLabelRole,
        DurationSecRole,
        TimeLabelRole,
        TokenStatsRole,
        TokPerSecRole,
        BashSnippetRole,
        IndexNrRole,
        SenderAvatarRole,
        ImagePathRole,
        ImagePathsRole,
        DocAttachmentsRole
    };

    explicit MxMessageListModel(QObject* parent = nullptr);

    int rowCount(const QModelIndex& parent = QModelIndex()) const override;
    int realMessageCount() const;
    int uncompressedMessageCount() const;
    QVariant data(const QModelIndex& index, int role = Qt::DisplayRole) const override;
    QHash<int, QByteArray> roleNames() const override;

    void setMessages(std::vector<VaultMessageRow> msgs);
    void appendMessage(const VaultMessageRow& msg);
    void updateLastAssistant(const QString& content, const QString& reasoning, qint64 durationMs, int inTokens = 0, int outTokens = 0);
    const std::vector<VaultMessageRow>& messages() const { return m_msgs; }
    Q_INVOKABLE QVariantList pearlOverview(const QString& filter = QString()) const;
    Q_INVOKABLE QVariantMap pearlAt(int row) const;

    static QString extractFirstBashBlock(const QString& markdown);

signals:
    void countChanged();

private:
    std::vector<VaultMessageRow> m_msgs;
};

} // namespace mx

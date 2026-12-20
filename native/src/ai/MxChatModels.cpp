#include "MxChatModels.hpp"

#include <QDate>
#include <QDateTime>
#include <QRegularExpression>

namespace mx {

MxConversationListModel::MxConversationListModel(QObject* parent)
    : QAbstractListModel(parent) {}

int MxConversationListModel::rowCount(const QModelIndex& parent) const {
    if (parent.isValid()) return 0;
    return static_cast<int>(m_rows.size());
}

QString MxConversationListModel::computeTimeGroup(const VaultConversationRow& r) {
    if (r.pinned) return QStringLiteral("pinned");
    const QDate d = QDateTime::fromMSecsSinceEpoch(r.updatedAt).date();
    const QDate today = QDate::currentDate();
    if (d == today) return QStringLiteral("today");
    if (d.daysTo(today) <= 7) return QStringLiteral("last7");
    return QStringLiteral("older");
}

QVariant MxConversationListModel::data(const QModelIndex& index, int role) const {
    if (!index.isValid() || index.row() < 0 || index.row() >= static_cast<int>(m_rows.size())) {
        return {};
    }
    const auto rowIdx = static_cast<std::size_t>(index.row());
    const auto& r = m_rows[rowIdx];
    switch (role) {
        case IdRole: return r.id;
        case TitleRole: return r.title;
        case ModelIdRole: return r.modelId;
        case FolderNameRole: return r.folderName;
        case ParentIdRole: return r.parentId;
        case MatchSnippetRole: return r.matchSnippet;
        case MatchMsgIndexRole: return r.matchMsgIndex;
        case PinnedRole: return r.pinned;
        case ArchivedRole: return r.archived;
        case MsgCountRole: return r.msgCount;
        case TimeLabelRole: {
            const QDateTime dt = QDateTime::fromMSecsSinceEpoch(r.updatedAt);
            return (dt.date() == QDate::currentDate())
                ? dt.toString(QStringLiteral("HH:mm"))
                : dt.toString(QStringLiteral("dd.MM."));
        }
        case TimeGroupRole: return computeTimeGroup(r);
        case ShowGroupHeaderRole: {
            if (rowIdx == 0) return true;
            return computeTimeGroup(r) != computeTimeGroup(m_rows[rowIdx - 1]);
        }
        default: return {};
    }
}

QHash<int, QByteArray> MxConversationListModel::roleNames() const {
    return {
        {IdRole, "convId"},
        {TitleRole, "title"},
        {ModelIdRole, "modelId"},
        {FolderNameRole, "folderName"},
        {ParentIdRole, "parentId"},
        {MatchSnippetRole, "matchSnippet"},
        {MatchMsgIndexRole, "matchMsgIndex"},
        {PinnedRole, "pinned"},
        {ArchivedRole, "archived"},
        {MsgCountRole, "msgCount"},
        {TimeLabelRole, "timeLabel"},
        {TimeGroupRole, "timeGroup"},
        {ShowGroupHeaderRole, "showGroupHeader"}
    };
}

void MxConversationListModel::setRows(std::vector<VaultConversationRow> rows) {
    beginResetModel();
    m_rows = std::move(rows);
    endResetModel();
    emit countChanged();
}

QString MxConversationListModel::firstConversationId() const {
    return m_rows.empty() ? QString() : m_rows.front().id;
}

// ----------------------------------------------------------------------------

MxMessageListModel::MxMessageListModel(QObject* parent)
    : QAbstractListModel(parent) {}

int MxMessageListModel::rowCount(const QModelIndex& parent) const {
    if (parent.isValid()) return 0;
    return static_cast<int>(m_msgs.size());
}

QString MxMessageListModel::extractFirstBashBlock(const QString& markdown) {
    static const QRegularExpression re(
        QStringLiteral("```(?:bash|sh|zsh)?\\s*\\n([\\s\\S]*?)```"),
        QRegularExpression::MultilineOption);
    const QRegularExpressionMatch m = re.match(markdown);
    return m.hasMatch() ? m.captured(1).trimmed() : QString();
}

QVariant MxMessageListModel::data(const QModelIndex& index, int role) const {
    if (!index.isValid() || index.row() < 0 || index.row() >= static_cast<int>(m_msgs.size())) {
        return {};
    }
    const auto& m = m_msgs[static_cast<std::size_t>(index.row())];
    switch (role) {
        case IdRole: return m.id;
        case RoleNameRole: return m.role;
        case ContentRole: return m.content;
        case ReasoningRole: return m.reasoning;
        case ModelLabelRole: return m.modelLabel;
        case DurationLabelRole:
            return m.durationMs > 0
                ? QString::number(static_cast<double>(m.durationMs) / 1000.0, 'f', 1) + QStringLiteral(" s")
                : QString();
        case BashSnippetRole:
            return m.role == QStringLiteral("assistant") ? extractFirstBashBlock(m.content) : QString();
        default: return {};
    }
}

QHash<int, QByteArray> MxMessageListModel::roleNames() const {
    return {
        {IdRole, "msgId"},
        {RoleNameRole, "role"},
        {ContentRole, "content"},
        {ReasoningRole, "reasoning"},
        {ModelLabelRole, "modelLabel"},
        {DurationLabelRole, "durationLabel"},
        {BashSnippetRole, "bashSnippet"}
    };
}

void MxMessageListModel::setMessages(std::vector<VaultMessageRow> msgs) {
    beginResetModel();
    m_msgs = std::move(msgs);
    endResetModel();
    emit countChanged();
}

void MxMessageListModel::appendMessage(const VaultMessageRow& msg) {
    const int row = static_cast<int>(m_msgs.size());
    beginInsertRows(QModelIndex(), row, row);
    m_msgs.push_back(msg);
    endInsertRows();
    emit countChanged();
}

void MxMessageListModel::updateLastAssistant(const QString& content, const QString& reasoning, qint64 durationMs) {
    if (m_msgs.empty()) return;
    const int lastIdx = static_cast<int>(m_msgs.size()) - 1;
    auto& last = m_msgs.back();
    last.content = content;
    last.reasoning = reasoning;
    last.durationMs = durationMs;
    const QModelIndex qIdx = index(lastIdx, 0);
    emit dataChanged(qIdx, qIdx, {ContentRole, ReasoningRole, DurationLabelRole, BashSnippetRole});
}

} // namespace mx

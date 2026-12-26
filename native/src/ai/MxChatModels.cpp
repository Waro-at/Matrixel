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

int MxMessageListModel::realMessageCount() const {
    int c = 0;
    for (const auto& m : m_msgs) {
        if (m.role != QLatin1String("notice")) ++c;
    }
    return c;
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
        case IndexNrRole:
            return m.indexNr;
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
        {BashSnippetRole, "bashSnippet"},
        {IndexNrRole, "indexNr"}
    };
}

void MxMessageListModel::setMessages(std::vector<VaultMessageRow> msgs) {
    beginResetModel();
    m_msgs = std::move(msgs);
    endResetModel();
    emit countChanged();
}

void MxMessageListModel::appendMessage(const VaultMessageRow& msg) {
    VaultMessageRow copy = msg;
    if (copy.role == QLatin1String("notice")) {
        copy.indexNr = 0;
    } else if (copy.indexNr <= 0) {
        copy.indexNr = realMessageCount() + 1;
    }
    const int row = static_cast<int>(m_msgs.size());
    beginInsertRows(QModelIndex(), row, row);
    m_msgs.push_back(std::move(copy));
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


static QString cleanPearlSnippet(const QString& raw, int maxLen = 150) {
    QString s = raw;
    s.remove(QRegularExpression(QStringLiteral("<think>[\\s\\S]*?</think>")));
    s.remove(QRegularExpression(QStringLiteral("<thinking_ampel>[\\s\\S]*?</thinking_ampel>")));
    s.replace(QRegularExpression(QStringLiteral("```[a-zA-Z0-9_-]*")), QStringLiteral(" [Code] "));
    s.remove(QLatin1Char('`'));
    s.remove(QLatin1Char('#'));
    s.remove(QLatin1Char('*'));
    s = s.simplified();
    if (s.size() > maxLen) s = s.left(maxLen - 1).trimmed() + QStringLiteral("…");
    return s;
}

QVariantMap MxMessageListModel::pearlAt(int row) const {
    QVariantMap m;
    if (row < 0 || row >= static_cast<int>(m_msgs.size())) return m;
    const auto& r = m_msgs[static_cast<size_t>(row)];
    if (r.role == QLatin1String("notice")) return m;
    const int dispNr = r.indexNr > 0 ? r.indexNr : (row + 1);
    m.insert(QStringLiteral("index"), row);
    m.insert(QStringLiteral("displayNr"), dispNr);
    m.insert(QStringLiteral("role"), r.role);
    m.insert(QStringLiteral("isUser"), r.role == QStringLiteral("user"));
    m.insert(QStringLiteral("modelLabel"), r.modelLabel);
    m.insert(QStringLiteral("hasCode"), r.content.contains(QStringLiteral("```")));
    m.insert(QStringLiteral("snippet"), cleanPearlSnippet(r.content, 150));
    return m;
}

QVariantList MxMessageListModel::pearlOverview(const QString& filter) const {
    QVariantList out;
    const QString q = filter.trimmed();
    QString numOnly = q;
    if (numOnly.startsWith(QLatin1Char('#'))) numOnly.remove(0, 1);
    bool isNum = false;
    const int wantedNr = numOnly.toInt(&isNum);

    int fallbackNr = 0;
    for (int i = 0; i < static_cast<int>(m_msgs.size()); ++i) {
        const auto& r = m_msgs[static_cast<size_t>(i)];
        if (r.role == QLatin1String("notice")) continue;
        ++fallbackNr;
        const int dispNr = r.indexNr > 0 ? r.indexNr : fallbackNr;
        if (!q.isEmpty()) {
            if (isNum && q.startsWith(QLatin1Char('#'))) {
                if (dispNr != wantedNr) continue;
            } else if (!r.content.contains(q, Qt::CaseInsensitive)
                       && !QString::number(dispNr).contains(numOnly)) {
                continue;
            }
        }
        QVariantMap item;
        item.insert(QStringLiteral("index"), i);
        item.insert(QStringLiteral("displayNr"), dispNr);
        item.insert(QStringLiteral("role"), r.role);
        item.insert(QStringLiteral("isUser"), r.role == QStringLiteral("user"));
        item.insert(QStringLiteral("modelLabel"), r.modelLabel);
        item.insert(QStringLiteral("hasCode"), r.content.contains(QStringLiteral("```")));
        item.insert(QStringLiteral("snippet"), cleanPearlSnippet(r.content, 160));
        out.push_back(item);
    }
    return out;
}

} // namespace mx

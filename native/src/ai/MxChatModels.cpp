#include "ai/MxModelSelectorBase.hpp"
#include "MxChatModels.hpp"

#include <QDate>
#include <QDateTime>
#include <QLocale>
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
    if (rows.size() == m_rows.size()) {
        bool same = true;
        for (std::size_t i = 0; i < rows.size(); ++i) {
            const auto& a = rows[i];
            const auto& b = m_rows[i];
            if (a.id != b.id || a.title != b.title || a.updatedAt != b.updatedAt
                || a.pinned != b.pinned || a.archived != b.archived
                || a.folderName != b.folderName || a.msgCount != b.msgCount
                || a.matchSnippet != b.matchSnippet) {
                same = false;
                break;
            }
        }
        if (same) return;
    }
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

int MxMessageListModel::uncompressedMessageCount() const {
    int n = 0;
    for (const auto& m : m_msgs) {
        if ((m.role == QLatin1String("user") || m.role == QLatin1String("assistant")) && m.kompBlockId.isEmpty()) ++n;
    }
    return n;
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
        case ModelLabelRole: {
            QString lbl = m.modelLabel;
            lbl.replace(QStringLiteral("::"), QStringLiteral(":"));
            return lbl;
        }
        case DurationLabelRole:
        case DurationSecRole:
            return m.durationMs > 0
                ? QString::number(static_cast<double>(m.durationMs) / 1000.0, 'f', 1) + QStringLiteral(" s")
                : QString();
        case TimeLabelRole:
            return m.createdAt > 0
                ? QDateTime::fromMSecsSinceEpoch(m.createdAt).toString(QStringLiteral("HH:mm"))
                : QString();
        case TokenStatsRole: {
            if (m.role != QStringLiteral("assistant")) return QString();
            const QLocale loc(QLocale::German);
            if (m.inputTokens > 0 || m.outputTokens > 0) {
                return QStringLiteral("In ") + loc.toString(m.inputTokens)
                    + QStringLiteral(" / Out ") + loc.toString(m.outputTokens) + QStringLiteral(" Token");
            }
            const int estOut = std::max(1, static_cast<int>((m.content.size() + m.reasoning.size()) / 4));
            return m.content.isEmpty() ? QString() : (QStringLiteral("Out ~") + loc.toString(estOut) + QStringLiteral(" Token"));
        }
        case TokPerSecRole: {
            if (m.role != QStringLiteral("assistant") || m.durationMs < 250) return QString();
            const int outTok = m.outputTokens > 0
                ? m.outputTokens
                : std::max(1, static_cast<int>((m.content.size() + m.reasoning.size()) / 4));
            const double tps = static_cast<double>(outTok) / (static_cast<double>(m.durationMs) / 1000.0);
            return tps > 0.1 ? (QString::number(tps, 'f', 1) + QStringLiteral(" tok/s")) : QString();
        }
        case BashSnippetRole:
            return m.role == QStringLiteral("assistant") ? extractFirstBashBlock(m.content) : QString();
        case IndexNrRole:
            return m.indexNr;
        case SenderAvatarRole:
            return m.senderAvatar;
        case ImagePathRole:
            return m.imagePath;
        case ImagePathsRole:
            return m.imagePaths;
        case DocAttachmentsRole:
            return m.docAttachments;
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
        {DurationSecRole, "durationSec"},
        {TimeLabelRole, "timeLabel"},
        {TokenStatsRole, "tokenStats"},
        {TokPerSecRole, "tokPerSec"},
        {BashSnippetRole, "bashSnippet"},
        {IndexNrRole, "indexNr"},
        {SenderAvatarRole, "senderAvatar"},
        {ImagePathRole, "imagePath"},
        {ImagePathsRole, "imagePaths"},
        {DocAttachmentsRole, "docAttachments"}
    };
}

static bool sameMsgRow(const VaultMessageRow& a, const VaultMessageRow& b) {
    return a.id == b.id && a.role == b.role && a.content == b.content
        && a.reasoning == b.reasoning && a.modelLabel == b.modelLabel
        && a.senderAvatar == b.senderAvatar && a.kompBlockId == b.kompBlockId
        && a.indexNr == b.indexNr && a.imagePath == b.imagePath
        && a.imagePaths == b.imagePaths && a.docAttachments == b.docAttachments;
}

void MxMessageListModel::setMessages(std::vector<VaultMessageRow> msgs) {
    const bool sameConv = !m_msgs.empty() && !msgs.empty()
        && !m_msgs.front().convId.isEmpty()
        && m_msgs.front().convId == msgs.front().convId;

    if (sameConv) {
        const std::size_t oldN = m_msgs.size();
        const std::size_t newN = msgs.size();
        if (oldN > newN) {
            beginRemoveRows(QModelIndex(), static_cast<int>(newN), static_cast<int>(oldN) - 1);
            m_msgs.resize(newN);
            endRemoveRows();
        }
        const std::size_t commonN = m_msgs.size();
        int firstDiff = -1, lastDiff = -1;
        for (std::size_t i = 0; i < commonN; ++i) {
            if (!sameMsgRow(msgs[i], m_msgs[i])) {
                m_msgs[i] = msgs[i];
                if (firstDiff < 0) firstDiff = static_cast<int>(i);
                lastDiff = static_cast<int>(i);
            }
        }
        if (firstDiff >= 0) {
            emit dataChanged(index(firstDiff, 0), index(lastDiff, 0));
        }
        if (newN > commonN) {
            beginInsertRows(QModelIndex(), static_cast<int>(commonN), static_cast<int>(newN) - 1);
            for (std::size_t i = commonN; i < newN; ++i) {
                m_msgs.push_back(std::move(msgs[i]));
            }
            endInsertRows();
        }
        if (oldN != newN || firstDiff >= 0) emit countChanged();
        return;
    }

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

void MxMessageListModel::updateLastAssistant(const QString& content, const QString& reasoning, qint64 durationMs, int inTokens, int outTokens) {
    int lastIdx = -1;
    for (int i = static_cast<int>(m_msgs.size()) - 1; i >= 0; --i) {
        if (m_msgs[static_cast<std::size_t>(i)].role == QLatin1String("assistant")) { lastIdx = i; break; }
        if (m_msgs[static_cast<std::size_t>(i)].role == QLatin1String("user")) break;
    }
    if (lastIdx < 0) {
        VaultMessageRow ph;
        ph.id = QStringLiteral("msg-live-%1").arg(QDateTime::currentMSecsSinceEpoch());
        ph.role = QStringLiteral("assistant");
        appendMessage(ph);
        lastIdx = static_cast<int>(m_msgs.size()) - 1;
    }
    auto& last = m_msgs[static_cast<std::size_t>(lastIdx)];
    const bool contentChanged = (last.content != content);
    const bool reasoningChanged = (last.reasoning != reasoning);
    const bool timeChanged = (last.durationMs != durationMs);
    const bool tokChanged = ((inTokens > 0 && last.inputTokens != inTokens)
                             || (outTokens > 0 && last.outputTokens != outTokens));
    last.content = content;
    last.reasoning = reasoning;
    last.durationMs = durationMs;
    if (inTokens > 0) last.inputTokens = inTokens;
    if (outTokens > 0) last.outputTokens = outTokens;

    QList<int> changedRoles;
    if (contentChanged) {
        changedRoles << ContentRole << BashSnippetRole;
    }
    if (reasoningChanged) {
        changedRoles << ReasoningRole;
    }
    if (timeChanged || tokChanged || contentChanged) {
        changedRoles << DurationLabelRole << DurationSecRole << TokenStatsRole << TokPerSecRole;
    }
    if (!changedRoles.isEmpty()) {
        const QModelIndex qIdx = index(lastIdx, 0);
        emit dataChanged(qIdx, qIdx, changedRoles);
    }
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

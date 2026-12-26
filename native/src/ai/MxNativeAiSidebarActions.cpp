#include "ai/MxNativeAiEngine.hpp"

#include <QCoreApplication>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonDocument>
#include <QJsonObject>
#include <QTimer>

namespace mx {


void MxNativeAiEngine::setSidebarViewMode(const QString& mode) {
    const QString norm = (mode == QStringLiteral("folders") || mode == QStringLiteral("archive"))
        ? mode : QStringLiteral("history");
    if (m_sidebarViewMode == norm) return;
    m_sidebarViewMode = norm;
    if (m_vault) m_vault->setSetting(QStringLiteral("ui.sidebarViewMode"), norm);
    emit sidebarDockChanged();
}

void MxNativeAiEngine::setSidebarSearchQuery(const QString& q) {
    if (m_sidebarSearchQuery == q) return;
    m_sidebarSearchQuery = q;
    filterConversations(q);
    emit sidebarDockChanged();
}

void MxNativeAiEngine::setSidebarDockSide(const QString& side) {
    const QString norm = (side == QStringLiteral("right")) ? QStringLiteral("right") : QStringLiteral("left");
    if (m_sidebarDockSide == norm) return;
    m_sidebarDockSide = norm;
    m_vault->setSetting(QStringLiteral("ui.sidebarDockSide"), norm);
    emit sidebarDockChanged();
}

void MxNativeAiEngine::startWelcomeDraft(const QString& folderName) {
    if (!m_vault) return;
    if (!m_activeConvId.isEmpty()) {
        m_prevConvId = m_activeConvId;
        m_prevConvTitle = m_activeConvTitle;
    }
    const QString cleanFolder = folderName.trimmed();
    m_welcomeDraftActive = false;
    m_draftFolderName = cleanFolder;
    if (!cleanFolder.isEmpty()) {
        const QString prefModel = m_vault->folderDefaultModel(cleanFolder);
        if (!prefModel.isEmpty()) setActiveModelId(prefModel);
    }
    const QString newId = m_vault->createConversation(
        QStringLiteral("Neuer Chat"), m_activeModelId, cleanFolder, QString());
    reloadConversationList();
    selectConversation(newId);
}

void MxNativeAiEngine::selectConversationAndJump(const QString& convId, int messageIndex) {
    selectConversation(convId);
    if (messageIndex >= 0) {
        QTimer::singleShot(35, this, [this, messageIndex]() {
            emit jumpToMessageRequested(messageIndex);
        });
    }
}

void MxNativeAiEngine::swapWithPreviousConversation() {
    if (m_prevConvId.isEmpty()) return;
    selectConversation(m_prevConvId);
}

void MxNativeAiEngine::renameConversation(const QString& convId, const QString& newTitle) {
    const QString clean = newTitle.trimmed();
    if (convId.isEmpty() || clean.isEmpty()) return;
    m_vault->renameConversation(convId, clean);
    if (m_activeConvId == convId) m_activeConvTitle = clean;
    reloadConversationList();
    emit activeConversationChanged();
}

void MxNativeAiEngine::duplicateConversation(const QString& convId) {
    if (convId.isEmpty()) return;
    const QString copyId = m_vault->duplicateConversation(convId);
    if (!copyId.isEmpty()) {
        reloadConversationList();
        selectConversation(copyId);
    }
}

void MxNativeAiEngine::toggleArchiveConversation(const QString& convId) {
    if (convId.isEmpty()) return;
    m_vault->toggleArchiveConversation(convId);
    reloadConversationList();
    if (m_activeConvId == convId) {
        if (!m_convModel.firstConversationId().isEmpty()) {
            selectConversation(m_convModel.firstConversationId());
        } else {
            startWelcomeDraft();
        }
    }
}

void MxNativeAiEngine::assignConversationFolder(const QString& convId, const QString& folderName) {
    if (convId.isEmpty()) return;
    m_vault->setConversationFolder(convId, folderName.trimmed());
    reloadConversationList();
}

void MxNativeAiEngine::splitConversationTail(const QString& convId) {
    if (convId.isEmpty()) return;
    const auto msgs = m_vault->loadMessages(convId);
    if (msgs.empty()) return;
    const QString newId = m_vault->splitConversationUpTo(convId, msgs.back().id);
    if (!newId.isEmpty()) {
        reloadConversationList();
        selectConversation(newId);
    }
}

bool MxNativeAiEngine::createChatFolder(const QString& folderName) {
    const bool ok = m_vault->createFolder(folderName);
    reloadConversationList();
    return ok;
}

bool MxNativeAiEngine::renameChatFolder(const QString& oldName, const QString& newName) {
    const bool ok = m_vault->renameFolder(oldName, newName);
    if (m_draftFolderName == oldName.trimmed()) m_draftFolderName = newName.trimmed();
    reloadConversationList();
    return ok;
}

bool MxNativeAiEngine::dissolveChatFolder(const QString& folderName) {
    const bool ok = m_vault->dissolveFolder(folderName);
    if (m_draftFolderName == folderName.trimmed()) m_draftFolderName.clear();
    reloadConversationList();
    return ok;
}

void MxNativeAiEngine::toggleChatFolderExpanded(const QString& folderName) {
    m_vault->toggleFolderExpanded(folderName);
    reloadConversationList();
}

void MxNativeAiEngine::setFolderPreferredModel(const QString& folderName, const QString& modelId) {
    m_vault->setFolderDefaultModel(folderName, modelId);
    reloadConversationList();
}

QString MxNativeAiEngine::exportConversation(const QString& convId, const QString& format) {
    if (convId.isEmpty()) return QString();
    if (format == QStringLiteral("json")) return m_vault->exportConversationJson(convId);
    return m_vault->exportConversationMarkdown(convId);
}

QString MxNativeAiEngine::conversationMarkdown(const QString& convId) const {
    return m_vault->buildConversationMarkdown(convId);
}

void MxNativeAiEngine::triggerStarterPrompt(const QString& promptText) {
    emit insertStarterPromptRequested(promptText);
}

void MxNativeAiEngine::reloadWelcomeConfig() {
    const QStringList paths = {
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/welcome-screen.json"),
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/welcome-screen.default.json"),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/system/welcome-screen.default.json"),
        QCoreApplication::applicationDirPath() + QStringLiteral("/../share/system/welcome-screen.default.json"),
        QStringLiteral("/usr/share/matrixel/system/welcome-screen.default.json")
    };
    for (const QString& p : paths) {
        QFile f(p);
        if (f.exists() && f.open(QIODevice::ReadOnly)) {
            const QJsonObject obj = QJsonDocument::fromJson(f.readAll()).object();
            if (!obj.isEmpty()) {
                m_welcomeConfig = obj.toVariantMap();
                emit welcomeConfigChanged();
                return;
            }
        }
    }
}

} // namespace mx

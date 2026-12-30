#pragma once

#include <QJsonArray>
#include <QJsonObject>
#include <QObject>
#include <QProcess>
#include <QString>
#include <functional>
#include <vector>

namespace mx {

struct NativeToolCall {
    QString id;
    QString name;
    QString argumentsJson;
    QJsonObject geminiRawPart;
};

struct NativeToolRoundEntry {
    std::vector<NativeToolCall> calls;
    std::vector<QString> results;
};

struct ToolAgentPolicy {
    std::size_t maxRounds = 50;
    int terminalTimeoutMs = 900000;
    QString synthesisPrompt;
    QString fallbackNotice;
};

class MxNativeToolAgent : public QObject {
    Q_OBJECT
public:
    explicit MxNativeToolAgent(QObject* parent = nullptr);

    static ToolAgentPolicy loadPolicy(const QString& vaultOverrideValue = QString());

    static void injectOpenRouterTools(QJsonObject& payload, bool terminalUnlocked);
    static void injectGeminiTools(QJsonObject& payload, bool terminalUnlocked);

    static void appendOpenRouterToolRounds(QJsonArray& msgs, const std::vector<NativeToolRoundEntry>& rounds);
    static void appendGeminiToolRounds(QJsonArray& contents, const std::vector<NativeToolRoundEntry>& rounds);

    static void accumulateOpenRouterDelta(std::vector<NativeToolCall>& calls, const QJsonObject& delta);
    static bool extractGeminiPartToolCall(std::vector<NativeToolCall>& calls, const QJsonObject& partObj);

    void executeToolCallsAsync(const std::vector<NativeToolCall>& calls,
                               const QString& defaultCwd,
                               std::function<void(const QString&)> onProgress,
                               std::function<void(const std::vector<QString>&)> onAllDone);

    void abortActive();
    bool isRunning() const { return m_proc != nullptr || !m_queue.empty(); }

private:
    void runNext(std::size_t idx);

    std::vector<NativeToolCall> m_queue;
    std::vector<QString> m_results;
    QString m_defaultCwd;
    std::function<void(const QString&)> m_onProgress;
    std::function<void(const std::vector<QString>&)> m_onAllDone;
    QProcess* m_proc = nullptr;
};

} // namespace mx

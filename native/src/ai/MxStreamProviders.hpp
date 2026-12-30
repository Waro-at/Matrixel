#pragma once

#include "MxChatModels.hpp"
#include "MxNativeModelCatalog.hpp"
#include "MxNativeToolAgent.hpp"
#include <QByteArray>
#include <QNetworkAccessManager>
#include <QNetworkReply>
#include <QObject>
#include <QPointer>
#include <QSslSocket>
#include <QTimer>
#include <QUrl>
#include <utility>
#include <vector>

namespace mx {

struct VisionPayloadItem {
    QString mimeType;
    QByteArray base64Data;
    QString fileName;
    QString audioFormat;
    QString extractedText;
};

struct StreamTurnRequest {
    NativeModelDescriptor model;
    QString systemPrompt;
    QString thinkingDepth; // "low" | "medium" | "high"
    QString apiKey;
    QString visionMimeType;
    QByteArray visionBase64;
    std::vector<VisionPayloadItem> visionItems;
    std::vector<VaultMessageRow> history;
    bool terminalUnlocked {false};
    std::vector<NativeToolRoundEntry> toolRounds;
    bool forceNoTools {false};
    QString synthesisDirective;
};

class IMxStreamProvider : public QObject {
    Q_OBJECT
public:
    explicit IMxStreamProvider(QNetworkAccessManager* net, QObject* parent = nullptr);
    ~IMxStreamProvider() override;

    virtual void startStream(const StreamTurnRequest& req) = 0;
    void abort();
    bool isRunning() const { return m_reply != nullptr || m_sslSock != nullptr; }

signals:
    void deltaReceived(const QString& contentDelta, const QString& reasoningDelta);
    void usageReceived(int inputTokens, int outputTokens, int cachedInputTokens = 0);
    void toolCallsRequested(const std::vector<NativeToolCall>& calls);
    void streamFinished(const QString& errorMessage);

protected:
    void attachReplyHandlers(QNetworkReply* reply);
    void postHttpsSseIpv4First(const QUrl& url,
                               const std::vector<std::pair<QByteArray, QByteArray>>& extraHeaders,
                               const QByteArray& jsonBody);
    virtual void parseLine(const QByteArray& line) = 0;

    QNetworkAccessManager* m_net {nullptr};
    QPointer<QNetworkReply> m_reply;
    QPointer<QSslSocket> m_sslSock;
    QPointer<QTimer> m_ipv4Timer;
    QByteArray m_pendingWriteBuf;
    qint64 m_pendingWriteOffset {0};
    QByteArray m_rawSockBuf;
    QByteArray m_ssePayloadBuf;
    QByteArray m_lineBuffer;
    QByteArray m_errorSample;
    bool m_headersParsed {false};
    bool m_isChunked {false};
    bool m_streamDoneEmitted {false};
    int m_httpStatus {0};
    QString m_apiFinishError;
    std::vector<NativeToolCall> m_pendingToolCalls;
};

class MxOllamaStreamProvider final : public IMxStreamProvider {
    Q_OBJECT
public:
    using IMxStreamProvider::IMxStreamProvider;
    void startStream(const StreamTurnRequest& req) override;
protected:
    void parseLine(const QByteArray& line) override;
private:
    bool m_insideThinkTag {false};
};

class MxOpenRouterStreamProvider final : public IMxStreamProvider {
    Q_OBJECT
public:
    using IMxStreamProvider::IMxStreamProvider;
    void startStream(const StreamTurnRequest& req) override;
protected:
    void parseLine(const QByteArray& line) override;
};

class MxGeminiStreamProvider final : public IMxStreamProvider {
    Q_OBJECT
public:
    using IMxStreamProvider::IMxStreamProvider;
    void startStream(const StreamTurnRequest& req) override;
protected:
    void parseLine(const QByteArray& line) override;
};


class MxAnthropicStreamProvider final : public IMxStreamProvider {
    Q_OBJECT
public:
    using IMxStreamProvider::IMxStreamProvider;
    void startStream(const StreamTurnRequest& req) override;
protected:
    void parseLine(const QByteArray& line) override;
};

QString sanitizeHistoryTextForProvider(const QString& raw, bool isAssistant);

} // namespace mx

#pragma once

#include "MxChatModels.hpp"
#include "MxNativeModelCatalog.hpp"
#include <QByteArray>
#include <QNetworkAccessManager>
#include <QNetworkReply>
#include <QObject>
#include <QPointer>
#include <vector>

namespace mx {

struct StreamTurnRequest {
    NativeModelDescriptor model;
    QString systemPrompt;
    QString thinkingDepth; // "low" | "medium" | "high"
    QString apiKey;
    QString visionMimeType;
    QByteArray visionBase64;
    std::vector<VaultMessageRow> history;
};

class IMxStreamProvider : public QObject {
    Q_OBJECT
public:
    explicit IMxStreamProvider(QNetworkAccessManager* net, QObject* parent = nullptr);
    ~IMxStreamProvider() override = default;

    virtual void startStream(const StreamTurnRequest& req) = 0;
    void abort();
    bool isRunning() const { return m_reply != nullptr; }

signals:
    void deltaReceived(const QString& contentDelta, const QString& reasoningDelta);
    void streamFinished(const QString& errorMessage);

protected:
    void attachReplyHandlers(QNetworkReply* reply);
    virtual void parseLine(const QByteArray& line) = 0;

    QNetworkAccessManager* m_net {nullptr};
    QPointer<QNetworkReply> m_reply;
    QByteArray m_lineBuffer;
    QByteArray m_errorSample;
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

} // namespace mx

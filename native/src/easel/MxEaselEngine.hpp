#pragma once

#include <QImage>
#include <QJsonObject>
#include <QNetworkAccessManager>
#include <QObject>
#include <QQuickImageProvider>
#include <QSet>
#include <QVariantList>

namespace mx {

class MxNativeAiEngine;

class MxEaselMediaImageProvider : public QQuickImageProvider {
public:
    MxEaselMediaImageProvider();
    QImage requestImage(const QString& id, QSize* size, const QSize& requestedSize) override;
};

class MxEaselEngine : public QObject {
    Q_OBJECT
    Q_PROPERTY(QVariantList portfolios READ portfolios NOTIFY easelChanged)
    Q_PROPERTY(QString activePortfolioId READ activePortfolioId WRITE setActivePortfolioId NOTIFY easelChanged)
    Q_PROPERTY(QString activePortfolioName READ activePortfolioName NOTIFY easelChanged)
    Q_PROPERTY(QVariantList threads READ threads NOTIFY easelChanged)
    Q_PROPERTY(QString activeThreadId READ activeThreadId WRITE setActiveThreadId NOTIFY easelChanged)
    Q_PROPERTY(QVariantMap activeVersionData READ activeVersionData NOTIFY easelChanged)
    Q_PROPERTY(QVariantList referenceCards READ referenceCards NOTIFY easelChanged)
    Q_PROPERTY(QVariantList lightTableItems READ lightTableItems NOTIFY easelChanged)
    Q_PROPERTY(int lightTableCount READ lightTableCount NOTIFY easelChanged)
    Q_PROPERTY(QString viewTab READ viewTab WRITE setViewTab NOTIFY easelChanged)
    Q_PROPERTY(QString aspectRatio READ aspectRatio WRITE setAspectRatio NOTIFY easelChanged)
    Q_PROPERTY(QString qualityTier READ qualityTier WRITE setQualityTier NOTIFY easelChanged)
    Q_PROPERTY(QString styleCategory READ styleCategory WRITE setStyleCategory NOTIFY easelChanged)
    Q_PROPERTY(QString stylePreset READ stylePreset WRITE setStylePreset NOTIFY easelChanged)
    Q_PROPERTY(bool continueFromVisible READ continueFromVisible WRITE setContinueFromVisible NOTIFY easelChanged)
    Q_PROPERTY(bool generating READ generating NOTIFY easelChanged)
    Q_PROPERTY(QString statusText READ statusText NOTIFY easelChanged)

public:
    explicit MxEaselEngine(MxNativeAiEngine* ai, QObject* parent = nullptr);

    QVariantList portfolios() const { return m_portfolios; }
    QString activePortfolioId() const { return m_activePortfolioId; }
    void setActivePortfolioId(const QString& pid);
    QString activePortfolioName() const { return m_activePortfolioName; }

    QVariantList threads() const { return m_threads; }
    QString activeThreadId() const { return m_activeThreadId; }
    void setActiveThreadId(const QString& tid);
    QVariantMap activeVersionData() const { return m_activeVersionData; }
    QVariantList referenceCards() const { return m_referenceCards; }
    QVariantList lightTableItems() const { return m_lightTableItems; }
    int lightTableCount() const { return m_lightTableIds.size(); }

    QString viewTab() const { return m_viewTab; } // "canvas" | "lighttable" | "sketch"
    void setViewTab(const QString& tab);

    QString aspectRatio() const { return m_aspectRatio; }
    void setAspectRatio(const QString& ar);
    QString qualityTier() const { return m_qualityTier; }
    void setQualityTier(const QString& qt);
    QString styleCategory() const { return m_styleCategory; }
    void setStyleCategory(const QString& cat);
    QString stylePreset() const { return m_stylePreset; }
    void setStylePreset(const QString& preset);
    bool continueFromVisible() const { return m_continueFromVisible; }
    void setContinueFromVisible(bool v);

    bool generating() const { return m_generating; }
    QString statusText() const { return m_statusText; }

    Q_INVOKABLE void reloadEaselDb();
    Q_INVOKABLE void selectVersionIndex(int idx);
    Q_INVOKABLE void toggleLightTableSelection(const QString& threadId);
    Q_INVOKABLE void clearLightTableSelection();
    Q_INVOKABLE QString exportLightTableSelection(bool includePrompts);
    Q_INVOKABLE bool importPhotoToAtelier(const QString& filePath);
    Q_INVOKABLE void sendActiveImageToChat();
    Q_INVOKABLE void createNewSheet();
    Q_INVOKABLE void generateOrPaintImage(const QString& userWish);

signals:
    void easelChanged();

private:
    bool saveEaselDbAtomically();
    void rebuildState();
    QString storeMediaBytes(const QByteArray& bytes, const QString& mimeType, const QString& fileName);

    MxNativeAiEngine* m_ai {nullptr};
    QNetworkAccessManager m_net;
    QString m_dbPath;
    QString m_mediaDir;
    QJsonObject m_dbObj;

    QVariantList m_portfolios;
    QString m_activePortfolioId;
    QString m_activePortfolioName {QStringLiteral("Allgemeines Atelier")};
    QVariantList m_threads;
    QString m_activeThreadId;
    QVariantMap m_activeVersionData;
    QVariantList m_referenceCards;
    QSet<QString> m_lightTableIds;
    QVariantList m_lightTableItems;

    QString m_viewTab {QStringLiteral("canvas")};
    QString m_aspectRatio {QStringLiteral("1:1")};
    QString m_qualityTier {QStringLiteral("1K")};
    QString m_styleCategory {QStringLiteral("foto")};
    QString m_stylePreset {QStringLiteral("Frei / Unverfälscht")};
    bool m_continueFromVisible {true};
    bool m_generating {false};
    QString m_statusText {QStringLiteral("🎨 Bilder-Atelier & Leuchttisch bereit")};
};

} // namespace mx

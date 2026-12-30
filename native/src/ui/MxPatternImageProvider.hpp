#pragma once

#include <QQuickImageProvider>
#include <QHash>
#include <QStringList>
#include <QImage>
#include <QMutex>
#include <QColor>

namespace mx {

class MxHardwareProfile;

class MxPatternImageProvider : public QQuickImageProvider {
public:
    explicit MxPatternImageProvider(const MxHardwareProfile* hwProfile = nullptr);

    QImage requestImage(const QString& id, QSize* size, const QSize& requestedSize) override;
    void setHardwareProfile(const MxHardwareProfile* hwProfile);
    void clearCache();
    int cacheSize() const;

    static QString canonicalPatternId(const QString& rawId);

private:
    const MxHardwareProfile* m_hw = nullptr;
    mutable QMutex m_mutex;
    struct CacheEntry {
        QImage image;
        QSize naturalSize;
    };
    QHash<QString, CacheEntry> m_cache;
    QStringList m_lruKeys;
    static constexpr int kMaxCacheEntries = 128;

    void insertCachedLocked(const QString& key, const QImage& img, const QSize& naturalSize);
    static QString findPatternFile(const QString& packId, const QString& patternName);

    static QImage renderMatrixGrid2472(int pxSide, qreal dpr, const QColor& primary, const QColor& secondary, bool use16Bit);
    static QImage renderCosmosStars(int pxSide, qreal dpr, const QColor& primary, const QColor& secondary, bool use16Bit);
    static QImage renderPaperGrain(int pxSide, qreal dpr, const QColor& primary, const QColor& secondary, bool use16Bit);
    static QImage renderBlueprint(int pxSide, qreal dpr, const QColor& primary, const QColor& secondary, bool use16Bit);
    static QImage renderLightSphere(int pxSide, qreal dpr, const QColor& primary, const QColor& secondary, bool use16Bit);
    static QImage renderSubtleFallback(int pxSide, qreal dpr, const QColor& primary, bool use16Bit);
};

} // namespace mx

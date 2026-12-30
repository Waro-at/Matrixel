#pragma once

#include <QColor>
#include <QHash>
#include <QImage>
#include <QMutex>
#include <QQuickImageProvider>
#include <QString>
#include <QStringList>

namespace mx {

class MxIconRegistry;
class MxHardwareProfile;

class MxIconImageProvider : public QQuickImageProvider {
public:
    explicit MxIconImageProvider(MxIconRegistry* registry = nullptr,
                                 const MxHardwareProfile* hwProfile = nullptr);

    QImage requestImage(const QString& id, QSize* size, const QSize& requestedSize) override;

    void clearCache();
    int cachedCount() const;

    static MxIconImageProvider* globalInstance();
    static bool hasPackIcon(const QString& packId, const QString& iconSetId, const QString& name);

private:
    static bool renderCandidateCpu(const QString& filePath,
                                   bool isRaster,
                                   bool pixelPerfect,
                                   bool allowTint,
                                   const QColor& tintColor,
                                   int pxW,
                                   int pxH,
                                   QImage& outImage);

    MxIconRegistry* m_registry {nullptr};
    const MxHardwareProfile* m_hwProfile {nullptr};
    mutable QMutex m_mutex;
    QHash<QString, QImage> m_cache;
    QStringList m_cacheOrder;
};

} // namespace mx

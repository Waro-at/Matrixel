#pragma once

#include <QColor>
#include <QHash>
#include <QImage>
#include <QMutex>
#include <QQuickImageProvider>
#include <QVariantList>

namespace mx {

class MxPatternImageProvider : public QQuickImageProvider {
public:
    MxPatternImageProvider();

    QImage requestImage(const QString& id, QSize* size, const QSize& requestedSize) override;

    static QVariantList availablePatternsCatalog();
    static QImage renderSeamlessTile(const QString& patternId, const QColor& tint, int tileSize = 128);

private:
    QMutex m_mutex;
    QHash<QString, QImage> m_cache;
};

} // namespace mx

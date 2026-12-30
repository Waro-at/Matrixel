#include "ui/MxIconImageProvider.hpp"
#include "ui/MxHardwareProfile.hpp"
#include "ui/MxIconRegistry.hpp"

#include <QCoreApplication>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QMutexLocker>
#include <QPainter>
#include <QSvgRenderer>
#include <QUrl>
#include <QUrlQuery>
#include <algorithm>
#include <cmath>

namespace mx {

namespace {

MxIconImageProvider* g_iconProviderInstance = nullptr;
constexpr int kMaxCacheEntries = 512;
constexpr qint64 kMaxIconFileBytes = 2 * 1024 * 1024;

QColor parseTintQueryColor(const QString& raw, bool* outExplicitNoTint) {
    if (outExplicitNoTint) *outExplicitNoTint = false;
    QString c = QUrl::fromPercentEncoding(raw.toUtf8()).trimmed();
    if (c.isEmpty()) return QColor(QStringLiteral("#e2e8f0"));
    if (c.compare(QLatin1String("none"), Qt::CaseInsensitive) == 0
        || c.compare(QLatin1String("original"), Qt::CaseInsensitive) == 0) {
        if (outExplicitNoTint) *outExplicitNoTint = true;
        return QColor();
    }
    if (!c.startsWith(QLatin1Char('#'))
        && (c.size() == 6 || c.size() == 8 || c.size() == 3)) {
        const QColor hexTry(QLatin1Char('#') + c);
        if (hexTry.isValid()) return hexTry;
    }
    const QColor parsed(c);
    return parsed.isValid() ? parsed : QColor(QStringLiteral("#e2e8f0"));
}

} // namespace

MxIconImageProvider::MxIconImageProvider(MxIconRegistry* registry,
                                         const MxHardwareProfile* hwProfile)
    : QQuickImageProvider(QQuickImageProvider::Image),
      m_registry(registry),
      m_hwProfile(hwProfile) {
    g_iconProviderInstance = this;
}

MxIconImageProvider* MxIconImageProvider::globalInstance() {
    return g_iconProviderInstance;
}

void MxIconImageProvider::clearCache() {
    QMutexLocker lock(&m_mutex);
    m_cache.clear();
    m_cacheOrder.clear();
}

int MxIconImageProvider::cachedCount() const {
    QMutexLocker lock(&m_mutex);
    return m_cache.size();
}

bool MxIconImageProvider::hasPackIcon(const QString& packId, const QString& iconSetId, const QString& name) {
    const QString cleanName = MxIconRegistry::sanitizeIconToken(name);
    if (cleanName.isEmpty()) return false;
    if (MxIconRegistry* reg = MxIconRegistry::globalInstance()) {
        const QString cleanPack = MxIconRegistry::sanitizeIconToken(packId);
        const QString normSet = MxIconRegistry::normalizeSetId(iconSetId, cleanPack);
        return !reg->resolveIconPath(normSet, cleanName, cleanPack).isEmpty();
    }
    return false;
}

bool MxIconImageProvider::renderCandidateCpu(const QString& filePath,
                                             bool isRaster,
                                             bool pixelPerfect,
                                             bool allowTint,
                                             const QColor& tintColor,
                                             int pxW,
                                             int pxH,
                                             QImage& outImage) {
    const QFileInfo fi(filePath);
    if (!fi.exists() || !fi.isFile() || fi.size() <= 0 || fi.size() > kMaxIconFileBytes) {
        return false;
    }

    QImage canvas(pxW, pxH, QImage::Format_ARGB32_Premultiplied);
    canvas.fill(Qt::transparent);

    if (!isRaster) {
        QFile f(filePath);
        if (!f.open(QIODevice::ReadOnly)) return false;
        const QByteArray svgBytes = f.readAll();
        if (svgBytes.isEmpty()) return false;

        QSvgRenderer renderer(svgBytes);
        if (!renderer.isValid()) return false;

        const bool svgForbidsTint = svgBytes.contains("data-mx-notint=\"true\"");
        QPainter painter(&canvas);
        painter.setRenderHint(QPainter::Antialiasing, !pixelPerfect);
        painter.setRenderHint(QPainter::SmoothPixmapTransform, !pixelPerfect);
        renderer.render(&painter, QRectF(0.0, 0.0, pxW, pxH));

        if (allowTint && !svgForbidsTint && tintColor.isValid() && tintColor.alpha() > 0) {
            painter.setCompositionMode(QPainter::CompositionMode_SourceIn);
            painter.fillRect(canvas.rect(), tintColor);
        }
        outImage = canvas;
        return true;
    }

    QImage raw(filePath);
    if (raw.isNull()) return false;
    const QImage scaled = raw.scaled(pxW, pxH, Qt::KeepAspectRatio,
                                     pixelPerfect ? Qt::FastTransformation : Qt::SmoothTransformation);
    QPainter painter(&canvas);
    painter.setRenderHint(QPainter::SmoothPixmapTransform, !pixelPerfect);
    const int x = (pxW - scaled.width()) / 2;
    const int y = (pxH - scaled.height()) / 2;
    painter.drawImage(x, y, scaled);

    if (allowTint && tintColor.isValid() && tintColor.alpha() > 0) {
        painter.setCompositionMode(QPainter::CompositionMode_SourceIn);
        painter.fillRect(canvas.rect(), tintColor);
    }
    outImage = canvas;
    return true;
}

QImage MxIconImageProvider::requestImage(const QString& id, QSize* size, const QSize& requestedSize) {
    // Unterstützt Master v3: image://mxicon/<set>/<name>?color=...&dpr=...(&tier=...&v=...&pack=...)
    // sowie Legacy 4-Teilig: image://mxicon/<packId>/<set>/<name>/<hexOhneRaute>
    const int qIdx = id.indexOf(QLatin1Char('?'));
    const QString pathPart = (qIdx >= 0) ? id.left(qIdx) : id;
    const QString queryPart = (qIdx >= 0) ? id.mid(qIdx + 1) : QString();
    const QStringList segs = pathPart.split(QLatin1Char('/'), Qt::SkipEmptyParts);

    QString packId;
    QString rawSetId;
    QString rawName;
    QString rawColor;
    double rawDpr = 1.0;
    int tierIdx = m_hwProfile ? m_hwProfile->tierIndex() : 1;
    bool hiDpiAllowed = m_hwProfile ? m_hwProfile->enableHiDpiPatterns() : (tierIdx > 0);

    if (qIdx < 0 && segs.size() >= 4) {
        packId = segs.value(0);
        rawSetId = segs.value(1);
        rawName = segs.value(2);
        rawColor = QLatin1Char('#') + segs.value(3);
    } else {
        rawSetId = segs.value(0);
        rawName = segs.value(1);
        const QUrlQuery q(queryPart);
        rawColor = q.queryItemValue(QStringLiteral("color"), QUrl::FullyDecoded);
        packId = q.queryItemValue(QStringLiteral("pack"), QUrl::FullyDecoded);
        if (q.hasQueryItem(QStringLiteral("dpr"))) {
            bool ok = false;
            const double parsed = q.queryItemValue(QStringLiteral("dpr")).toDouble(&ok);
            rawDpr = (ok && std::isfinite(parsed) && parsed > 0.0) ? parsed : 1.0;
        }
        if (q.hasQueryItem(QStringLiteral("tier"))) {
            bool ok = false;
            const int parsedTier = q.queryItemValue(QStringLiteral("tier")).toInt(&ok);
            if (ok) {
                tierIdx = std::clamp(parsedTier, 0, 2);
                hiDpiAllowed = (tierIdx > 0);
            }
        }
    }

    if (!std::isfinite(rawDpr) || rawDpr <= 0.0) rawDpr = 1.0;
    const double maxTierDpr = !hiDpiAllowed ? 1.0 : (tierIdx >= 2 ? 3.0 : 2.0);
    const double effectiveDpr = std::clamp(rawDpr, 1.0, maxTierDpr);

    const int fallbackPx = std::clamp(static_cast<int>(std::lround(24.0 * effectiveDpr)), 8, 512);
    const int pxW = std::clamp(requestedSize.width() > 0 ? requestedSize.width()
                               : (requestedSize.height() > 0 ? requestedSize.height() : fallbackPx), 8, 512);
    const int pxH = std::clamp(requestedSize.height() > 0 ? requestedSize.height() : pxW, 8, 512);

    const QString cleanName = MxIconRegistry::sanitizeIconToken(QUrl::fromPercentEncoding(rawName.toUtf8()));
    if (cleanName.isEmpty()) {
        QImage empty(pxW, pxH, QImage::Format_ARGB32_Premultiplied);
        empty.fill(Qt::transparent);
        empty.setDevicePixelRatio(effectiveDpr);
        if (size) *size = empty.size();
        return empty;
    }

    MxIconRegistry* reg = m_registry ? m_registry : MxIconRegistry::globalInstance();
    const QString cleanPack = MxIconRegistry::sanitizeIconToken(packId);
    const QString normSet = MxIconRegistry::normalizeSetId(QUrl::fromPercentEncoding(rawSetId.toUtf8()), cleanPack);
    const int regVer = reg ? reg->iconSetVersion() : 1;

    bool explicitNoTint = false;
    const QColor tintColor = parseTintQueryColor(rawColor, &explicitNoTint);
    const QString colorKey = explicitNoTint ? QStringLiteral("orig") : tintColor.name(QColor::HexArgb);
    const int dprMilli = static_cast<int>(std::lround(effectiveDpr * 1000.0));

    const QString cacheKey = QStringLiteral("%1|%2|%3|%4|%5x%6|%7|t%8|v%9")
                                 .arg(cleanPack, normSet, cleanName, colorKey)
                                 .arg(pxW).arg(pxH).arg(dprMilli).arg(tierIdx).arg(regVer);
    {
        QMutexLocker lock(&m_mutex);
        auto it = m_cache.constFind(cacheKey);
        if (it != m_cache.cend()) {
            if (size) *size = it.value().size();
            return it.value();
        }
    }

    QImage result;
    bool renderedOk = false;

    if (reg) {
        const auto candidates = reg->resolveCandidates(cleanPack, normSet, cleanName);
        for (const ResolvedIconCandidate& cand : candidates) {
            if (renderCandidateCpu(cand.filePath, cand.isRaster, cand.pixelPerfect,
                                   !explicitNoTint && cand.allowTint, tintColor, pxW, pxH, result)) {
                renderedOk = true;
                break;
            }
        }
    }

    // Stufe 4b: Deterministisches Notfall-SVG auf CPU-Ebene (falls Iconname völlig unbekannt)
    if (!renderedOk) {
        result = QImage(pxW, pxH, QImage::Format_ARGB32_Premultiplied);
        result.fill(Qt::transparent);
        QSvgRenderer fallbackRenderer(MxIconRegistry::synthesizeFallbackSvg(cleanName));
        if (fallbackRenderer.isValid()) {
            QPainter painter(&result);
            painter.setRenderHint(QPainter::Antialiasing, true);
            fallbackRenderer.render(&painter, QRectF(0.0, 0.0, pxW, pxH));
            if (!explicitNoTint && tintColor.isValid() && tintColor.alpha() > 0) {
                painter.setCompositionMode(QPainter::CompositionMode_SourceIn);
                painter.fillRect(result.rect(), tintColor);
            }
        }
    }

    result.setDevicePixelRatio(effectiveDpr);
    if (size) *size = result.size();

    {
        QMutexLocker lock(&m_mutex);
        if (!m_cache.contains(cacheKey)) {
            while (m_cache.size() >= kMaxCacheEntries && !m_cacheOrder.isEmpty()) {
                m_cache.remove(m_cacheOrder.takeFirst());
            }
            m_cache.insert(cacheKey, result);
            m_cacheOrder.append(cacheKey);
        }
    }
    return result;
}

} // namespace mx

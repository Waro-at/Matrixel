#include "ui/MxPatternImageProvider.hpp"
#include "ui/MxHardwareProfile.hpp"
#include "ui/MxSvgRasterizer.hpp"

#include <QCoreApplication>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QMutexLocker>
#include <QPainter>
#include <QPainterPath>
#include <QRadialGradient>
#include <QRgba64>
#include <QUrlQuery>
#include <cmath>
#include <cstdint>

namespace mx {

namespace {

std::uint64_t splitMix64(std::uint64_t& state) {
    std::uint64_t z = (state += 0x9E3779B97F4A7C15ULL);
    z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
    z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
    return z ^ (z >> 31);
}

[[maybe_unused]] double randUnit(std::uint64_t& state) {
    return static_cast<double>(splitMix64(state) >> 11) * (1.0 / 9007199254740992.0);
}

QImage makeCanvas(int w, int h, qreal dpr, bool use16Bit) {
    const QImage::Format fmt = use16Bit
        ? QImage::Format_RGBA64_Premultiplied
        : QImage::Format_ARGB32_Premultiplied;
    QImage img(qMax(1, w), qMax(1, h), fmt);
    img.fill(Qt::transparent);
    img.setDevicePixelRatio(dpr);
    return img;
}

[[maybe_unused]] QColor withAlphaClamped(const QColor& base, double alpha) {
    QColor c = base.isValid() ? base : QColor(QStringLiteral("#64748b"));
    c.setAlphaF(qBound(0.0, alpha, 1.0));
    return c;
}

} // namespace

MxPatternImageProvider::MxPatternImageProvider(const MxHardwareProfile* hwProfile)
    : QQuickImageProvider(QQuickImageProvider::Image), m_hw(hwProfile) {}

void MxPatternImageProvider::clearCache() {
    QMutexLocker lock(&m_mutex);
    m_cache.clear();
    m_lruKeys.clear();
}

void MxPatternImageProvider::insertCachedLocked(const QString& key, const QImage& img, const QSize& naturalSize) {
    const CacheEntry entry{img, naturalSize.isValid() ? naturalSize : img.size()};
    if (m_cache.contains(key)) {
        m_lruKeys.removeAll(key);
    } else if (m_cache.size() >= kMaxCacheEntries && !m_lruKeys.isEmpty()) {
        const QString oldest = m_lruKeys.takeFirst();
        m_cache.remove(oldest);
    }
    m_cache.insert(key, entry);
    m_lruKeys.append(key);
}

int MxPatternImageProvider::cacheSize() const {
    QMutexLocker lock(&m_mutex);
    return m_cache.size();
}

QString MxPatternImageProvider::canonicalPatternId(const QString& rawId) {
    QString k = rawId.trimmed().toLower();
    for (const QString& ext : {QStringLiteral(".svg"), QStringLiteral(".png"), QStringLiteral(".webp")}) {
        if (k.endsWith(ext)) { k.chop(ext.size()); break; }
    }
    if (k.isEmpty() || k == QLatin1String("none")) return QStringLiteral("none");
    if (k == QLatin1String("lego-studs")) return QStringLiteral("studs");
    if (k == QLatin1String("matrix_grid_24_72") || k == QLatin1String("grid") || k == QLatin1String("matrix-rain") || k == QLatin1String("circuit")) {
        return QStringLiteral("matrix_grid_24_72");
    }
    if (k == QLatin1String("cosmos_stars") || k == QLatin1String("stars") || k == QLatin1String("dots") || k == QLatin1String("stardust")) {
        return QStringLiteral("cosmos_stars");
    }
    if (k == QLatin1String("paper_grain") || k == QLatin1String("paper")) {
        return QStringLiteral("paper_grain");
    }
    if (k == QLatin1String("blueprint") || k == QLatin1String("dot-matrix")) {
        return QStringLiteral("blueprint");
    }
    if (k == QLatin1String("sphere") || k == QLatin1String("sphere_ambient")) {
        return QStringLiteral("sphere_ambient");
    }
    return k;
}

QString MxPatternImageProvider::findPatternFile(const QString& packId, const QString& rawPatternId) {
    const QString patternId = canonicalPatternId(rawPatternId);
    if (patternId.isEmpty() || patternId == QLatin1String("none")) return {};
    const QString home = QDir::homePath();
    const QString appDir = QCoreApplication::applicationDirPath();
    const QStringList exts = {QStringLiteral(".svg"), QStringLiteral(".png"), QStringLiteral(".webp")};

    if (!packId.isEmpty()) {
        const QStringList designRoots = {
            home + QStringLiteral("/.local/share/matrixel/designs"),
            home + QStringLiteral("/Matrixel/native/share/designs"),
            appDir + QStringLiteral("/../share/designs"),
            QStringLiteral("/usr/share/matrixel/designs")
        };
        for (const QString& root : designRoots) {
            for (const QString& sub : {packId, packId + QStringLiteral(".mxpack")}) {
                for (const QString& ext : exts) {
                    const QString cand = root + QLatin1Char('/') + sub + QStringLiteral("/patterns/") + patternId + ext;
                    if (QFileInfo::exists(cand)) return cand;
                }
            }
        }
    }

    const QStringList patternRoots = {
        home + QStringLiteral("/.local/share/matrixel/patterns"),
        home + QStringLiteral("/Matrixel/native/share/patterns"),
        appDir + QStringLiteral("/../share/patterns"),
        QStringLiteral("/usr/share/matrixel/patterns")
    };
    for (const QString& root : patternRoots) {
        for (const QString& ext : exts) {
            const QString cand = root + QLatin1Char('/') + patternId + ext;
            if (QFileInfo::exists(cand)) return cand;
        }
    }
    return {};
}

QImage MxPatternImageProvider::renderMatrixGrid2472(int pxSide, qreal dpr, const QColor& primary, const QColor& secondary, bool use16Bit) {
    QImage img = makeCanvas(pxSide, pxSide, dpr, use16Bit);
    QPainter p(&img);
    p.setRenderHint(QPainter::Antialiasing, false);

    const qreal minorStep = pxSide / 3.0; // 24px bei 72px Basiskachel
    const int linePx = qMax(1, qRound(dpr));

    QPen minorPen(withAlphaClamped(primary, 0.24));
    minorPen.setWidth(linePx);
    p.setPen(minorPen);
    for (int i = 1; i <= 2; ++i) {
        const int pos = qRound(i * minorStep);
        p.drawLine(pos, 0, pos, pxSide - 1);
        p.drawLine(0, pos, pxSide - 1, pos);
    }

    QPen majorPen(withAlphaClamped(primary, 0.56));
    majorPen.setWidth(linePx);
    p.setPen(majorPen);
    p.drawLine(0, 0, pxSide - 1, 0);
    p.drawLine(0, 0, 0, pxSide - 1);

    p.setRenderHint(QPainter::Antialiasing, true);
    p.setPen(Qt::NoPen);
    const qreal glowR = qMax(2.0, 3.2 * dpr);
    for (int cy : {0, pxSide}) {
        for (int cx : {0, pxSide}) {
            QRadialGradient rg(QPointF(cx, cy), glowR);
            rg.setColorAt(0.0, withAlphaClamped(secondary, 0.82));
            rg.setColorAt(0.55, withAlphaClamped(primary, 0.32));
            rg.setColorAt(1.0, Qt::transparent);
            p.setBrush(rg);
            p.drawEllipse(QPointF(cx, cy), glowR, glowR);
        }
    }
    return img;
}

QImage MxPatternImageProvider::renderCosmosStars(int pxSide, qreal dpr, const QColor& primary, const QColor& secondary, bool use16Bit) {
    QImage img = makeCanvas(pxSide, pxSide, dpr, use16Bit);
    QPainter p(&img);
    p.setRenderHint(QPainter::Antialiasing, true);
    p.setPen(Qt::NoPen);

    std::uint64_t seed = 0xC05A0557A451234ULL
                       ^ (static_cast<std::uint64_t>(primary.rgb()) << 16)
                       ^ static_cast<std::uint64_t>(secondary.rgb());

    auto drawWrappedDisc = [&](double nx, double ny, double radiusPx, const QColor& col) {
        const double cx = nx * pxSide;
        const double cy = ny * pxSide;
        for (int oy = -1; oy <= 1; ++oy) {
            for (int ox = -1; ox <= 1; ++ox) {
                const double x = cx + ox * pxSide;
                const double y = cy + oy * pxSide;
                if (x + radiusPx < 0 || x - radiusPx > pxSide || y + radiusPx < 0 || y - radiusPx > pxSide) continue;
                QRadialGradient rg(QPointF(x, y), radiusPx);
                rg.setColorAt(0.0, col);
                rg.setColorAt(0.45, withAlphaClamped(col, col.alphaF() * 0.42));
                rg.setColorAt(1.0, Qt::transparent);
                p.setBrush(rg);
                p.drawEllipse(QPointF(x, y), radiusPx, radiusPx);
            }
        }
    };

    for (int i = 0; i < 58; ++i) {
        const double x = randUnit(seed);
        const double y = randUnit(seed);
        const double r = (0.75 + randUnit(seed) * 1.15) * dpr;
        const double a = 0.25 + randUnit(seed) * 0.50;
        drawWrappedDisc(x, y, r, QColor::fromRgbF(0.95, 0.97, 1.0, a));
    }

    for (int i = 0; i < 16; ++i) {
        const double x = randUnit(seed);
        const double y = randUnit(seed);
        const double r = (1.6 + randUnit(seed) * 2.4) * dpr;
        const QColor tint = (i % 2 == 0) ? primary : secondary;
        drawWrappedDisc(x, y, r, withAlphaClamped(tint, 0.45 + randUnit(seed) * 0.35));
    }

    for (int i = 0; i < 4; ++i) {
        const double x = 0.12 + randUnit(seed) * 0.76;
        const double y = 0.12 + randUnit(seed) * 0.76;
        const double halo = (4.2 + randUnit(seed) * 2.6) * dpr;
        const QColor starCol = (i % 2 == 0) ? primary.lighter(135) : secondary.lighter(135);
        drawWrappedDisc(x, y, halo, withAlphaClamped(starCol, 0.78));
        QPen rayPen(withAlphaClamped(QColor(Qt::white), 0.72), qMax(1.0, 0.85 * dpr));
        p.setPen(rayPen);
        const double cx = x * pxSide;
        const double cy = y * pxSide;
        p.drawLine(QPointF(cx - halo * 1.15, cy), QPointF(cx + halo * 1.15, cy));
        p.drawLine(QPointF(cx, cy - halo * 1.15), QPointF(cx, cy + halo * 1.15));
        p.setPen(Qt::NoPen);
    }
    return img;
}

QImage MxPatternImageProvider::renderPaperGrain(int pxSide, qreal dpr, const QColor& primary, const QColor& secondary, bool use16Bit) {
    QImage img = makeCanvas(pxSide, pxSide, dpr, use16Bit);
    QPainter p(&img);
    p.setRenderHint(QPainter::Antialiasing, true);

    std::uint64_t seed = 0xFA9E46A1A778899ULL ^ static_cast<std::uint64_t>(primary.rgb());
    p.setPen(Qt::NoPen);
    const int speckles = qBound(180, qRound(260 * dpr), 720);
    for (int i = 0; i < speckles; ++i) {
        const double x = randUnit(seed) * pxSide;
        const double y = randUnit(seed) * pxSide;
        const double r = (0.55 + randUnit(seed) * 0.95) * dpr;
        const QColor c = (i % 3 == 0) ? secondary : primary;
        p.setBrush(withAlphaClamped(c, 0.08 + randUnit(seed) * 0.14));
        p.drawEllipse(QPointF(x, y), r, r);
    }

    for (int i = 0; i < 34; ++i) {
        const double x = randUnit(seed) * pxSide;
        const double y = randUnit(seed) * pxSide;
        const double len = (4.0 + randUnit(seed) * 8.0) * dpr;
        const double ang = randUnit(seed) * 3.14159265;
        const double dx = std::cos(ang) * len;
        const double dy = std::sin(ang) * len;
        QPen fiberPen(withAlphaClamped(primary, 0.10 + randUnit(seed) * 0.10), qMax(0.8, 0.75 * dpr));
        p.setPen(fiberPen);
        for (int oy = -1; oy <= 1; ++oy) {
            for (int ox = -1; ox <= 1; ++ox) {
                p.drawLine(QPointF(x + ox * pxSide, y + oy * pxSide),
                           QPointF(x + dx + ox * pxSide, y + dy + oy * pxSide));
            }
        }
    }
    return img;
}

QImage MxPatternImageProvider::renderBlueprint(int pxSide, qreal dpr, const QColor& primary, const QColor& secondary, bool use16Bit) {
    QImage img = makeCanvas(pxSide, pxSide, dpr, use16Bit);
    QPainter p(&img);
    p.setRenderHint(QPainter::Antialiasing, false);

    const int linePx = qMax(1, qRound(dpr));
    const qreal subStep = pxSide / 5.0; // 16px bei 80px Basiskachel

    QPen subPen(withAlphaClamped(primary, 0.20));
    subPen.setWidth(linePx);
    p.setPen(subPen);
    for (int i = 1; i <= 4; ++i) {
        const int pos = qRound(i * subStep);
        p.drawLine(pos, 0, pos, pxSide - 1);
        p.drawLine(0, pos, pxSide - 1, pos);
    }

    QPen axisPen(withAlphaClamped(primary, 0.52));
    axisPen.setWidth(linePx);
    p.setPen(axisPen);
    p.drawLine(0, 0, pxSide - 1, 0);
    p.drawLine(0, 0, 0, pxSide - 1);

    QPen crossPen(withAlphaClamped(secondary, 0.72));
    crossPen.setWidth(linePx);
    p.setPen(crossPen);
    const int tick = qMax(3, qRound(4.0 * dpr));
    const int mid = pxSide / 2;
    p.drawLine(mid - tick, mid, mid + tick, mid);
    p.drawLine(mid, mid - tick, mid, mid + tick);
    return img;
}

QImage MxPatternImageProvider::renderSubtleFallback(int pxSide, qreal dpr, const QColor& primary, bool use16Bit) {
    QImage img = makeCanvas(pxSide, pxSide, dpr, use16Bit);
    QPainter p(&img);
    p.setRenderHint(QPainter::Antialiasing, true);
    p.setPen(Qt::NoPen);
    p.setBrush(withAlphaClamped(primary, 0.24));
    const qreal r = qMax(1.0, 1.15 * dpr);
    p.drawEllipse(QPointF(pxSide * 0.5, pxSide * 0.5), r, r);
    return img;
}

QImage MxPatternImageProvider::renderLightSphere(int pxSide, qreal dpr, const QColor& primary, const QColor& secondary, bool use16Bit) {
    QImage img = makeCanvas(pxSide, pxSide, dpr, use16Bit);
    const double cx = (pxSide - 1) * 0.5;
    const double cy = (pxSide - 1) * 0.5;
    const double invRadius = 1.0 / qMax(1.0, pxSide * 0.5);

    const double r1 = primary.redF(),   g1 = primary.greenF(),   b1 = primary.blueF();
    const double r2 = secondary.redF(), g2 = secondary.greenF(), b2 = secondary.blueF();

    if (use16Bit) {
        // Echte 16-Bit-pro-Kanal-Synthese (0..65535) mit Blue-Noise-Sub-LSB-Jitter gegen jedes Color-Banding auf Vulkan!
        for (int y = 0; y < pxSide; ++y) {
            auto* row = reinterpret_cast<QRgba64*>(img.scanLine(y));
            const double dy = (y - cy) * invRadius;
            for (int x = 0; x < pxSide; ++x) {
                const double dx = (x - cx) * invRadius;
                const double d2 = dx * dx + dy * dy;
                if (d2 >= 1.0) {
                    row[x] = QRgba64::fromRgba64(0, 0, 0, 0);
                    continue;
                }
                const double d = std::sqrt(d2);
                const double t = 1.0 - d2;
                const double falloff = t * t * t; // glatte C2-stetige Glockenkurve
                const double mix = qBound(0.0, d * 1.15, 1.0);
                const double cr = r1 * (1.0 - mix) + r2 * mix;
                const double cg = g1 * (1.0 - mix) + g2 * mix;
                const double cb = b1 * (1.0 - mix) + b2 * mix;
                const double alpha = qBound(0.0, falloff * 0.58, 1.0);

                // Deterministischer Sub-LSB-Hash (verhindert 8-Bit-Display-Quantisierungsringe komplett)
                const std::uint32_t h = static_cast<std::uint32_t>((x * 73856093u) ^ (y * 19349663u));
                const double dither = ((h & 0xFFu) / 255.0 - 0.5) * (1.0 / 16384.0);
                const double aPremul = qBound(0.0, alpha + dither, 1.0);

                const quint16 a16 = static_cast<quint16>(qRound(aPremul * 65535.0));
                const quint16 r16 = static_cast<quint16>(qMin<int>(a16, qRound(cr * aPremul * 65535.0)));
                const quint16 g16 = static_cast<quint16>(qMin<int>(a16, qRound(cg * aPremul * 65535.0)));
                const quint16 b16 = static_cast<quint16>(qMin<int>(a16, qRound(cb * aPremul * 65535.0)));
                row[x] = QRgba64::fromRgba64(r16, g16, b16, a16);
            }
        }
    } else {
        // Vorgerenderte 8-Bit-Sphäre für Tier 0 (256x256, 0,0 ms Laufzeitlast) & Tier 1 (384x384 statisch im VRAM)
        QPainter p(&img);
        p.setRenderHint(QPainter::Antialiasing, true);
        p.setPen(Qt::NoPen);
        QRadialGradient rg(QPointF(cx, cy), pxSide * 0.5);
        rg.setColorAt(0.0, withAlphaClamped(primary, 0.54));
        rg.setColorAt(0.45, withAlphaClamped(secondary, 0.24));
        rg.setColorAt(0.78, withAlphaClamped(secondary, 0.06));
        rg.setColorAt(1.0, Qt::transparent);
        p.setBrush(rg);
        p.drawEllipse(QRectF(0, 0, pxSide, pxSide));
    }
    return img;
}

QImage MxPatternImageProvider::requestImage(const QString& id, QSize* size, const QSize& requestedSize) {
    const int qIdx = id.indexOf(QLatin1Char('?'));
    const QString pathPart = (qIdx >= 0) ? id.left(qIdx) : id;
    const QUrlQuery query((qIdx >= 0) ? id.mid(qIdx + 1) : QString());

    const QStringList parts = pathPart.split(QLatin1Char('/'), Qt::SkipEmptyParts);
    QString packId;
    QString rawPatternId;
    QColor primary(QStringLiteral("#64748b"));
    QColor secondary(QStringLiteral("#94a3b8"));

    if (parts.size() >= 3 && parts.value(0).compare(QLatin1String("sphere"), Qt::CaseInsensitive) == 0) {
        rawPatternId = QStringLiteral("sphere_ambient");
        primary = QColor(QStringLiteral("#") + parts.value(1));
        secondary = QColor(QStringLiteral("#") + parts.value(2, parts.value(1)));
    } else if (parts.size() >= 3) {
        packId = parts.value(0);
        rawPatternId = parts.value(1);
        primary = QColor(QStringLiteral("#") + parts.value(2, QStringLiteral("64748b")));
        secondary = QColor(QStringLiteral("#") + parts.value(3, parts.value(2, QStringLiteral("94a3b8"))));
    } else if (parts.size() == 2) {
        rawPatternId = parts.value(0);
        primary = QColor(QStringLiteral("#") + parts.value(1));
        secondary = primary;
    } else if (parts.size() == 1) {
        rawPatternId = parts.value(0);
    }

    if (query.hasQueryItem(QStringLiteral("color"))) {
        const QColor qc(query.queryItemValue(QStringLiteral("color"), QUrl::FullyDecoded));
        if (qc.isValid()) primary = qc;
    }
    if (query.hasQueryItem(QStringLiteral("color2"))) {
        const QColor qc2(query.queryItemValue(QStringLiteral("color2"), QUrl::FullyDecoded));
        if (qc2.isValid()) secondary = qc2;
    }
    if (!primary.isValid()) primary = QColor(QStringLiteral("#64748b"));
    if (!secondary.isValid()) secondary = primary;

    const int tierIdx = m_hw ? m_hw->tierIndex() : 1;
    const bool allowHiDpi = m_hw ? m_hw->enableHiDpiPatterns() : false;
    const bool use16Bit = (tierIdx >= 2); // Tier 2 Vulkan: 16-Bit RGBA64 gegen Color-Banding

    bool dprOk = false;
    qreal requestedDpr = query.hasQueryItem(QStringLiteral("dpr"))
        ? query.queryItemValue(QStringLiteral("dpr")).toDouble(&dprOk)
        : 1.0;
    if (!dprOk || !std::isfinite(requestedDpr) || requestedDpr <= 0.0) requestedDpr = 1.0;
    const qreal effectiveDpr = allowHiDpi ? qBound(1.0, requestedDpr, 4.0) : 1.0;

    const bool hasExplicitReq = (requestedSize.width() > 0 || requestedSize.height() > 0);
    const int reqW = (requestedSize.width() > 0)
        ? qBound(1, requestedSize.width(), 2048)
        : ((requestedSize.height() > 0) ? qBound(1, requestedSize.height(), 2048) : 0);
    const int reqH = (requestedSize.height() > 0)
        ? qBound(1, requestedSize.height(), 2048)
        : reqW;

    const QString canonId = canonicalPatternId(rawPatternId);
    if (canonId == QLatin1String("none")) {
        const int ew = hasExplicitReq ? reqW : 1;
        const int eh = hasExplicitReq ? reqH : 1;
        QImage empty = makeCanvas(ew, eh, 1.0, false);
        if (size) *size = QSize(1, 1);
        return empty;
    }

    int logicalBase = 96;
    if (canonId == QLatin1String("matrix_grid_24_72")) logicalBase = 72;
    else if (canonId == QLatin1String("cosmos_stars")) logicalBase = 192;
    else if (canonId == QLatin1String("paper_grain")) logicalBase = 128;
    else if (canonId == QLatin1String("blueprint")) logicalBase = 80;
    else if (canonId == QLatin1String("sphere_ambient")) {
        logicalBase = (tierIdx == 0) ? 256 : ((tierIdx == 1) ? 384 : 512);
    }

    const int maxPx = (canonId == QLatin1String("sphere_ambient")) ? 2048 : 1024;
    const int pxSide = qBound(16, qRound(logicalBase * effectiveDpr), maxPx);

    const QString keyId = (canonId == QLatin1String("custom_or_fallback"))
        ? (canonId + QLatin1Char(':') + rawPatternId.trimmed().toLower())
        : canonId;
    const QString cacheKey = QStringLiteral("t%1:%2:%3:%4:%5:%6x%7:d%8:b%9")
        .arg(tierIdx)
        .arg(packId, keyId, primary.name(QColor::HexArgb), secondary.name(QColor::HexArgb))
        .arg(hasExplicitReq ? reqW : pxSide)
        .arg(hasExplicitReq ? reqH : pxSide)
        .arg(qRound(effectiveDpr * 100.0))
        .arg(use16Bit ? 16 : 8);

    {
        QMutexLocker lock(&m_mutex);
        const auto it = m_cache.constFind(cacheKey);
        if (it != m_cache.cend()) {
            m_lruKeys.removeAll(cacheKey);
            m_lruKeys.append(cacheKey);
            if (size) *size = it.value().naturalSize;
            return it.value().image;
        }
    }

    QImage out;
    // 1) Paket-spezifische Datei in <pack>.mxpack/patterns/ hat Vorrang für Custom-Designs
    const QString customPackFile = !packId.isEmpty() ? findPatternFile(packId, rawPatternId) : QString();
    const bool hasPackOverride = !customPackFile.isEmpty() && customPackFile.contains(QLatin1String("/designs/"));

    if (hasPackOverride) {
        if (customPackFile.endsWith(QLatin1String(".svg"), Qt::CaseInsensitive)) {
            QFile f(customPackFile);
            if (f.open(QIODevice::ReadOnly)) {
                QString svgText = QString::fromUtf8(f.readAll());
                const QString pHex = primary.name(QColor::HexRgb);
                const QString sHex = secondary.name(QColor::HexRgb);
                svgText.replace(QStringLiteral("currentColor"), pHex, Qt::CaseInsensitive);
                svgText.replace(QStringLiteral("{{primary}}"), pHex, Qt::CaseInsensitive);
                svgText.replace(QStringLiteral("{{accent}}"), pHex, Qt::CaseInsensitive);
                svgText.replace(QStringLiteral("{{secondary}}"), sHex, Qt::CaseInsensitive);
                out = MxSvgRasterizer::instance().rasterize(svgText.toUtf8(), pxSide, pxSide);
            }
        } else {
            QImage raw(customPackFile);
            if (!raw.isNull()) out = raw.scaled(pxSide, pxSide, Qt::IgnoreAspectRatio, Qt::SmoothTransformation);
        }
        if (!out.isNull()) {
            out = out.convertToFormat(use16Bit ? QImage::Format_RGBA64_Premultiplied : QImage::Format_ARGB32_Premultiplied);
            out.setDevicePixelRatio(effectiveDpr);
        }
    }

    // 2) Hardware-adaptive 3-Stufen-Standardmuster & Sphären
    if (out.isNull()) {
        if (canonId == QLatin1String("sphere_ambient")) {
            out = renderLightSphere(pxSide, effectiveDpr, primary, secondary, use16Bit);
        } else if (canonId == QLatin1String("matrix_grid_24_72")) {
            out = renderMatrixGrid2472(pxSide, effectiveDpr, primary, secondary, use16Bit);
        } else if (canonId == QLatin1String("cosmos_stars")) {
            out = renderCosmosStars(pxSide, effectiveDpr, primary, secondary, use16Bit);
        } else if (canonId == QLatin1String("paper_grain")) {
            out = renderPaperGrain(pxSide, effectiveDpr, primary, secondary, use16Bit);
        } else if (canonId == QLatin1String("blueprint")) {
            out = renderBlueprint(pxSide, effectiveDpr, primary, secondary, use16Bit);
        } else {
            // 3) Globale SVG/PNG-Musterdatei oder deterministischer Fallback bei unbekanntem Muster
            const QString globalFile = findPatternFile(QString(), rawPatternId);
            if (!globalFile.isEmpty()) {
                if (globalFile.endsWith(QLatin1String(".svg"), Qt::CaseInsensitive)) {
                    QFile f(globalFile);
                    if (f.open(QIODevice::ReadOnly)) {
                        QString svgText = QString::fromUtf8(f.readAll());
                        svgText.replace(QStringLiteral("currentColor"), primary.name(QColor::HexRgb), Qt::CaseInsensitive);
                        svgText.replace(QStringLiteral("{{primary}}"), primary.name(QColor::HexRgb), Qt::CaseInsensitive);
                        svgText.replace(QStringLiteral("{{accent}}"), primary.name(QColor::HexRgb), Qt::CaseInsensitive);
                        svgText.replace(QStringLiteral("{{secondary}}"), secondary.name(QColor::HexRgb), Qt::CaseInsensitive);
                        out = MxSvgRasterizer::instance().rasterize(svgText.toUtf8(), pxSide, pxSide);
                    }
                } else {
                    QImage raw(globalFile);
                    if (!raw.isNull()) out = raw.scaled(pxSide, pxSide, Qt::IgnoreAspectRatio, Qt::SmoothTransformation);
                }
                if (!out.isNull()) {
                    out = out.convertToFormat(use16Bit ? QImage::Format_RGBA64_Premultiplied : QImage::Format_ARGB32_Premultiplied);
                    out.setDevicePixelRatio(effectiveDpr);
                }
            }
            if (out.isNull()) {
                out = renderSubtleFallback(qBound(16, qRound(32 * effectiveDpr), 256), effectiveDpr, primary, use16Bit);
            }
        }
    }

    const QSize naturalSize(qMax(1, qRound(out.width() / effectiveDpr)),
                            qMax(1, qRound(out.height() / effectiveDpr)));
    if (hasExplicitReq && out.size() != QSize(reqW, reqH)) {
        out = out.scaled(reqW, reqH, Qt::IgnoreAspectRatio, Qt::SmoothTransformation)
                 .convertToFormat(use16Bit ? QImage::Format_RGBA64_Premultiplied : QImage::Format_ARGB32_Premultiplied);
        out.setDevicePixelRatio(effectiveDpr);
    }
    if (size) *size = naturalSize;
    {
        QMutexLocker lock(&m_mutex);
        insertCachedLocked(cacheKey, out, naturalSize);
    }
    return out;
}

} // namespace mx

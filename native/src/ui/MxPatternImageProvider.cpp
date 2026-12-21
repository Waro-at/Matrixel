#include "ui/MxPatternImageProvider.hpp"

#include <QMutexLocker>
#include <QPainter>
#include <QPainterPath>
#include <QVariantMap>
#include <cmath>
#include <cstdint>

namespace mx {

namespace {
uint32_t hash2d(int x, int y, uint32_t seed) {
    uint32_t h = static_cast<uint32_t>(x) * 374761393u + static_cast<uint32_t>(y) * 668265263u + seed * 1442695041u;
    h = (h ^ (h >> 13)) * 1274126177u;
    return h ^ (h >> 16);
}
} // namespace

MxPatternImageProvider::MxPatternImageProvider()
    : QQuickImageProvider(QQuickImageProvider::Image) {}

QVariantList MxPatternImageProvider::availablePatternsCatalog() {
    const struct Entry { const char* id; const char* name; const char* icon; } items[] = {
        {"none",      "Ohne Muster",        "◽"},
        {"paper",     "Aquarell-Papier",    "📜"},
        {"stripes",   "Sanfte Streifen",    "🐯"},
        {"dots",      "Punkte & Konfetti",  "🫧"},
        {"stardust",  "Sternenstaub",       "✨"},
        {"linen",     "Wohnzimmer-Leinen",  "🧶"},
        {"circuit",   "Platine & Cyber",    "🔌"},
        {"honeycomb", "Carbon-Waben",       "⬢"},
        {"scanlines", "Retro-Scanlines",    "📺"}
    };
    QVariantList out;
    for (const auto& e : items) {
        QVariantMap m;
        m.insert(QStringLiteral("id"), QString::fromUtf8(e.id));
        m.insert(QStringLiteral("name"), QString::fromUtf8(e.name));
        m.insert(QStringLiteral("icon"), QString::fromUtf8(e.icon));
        out.append(m);
    }
    return out;
}

QImage MxPatternImageProvider::renderSeamlessTile(const QString& patternId, const QColor& tint, int tileSize) {
    const int sz = qBound(64, tileSize, 256);
    QImage img(sz, sz, QImage::Format_ARGB32_Premultiplied);
    img.fill(Qt::transparent);
    if (patternId.isEmpty() || patternId == QLatin1String("none")) return img;

    const QColor base = tint.isValid() ? tint : QColor(128, 140, 160);
    QPainter p(&img);
    p.setRenderHint(QPainter::Antialiasing, true);

    if (patternId == QLatin1String("paper")) {
        for (int y = 0; y < sz; ++y) {
            for (int x = 0; x < sz; ++x) {
                const uint32_t h = hash2d(x % sz, y % sz, 17u);
                const int alpha = static_cast<int>((h & 0xFFu) * 0.26);
                if (alpha > 18) {
                    QColor c = base;
                    c.setAlpha(alpha);
                    img.setPixelColor(x, y, c);
                }
            }
        }
        QColor fiber = base;
        fiber.setAlpha(42);
        p.setPen(QPen(fiber, 1.0));
        for (int i = 0; i < 28; ++i) {
            const int x0 = static_cast<int>(hash2d(i, 3, 91u) % static_cast<uint32_t>(sz));
            const int y0 = static_cast<int>(hash2d(i, 7, 91u) % static_cast<uint32_t>(sz));
            const int dx = static_cast<int>((hash2d(i, 11, 91u) % 18u)) - 9;
            const int dy = static_cast<int>((hash2d(i, 13, 91u) % 12u)) - 6;
            for (int ox = -sz; ox <= sz; ox += sz) {
                for (int oy = -sz; oy <= sz; oy += sz) {
                    p.drawLine(x0 + ox, y0 + oy, x0 + dx + ox, y0 + dy + oy);
                }
            }
        }
    } else if (patternId == QLatin1String("stripes")) {
        QColor stripe = base;
        stripe.setAlpha(140);
        p.setPen(Qt::NoPen);
        p.setBrush(stripe);
        const int step = sz / 4;
        for (int offset = -sz * 2; offset < sz * 3; offset += step) {
            QPolygon poly;
            poly << QPoint(offset, 0) << QPoint(offset + step / 2, 0)
                 << QPoint(offset + step / 2 - sz, sz) << QPoint(offset - sz, sz);
            p.drawPolygon(poly);
        }
    } else if (patternId == QLatin1String("dots")) {
        p.setPen(Qt::NoPen);
        const int grid = sz / 4;
        for (int gy = 0; gy < 4; ++gy) {
            for (int gx = 0; gx < 4; ++gx) {
                const int cx = gx * grid + ((gy % 2) * (grid / 2)) + grid / 4;
                const int cy = gy * grid + grid / 2;
                const qreal r = 3.2 + static_cast<qreal>(hash2d(gx, gy, 41u) % 4u);
                QColor dot = base;
                dot.setAlpha(110 + static_cast<int>(hash2d(gx, gy, 53u) % 80u));
                p.setBrush(dot);
                for (int ox = -sz; ox <= sz; ox += sz) {
                    p.drawEllipse(QPointF(cx + ox, cy), r, r);
                }
            }
        }
    } else if (patternId == QLatin1String("stardust")) {
        p.setPen(Qt::NoPen);
        for (int i = 0; i < 42; ++i) {
            const qreal cx = static_cast<qreal>(hash2d(i, 1, 77u) % static_cast<uint32_t>(sz));
            const qreal cy = static_cast<qreal>(hash2d(i, 2, 77u) % static_cast<uint32_t>(sz));
            const qreal r = (i % 7 == 0) ? 2.4 : 1.1;
            QColor star = base;
            star.setAlpha((i % 7 == 0) ? 215 : 125);
            p.setBrush(star);
            p.drawEllipse(QPointF(cx, cy), r, r);
            if (i % 9 == 0) {
                QColor glow = base;
                glow.setAlpha(150);
                p.setPen(QPen(glow, 1.0));
                p.drawLine(QPointF(cx - 4.5, cy), QPointF(cx + 4.5, cy));
                p.drawLine(QPointF(cx, cy - 4.5), QPointF(cx, cy + 4.5));
                p.setPen(Qt::NoPen);
            }
        }
    } else if (patternId == QLatin1String("linen")) {
        QColor lineA = base; lineA.setAlpha(85);
        QColor lineB = base; lineB.setAlpha(55);
        for (int i = 0; i < sz; i += 4) {
            p.setPen(QPen((i % 8 == 0) ? lineA : lineB, 1.0));
            p.drawLine(0, i, sz, i);
            p.drawLine(i, 0, i, sz);
        }
    } else if (patternId == QLatin1String("circuit")) {
        QColor trace = base; trace.setAlpha(155);
        QColor padCol = base; padCol.setAlpha(210);
        p.setPen(QPen(trace, 1.6, Qt::SolidLine, Qt::RoundCap, Qt::RoundJoin));
        const int step = sz / 4;
        for (int i = 0; i < 4; ++i) {
            const int y = i * step + step / 2;
            const int bendX = ((i * 2 + 1) * step / 2) % sz;
            p.drawLine(0, y, bendX, y);
            p.drawLine(bendX, y, std::min(sz, bendX + step / 2), (y + step / 2) % sz);
            p.drawLine(std::min(sz, bendX + step / 2), (y + step / 2) % sz, sz, y);
            p.setBrush(padCol);
            p.drawEllipse(QPointF(bendX, y), 3.0, 3.0);
            p.setBrush(Qt::NoBrush);
        }
    } else if (patternId == QLatin1String("honeycomb")) {
        QColor hexCol = base; hexCol.setAlpha(125);
        p.setPen(QPen(hexCol, 1.2));
        const qreal w = sz / 4.0;
        const qreal h = sz / 4.0;
        for (int row = -1; row <= 4; ++row) {
            for (int col = -1; col <= 4; ++col) {
                const qreal cx = col * w + ((row & 1) ? w * 0.5 : 0.0);
                const qreal cy = row * h;
                QPolygonF poly;
                poly << QPointF(cx + w * 0.5, cy)
                     << QPointF(cx + w, cy + h * 0.28)
                     << QPointF(cx + w, cy + h * 0.72)
                     << QPointF(cx + w * 0.5, cy + h)
                     << QPointF(cx, cy + h * 0.72)
                     << QPointF(cx, cy + h * 0.28);
                p.drawPolygon(poly);
            }
        }
    } else if (patternId == QLatin1String("scanlines")) {
        QColor scan = base; scan.setAlpha(135);
        p.setPen(QPen(scan, 1.0));
        for (int y = 0; y < sz; y += 3) {
            p.drawLine(0, y, sz, y);
        }
    }

    p.end();
    return img;
}

QImage MxPatternImageProvider::requestImage(const QString& id, QSize* size, const QSize& requestedSize) {
    const QStringList parts = id.split(QLatin1Char('/'));
    const QString patternId = parts.value(0, QStringLiteral("paper"));
    const QColor tint(QStringLiteral("#") + parts.value(1, QStringLiteral("64748b")));
    const int reqSide = (requestedSize.width() > 16) ? requestedSize.width() : parts.value(2, QStringLiteral("128")).toInt();
    const int side = qBound(64, reqSide, 256);

    const QString cacheKey = QStringLiteral("%1:%2:%3").arg(patternId, tint.name(QColor::HexRgb)).arg(side);
    {
        QMutexLocker lock(&m_mutex);
        auto it = m_cache.constFind(cacheKey);
        if (it != m_cache.cend()) {
            if (size) *size = it.value().size();
            return it.value();
        }
    }

    QImage rendered = renderSeamlessTile(patternId, tint, side);
    if (size) *size = rendered.size();
    {
        QMutexLocker lock(&m_mutex);
        if (m_cache.size() > 64) m_cache.clear();
        m_cache.insert(cacheKey, rendered);
    }
    return rendered;
}

} // namespace mx

#include "ui/MxFontRegistry.hpp"
#include "vault/MxSqliteVault.hpp"

#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QFontDatabase>
#include <QJsonDocument>
#include <QJsonObject>
#include <QRegularExpression>
#include <QSaveFile>
#include <algorithm>
#include <cmath>

namespace mx {

namespace {
constexpr int kMinZoomPercent = 85;
constexpr int kMaxZoomPercent = 130;
constexpr double kMinLetterSpacing = -1.5;
constexpr double kMaxLetterSpacing = 4.0;
constexpr double kMinLineHeight = 1.00;
constexpr double kMaxLineHeight = 2.00;

double clampFinite(double val, double lo, double hi, double fallback) {
    return std::isfinite(val) ? std::clamp(val, lo, hi) : fallback;
}

int clampZoomPct(int pct) {
    return std::clamp(pct, kMinZoomPercent, kMaxZoomPercent);
}
} // namespace


MxFontRegistry::MxFontRegistry(MxSqliteVault* vault, QObject* parent)
    : QObject(parent), m_vault(vault) {
    scanAndLoadFonts(defaultSearchDirectories());
    loadPersistedState();
}

void MxFontRegistry::attachVault(MxSqliteVault* vault) {
    if (m_vault == vault) return;
    m_vault = vault;
    loadPersistedState();
}

void MxFontRegistry::syncFromPack(const QString& packId,
                                  const QString& packSans,
                                  const QString& packMono,
                                  const QString& packHeading,
                                  double packLetterSpacing,
                                  double packLineHeight) {
    m_activePackId = packId.trimmed().isEmpty() ? QStringLiteral("studio") : packId.trimmed();
    m_packSans = packSans.trimmed().isEmpty() ? QStringLiteral("Inter") : packSans.trimmed();
    m_packMono = packMono.trimmed().isEmpty() ? QStringLiteral("JetBrains Mono") : packMono.trimmed();
    m_packHeading = packHeading.trimmed().isEmpty() ? m_packSans : packHeading.trimmed();
    m_packLetterSpacing = clampFinite(packLetterSpacing, kMinLetterSpacing, kMaxLetterSpacing, 0.0);
    m_packLineHeight = clampFinite(packLineHeight, kMinLineHeight, kMaxLineHeight, 1.35);
    emit typographyChanged();
}

QString MxFontRegistry::requestedSans() const {
    const auto ov = m_overridesByPack.value(m_activePackId);
    return ov.sans.isEmpty() ? m_packSans : ov.sans;
}

QString MxFontRegistry::requestedMono() const {
    const auto ov = m_overridesByPack.value(m_activePackId);
    return ov.mono.isEmpty() ? m_packMono : ov.mono;
}

QString MxFontRegistry::requestedHeading() const {
    const auto ov = m_overridesByPack.value(m_activePackId);
    return ov.heading.isEmpty() ? (m_packHeading.isEmpty() ? requestedSans() : m_packHeading) : ov.heading;
}

qreal MxFontRegistry::letterSpacing() const {
    const auto ov = m_overridesByPack.value(m_activePackId);
    return ov.hasLetterSpacing ? ov.letterSpacing : m_packLetterSpacing;
}

qreal MxFontRegistry::lineHeight() const {
    const auto ov = m_overridesByPack.value(m_activePackId);
    return ov.hasLineHeight ? ov.lineHeight : m_packLineHeight;
}

QString MxFontRegistry::sansFamily() const {
    return resolveSansFamily(requestedSans());
}

QString MxFontRegistry::monoFamily() const {
    return resolveMonoFamily(requestedMono());
}

QString MxFontRegistry::headingFamily() const {
    return resolveHeadingFamily(requestedHeading(), sansFamily());
}

bool MxFontRegistry::hasUserOverride() const {
    return !m_overridesByPack.value(m_activePackId).isEmpty();
}

void MxFontRegistry::setRequestedSans(const QString& family) {
    const QString clean = family.trimmed();
    auto ov = m_overridesByPack.value(m_activePackId);
    if (ov.sans == clean) return;
    ov.sans = clean;
    if (ov.isEmpty()) m_overridesByPack.remove(m_activePackId);
    else m_overridesByPack.insert(m_activePackId, ov);
    savePersistedState();
    emit typographyChanged();
}

void MxFontRegistry::setRequestedMono(const QString& family) {
    const QString clean = family.trimmed();
    auto ov = m_overridesByPack.value(m_activePackId);
    if (ov.mono == clean) return;
    ov.mono = clean;
    if (ov.isEmpty()) m_overridesByPack.remove(m_activePackId);
    else m_overridesByPack.insert(m_activePackId, ov);
    savePersistedState();
    emit typographyChanged();
}

void MxFontRegistry::setRequestedHeading(const QString& family) {
    const QString clean = family.trimmed();
    auto ov = m_overridesByPack.value(m_activePackId);
    if (ov.heading == clean) return;
    ov.heading = clean;
    if (ov.isEmpty()) m_overridesByPack.remove(m_activePackId);
    else m_overridesByPack.insert(m_activePackId, ov);
    savePersistedState();
    emit typographyChanged();
}

void MxFontRegistry::setLetterSpacing(qreal px) {
    const double clamped = std::round(clampFinite(px, kMinLetterSpacing, kMaxLetterSpacing, 0.0) * 20.0) / 20.0;
    auto ov = m_overridesByPack.value(m_activePackId);
    if (ov.hasLetterSpacing && std::abs(ov.letterSpacing - clamped) < 0.001) return;
    ov.letterSpacing = clamped;
    ov.hasLetterSpacing = true;
    m_overridesByPack.insert(m_activePackId, ov);
    savePersistedState();
    emit typographyChanged();
}

void MxFontRegistry::setLineHeight(qreal factor) {
    const double clamped = std::round(clampFinite(factor, kMinLineHeight, kMaxLineHeight, 1.35) * 100.0) / 100.0;
    auto ov = m_overridesByPack.value(m_activePackId);
    if (ov.hasLineHeight && std::abs(ov.lineHeight - clamped) < 0.001) return;
    ov.lineHeight = clamped;
    ov.hasLineHeight = true;
    m_overridesByPack.insert(m_activePackId, ov);
    savePersistedState();
    emit typographyChanged();
}

void MxFontRegistry::setZoomPercent(int percent) {
    const int clamped = clampZoomPct(percent);
    if (m_zoomPercent == clamped) return;
    m_zoomPercent = clamped;
    savePersistedState();
    emit zoomChanged();
}

void MxFontRegistry::setZoomScale(qreal scale) {
    const double safe = clampFinite(scale, 0.85, 1.30, 1.0);
    setZoomPercent(static_cast<int>(std::lround(safe * 100.0)));
}

bool MxFontRegistry::loadLocalFontFile(const QString& filePath) {
    QStringList fams;
    QString err;
    if (!registerLocalFontFile(filePath, &fams, &err)) {
        setStatus(QStringLiteral("⚠️ Schrift nicht geladen (%1) — Fallback aktiv: %2").arg(err, sansFamily()));
        return false;
    }
    setStatus(QStringLiteral("✅ Lokale Schrift geladen: %1").arg(fams.join(QStringLiteral(", "))));
    emit fontsCatalogChanged();
    emit typographyChanged();
    return true;
}

bool MxFontRegistry::importUserFontFile(const QString& sourcePath, const QString& targetRole) {
    QString cleanSrc = sourcePath.trimmed();
    if (cleanSrc.startsWith(QLatin1String("file://"))) {
        cleanSrc = QFileInfo(cleanSrc.mid(7)).filePath();
    }
    QString err;
    if (!hasValidSfntHeader(cleanSrc, &err)) {
        setStatus(QStringLiteral("⚠️ Ungültige Schriftdatei (%1) — System-Fallback bleibt aktiv").arg(err));
        return false;
    }

    QFileInfo srcInfo(cleanSrc);
    const QString ext = srcInfo.suffix().toLower();
    if (ext != QLatin1String("ttf") && ext != QLatin1String("otf")) {
        setStatus(QStringLiteral("⚠️ Nur .ttf und .otf Schriften werden unterstützt"));
        return false;
    }

    QDir().mkpath(userFontsDirectoryPath());
    QString safeBase = srcInfo.completeBaseName();
    safeBase.replace(QRegularExpression(QStringLiteral("[^A-Za-z0-9._-]+")), QStringLiteral("-"));
    if (safeBase.isEmpty()) safeBase = QStringLiteral("custom-font");

    const QString dstPath = userFontsDirectoryPath() + QLatin1Char('/') + safeBase + QLatin1Char('.') + ext;
    if (srcInfo.canonicalFilePath() != QFileInfo(dstPath).canonicalFilePath()) {
        if (QFile::exists(dstPath)) QFile::remove(dstPath);
        if (!QFile::copy(cleanSrc, dstPath)) {
            setStatus(QStringLiteral("⚠️ Kopieren nach %1 fehlgeschlagen").arg(userFontsDirectoryPath()));
            return false;
        }
    }

    QStringList fams;
    if (!registerLocalFontFile(dstPath, &fams, &err) || fams.isEmpty()) {
        QFile::remove(dstPath);
        setStatus(QStringLiteral("⚠️ Schrift beschädigt (%1) — System-Fallback aktiv").arg(err));
        return false;
    }

    const QString chosen = fams.first();
    const QString role = targetRole.trimmed().toLower();
    if (role == QLatin1String("mono")) setRequestedMono(chosen);
    else if (role == QLatin1String("heading")) setRequestedHeading(chosen);
    else if (role == QLatin1String("all")) {
        setRequestedSans(chosen);
        setRequestedHeading(chosen);
    } else {
        setRequestedSans(chosen);
    }

    setStatus(QStringLiteral("✅ Eigene Schrift ohne Root aktiviert: %1 (%2)").arg(chosen, srcInfo.fileName()));
    emit fontsCatalogChanged();
    emit typographyChanged();
    return true;
}

void MxFontRegistry::scanDirectoriesQuietly(const QStringList& searchDirs) {
    const int before = localFontFilesCount();
    scanAndLoadFonts(searchDirs);
    if (localFontFilesCount() != before) emit fontsCatalogChanged();
}

void MxFontRegistry::rescanLocalFonts() {
    scanAndLoadFonts(defaultSearchDirectories());
    setStatus(QStringLiteral("🔄 %1 lokale Schriftdateien bereit").arg(localFontFilesCount()));
    emit fontsCatalogChanged();
    emit typographyChanged();
}

QVariantList MxFontRegistry::typographyPresets() const {
    return {
        QVariantMap{{QStringLiteral("id"), QStringLiteral("pack-default")},
                    {QStringLiteral("label"), QStringLiteral("📦 Paket-Original")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("studio-modern")},
                    {QStringLiteral("label"), QStringLiteral("✨ Studio Modern (Inter)")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("jakarta-editorial")},
                    {QStringLiteral("label"), QStringLiteral("📰 Plus Jakarta / Klar")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("matrix-terminal")},
                    {QStringLiteral("label"), QStringLiteral("💻 Präzisions-Code (JetBrains Mono)")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("airy-reading")},
                    {QStringLiteral("label"), QStringLiteral("📖 Ruhiger Lesefluss (1.50×)")}}
    };
}

void MxFontRegistry::applyTypographyPreset(const QString& presetId) {
    if (presetId == QLatin1String("pack-default")) {
        resetToPackDefaults();
        return;
    }
    auto ov = m_overridesByPack.value(m_activePackId);
    if (presetId == QLatin1String("studio-modern")) {
        ov.sans = QStringLiteral("Inter");
        ov.heading = QStringLiteral("Inter");
        ov.mono = QStringLiteral("JetBrains Mono");
        ov.letterSpacing = 0.0; ov.hasLetterSpacing = true;
        ov.lineHeight = 1.35;   ov.hasLineHeight = true;
    } else if (presetId == QLatin1String("jakarta-editorial")) {
        ov.sans = QStringLiteral("Plus Jakarta Sans");
        ov.heading = QStringLiteral("Plus Jakarta Sans");
        ov.mono = QStringLiteral("JetBrains Mono");
        ov.letterSpacing = 0.10; ov.hasLetterSpacing = true;
        ov.lineHeight = 1.40;    ov.hasLineHeight = true;
    } else if (presetId == QLatin1String("matrix-terminal")) {
        ov.sans = QStringLiteral("JetBrains Mono");
        ov.heading = QStringLiteral("JetBrains Mono");
        ov.mono = QStringLiteral("JetBrains Mono");
        ov.letterSpacing = 0.25; ov.hasLetterSpacing = true;
        ov.lineHeight = 1.30;    ov.hasLineHeight = true;
    } else if (presetId == QLatin1String("airy-reading")) {
        ov.sans = QStringLiteral("Inter");
        ov.heading = QStringLiteral("Noto Serif");
        ov.mono = QStringLiteral("Fira Code");
        ov.letterSpacing = 0.15; ov.hasLetterSpacing = true;
        ov.lineHeight = 1.50;    ov.hasLineHeight = true;
    } else {
        return;
    }
    m_overridesByPack.insert(m_activePackId, ov);
    savePersistedState();
    emit typographyChanged();
}

void MxFontRegistry::resetToPackDefaults() {
    if (!m_overridesByPack.contains(m_activePackId)) return;
    m_overridesByPack.remove(m_activePackId);
    savePersistedState();
    setStatus(QStringLiteral("↺ Typografie auf Paket-Standard zurückgesetzt"));
    emit typographyChanged();
}

QVariantList MxFontRegistry::buildRoleOptions(const QStringList& curated, bool monoOnly) const {
    const QStringList installed = QFontDatabase::families();
    const QStringList localFams = localLoadedFamilies();
    QStringList seen;
    QVariantList out;

    auto addEntry = [&](const QString& fam) {
        const QString clean = fam.trimmed();
        if (clean.isEmpty() || seen.contains(clean, Qt::CaseInsensitive)) return;
        seen.append(clean);
        bool isLocal = localFams.contains(clean, Qt::CaseInsensitive);
        bool isSys = false;
        for (const QString& inst : installed) {
            if (inst.compare(clean, Qt::CaseInsensitive) == 0 || inst.startsWith(clean, Qt::CaseInsensitive)) {
                isSys = true;
                break;
            }
        }
        const QString tag = isLocal ? QStringLiteral(" (lokal)")
                          : (isSys ? QString() : QStringLiteral(" (Fallback bereit)"));
        out.append(QVariantMap{
            {QStringLiteral("id"), clean},
            {QStringLiteral("name"), clean + tag},
            {QStringLiteral("available"), isLocal || isSys}
        });
    };

    for (const QString& f : localFams) {
        if (!monoOnly || QFontDatabase::isFixedPitch(f) || f.contains(QLatin1String("mono"), Qt::CaseInsensitive)
            || f.contains(QLatin1String("code"), Qt::CaseInsensitive)) {
            addEntry(f);
        }
    }
    for (const QString& c : curated) addEntry(c);
    return out;
}

QVariantList MxFontRegistry::sansFontOptions() const {
    return buildRoleOptions({
        QStringLiteral("Inter"), QStringLiteral("Plus Jakarta Sans"),
        QStringLiteral("Ubuntu Sans"), QStringLiteral("Noto Sans"),
        QStringLiteral("Liberation Sans"), QStringLiteral("DejaVu Sans")
    }, false);
}

QVariantList MxFontRegistry::headingFontOptions() const {
    return buildRoleOptions({
        QStringLiteral("Inter"), QStringLiteral("Plus Jakarta Sans"),
        QStringLiteral("Ubuntu Sans"), QStringLiteral("Noto Sans"),
        QStringLiteral("Noto Serif"), QStringLiteral("DejaVu Serif"),
        QStringLiteral("JetBrains Mono")
    }, false);
}

QVariantList MxFontRegistry::monoFontOptions() const {
    return buildRoleOptions({
        QStringLiteral("JetBrains Mono"), QStringLiteral("Fira Code"),
        QStringLiteral("Ubuntu Sans Mono"), QStringLiteral("Liberation Mono"),
        QStringLiteral("DejaVu Sans Mono"), QStringLiteral("Noto Mono")
    }, true);
}

QString MxFontRegistry::stateFilePath() const {
    return QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/typography-v3.json");
}

void MxFontRegistry::loadPersistedState() {
    int loadedZoom = 100;
    bool gotZoom = false;

    QFile f(stateFilePath());
    if (f.open(QIODevice::ReadOnly)) {
        const QJsonObject root = QJsonDocument::fromJson(f.readAll()).object();
        if (root.contains(QStringLiteral("zoomPercent"))) {
            loadedZoom = clampZoomPct(root.value(QStringLiteral("zoomPercent")).toInt(100));
            gotZoom = true;
        }
        const QJsonObject ovs = root.value(QStringLiteral("overrides")).toObject();
        m_overridesByPack.clear();
        for (auto it = ovs.begin(); it != ovs.end(); ++it) {
            const QJsonObject o = it.value().toObject();
            PerPackTypographyOverride p;
            p.sans = o.value(QStringLiteral("sans")).toString().trimmed();
            p.mono = o.value(QStringLiteral("mono")).toString().trimmed();
            p.heading = o.value(QStringLiteral("heading")).toString().trimmed();
            if (o.contains(QStringLiteral("letterSpacing"))) {
                p.letterSpacing = clampFinite(o.value(QStringLiteral("letterSpacing")).toDouble(0.0),
                                              kMinLetterSpacing, kMaxLetterSpacing, 0.0);
                p.hasLetterSpacing = true;
            }
            if (o.contains(QStringLiteral("lineHeight"))) {
                p.lineHeight = clampFinite(o.value(QStringLiteral("lineHeight")).toDouble(1.35),
                                           kMinLineHeight, kMaxLineHeight, 1.35);
                p.hasLineHeight = true;
            }
            if (!p.isEmpty()) m_overridesByPack.insert(it.key(), p);
        }
    }

    if (m_vault && !gotZoom) {
        bool ok = false;
        const double sc = m_vault->getSetting(QStringLiteral("design.fontScale"), QStringLiteral("1.0")).toDouble(&ok);
        if (ok && std::isfinite(sc)) {
            loadedZoom = clampZoomPct(static_cast<int>(std::lround(sc * 100.0)));
        }
    }
    m_zoomPercent = clampZoomPct(loadedZoom);
}

void MxFontRegistry::savePersistedState() const {
    QDir().mkpath(QFileInfo(stateFilePath()).absolutePath());
    QJsonObject ovs;
    for (auto it = m_overridesByPack.cbegin(); it != m_overridesByPack.cend(); ++it) {
        if (it.value().isEmpty()) continue;
        QJsonObject o;
        if (!it.value().sans.isEmpty()) o.insert(QStringLiteral("sans"), it.value().sans);
        if (!it.value().mono.isEmpty()) o.insert(QStringLiteral("mono"), it.value().mono);
        if (!it.value().heading.isEmpty()) o.insert(QStringLiteral("heading"), it.value().heading);
        if (it.value().hasLetterSpacing) o.insert(QStringLiteral("letterSpacing"), it.value().letterSpacing);
        if (it.value().hasLineHeight) o.insert(QStringLiteral("lineHeight"), it.value().lineHeight);
        ovs.insert(it.key(), o);
    }
    QJsonObject root;
    root.insert(QStringLiteral("zoomPercent"), m_zoomPercent);
    root.insert(QStringLiteral("overrides"), ovs);

    QSaveFile sf(stateFilePath());
    if (sf.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
        sf.write(QJsonDocument(root).toJson(QJsonDocument::Indented));
        sf.commit();
    }
    if (m_vault) {
        m_vault->setSetting(QStringLiteral("design.fontScale"),
                            QString::number(static_cast<double>(m_zoomPercent) / 100.0, 'f', 2));
    }
}

void MxFontRegistry::setStatus(const QString& msg) {
    if (m_statusMsg == msg) return;
    m_statusMsg = msg;
    emit statusChanged();
}

} // namespace mx

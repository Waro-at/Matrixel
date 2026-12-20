#include "os/MxStageZoneNavigator.hpp"
#include "desktop/OsDesktopGridEngine.hpp"
#include "os/MxLauflichtMagnet.hpp"

#include <algorithm>
#include <cmath>

namespace mx {

MxStageZoneNavigator::MxStageZoneNavigator(OsDesktopGridEngine* grid, QObject* parent)
    : QObject(parent), m_grid(grid) {
    if (m_grid) {
        connect(m_grid, &OsDesktopGridEngine::capsulesChanged, this, &MxStageZoneNavigator::navigationChanged);
    }
}

void MxStageZoneNavigator::setScannerEnabled(bool on) {
    if (m_scannerEnabled == on) return;
    m_scannerEnabled = on;
    if (!on) {
        m_inFineTrack = false;
        setActiveMagnetInternal(nullptr);
    } else if (m_activeZone.isEmpty()) {
        m_activeZone = QStringLiteral("center-stage");
    }
    if (m_activeMagnet) m_activeMagnet->notifyActiveStateChanged();
    emit navigationChanged();
}

void MxStageZoneNavigator::toggleScanner() {
    setScannerEnabled(!m_scannerEnabled);
}

void MxStageZoneNavigator::registerMagnet(MxLauflichtMagnet* m) {
    if (!m) return;
    if (std::find(m_magnets.begin(), m_magnets.end(), m) == m_magnets.end()) {
        m_magnets.push_back(m);
    }
}

void MxStageZoneNavigator::unregisterMagnet(MxLauflichtMagnet* m) {
    m_magnets.erase(std::remove(m_magnets.begin(), m_magnets.end(), m), m_magnets.end());
    if (m_activeMagnet == m) m_activeMagnet = nullptr;
}

void MxStageZoneNavigator::notifyMagnetLayoutChanged() {
    if (m_scannerEnabled) emit navigationChanged();
}

void MxStageZoneNavigator::setActiveMagnetInternal(MxLauflichtMagnet* next) {
    if (m_activeMagnet == next) return;
    MxLauflichtMagnet* prev = m_activeMagnet;
    m_activeMagnet = next;
    if (prev) prev->notifyActiveStateChanged();
    if (next) next->notifyActiveStateChanged();
}

std::vector<MxLauflichtMagnet*> MxStageZoneNavigator::sortedMagnetsInZone(const QString& zoneId) const {
    std::vector<MxLauflichtMagnet*> list;
    for (MxLauflichtMagnet* m : m_magnets) {
        if (!m || !m->isEffectivelyReachable()) continue;
        if (m->zoneId() == zoneId) list.push_back(m);
    }
    // Walters Lesereihenfolge: zeilenweise ( ~48px Zeilenband ) von links nach rechts!
    std::stable_sort(list.begin(), list.end(), [](const MxLauflichtMagnet* a, const MxLauflichtMagnet* b) {
        const QPointF ca = a->sceneCenter();
        const QPointF cb = b->sceneCenter();
        const int bandA = static_cast<int>(std::round(ca.y() / 48.0));
        const int bandB = static_cast<int>(std::round(cb.y() / 48.0));
        if (bandA != bandB) return bandA < bandB;
        return ca.x() < cb.x();
    });
    return list;
}

QVariantList MxStageZoneNavigator::availableCoarseZones() const {
    struct ZoneDef { const char* id; const char* label; };
    static constexpr ZoneDef kDefs[] = {
        {"top-bar", "Kopfleiste"},
        {"left-dock", "Linke Seitenleiste"},
        {"center-stage", "Hauptbühne"},
        {"bottom-strip", "Unterer Bühnenrand"},
        {"right-dock", "Rechte Seitenleiste"}
    };
    QVariantList out;
    for (const auto& d : kDefs) {
        const QString zid = QLatin1String(d.id);
        const auto mags = sortedMagnetsInZone(zid);
        if (!mags.empty() || zid == QLatin1String("center-stage") || zid == QLatin1String("top-bar")) {
            out.append(QVariantMap{
                {QStringLiteral("id"), zid},
                {QStringLiteral("label"), QString::fromUtf8(d.label)},
                {QStringLiteral("count"), static_cast<int>(mags.size())}
            });
        }
    }
    return out;
}

QString MxStageZoneNavigator::activeZoneLabel() const {
    const QVariantList zones = availableCoarseZones();
    for (const QVariant& v : zones) {
        const QVariantMap m = v.toMap();
        if (m.value(QStringLiteral("id")).toString() == m_activeZone) {
            return m.value(QStringLiteral("label")).toString();
        }
    }
    return QStringLiteral("Hauptbühne");
}

QVariantMap MxStageZoneNavigator::activeMagnetVisual() const {
    if (!m_scannerEnabled || !m_inFineTrack || !m_activeMagnet || !m_activeMagnet->isEffectivelyReachable()) {
        return {{QStringLiteral("valid"), false}};
    }
    const QPointF c = m_activeMagnet->sceneCenter();
    const QRectF box = m_activeMagnet->sceneBoundingBox();
    const qreal rot = m_activeMagnet->orientationDeg();
    // Unrotierte Pillen-Maße: immer waagrecht breit × schlank hoch, Rotation dreht sie bei 90° exakt auf den senkrechten Faltstreifen!
    const qreal pillLen = std::max(box.width(), box.height()) + 10.0;
    const qreal pillThick = std::min(box.width(), box.height()) + 8.0;
    return {
        {QStringLiteral("valid"), true},
        {QStringLiteral("centerX"), c.x()},
        {QStringLiteral("centerY"), c.y()},
        {QStringLiteral("pillLength"), pillLen},
        {QStringLiteral("pillThickness"), pillThick},
        {QStringLiteral("rotationDeg"), rot},
        {QStringLiteral("label"), m_activeMagnet->label()},
        {QStringLiteral("kind"), m_activeMagnet->magnetKind()}
    };
}

void MxStageZoneNavigator::stepNext() {
    if (!m_scannerEnabled) setScannerEnabled(true);
    if (!m_inFineTrack) {
        const QVariantList zones = availableCoarseZones();
        if (zones.isEmpty()) return;
        int cur = -1;
        for (int i = 0; i < zones.size(); ++i) {
            if (zones[i].toMap().value(QStringLiteral("id")).toString() == m_activeZone) { cur = i; break; }
        }
        m_activeZone = zones[(cur + 1) % zones.size()].toMap().value(QStringLiteral("id")).toString();
        emit navigationChanged();
        return;
    }
    const auto mags = sortedMagnetsInZone(m_activeZone);
    if (mags.empty()) { exitFineTrack(); return; }
    auto it = std::find(mags.begin(), mags.end(), m_activeMagnet.data());
    const size_t nextIdx = (it == mags.end()) ? 0 : ((static_cast<size_t>(std::distance(mags.begin(), it)) + 1) % mags.size());
    setActiveMagnetInternal(mags[nextIdx]);
    emit navigationChanged();
}

void MxStageZoneNavigator::stepPrev() {
    if (!m_scannerEnabled) return;
    if (!m_inFineTrack) {
        const QVariantList zones = availableCoarseZones();
        if (zones.isEmpty()) return;
        int cur = 0;
        for (int i = 0; i < zones.size(); ++i) {
            if (zones[i].toMap().value(QStringLiteral("id")).toString() == m_activeZone) { cur = i; break; }
        }
        m_activeZone = zones[(cur - 1 + zones.size()) % zones.size()].toMap().value(QStringLiteral("id")).toString();
        emit navigationChanged();
        return;
    }
    const auto mags = sortedMagnetsInZone(m_activeZone);
    if (mags.empty()) { exitFineTrack(); return; }
    auto it = std::find(mags.begin(), mags.end(), m_activeMagnet.data());
    const size_t prevIdx = (it == mags.end() || it == mags.begin())
                               ? (mags.size() - 1)
                               : (static_cast<size_t>(std::distance(mags.begin(), it)) - 1);
    setActiveMagnetInternal(mags[prevIdx]);
    emit navigationChanged();
}

void MxStageZoneNavigator::confirmCurrent() {
    if (!m_scannerEnabled) return;
    if (!m_inFineTrack) {
        const auto mags = sortedMagnetsInZone(m_activeZone);
        if (!mags.empty()) {
            m_inFineTrack = true;
            setActiveMagnetInternal(mags.front());
            emit navigationChanged();
        }
        return;
    }
    if (m_activeMagnet && m_activeMagnet->isEffectivelyReachable()) {
        m_activeMagnet->trigger();
        emit navigationChanged();
    }
}

void MxStageZoneNavigator::exitFineTrack() {
    m_inFineTrack = false;
    setActiveMagnetInternal(nullptr);
    emit navigationChanged();
}

QVariantMap MxStageZoneNavigator::snapPointToMagnet(double sceneX, double sceneY, double radiusPx) const {
    MxLauflichtMagnet* best = nullptr;
    double bestDist = radiusPx;
    for (MxLauflichtMagnet* m : m_magnets) {
        if (!m || !m->isEffectivelyReachable()) continue;
        const QPointF c = m->sceneCenter();
        const double d = std::hypot(c.x() - sceneX, c.y() - sceneY);
        if (d < bestDist) {
            bestDist = d;
            best = m;
        }
    }
    if (!best) return {{QStringLiteral("snapped"), false}, {QStringLiteral("x"), sceneX}, {QStringLiteral("y"), sceneY}};
    const QPointF bc = best->sceneCenter();
    return {
        {QStringLiteral("snapped"), true},
        {QStringLiteral("x"), bc.x()},
        {QStringLiteral("y"), bc.y()},
        {QStringLiteral("rotationDeg"), best->orientationDeg()},
        {QStringLiteral("label"), best->label()}
    };
}

int MxStageZoneNavigator::defineStrokeRotation(const QString& profileName, const QVariantList& strokeScenePoints) {
    const QString clean = profileName.trimmed();
    if (clean.isEmpty() || strokeScenePoints.size() < 2) return 0;

    QList<StrokeStep> steps;
    QStringList seenIds;
    for (int i = 0; i < strokeScenePoints.size(); ++i) {
        const QVariantMap pt = strokeScenePoints[i].toMap();
        const double px = pt.value(QStringLiteral("x")).toDouble();
        const double py = pt.value(QStringLiteral("y")).toDouble();
        double angleDeg = 0.0;
        if (i + 1 < strokeScenePoints.size()) {
            const QVariantMap nxt = strokeScenePoints[i + 1].toMap();
            angleDeg = std::atan2(nxt.value(QStringLiteral("y")).toDouble() - py,
                                  nxt.value(QStringLiteral("x")).toDouble() - px) * 180.0 / 3.14159265358979323846;
        }
        for (MxLauflichtMagnet* m : m_magnets) {
            if (!m || !m->isEffectivelyReachable() || m->magnetId().isEmpty()) continue;
            if (seenIds.contains(m->magnetId())) continue;
            if (m->sceneBoundingBox().adjusted(-18.0, -18.0, 18.0, 18.0).contains(QPointF(px, py))) {
                seenIds.append(m->magnetId());
                steps.append({m->magnetId(), angleDeg});
                QStringList profs = m->rotationProfiles();
                if (!profs.contains(clean)) { profs.append(clean); m->setRotationProfiles(profs); }
            }
        }
    }
    if (!steps.isEmpty()) {
        m_namedStrokeRotations.insert(clean, steps);
        emit navigationChanged();
    }
    return steps.size();
}

void MxStageZoneNavigator::setActiveRotationProfile(const QString& profileName) {
    const QString next = profileName.trimmed().isEmpty() ? QStringLiteral("standard") : profileName.trimmed();
    if (m_activeProfile == next) return;
    m_activeProfile = next;
    emit navigationChanged();
}

QStringList MxStageZoneNavigator::savedRotationProfiles() const {
    QStringList names {QStringLiteral("standard")};
    for (auto it = m_namedStrokeRotations.cbegin(); it != m_namedStrokeRotations.cend(); ++it) names.append(it.key());
    return names;
}

} // namespace mx

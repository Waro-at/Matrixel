#pragma once

#include <QObject>
#include <QPointF>
#include <QPointer>
#include <QString>
#include <QVariantList>
#include <QMap>
#include <QStringList>
#include <QVariantMap>
#include <vector>

namespace mx {

class OsDesktopGridEngine;
class MxLauflichtMagnet;

/**
 * C++20 2-Stufen-Lauflicht & Magnet-Anker-Steuerung:
 *  - Stufe 1 (Blau): Grobbereiche Vorauswahl ("top-bar", "left-dock", "center-stage", "bottom-strip", "right-dock")
 *  - Stufe 2 (Grün): Magnet-zu-Magnet-Laufrichtung (zeilenweise über offene Fenster-Perlen & 90°-gedrehte Faltstreifen)
 */
class MxStageZoneNavigator : public QObject {
    Q_OBJECT
    Q_PROPERTY(bool scannerEnabled READ scannerEnabled WRITE setScannerEnabled NOTIFY navigationChanged)
    Q_PROPERTY(QString activeCoarseZone READ activeCoarseZone NOTIFY navigationChanged)
    Q_PROPERTY(QString activeZoneLabel READ activeZoneLabel NOTIFY navigationChanged)
    Q_PROPERTY(bool inFineTrack READ inFineTrack NOTIFY navigationChanged)
    Q_PROPERTY(QVariantMap activeMagnetVisual READ activeMagnetVisual NOTIFY navigationChanged)
    Q_PROPERTY(QVariantList availableCoarseZones READ availableCoarseZones NOTIFY navigationChanged)

public:
    explicit MxStageZoneNavigator(OsDesktopGridEngine* grid, QObject* parent = nullptr);

    bool scannerEnabled() const { return m_scannerEnabled; }
    void setScannerEnabled(bool on);

    QString activeCoarseZone() const { return m_activeZone; }
    QString activeZoneLabel() const;
    bool inFineTrack() const { return m_inFineTrack; }
    MxLauflichtMagnet* activeMagnet() const { return m_activeMagnet; }

    QVariantMap activeMagnetVisual() const;
    QVariantList availableCoarseZones() const;

    void registerMagnet(MxLauflichtMagnet* m);
    void unregisterMagnet(MxLauflichtMagnet* m);
    void notifyMagnetLayoutChanged();

    Q_INVOKABLE void toggleScanner();
    Q_INVOKABLE void stepNext();
    Q_INVOKABLE void stepPrev();
    Q_INVOKABLE void confirmCurrent();
    Q_INVOKABLE void exitFineTrack();
    Q_INVOKABLE QVariantMap snapPointToMagnet(double sceneX, double sceneY, double radiusPx = 42.0) const;
    // Vorbereitet für Malstift-Definition (z. B. "Hansi morgen") & Ein-Augen-Fokus:
    Q_INVOKABLE int defineStrokeRotation(const QString& profileName, const QVariantList& strokeScenePoints);
    Q_INVOKABLE void setActiveRotationProfile(const QString& profileName);
    Q_INVOKABLE QStringList savedRotationProfiles() const;

signals:
    void navigationChanged();

private:
    std::vector<MxLauflichtMagnet*> sortedMagnetsInZone(const QString& zoneId) const;
    void setActiveMagnetInternal(MxLauflichtMagnet* next);

    OsDesktopGridEngine* m_grid {nullptr};
    std::vector<MxLauflichtMagnet*> m_magnets;
    QPointer<MxLauflichtMagnet> m_activeMagnet;
    QString m_activeZone {QStringLiteral("center-stage")};
    bool m_scannerEnabled {false};
    bool m_inFineTrack {false};
    QString m_activeProfile {QStringLiteral("standard")};
    struct StrokeStep { QString magnetId; qreal strokeAngleDeg {0.0}; };
    QMap<QString, QList<StrokeStep>> m_namedStrokeRotations;
};

} // namespace mx

#pragma once

#include <QPointF>
#include <QQuickItem>
#include <QRectF>
#include <QString>

namespace mx {

class MxStageZoneNavigator;

/**
 * Wiederverwendbarer C++20 Lauflicht- & Einrast-Magnet:
 *  - Sitzt in jeder offenen Fenster-Perle (orientationDeg = 0°)
 *  - Sitzt in jeder zusammengefalteten Rand-Pille (orientationDeg = 90° an Seitenwänden, 0° oben/unten)
 */
class MxLauflichtMagnet : public QQuickItem {
    Q_OBJECT
    Q_PROPERTY(QString magnetId READ magnetId WRITE setMagnetId NOTIFY magnetPropsChanged)
    Q_PROPERTY(QString zoneId READ zoneId WRITE setZoneId NOTIFY magnetPropsChanged)
    Q_PROPERTY(QString magnetKind READ magnetKind WRITE setMagnetKind NOTIFY magnetPropsChanged)
    Q_PROPERTY(QString label READ label WRITE setLabel NOTIFY magnetPropsChanged)
    Q_PROPERTY(qreal orientationDeg READ orientationDeg WRITE setOrientationDeg NOTIFY magnetPropsChanged)
    Q_PROPERTY(QVariantList allowedOrientations READ allowedOrientations WRITE setAllowedOrientations NOTIFY magnetPropsChanged)
    Q_PROPERTY(QStringList rotationProfiles READ rotationProfiles WRITE setRotationProfiles NOTIFY magnetPropsChanged)
    Q_PROPERTY(int sortPriority READ sortPriority WRITE setSortPriority NOTIFY magnetPropsChanged)
    Q_PROPERTY(bool magnetActive READ magnetActive NOTIFY magnetActiveChanged)

public:
    explicit MxLauflichtMagnet(QQuickItem* parent = nullptr);
    ~MxLauflichtMagnet() override;

    static void attachNavigator(MxStageZoneNavigator* nav);

    QString magnetId() const { return m_magnetId; }
    void setMagnetId(const QString& v);

    QString zoneId() const { return m_zoneId; }
    void setZoneId(const QString& v);

    QString magnetKind() const { return m_magnetKind; }
    void setMagnetKind(const QString& v);

    QString label() const { return m_label; }
    void setLabel(const QString& v);

    qreal orientationDeg() const { return m_orientationDeg; }
    void setOrientationDeg(qreal deg);
    QVariantList allowedOrientations() const { return m_allowedOrientations; }
    void setAllowedOrientations(const QVariantList& list);
    QStringList rotationProfiles() const { return m_rotationProfiles; }
    void setRotationProfiles(const QStringList& profiles);
    bool belongsToProfile(const QString& profileName) const;

    int sortPriority() const { return m_sortPriority; }
    void setSortPriority(int p);

    bool magnetActive() const;
    bool isEffectivelyReachable() const;
    QRectF sceneBoundingBox() const;
    QPointF sceneCenter() const;

    Q_INVOKABLE void trigger();
    void notifyActiveStateChanged();

signals:
    void magnetPropsChanged();
    void magnetActiveChanged();
    void triggered();

private:
    static MxStageZoneNavigator* s_nav;

    QString m_magnetId;
    QString m_zoneId {QStringLiteral("center-stage")};
    QString m_magnetKind {QStringLiteral("bead")};
    QString m_label;
    qreal m_orientationDeg {0.0};
    QVariantList m_allowedOrientations {0.0, 90.0};
    QStringList m_rotationProfiles {QStringLiteral("standard")};
    int m_sortPriority {0};
};

} // namespace mx

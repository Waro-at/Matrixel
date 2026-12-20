#pragma once

#include "window/MxWindowBase.hpp"

namespace mx {

/**
 * 1. Standard-Programmfenster im Magnet-Raster & in Seitenleisten (Dateien, Notizen, Terminal, Kalender ...).
 *    Konfiguriert seine Fähigkeiten & Mindest-Blockgrößen polymorph in C++20.
 */
class MxAppCapsuleWindow : public MxWindowBase {
    Q_OBJECT
    Q_PROPERTY(QString appType READ appType WRITE setAppType NOTIFY appTypeChanged)

public:
    explicit MxAppCapsuleWindow(QQuickItem* parent = nullptr);

    QString appType() const { return m_appType; }
    void setAppType(const QString& type);

signals:
    void appTypeChanged();

protected:
    MxBlockSpan optimalBlockSpan() const override;
    MxBlockSpan minimumBlockSpan() const override;
    QVariantList virtualExtraBeadActions() const override;
    bool handleExtraBeadAction(const QString& actionId) override;
    virtual void configureCapabilitiesForAppType(const QString& type);

private:
    QString m_appType {QStringLiteral("files")};
};

/**
 * 2. Kompaktes 1x1-Werkzeugfenster (Taschenrechner, Wecker, Mini-Tools).
 */
class MxCompactToolWindow : public MxAppCapsuleWindow {
    Q_OBJECT
public:
    explicit MxCompactToolWindow(QQuickItem* parent = nullptr);

protected:
    MxBlockSpan optimalBlockSpan() const override { return {1, 1}; }
    MxBlockSpan minimumBlockSpan() const override { return {1, 1}; }
};

/**
 * 3. Eingebettetes natives Linux-/Wayland-Programmfenster im Matrixel-Rahmen.
 */
class MxWaylandAppWindow : public MxAppCapsuleWindow {
    Q_OBJECT
public:
    explicit MxWaylandAppWindow(QQuickItem* parent = nullptr);
};

/**
 * 4. Seitenleisten-Fenster (Chat-Tresor-Menü, Zwei-Teile-Atelier-Spalte).
 */
class MxSidebarPanelWindow : public MxWindowBase {
    Q_OBJECT
public:
    explicit MxSidebarPanelWindow(QQuickItem* parent = nullptr);

protected:
    MxBlockSpan optimalBlockSpan() const override { return {1, 3}; }
};

/**
 * 5. Sofa-Chat-Rollo-Fenster (4-Seiten-Andockung + Zentrier-Modus + Prozent-Rasten in C++20).
 */
class MxChatRolloWindow : public MxWindowBase {
    Q_OBJECT
    Q_PROPERTY(bool centeredMode READ centeredMode WRITE setCenteredMode NOTIFY rolloStateChanged)
    Q_PROPERTY(double activeSnapRatio READ activeSnapRatio WRITE setActiveSnapRatio NOTIFY rolloStateChanged)

public:
    explicit MxChatRolloWindow(QQuickItem* parent = nullptr);

    bool centeredMode() const { return m_centeredMode; }
    void setCenteredMode(bool v);

    double activeSnapRatio() const { return m_activeSnapRatio; }
    void setActiveSnapRatio(double r);

signals:
    void rolloStateChanged();
    void toggleCenterRequested();
    void snapRatioSelected(double ratio);

protected:
    QVariantList virtualExtraBeadActions() const override;
    bool handleExtraBeadAction(const QString& actionId) override;

private:
    bool m_centeredMode {false};
    double m_activeSnapRatio {0.62};
};

} // namespace mx

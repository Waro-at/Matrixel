#pragma once

#include <QObject>
#include <QQuickWindow>
#include <QVariantList>

namespace mx {

class MxDisplayAndPolkit : public QObject {
    Q_OBJECT
    Q_PROPERTY(QVariantList screens READ screens NOTIFY screensChanged)
    Q_PROPERTY(int screenCount READ screenCount NOTIFY screensChanged)
    Q_PROPERTY(bool fullscreenKiosk READ fullscreenKiosk WRITE setFullscreenKiosk NOTIFY kioskChanged)
    Q_PROPERTY(QString polkitStatus READ polkitStatus NOTIFY polkitStatusChanged)
    Q_PROPERTY(bool polkitBusy READ polkitBusy NOTIFY polkitStatusChanged)

public:
    explicit MxDisplayAndPolkit(QObject* parent = nullptr);

    void attachMainWindow(QQuickWindow* win);

    QVariantList screens() const { return m_screens; }
    int screenCount() const { return static_cast<int>(m_screens.size()); }
    bool fullscreenKiosk() const { return m_fullscreenKiosk; }
    void setFullscreenKiosk(bool enabled);

    QString polkitStatus() const { return m_polkitStatus; }
    bool polkitBusy() const { return m_polkitBusy; }

    Q_INVOKABLE void refreshScreens();
    Q_INVOKABLE void moveWindowToScreen(int screenIndex);
    Q_INVOKABLE void toggleFullscreenKiosk() { setFullscreenKiosk(!m_fullscreenKiosk); }
    Q_INVOKABLE void runPolkitSystemCheck();

signals:
    void screensChanged();
    void kioskChanged();
    void polkitStatusChanged();

private:
    QQuickWindow* m_window {nullptr};
    QVariantList m_screens;
    bool m_fullscreenKiosk {false};
    bool m_polkitBusy {false};
    QString m_polkitStatus {QStringLiteral("🛡️ Polkit-Agent bereit (pkexec ohne Klartext-Passwort)")};
};

} // namespace mx

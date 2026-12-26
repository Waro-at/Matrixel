#pragma once

#include "vault/MxSqliteVault.hpp"
#include <QObject>
#include <QString>
#include <QTimer>

namespace mx {

class MxUmschichtungsController : public QObject {
    Q_OBJECT
    Q_PROPERTY(int sidebarWidth READ sidebarWidth WRITE setSidebarWidth NOTIFY layoutChanged)
    Q_PROPERTY(double leftDockRatio READ leftDockRatio WRITE setLeftDockRatio NOTIFY layoutChanged)
    Q_PROPERTY(double rightDockRatio READ rightDockRatio WRITE setRightDockRatio NOTIFY layoutChanged)
    Q_PROPERTY(double chatSnapRatio READ chatSnapRatio WRITE setChatSnapRatio NOTIFY layoutChanged)
    Q_PROPERTY(bool zenFullScreen READ zenFullScreen WRITE setZenFullScreen NOTIFY zenFullScreenChanged)
    Q_PROPERTY(bool chatSheetCollapsed READ chatSheetCollapsed WRITE setChatSheetCollapsed NOTIFY layoutChanged)
    Q_PROPERTY(QString chatPillEdge READ chatPillEdge WRITE setChatPillEdge NOTIFY layoutChanged)
    Q_PROPERTY(double chatPillRatio READ chatPillRatio WRITE setChatPillRatio NOTIFY layoutChanged)
    // 0 = Schreibtisch | 1 = Atelier (Bilder-Atelier, Leuchttisch & Skizze) | 4 = Einstellungen
    Q_PROPERTY(int focusMode READ focusMode WRITE setFocusMode NOTIFY layoutChanged)
    Q_PROPERTY(bool atelierTabOpen READ atelierTabOpen WRITE setAtelierTabOpen NOTIFY layoutChanged)
    Q_PROPERTY(bool sidebarOpen READ sidebarOpen WRITE setSidebarOpen NOTIFY layoutChanged)
    Q_PROPERTY(QString activeTileId READ activeTileId WRITE setActiveTileId NOTIFY layoutChanged)
    Q_PROPERTY(QString osToastMessage READ osToastMessage NOTIFY toastChanged)
    Q_PROPERTY(bool kiLockRightColumn READ kiLockRightColumn WRITE setKiLockRightColumn NOTIFY securityChanged)
    Q_PROPERTY(bool terminalUnlocked READ terminalUnlocked WRITE setTerminalUnlocked NOTIFY securityChanged)
    Q_PROPERTY(QString waylandSocketName READ waylandSocketName CONSTANT)

public:
    explicit MxUmschichtungsController(MxSqliteVault* vault = nullptr, QObject* parent = nullptr);

    int sidebarWidth() const { return m_sidebarWidth; }
    void setSidebarWidth(int px);

    double leftDockRatio() const { return m_leftDockRatio; }
    void setLeftDockRatio(double ratio);

    double rightDockRatio() const { return m_rightDockRatio; }
    void setRightDockRatio(double ratio);

    double chatSnapRatio() const { return m_chatSnapRatio; }
    void setChatSnapRatio(double ratio);

    bool zenFullScreen() const { return m_zenFullScreen; }
    void setZenFullScreen(bool on) { if (m_zenFullScreen == on) return; m_zenFullScreen = on; emit zenFullScreenChanged(); }

    bool chatSheetCollapsed() const { return m_chatSheetCollapsed; }
    void setChatSheetCollapsed(bool collapsed);

    QString chatPillEdge() const { return m_chatPillEdge; }
    void setChatPillEdge(const QString& edge);

    double chatPillRatio() const { return m_chatPillRatio; }
    void setChatPillRatio(double ratio);

    Q_INVOKABLE void snapChatPillToNearestEdge(double normX, double normY);
    Q_INVOKABLE void openAtelierStage();
    Q_INVOKABLE void closeAtelierStage();

    int focusMode() const { return m_focusMode; }
    void setFocusMode(int mode);

    bool atelierTabOpen() const { return m_atelierTabOpen; }
    void setAtelierTabOpen(bool open);

    bool sidebarOpen() const { return m_sidebarOpen; }
    void setSidebarOpen(bool open);

    QString activeTileId() const { return m_activeTileId; }
    void setActiveTileId(const QString& id);

    QString osToastMessage() const { return m_osToastMessage; }
    Q_INVOKABLE void showOsToast(const QString& msg);

    bool kiLockRightColumn() const { return m_kiLockRightColumn; }
    void setKiLockRightColumn(bool locked);

    bool terminalUnlocked() const { return m_terminalUnlocked; }
    void setTerminalUnlocked(bool unlocked);

    QString waylandSocketName() const { return m_waylandSocketName; }

signals:
    void zenFullScreenChanged();
    void layoutChanged();
    void toastChanged();
    void securityChanged();

private:
    MxSqliteVault* m_vault {nullptr};
    int m_sidebarWidth {272};
    double m_leftDockRatio {0.30};
    double m_rightDockRatio {0.34};
    double m_chatSnapRatio {0.52};
    bool m_zenFullScreen {false};
    bool m_chatSheetCollapsed {true};
    QString m_chatPillEdge {QStringLiteral("bottom")};
    double m_chatPillRatio {0.50};
    int m_focusMode {0};
    bool m_atelierTabOpen {true};
    bool m_sidebarOpen {true};
    QString m_activeTileId;
    QString m_osToastMessage;
    QTimer m_toastTimer;
    bool m_kiLockRightColumn {false};
    bool m_terminalUnlocked {false};
    QString m_waylandSocketName {QStringLiteral("wayland-matrixel-0")};
};

} // namespace mx

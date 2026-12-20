#pragma once

#include <QObject>
#include <QString>
#include <QVariantList>
#include <QVariantMap>

namespace mx {

class MxSqliteVault;
class MxFileManager;

/**
 * Matrixel Mini-SDK & Zwei-Teile-Steckdosen-Brücke:
 *  • Verwaltet Zwei-Teile-Programme (Seitenleiste Links/Rechts + Hauptbildschirm-Umschaltung):
 *    Verliert ein Zwei-Teile-Programm (z. B. Atelier) den Hauptbildschirm an Skizzenbrett oder Schreibtisch,
 *    bleibt seine Seitenleiste offen und nimmt die verkleinerte Hauptbühne automatisch in sich auf!
 *  • Stellt die SSD-Daten-, Datei- (mit 🔒 KI-Schloss) und Snapshot-Zeitreise-Kontakte für ~/Matrixel/apps/ bereit.
 */
class MxMiniSdkBridge : public QObject {
    Q_OBJECT
    Q_PROPERTY(bool atelierRailOpen READ atelierRailOpen WRITE setAtelierRailOpen NOTIFY twoPartStateChanged)
    Q_PROPERTY(QString atelierRailSide READ atelierRailSide WRITE setAtelierRailSide NOTIFY twoPartStateChanged)
    Q_PROPERTY(QVariantList pluggedApps READ pluggedApps NOTIFY pluggedAppsChanged)
    Q_PROPERTY(int pluggedAppCount READ pluggedAppCount NOTIFY pluggedAppsChanged)

public:
    explicit MxMiniSdkBridge(MxSqliteVault* vault, MxFileManager* fileMgr, QObject* parent = nullptr);

    bool atelierRailOpen() const { return m_atelierRailOpen; }
    void setAtelierRailOpen(bool open);

    QString atelierRailSide() const { return m_atelierRailSide; }
    void setAtelierRailSide(const QString& side);

    QVariantList pluggedApps() const { return m_pluggedApps; }
    int pluggedAppCount() const { return m_pluggedApps.size(); }

    Q_INVOKABLE void toggleAtelierRailSide();
    Q_INVOKABLE void rescanPluggedApps();

    // Mini-SDK Kontakt 3 (sdk.data auf SSD mit 0600)
    Q_INVOKABLE QString readAppData(const QString& appId, const QString& key, const QString& fallback = QString()) const;
    Q_INVOKABLE bool writeAppData(const QString& appId, const QString& key, const QString& value);

    // Mini-SDK 1-Klick-Zeitreise (Snapshots für Steckdosen-Apps)
    Q_INVOKABLE int snapshotCount(const QString& appId) const;
    Q_INVOKABLE bool createAppSnapshot(const QString& appId);
    Q_INVOKABLE bool restoreLatestAppSnapshot(const QString& appId);

signals:
    void twoPartStateChanged();
    void pluggedAppsChanged();
    void sdkToastRequested(const QString& message);

private:
    QString appsRootDir() const;
    QString appStateFilePath(const QString& appId) const;

    MxSqliteVault* m_vault {nullptr};
    MxFileManager* m_fileMgr {nullptr};
    bool m_atelierRailOpen {false};
    QString m_atelierRailSide {QStringLiteral("right")};
    QVariantList m_pluggedApps;
};

} // namespace mx

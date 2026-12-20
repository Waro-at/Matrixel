#pragma once

#include <QObject>
#include <QVariantList>

namespace mx {

class MxTrashAndBackupEngine : public QObject {
    Q_OBJECT
    Q_PROPERTY(QVariantList trashItems READ trashItems NOTIFY trashChanged)
    Q_PROPERTY(int trashCount READ trashCount NOTIFY trashChanged)
    Q_PROPERTY(QString ssdFreeLabel READ ssdFreeLabel NOTIFY backupChanged)
    Q_PROPERTY(QString lastBackupStatus READ lastBackupStatus NOTIFY backupChanged)
    Q_PROPERTY(QVariantList backupArchives READ backupArchives NOTIFY backupChanged)

public:
    explicit MxTrashAndBackupEngine(QObject* parent = nullptr);

    QVariantList trashItems() const { return m_trashItems; }
    int trashCount() const { return m_trashItems.size(); }
    QString ssdFreeLabel() const { return m_ssdFreeLabel; }
    QString lastBackupStatus() const { return m_lastBackupStatus; }
    QVariantList backupArchives() const { return m_backupArchives; }

    Q_INVOKABLE void refreshAll();
    Q_INVOKABLE bool moveToMatrixelTrash(const QString& sourcePath);
    Q_INVOKABLE bool restoreTrashItem(const QString& trashFilePath);
    Q_INVOKABLE bool deletePermanently(const QString& trashFilePath);
    Q_INVOKABLE int emptyTrashAll();
    Q_INVOKABLE QString createAutoBackupNow();
    Q_INVOKABLE QString createLinuxMigrationBundle();

signals:
    void trashChanged();
    void backupChanged();

private:
    void scanTrashDirs();
    void scanBackupsAndSsd();
    QString computeFileSha256(const QString& path) const;

    QVariantList m_trashItems;
    QVariantList m_backupArchives;
    QString m_ssdFreeLabel;
    QString m_lastBackupStatus;
};

} // namespace mx

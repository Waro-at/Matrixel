#pragma once

#include <QAbstractListModel>
#include <QFileSystemWatcher>
#include <QObject>
#include <QSet>
#include <QString>
#include <QVariantList>
#include <vector>

namespace mx {

class MxWaylandAppLauncher;

struct FileEntryItem {
    QString name;
    QString fullPath;
    bool isDir {false};
    qint64 sizeBytes {0};
    QString sizeLabel;
    QString modifiedLabel;
    QString rightsLabel;
    QString icon;
    bool kiLocked {false};
};

/**
 * Einzelnes virtualisiertes C++20 Dateimanager-Pane (für 1-Spalten- & F3-Split-Ansicht).
 */
class MxDirectoryPaneModel : public QAbstractListModel {
    Q_OBJECT
    Q_PROPERTY(QString currentPath READ currentPath WRITE setCurrentPath NOTIFY pathChanged)
    Q_PROPERTY(int entryCount READ entryCount NOTIFY entriesChanged)
    Q_PROPERTY(bool showHidden READ showHidden WRITE setShowHidden NOTIFY entriesChanged)

public:
    enum Roles {
        NameRole = Qt::UserRole + 1,
        PathRole,
        IsDirRole,
        SizeLabelRole,
        ModifiedLabelRole,
        RightsLabelRole,
        IconRole,
        KiLockedRole
    };

    explicit MxDirectoryPaneModel(const QSet<QString>* sharedLocks, QObject* parent = nullptr);

    int rowCount(const QModelIndex& parent = QModelIndex()) const override;
    QVariant data(const QModelIndex& index, int role = Qt::DisplayRole) const override;
    QHash<int, QByteArray> roleNames() const override;

    QString currentPath() const { return m_currentPath; }
    int entryCount() const { return static_cast<int>(m_entries.size()); }
    bool showHidden() const { return m_showHidden; }

    Q_INVOKABLE void setCurrentPath(const QString& path);
    Q_INVOKABLE bool openOrEnsureDirectory(const QString& primaryPath, const QString& fallbackPath = QString());
    Q_INVOKABLE void setShowHidden(bool show);
    Q_INVOKABLE void goUp();
    Q_INVOKABLE void reload();

signals:
    void pathChanged();
    void entriesChanged();

private:
    const QSet<QString>* m_sharedLocks {nullptr};
    QString m_currentPath;
    bool m_showHidden {false};
    std::vector<FileEntryItem> m_entries;
    QFileSystemWatcher m_watcher;
};

/**
 * Übergeordneter Multi-Pane C++20 OS-Dateimanager (3-Räume-Navigation, F3 Split-View,
 * Leertaste-QuickLook, 🔒 KI-Schloss, FreeDesktop-Papierkorb & Wayland-App-Direktstart).
 */
class MxFileManager : public QObject {
    Q_OBJECT
    Q_PROPERTY(MxDirectoryPaneModel* leftPane READ leftPane CONSTANT)
    Q_PROPERTY(MxDirectoryPaneModel* rightPane READ rightPane CONSTANT)
    Q_PROPERTY(bool splitView READ splitView WRITE setSplitView NOTIFY splitViewChanged)
    Q_PROPERTY(QVariantList quickPlaces READ quickPlaces CONSTANT)
    Q_PROPERTY(QString quickLookTitle READ quickLookTitle NOTIFY quickLookChanged)
    Q_PROPERTY(QString quickLookContent READ quickLookContent NOTIFY quickLookChanged)
    Q_PROPERTY(bool quickLookOpen READ quickLookOpen NOTIFY quickLookChanged)
    Q_PROPERTY(QString statusMessage READ statusMessage NOTIFY statusChanged)

public:
    explicit MxFileManager(MxWaylandAppLauncher* waylandLauncher, QObject* parent = nullptr);

    MxDirectoryPaneModel* leftPane() { return &m_leftPane; }
    MxDirectoryPaneModel* rightPane() { return &m_rightPane; }
    bool splitView() const { return m_splitView; }
    void setSplitView(bool enabled);

    QVariantList quickPlaces() const;
    QString quickLookTitle() const { return m_quickLookTitle; }
    QString quickLookContent() const { return m_quickLookContent; }
    bool quickLookOpen() const { return m_quickLookOpen; }
    QString statusMessage() const { return m_statusMessage; }

    Q_INVOKABLE void toggleKiLock(const QString& targetPath);
    Q_INVOKABLE bool isPathKiLocked(const QString& targetPath) const { return m_kiLockedPaths.contains(targetPath); }
    Q_INVOKABLE void openQuickLook(const QString& targetPath);
    Q_INVOKABLE void closeQuickLook();
    Q_INVOKABLE bool createFolder(const QString& parentDir, const QString& folderName);
    Q_INVOKABLE bool copyEntryToDir(const QString& sourcePath, const QString& destDir);
    Q_INVOKABLE bool createSubfolder(const QString& parentDir, const QString& name);
    Q_INVOKABLE QVariantList scanGalleryImages(const QString& sourceScope = QStringLiteral("all")) const;
    Q_INVOKABLE bool moveToTrash(const QString& targetPath);
    Q_INVOKABLE bool copyToOtherPane(const QString& sourcePath, bool fromLeftToRight);
    Q_INVOKABLE QString openInEmbeddedWayland(const QString& filePath);
    Q_INVOKABLE bool openOrEnsureDirectory(const QString& primaryPath, const QString& fallbackPath = QString());
    Q_INVOKABLE QVariantList listDirectoryEntries(const QString& dirPath, bool showHidden = false) const;
    Q_INVOKABLE QString readTextFile(const QString& filePath) const;
    Q_INVOKABLE bool writeTextFile(const QString& filePath, const QString& content);
    Q_INVOKABLE bool renameEntry(const QString& fullPath, const QString& newName);

signals:
    void splitViewChanged();
    void quickLookChanged();
    void statusChanged();

private:
    void loadLocksFromDisk();
    void saveLocksToDisk() const;
    QString lockStorePath() const;
    void refreshBothPanes();

    MxWaylandAppLauncher* m_waylandLauncher {nullptr};
    QSet<QString> m_kiLockedPaths;
    MxDirectoryPaneModel m_leftPane;
    MxDirectoryPaneModel m_rightPane;
    bool m_splitView {false};
    QString m_quickLookTitle;
    QString m_quickLookContent;
    bool m_quickLookOpen {false};
    QString m_statusMessage {QStringLiteral("C++20 std::filesystem bereit · Leertaste/👁️ für QuickLook · F3 für Split-View")};
};

} // namespace mx

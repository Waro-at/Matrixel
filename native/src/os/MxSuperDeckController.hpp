#pragma once

#include <QFileSystemWatcher>
#include <QJsonObject>
#include <QObject>
#include <QString>
#include <QStringList>
#include <QTimer>
#include <QVariantList>
#include <QVariantMap>

namespace mx {

class MxSqliteVault;
class OsDesktopGridEngine;
class MxMiniSdkBridge;
class MxFileManager;
class MxSystemCockpit;
class MxNotesAndSyncEngine;
class MxTrashAndBackupEngine;
class MxMemoryEngine;
class MxOsToolsEngine;
class MxVoiceAndTigerente;
class MxSettingsEngine;
class MxConfigEngine;
class MxDesignEngine;
class MxNativeAiEngine;
class MxUmschichtungsController;

struct MxSuperDeckDeps {
    MxSqliteVault* vault {nullptr};
    OsDesktopGridEngine* desktopGrid {nullptr};
    MxMiniSdkBridge* miniSdk {nullptr};
    MxFileManager* fileMgr {nullptr};
    MxSystemCockpit* cockpit {nullptr};
    MxNotesAndSyncEngine* notesSync {nullptr};
    MxTrashAndBackupEngine* trashBackup {nullptr};
    MxMemoryEngine* memoryEngine {nullptr};
    MxOsToolsEngine* osTools {nullptr};
    MxVoiceAndTigerente* voiceTig {nullptr};
    MxSettingsEngine* settingsEngine {nullptr};
    MxConfigEngine* configEngine {nullptr};
    MxDesignEngine* designEngine {nullptr};
    MxNativeAiEngine* aiEngine {nullptr};
    MxUmschichtungsController* stageCtrl {nullptr};
};

class MxSuperDeckController : public QObject {
    Q_OBJECT
    Q_PROPERTY(int defaultLeftColumnWidth READ defaultLeftColumnWidth NOTIFY configChanged)
    Q_PROPERTY(int compassSplitWidth READ compassSplitWidth NOTIFY configChanged)
    Q_PROPERTY(QVariantList categories READ categories NOTIFY configChanged)
    Q_PROPERTY(bool superHoldRecording READ superHoldRecording NOTIFY superHoldChanged)
    Q_PROPERTY(int revision READ revision NOTIFY liveStateChanged)

public:
    explicit MxSuperDeckController(const MxSuperDeckDeps& deps, QObject* parent = nullptr);

    int defaultLeftColumnWidth() const { return m_defaultLeftColW; }
    int compassSplitWidth() const { return m_compassSplitW; }
    QVariantList categories() const { return m_categories; }
    bool superHoldRecording() const { return m_superHoldTriggered; }
    int revision() const { return m_revision; }

    bool eventFilter(QObject* watched, QEvent* event) override;

    Q_INVOKABLE void reloadConfig();
    Q_INVOKABLE void openAndFocusSearch();
    Q_INVOKABLE void toggleSuperDeck();
    Q_INVOKABLE void snapActiveWindowToRealm(const QString& targetRealm);

    Q_INVOKABLE QVariantList queryPrograms(const QString& query, const QString& categoryId) const;
    Q_INVOKABLE QVariantMap evaluateInstantCard(const QString& query) const;
    Q_INVOKABLE bool executeInstantCard(const QString& actionId, const QString& payload);
    Q_INVOKABLE QVariantList searchHeimatFiles(const QString& query) const;
    Q_INVOKABLE QVariantList recentHeimatFiles() const;
    Q_INVOKABLE QVariantList runningWindows() const;

    Q_INVOKABLE QVariantMap evaluateThinkingAmpel(int draftChars, bool hasAttachment) const;

signals:
    void configChanged();
    void superHoldChanged();
    void liveStateChanged();
    void focusSearchRequested();

private:
    QStringList configCandidatePaths() const;
    QString activeTargetCapsuleId() const;
    void bumpRevision();

    MxSuperDeckDeps m_d;
    QFileSystemWatcher m_watcher;
    QTimer m_holdTimer;

    int m_defaultLeftColW {392};
    int m_compassSplitW {620};
    int m_superHoldMs {420};
    int m_maxFileHits {8};
    int m_maxRecentFiles {6};
    QVariantList m_categories;
    QVariantList m_rawPrograms;

    bool m_superDown {false};
    bool m_superComboUsed {false};
    bool m_superHoldTriggered {false};
    int m_revision {1};
    bool m_bumpPending {false};
};

} // namespace mx

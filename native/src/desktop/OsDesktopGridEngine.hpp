#pragma once

#include <QFileSystemWatcher>
#include <QObject>
#include <QString>
#include <QVariantList>
#include <QVariantMap>
#include <vector>

namespace mx {

class MxSqliteVault;
class MxFileManager;
class MxWindowConfig;

struct DesktopCapsule {
    QString instanceId;
    QString appType;
    QString title;
    QString icon;
    QString targetPath;
    int col {0};
    int row {0};
    int colSpan {1};
    int rowSpan {1};
    bool folded {false};
    QString realm {QStringLiteral("grid")};            // "grid" | "left-column" | "right-column" | "full-stage"
    QString prevRealm {QStringLiteral("grid")};
    QString savedRealm {QStringLiteral("grid")};       // Gemerkter Bereich vor dem Falten
    int savedCol {-1};                                 // Gemerkte Position vor dem Falten
    int savedRow {-1};
    int savedColSpan {1};
    int savedRowSpan {1};
    QString collapseWall {QStringLiteral("center-bottom")};
    double posRatio {0.5};
};

/**
 * Dynamisch berechnetes Schreibtisch-Block-Raster (Hauptbildschirm / sinnvolle Mindestgröße = Blockanzahl)
 * + 15er-Schiebepuzzle-Weiterschieben & Platztausch + Kantenperlen-Kleiner-Zieh-Einfalten.
 */
class OsDesktopGridEngine : public QObject {
    Q_OBJECT
    Q_PROPERTY(int gridCols READ gridCols NOTIFY gridMetricsChanged)
    Q_PROPERTY(int gridRows READ gridRows NOTIFY gridMetricsChanged)
    Q_PROPERTY(int minBlockWidthPx READ minBlockWidthPx NOTIFY gridMetricsChanged)
    Q_PROPERTY(int minBlockHeightPx READ minBlockHeightPx NOTIFY gridMetricsChanged)
    Q_PROPERTY(QVariantList desktopItems READ desktopItems NOTIFY desktopItemsChanged)
    Q_PROPERTY(QVariantList capsules READ capsules NOTIFY capsulesChanged)
    Q_PROPERTY(QVariantList gridCapsules READ gridCapsules NOTIFY capsulesChanged)
    Q_PROPERTY(QVariantList dockedSeams READ dockedSeams NOTIFY capsulesChanged)
    Q_PROPERTY(QVariantList fullStageCapsules READ fullStageCapsules NOTIFY capsulesChanged)
    Q_PROPERTY(QString activeFullStageId READ activeFullStageId WRITE activateFullStageCapsule NOTIFY capsulesChanged)
    Q_PROPERTY(QString activeFullStagePartnerId READ activeFullStagePartnerId NOTIFY capsulesChanged)
    Q_PROPERTY(QString activeFullStageSplitOrientation READ activeFullStageSplitOrientation NOTIFY capsulesChanged)
    Q_PROPERTY(double fullStageSplitRatio READ fullStageSplitRatio WRITE setFullStageSplitRatio NOTIFY capsulesChanged)
    Q_PROPERTY(QString activeFullStageTitle READ activeFullStageTitle NOTIFY capsulesChanged)
    Q_PROPERTY(QString activeFullStageAppType READ activeFullStageAppType NOTIFY capsulesChanged)
    Q_PROPERTY(QVariantList leftColumnCapsules READ leftColumnCapsules NOTIFY capsulesChanged)
    Q_PROPERTY(QVariantList rightColumnCapsules READ rightColumnCapsules NOTIFY capsulesChanged)
    Q_PROPERTY(int openCapsuleCount READ openCapsuleCount NOTIFY capsulesChanged)
    Q_PROPERTY(int leftColumnOpenCount READ leftColumnOpenCount NOTIFY capsulesChanged)
    Q_PROPERTY(int rightColumnOpenCount READ rightColumnOpenCount NOTIFY capsulesChanged)
    Q_PROPERTY(QString draggingInstanceId READ draggingInstanceId NOTIFY dragStateChanged)
    Q_PROPERTY(QVariantMap activeDragOutcome READ activeDragOutcome NOTIFY dragStateChanged)
    Q_PROPERTY(QString heimatRoot READ heimatRoot CONSTANT)
    Q_PROPERTY(bool partnerSessionActive READ partnerSessionActive NOTIFY partnerSessionChanged)
    Q_PROPERTY(QString partnerTargetRole READ partnerTargetRole NOTIFY partnerSessionChanged)
    Q_PROPERTY(QString partnerTargetLabel READ partnerTargetLabel NOTIFY partnerSessionChanged)
    Q_PROPERTY(QString partnerCapsuleId READ partnerCapsuleId NOTIFY partnerSessionChanged)
    Q_PROPERTY(QString partnerCallerId READ partnerCallerId NOTIFY partnerSessionChanged)

public:
    explicit OsDesktopGridEngine(MxSqliteVault* vault, MxFileManager* fileMgr, QObject* parent = nullptr);
    void setWindowConfig(MxWindowConfig* cfg) { m_winCfg = cfg; }

    int gridCols() const { return m_gridCols; }
    int gridRows() const { return m_gridRows; }
    int minBlockWidthPx() const { return m_minBlockWidthPx; }
    int minBlockHeightPx() const { return m_minBlockHeightPx; }
    QVariantList desktopItems() const { return m_desktopItems; }
    QVariantList capsules() const;
    QVariantList gridCapsules() const;
    QVariantList dockedSeams() const;
    Q_INVOKABLE static int appWindowPriority(const QString& appType);
    Q_INVOKABLE static bool isMultiInstanceApp(const QString& appType);
    Q_INVOKABLE void stepDockedSeam(const QString& leftOrTopId, const QString& rightOrBottomId, const QString& orientation, int deltaBlocks);
    QVariantList fullStageCapsules() const;
    QString activeFullStageId() const { return m_activeFullStageId; }
    QString activeFullStagePartnerId() const;
    QString activeFullStageSplitOrientation() const;
    double fullStageSplitRatio() const { return m_fullStageSplitRatio; }
    Q_INVOKABLE void setFullStageSplitRatio(double r);
    Q_INVOKABLE void unbondAndKeepFullStage(const QString& instanceId);
    QString activeFullStageTitle() const;
    QString activeFullStageAppType() const;
    Q_INVOKABLE void activateFullStageCapsule(const QString& instanceId);
    Q_INVOKABLE QString spawnFullStageCapsule(const QString& appType,
                                              const QString& title = QString(),
                                              const QString& icon = QString(),
                                              const QString& targetPath = QString());
    Q_INVOKABLE void demoteFullStageCapsule(const QString& instanceId);
    Q_INVOKABLE void openAtelierWorkspace(const QString& portfolioTitle = QString(), const QString& icon = QString());
    QVariantList leftColumnCapsules() const;
    QVariantList rightColumnCapsules() const;
    Q_INVOKABLE QVariantList capsulesInRealm(const QString& realm) const;
    int openCapsuleCount() const;
    int leftColumnOpenCount() const;
    int rightColumnOpenCount() const;
    QString draggingInstanceId() const { return m_draggingInstanceId; }
    QVariantMap activeDragOutcome() const { return m_activeDragOutcome; }
    QString heimatRoot() const { return m_heimatRoot; }

    // Walters dynamische Blockformel: Hauptbildschirm-Länge / sinnvolle Mindestgröße = Blockanzahl
    Q_INVOKABLE void updateViewportMetrics(double availableWidth, double availableHeight, double uiScale = 1.0);

    Q_INVOKABLE void refreshDesktopItems();
    Q_INVOKABLE QString createDesktopFolder(const QString& folderName);
    Q_INVOKABLE QString createDesktopNote(const QString& noteTitle);

    Q_INVOKABLE QString spawnCapsule(const QString& appType,
                                     const QString& title = QString(),
                                     const QString& icon = QString(),
                                     const QString& targetPath = QString(),
                                     bool forceNewInstance = false);
    Q_INVOKABLE QString cloneCapsule(const QString& instanceId);
    Q_INVOKABLE QString duplicateCapsule(const QString& instanceId) { return cloneCapsule(instanceId); }
    Q_INVOKABLE void closeCapsule(const QString& instanceId);
    Q_INVOKABLE void closeAllCapsules();
    Q_INVOKABLE void toggleFoldCapsule(const QString& instanceId);
    Q_INVOKABLE void collapseCapsuleToWall(const QString& instanceId, const QString& wall, double posRatio = 0.5);
    Q_INVOKABLE void foldToWall(const QString& instanceId, const QString& wall, double posRatio = 0.5) {
        collapseCapsuleToWall(instanceId, wall, posRatio);
    }
    Q_INVOKABLE void foldColumnCapsules(const QString& columnRealm);
    Q_INVOKABLE void expandCapsule(const QString& instanceId);
    Q_INVOKABLE void toggleChatMenuCapsule();
    Q_INVOKABLE void summonOrToggleChatMenuLeft();
    Q_INVOKABLE void summonOrToggleSystemMenuLeft();
    Q_PROPERTY(bool chatMenuOpen READ chatMenuOpen NOTIFY capsulesChanged)
    Q_PROPERTY(bool systemMenuOpen READ systemMenuOpen NOTIFY capsulesChanged)
    bool chatMenuOpen() const;
    bool systemMenuOpen() const;
    Q_INVOKABLE void setCapsuleRealm(const QString& instanceId, const QString& targetRealm);
    Q_INVOKABLE void toggleMaximizeCapsule(const QString& instanceId);
    Q_INVOKABLE QString buildWindowChatContext(const QString& instanceId) const;
    Q_INVOKABLE void sendCapsuleToChat(const QString& instanceId);

    // Live-Drag (unterstützt sowohl QML-Kurzform als auch Vollform)
    Q_INVOKABLE void beginWindowDrag(const QString& instanceId,
                                     const QString& mode = QStringLiteral("move"),
                                     double startX = 0.0,
                                     double startY = 0.0,
                                     double stageW = 1280.0,
                                     double stageH = 800.0);
    Q_INVOKABLE void updateWindowMoveDrag(double relX,
                                          double relY,
                                          double stageW,
                                          double stageH,
                                          double chatTargetX,
                                          double chatTargetY);
    Q_INVOKABLE void updateEdgePullDrag(const QString& dir,
                                        double relX,
                                        double relY,
                                        double stageW,
                                        double stageH,
                                        double chatTargetX,
                                        double chatTargetY);
    Q_INVOKABLE QString commitActiveDrag(const QString& instanceId = QString());
    Q_INVOKABLE void cancelActiveDrag();

    // Klick (+1 = Vergroessern/Weiterschieben/Anschlag) & Rechtsklick (-1 = Verkleinern/Einfalten) auf die 4 Pfeil-Pillen
    Q_INVOKABLE void stepCapsuleEdge(const QString& instanceId, const QString& dir, int delta = 1);
    Q_INVOKABLE void moveCapsuleToCell(const QString& instanceId, int col, int row);
    Q_INVOKABLE void tileAllCapsules();
    bool partnerSessionActive() const { return m_partnerSessionActive; }
    QString partnerTargetRole() const { return m_partnerTargetRole; }
    QString partnerTargetLabel() const { return m_partnerTargetLabel; }
    QString partnerCapsuleId() const { return m_partnerCapsuleId; }
    QString partnerCallerId() const { return m_partnerCallerId; }
    Q_INVOKABLE void requestPartnerFilePicker(const QString& targetRole,
                                              const QString& targetLabel,
                                              const QString& callerCapsuleId = QString());
    Q_INVOKABLE void commitPartnerFile(const QString& filePath);
    Q_INVOKABLE void cancelPartnerSession();
    Q_INVOKABLE QString spawnBondedTwin(const QString& sourceInstanceId, const QString& appType = QString(), const QString& targetPath = QString());
    Q_INVOKABLE void unbondCapsule(const QString& instanceId);
    Q_INVOKABLE QString bondedPartnerOf(const QString& instanceId) const;
    Q_INVOKABLE QString getUiPref(const QString& key, const QString& fallback = QString()) const;
    Q_INVOKABLE void setUiPref(const QString& key, const QString& value);
    Q_INVOKABLE QString bondedPartnerPath(const QString& instanceId) const;

    Q_INVOKABLE void updateCapsulePath(const QString& instanceId, const QString& newPath, const QString& newTitle = QString());

signals:
    void partnerSessionChanged();
    void partnerFileChosen(const QString& targetRole, const QString& filePath, bool kiLocked);
    void gridMetricsChanged();
    void desktopItemsChanged();
    void capsulesChanged();
    void dragStateChanged();
    void toastRequested(const QString& message);
    void windowDroppedToChat(const QString& markdownContext);

private:
    int findCapsuleIndex(const QString& instanceId) const;
    static bool rectsOverlap(int c1, int r1, int cs1, int rs1, int c2, int r2, int cs2, int rs2);
    bool overlaps(const DesktopCapsule& a, const DesktopCapsule& b) const;
    void applyPuzzleSlide(std::vector<DesktopCapsule>& list, int priorityIndex, int oldCol, int oldRow, bool emitToasts);
    void enforceZeroOverlap(int priorityIndex = -1, bool emitToasts = false);
    void reconcileActiveFullStage();
    QVariantList simulateDisplacedPreviews(int priorityIndex, int newCol, int newRow, int newCs, int newRs) const;
    void enforceSideColumnLimit(const QString& columnRealm, const QString& newestId);
    void reclampAllToCurrentGrid();
    void rememberPreFoldGeometry(DesktopCapsule& c);
    void placeInPreferredOrFreeSlot(DesktopCapsule& c, int ignoreIdx, int prefCol, int prefRow, int prefCs, int prefRs, bool hasPreferred);
    void saveCapsulesToVault() const;
    QVariantMap m_lastSlotByKey;
    void loadCapsulesFromVault();
    void ensureChatMenuCapsuleExists();

    MxSqliteVault* m_vault {nullptr};
    MxFileManager* m_fileMgr {nullptr};
    MxWindowConfig* m_winCfg {nullptr};
    QString m_heimatRoot;
    struct SavedPartnerGeom {
        QString instanceId;
        QString realm;
        int col {0};
        int row {0};
        int colSpan {1};
        int rowSpan {1};
    };
    bool m_partnerSessionActive {false};
    bool m_partnerSpawnedTemporary {false};
    QString m_partnerTargetRole;
    QString m_partnerTargetLabel;
    QString m_partnerCapsuleId;
    QString m_partnerCallerId;
    std::vector<SavedPartnerGeom> m_partnerSavedGeoms;
    QHash<QString, QString> m_bondedPairs;
    QHash<QString, QString> m_autoFoldedByHighPrio;
    QVariantMap evaluateWindowDockCandidate(int dragIdx, double relX, double relY, double stageW, double stageH, int effCs, int effRs) const;
    void commitWindowDockOutcome(int dragIdx, const QVariantMap& outcome);
    void makeRoomForPriorityCapsule(int winnerIdx, int wantCol, int wantRow, int wantCs, int wantRs);
    void restoreAutoFoldedAfterClose(const QString& closedId);
    QString m_desktopSubdir;
    QFileSystemWatcher m_watcher;
    QVariantList m_desktopItems;
    std::vector<DesktopCapsule> m_capsules;
    int m_gridCols {4};
    int m_gridRows {3};
    int m_minBlockWidthPx {336};
    int m_minBlockHeightPx {252};
    QString m_activeFullStageId;
    double m_fullStageSplitRatio = 0.5;
    QHash<QString, QString> m_bondOrientations;
    bool m_tandemSyncGuard = false;
    bool stepBondedTandemEdge(int idx, const QString& dir, int delta);
    void syncTandemFullStage(int idx, const QString& instanceId);
    void computeTandemMoveSpan(int idx, int& effCs, int& effRs) const;
    void commitTandemGridMove(int idx, int oldCol, int oldRow, int newCol, int newRow, const QVariantMap& out);
    QString m_draggingInstanceId;
    QString m_dragMode;
    QVariantMap m_activeDragOutcome;
    int m_nextSeq {1};
};

} // namespace mx

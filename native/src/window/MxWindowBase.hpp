#pragma once

#include <QQmlListProperty>
#include <QQuickItem>
#include <QVariantList>

namespace mx {

class MxPersonalOsAdapter;
class MxWindowConfig;
class OsDesktopGridEngine;

struct MxBlockSpan {
    int cols {1};
    int rows {1};
};

/**
 * Echte polymorphe C++20-Fenster-Basisklasse für das gesamte Matrixel-Betriebssystem:
 *  - Besitzt zentral Rahmen, Hintergrund, hartes Clipping, 4 Kanten-Pfeilpillen & die 1-Reihen-Perle.
 *  - Jedes Fenster im OS erbt in C++20 hiervon und überschreibt bei Bedarf virtuelle Hooks.
 *  - Reagiert live auf MxPersonalOsAdapter (KI-Umbau für Unversehrte bis Schwerstversehrte).
 */
class MxWindowBase : public QQuickItem {
    Q_OBJECT
    Q_CLASSINFO("DefaultProperty", "windowContent")

    Q_PROPERTY(QQmlListProperty<QObject> windowContent READ windowContent)
    Q_PROPERTY(QString windowId READ windowId WRITE setWindowId NOTIFY windowMetaChanged)
    Q_PROPERTY(QString windowTitle READ windowTitle WRITE setWindowTitle NOTIFY windowMetaChanged)
    Q_PROPERTY(QString windowIconKey READ windowIconKey WRITE setWindowIconKey NOTIFY windowMetaChanged)
    Q_PROPERTY(QString windowIconText READ windowIconText WRITE setWindowIconText NOTIFY windowMetaChanged)
    Q_PROPERTY(QString windowRealm READ windowRealm WRITE setWindowRealm NOTIFY windowMetaChanged)
    Q_PROPERTY(QString surfaceRole READ surfaceRole WRITE setSurfaceRole NOTIFY windowMetaChanged)
    Q_PROPERTY(QString windowPreset READ windowPreset WRITE setWindowPreset NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool kiLocked READ kiLocked WRITE setKiLocked NOTIFY capabilitiesChanged)

    Q_PROPERTY(int contentMargins READ contentMargins WRITE setContentMargins NOTIFY chromePropsChanged)
    Q_PROPERTY(bool highlightDropBorder READ highlightDropBorder WRITE setHighlightDropBorder NOTIFY chromePropsChanged)
    Q_PROPERTY(bool bodyDragEnabled READ bodyDragEnabled WRITE setBodyDragEnabled NOTIFY chromePropsChanged)
    Q_PROPERTY(bool narrowMode READ narrowMode NOTIFY narrowModeChanged)

    Q_PROPERTY(bool dragEnabled READ dragEnabled WRITE setDragEnabled NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool cloneVisible READ cloneVisible WRITE setCloneVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool cloneEnabled READ cloneEnabled WRITE setCloneEnabled NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool aiVisible READ aiVisible WRITE setAiVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool aiEnabled READ aiEnabled WRITE setAiEnabled NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool dockVisible READ dockVisible WRITE setDockVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool dockEnabled READ dockEnabled WRITE setDockEnabled NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool maximizeVisible READ maximizeVisible WRITE setMaximizeVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool maximizeEnabled READ maximizeEnabled WRITE setMaximizeEnabled NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool foldVisible READ foldVisible WRITE setFoldVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool foldEnabled READ foldEnabled WRITE setFoldEnabled NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool closeVisible READ closeVisible WRITE setCloseVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool closeEnabled READ closeEnabled WRITE setCloseEnabled NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool edgePillsVisible READ edgePillsVisible WRITE setEdgePillsVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool edgePillsEnabled READ edgePillsEnabled WRITE setEdgePillsEnabled NOTIFY capabilitiesChanged)

    Q_PROPERTY(bool canDrag READ dragEnabled WRITE setDragEnabled NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool canClone READ cloneVisible WRITE setCloneVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool canSendToAi READ aiVisible WRITE setAiVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool canSwitchRealm READ dockVisible WRITE setDockVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool canMaximize READ maximizeVisible WRITE setMaximizeVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool canFold READ foldVisible WRITE setFoldVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool canClose READ closeVisible WRITE setCloseVisible NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool hasEdgePills READ edgePillsVisible WRITE setEdgePillsVisible NOTIFY capabilitiesChanged)

    Q_PROPERTY(bool fullStageMode READ fullStageMode WRITE setFullStageMode NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool gridManaged READ gridManaged WRITE setGridManaged NOTIFY capabilitiesChanged)

    Q_PROPERTY(int effectiveBeadHeight READ effectiveBeadHeight NOTIFY capabilitiesChanged)
    Q_PROPERTY(int effectiveTopOffset READ effectiveTopOffset NOTIFY capabilitiesChanged)
    Q_PROPERTY(double effectiveEdgePillScale READ effectiveEdgePillScale NOTIFY capabilitiesChanged)
    Q_PROPERTY(bool forceShowBeadIcons READ forceShowBeadIcons NOTIFY capabilitiesChanged)

    Q_PROPERTY(QVariantList extraBeadActions READ extraBeadActions WRITE setExtraBeadActions NOTIFY capabilitiesChanged)
    Q_PROPERTY(QStringList rotationProfiles READ rotationProfiles WRITE setRotationProfiles NOTIFY capabilitiesChanged)
    Q_PROPERTY(QVariantList beadButtons READ beadButtons NOTIFY capabilitiesChanged)
    Q_PROPERTY(QVariantList visibleBeadButtons READ visibleBeadButtons NOTIFY beadLayoutChanged)
    Q_PROPERTY(QVariantList overflowBeadButtons READ overflowBeadButtons NOTIFY beadLayoutChanged)
    Q_PROPERTY(bool draggingActive READ draggingActive NOTIFY draggingStateChanged)
    Q_PROPERTY(qreal dragOffsetX READ dragOffsetX NOTIFY dragOffsetChanged)
    Q_PROPERTY(qreal dragOffsetY READ dragOffsetY NOTIFY dragOffsetChanged)

    Q_PROPERTY(QQuickItem* stageSpaceItem READ stageSpaceItem WRITE setStageSpaceItem NOTIFY stageTargetChanged)
    Q_PROPERTY(qreal chatDropX READ chatDropX WRITE setChatDropX NOTIFY stageTargetChanged)
    Q_PROPERTY(qreal chatDropY READ chatDropY WRITE setChatDropY NOTIFY stageTargetChanged)

public:
    explicit MxWindowBase(QQuickItem* parent = nullptr);
    ~MxWindowBase() override = default;

    static void attachSystemServices(OsDesktopGridEngine* grid, MxWindowConfig* cfg, MxPersonalOsAdapter* personal = nullptr);

    QQmlListProperty<QObject> windowContent();

    QString windowId() const { return m_windowId; }
    void setWindowId(const QString& v);
    QString windowTitle() const { return m_windowTitle; }
    void setWindowTitle(const QString& v);
    QString windowIconKey() const { return m_windowIconKey; }
    void setWindowIconKey(const QString& v);
    QString windowIconText() const { return m_windowIconText; }
    void setWindowIconText(const QString& v);
    QString windowRealm() const { return m_windowRealm; }
    void setWindowRealm(const QString& v);
    QString surfaceRole() const { return m_surfaceRole; }
    void setSurfaceRole(const QString& v);
    QString windowPreset() const { return m_windowPreset; }
    void setWindowPreset(const QString& presetName);
    bool kiLocked() const { return m_kiLocked; }
    void setKiLocked(bool v);

    int contentMargins() const { return m_contentMargins; }
    void setContentMargins(int v);
    bool highlightDropBorder() const { return m_highlightDropBorder; }
    void setHighlightDropBorder(bool v);
    bool bodyDragEnabled() const { return m_bodyDragEnabled; }
    void setBodyDragEnabled(bool v);
    bool narrowMode() const { return m_narrowMode; }

    bool dragEnabled() const { return m_dragEnabled; }
    void setDragEnabled(bool v);
    bool cloneVisible() const { return m_cloneVisible; }
    void setCloneVisible(bool v);
    bool cloneEnabled() const { return m_cloneEnabled; }
    void setCloneEnabled(bool v);
    bool aiVisible() const { return m_aiVisible; }
    void setAiVisible(bool v);
    bool aiEnabled() const { return m_aiEnabled && !m_kiLocked; }
    void setAiEnabled(bool v);
    bool dockVisible() const { return m_dockVisible; }
    void setDockVisible(bool v);
    bool dockEnabled() const { return m_dockEnabled; }
    void setDockEnabled(bool v);
    bool maximizeVisible() const { return m_maximizeVisible; }
    void setMaximizeVisible(bool v);
    bool maximizeEnabled() const { return m_maximizeEnabled; }
    void setMaximizeEnabled(bool v);
    bool foldVisible() const { return m_foldVisible; }
    void setFoldVisible(bool v);
    bool foldEnabled() const { return m_foldEnabled; }
    void setFoldEnabled(bool v);
    bool closeVisible() const { return m_closeVisible; }
    void setCloseVisible(bool v);
    bool closeEnabled() const { return m_closeEnabled; }
    void setCloseEnabled(bool v);
    bool edgePillsVisible() const { return m_edgePillsVisible; }
    void setEdgePillsVisible(bool v);
    bool edgePillsEnabled() const { return m_edgePillsEnabled; }
    void setEdgePillsEnabled(bool v);

    bool fullStageMode() const { return m_fullStageMode; }
    void setFullStageMode(bool v);
    bool gridManaged() const { return m_gridManaged; }
    void setGridManaged(bool v);

    int effectiveBeadHeight() const;
    int effectiveTopOffset() const;
    double effectiveEdgePillScale() const;
    bool forceShowBeadIcons() const;

    QVariantList extraBeadActions() const { return m_extraBeadActions; }
    QStringList rotationProfiles() const { return m_rotationProfiles; }
    void setRotationProfiles(const QStringList& profiles);
    void setExtraBeadActions(const QVariantList& list);
    QVariantList beadButtons() const;
    QVariantList visibleBeadButtons() const;
    QVariantList overflowBeadButtons() const;
    bool draggingActive() const;
    qreal dragOffsetX() const { return m_dragOffsetX; }
    qreal dragOffsetY() const { return m_dragOffsetY; }

    QQuickItem* stageSpaceItem() const { return m_stageSpaceItem; }
    void setStageSpaceItem(QQuickItem* item);
    qreal chatDropX() const { return m_chatDropX; }
    void setChatDropX(qreal v);
    qreal chatDropY() const { return m_chatDropY; }
    void setChatDropY(qreal v);

    Q_INVOKABLE void triggerBeadAction(const QString& actionId);
    Q_INVOKABLE void triggerBeadDoubleClick();
    Q_INVOKABLE void triggerPrimaryBeadMagnet();
    Q_INVOKABLE void beginBeadDrag(qreal localX, qreal localY, QQuickItem* sourceItem);
    Q_INVOKABLE void updateBeadDrag(qreal localX, qreal localY, QQuickItem* sourceItem);
    Q_INVOKABLE void beginSceneDrag(qreal sceneX, qreal sceneY);
    Q_INVOKABLE void updateSceneDrag(qreal sceneX, qreal sceneY);
    Q_INVOKABLE void commitBeadDrag();
    Q_INVOKABLE void cancelBeadDrag();

signals:
    void windowMetaChanged();
    void capabilitiesChanged();
    void beadLayoutChanged();
    void chromePropsChanged();
    void narrowModeChanged();
    void stageTargetChanged();
    void draggingStateChanged();
    void dragOffsetChanged();

    void cloneRequested(const QString& windowId);
    void sendToAiRequested(const QString& windowId);
    void realmRequested(const QString& targetRealm);
    void maximizeRequested();
    void foldRequested();
    void closeRequested();
    void extraActionTriggered(const QString& actionId);
    void customBeadDragged(qreal globalX, qreal globalY);

protected:
    // === Polymorphe C++20-Vererbungs-Schnittstelle für abgeleitete Fenster ===
    virtual MxBlockSpan optimalBlockSpan() const { return {2, 2}; }
    virtual MxBlockSpan minimumBlockSpan() const { return {1, 1}; }
    virtual QVariantList virtualExtraBeadActions() const { return {}; }
    virtual bool handleCloneAction();
    virtual bool handleSendToAiAction();
    virtual QString extractWindowAiContext() const { return {}; }
    virtual bool handleSwitchRealmAction(const QString& targetRealm);
    virtual bool handleMaximizeAction();
    virtual bool handleFoldAction();
    virtual bool handleCloseAction();
    virtual bool handleExtraBeadAction(const QString& actionId);
    virtual void onNarrowModeChanged(bool narrow);

    void notifyCaps();
    static OsDesktopGridEngine* gridService() { return s_grid; }
    static MxWindowConfig* windowConfigService() { return s_cfg; }
    static MxPersonalOsAdapter* personalOsService() { return s_personal; }

    void componentComplete() override;
    void geometryChange(const QRectF& newGeometry, const QRectF& oldGeometry) override;

private:
    static void appendContentObj(QQmlListProperty<QObject>* list, QObject* obj);
    static qsizetype countContentObj(QQmlListProperty<QObject>* list);
    static QObject* atContentObj(QQmlListProperty<QObject>* list, qsizetype index);
    static void clearContentObj(QQmlListProperty<QObject>* list);

    void ensureChromeInstantiated();
    void syncChromeGeometry();
    int maxInlineSlotCount() const;

    static OsDesktopGridEngine* s_grid;
    static MxWindowConfig* s_cfg;
    static MxPersonalOsAdapter* s_personal;

    QQuickItem* m_contentHost {nullptr};
    QQuickItem* m_chromeItem {nullptr};
    QQuickItem* m_chromeSlot {nullptr};
    QObjectList m_declaredObjects;

    QString m_windowId;
    QString m_windowTitle;
    QString m_windowIconKey {QStringLiteral("chat.folderClosed")};
    QString m_windowIconText;
    QString m_windowRealm {QStringLiteral("grid")};
    QString m_surfaceRole {QStringLiteral("surface")};
    QString m_windowPreset;
    bool m_kiLocked {false};

    int m_contentMargins {4};
    bool m_highlightDropBorder {false};
    bool m_bodyDragEnabled {true};
    bool m_narrowMode {false};

    bool m_dragEnabled {true};
    bool m_cloneVisible {false};
    bool m_cloneEnabled {true};
    bool m_aiVisible {false};
    bool m_aiEnabled {true};
    bool m_dockVisible {false};
    bool m_dockEnabled {true};
    bool m_maximizeVisible {false};
    bool m_maximizeEnabled {true};
    bool m_foldVisible {true};
    bool m_foldEnabled {true};
    bool m_closeVisible {false};
    bool m_closeEnabled {true};
    bool m_edgePillsVisible {false};
    bool m_edgePillsEnabled {true};

    bool m_fullStageMode {false};
    bool m_gridManaged {false};

    QVariantList m_extraBeadActions;
    QStringList m_rotationProfiles {QStringLiteral("standard")};
    QQuickItem* m_stageSpaceItem {nullptr};
    qreal m_chatDropX {0.0};
    qreal m_chatDropY {0.0};

    QPointF m_pressLocal;
    QPointF m_pressScene;
    qreal m_dragOffsetX {0.0};
    qreal m_dragOffsetY {0.0};
    bool m_pointerPressed {false};
    bool m_dragStarted {false};
};

} // namespace mx

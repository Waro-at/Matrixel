#pragma once

#include <QImage>
#include <QObject>
#include <QPointF>
#include <QPointer>
#include <QQuickItem>
#include <QQuickWindow>
#include <QRectF>
#include <QSizeF>
#include <QString>
#include <QStringList>
#include <QTimer>
#include <QVariantList>
#include <QVariantMap>
#include <vector>

namespace mx {

class MxUmschichtungsController;
class MxNativeAiEngine;

struct MxInspectedNode {
    int badgeNr {0};
    int depth {0};
    bool isSurround {false};
    bool isFocused {false};
    bool clips {false};
    QString colorHex;
    QString qmlFile;
    QString typeName;
    QString label;
    QString plainRole;
    QString plainWhere;
    QString plainHint;
    QRectF sceneRect;
    QRectF onionRect;
    double impW {0.0};
    double impH {0.0};
};

class MxUiInspector final : public QObject {
    Q_OBJECT
    Q_PROPERTY(bool middleClickEnabled READ middleClickEnabled WRITE setMiddleClickEnabled NOTIFY middleClickEnabledChanged)
    Q_PROPERTY(bool pipetteActive READ pipetteActive WRITE setPipetteActive NOTIFY overlayChanged)
    Q_PROPERTY(bool loupeActive READ loupeActive NOTIFY overlayChanged)
    Q_PROPERTY(bool draggingRect READ draggingRect NOTIFY overlayChanged)
    Q_PROPERTY(bool suppressOverlay READ suppressOverlay NOTIFY overlayChanged)
    Q_PROPERTY(double dragX READ dragX NOTIFY overlayChanged)
    Q_PROPERTY(double dragY READ dragY NOTIFY overlayChanged)
    Q_PROPERTY(double dragW READ dragW NOTIFY overlayChanged)
    Q_PROPERTY(double dragH READ dragH NOTIFY overlayChanged)
    Q_PROPERTY(double cursorX READ cursorX NOTIFY overlayChanged)
    Q_PROPERTY(double cursorY READ cursorY NOTIFY overlayChanged)
    Q_PROPERTY(int selectedLayerIndex READ selectedLayerIndex NOTIFY overlayChanged)
    Q_PROPERTY(QVariantList liveBoxes READ liveBoxes NOTIFY overlayChanged)
    Q_PROPERTY(QVariantList layerStack READ layerStack NOTIFY overlayChanged)
    Q_PROPERTY(QVariantMap focusedSummary READ focusedSummary NOTIFY overlayChanged)
    Q_PROPERTY(bool flashVisible READ flashVisible NOTIFY flashChanged)
    Q_PROPERTY(double flashX READ flashX NOTIFY flashChanged)
    Q_PROPERTY(double flashY READ flashY NOTIFY flashChanged)
    Q_PROPERTY(double flashW READ flashW NOTIFY flashChanged)
    Q_PROPERTY(double flashH READ flashH NOTIFY flashChanged)
    Q_PROPERTY(QString flashLabel READ flashLabel NOTIFY flashChanged)

public:
    explicit MxUiInspector(MxUmschichtungsController* stageCtrl,
                           MxNativeAiEngine* aiEngine,
                           QObject* parent = nullptr);

    bool middleClickEnabled() const { return m_middleClickEnabled; }
    void setMiddleClickEnabled(bool enabled);

    bool pipetteActive() const { return m_pipetteActive; }
    void setPipetteActive(bool active);

    bool loupeActive() const { return m_loupeActive; }
    bool draggingRect() const { return m_draggingRect; }
    bool suppressOverlay() const { return m_suppressOverlay; }
    double dragX() const { return m_currentDragRect.x(); }
    double dragY() const { return m_currentDragRect.y(); }
    double dragW() const { return m_currentDragRect.width(); }
    double dragH() const { return m_currentDragRect.height(); }
    double cursorX() const { return m_cursorPos.x(); }
    double cursorY() const { return m_cursorPos.y(); }
    int selectedLayerIndex() const { return m_selectedLayerIdx; }
    QVariantList liveBoxes() const { return m_liveBoxes; }
    QVariantList layerStack() const { return m_layerStack; }
    QVariantMap focusedSummary() const { return m_focusedSummary; }

    bool flashVisible() const { return m_flashVisible; }
    double flashX() const { return m_flashRect.x(); }
    double flashY() const { return m_flashRect.y(); }
    double flashW() const { return m_flashRect.width(); }
    double flashH() const { return m_flashRect.height(); }
    QString flashLabel() const { return m_flashLabel; }

    Q_INVOKABLE void cancelInspection();
    Q_INVOKABLE void toggleFreehandLoupe();

signals:
    void middleClickEnabledChanged();
    void overlayChanged();
    void flashChanged();
    void snippetPicked(const QString& snippet);

protected:
    bool eventFilter(QObject* watched, QEvent* event) override;

private:
    static bool isIgnoredOverlayBranch(const QQuickItem* item);
    static bool isVisuallyConcreteLeaf(const QQuickItem* item, const QString& cls);
    static QQuickItem* pickDeepestItem(QQuickItem* parent, const QPointF& scenePt);
    static QQuickItem* pickFallbackItem(QQuickItem* parent, const QPointF& scenePt);
    static bool isEditableTextFocus(QQuickWindow* win, QQuickItem** outItem = nullptr, bool* outHasSelection = nullptr);
    static QQuickWindow* resolveBestWindow(QQuickWindow* preferred);
    static QString cleanClassName(const QQuickItem* item);
    static QString qmlSourceForItem(const QQuickItem* item);
    static QString extractReadableLabel(const QQuickItem* item);
    static bool isMeaningfulLayer(const QQuickItem* item, const QString& parentQml, const QRectF& parentRect);
    static QString paletteColorAt(int index, bool isSurround);

    static QString translateQtType(const QString& typeName);
    static QString translateQmlComponent(const QString& qmlFile);
    static void populateDolmetscherFields(MxInspectedNode& node);
    static std::vector<QRectF> computeOnionRects(const std::vector<QRectF>& rawRects);
    static std::vector<QRectF> computeBadgePlacements(const std::vector<QRectF>& boxRects,
                                                      const std::vector<QSizeF>& badgeSizes,
                                                      const QRectF& bounds);

    void openDolmetscherLoupe(bool viaKey, bool freehand);
    void insertDeferredLessChar();
    void rebuildPointInspection(QQuickWindow* win, const QPointF& scenePt, bool resetFocusToInnermost);
    void rebuildAreaInspection(QQuickWindow* win, const QRectF& rawRect);
    void stepSelectedLayer(int delta);
    void syncVariantModels();
    void commitCurrentInspection(QQuickWindow* win, bool isArea);
    static QString renderAnnotatedScreenshot(const QImage& fullGrab,
                                             const QSize& winLogicalSize,
                                             const std::vector<MxInspectedNode>& nodes,
                                             int selectedLayerIdx,
                                             bool isArea,
                                             const QRectF& areaRect);
    static QString formatInspectionReport(const std::vector<MxInspectedNode>& nodes,
                                          const QPointF& cursorPos,
                                          bool isArea,
                                          const QRectF& areaRect,
                                          const QString& imagePath);
    void showFlash(const QRectF& sceneRect, const QString& label);

    MxUmschichtungsController* m_stageCtrl {nullptr};
    MxNativeAiEngine* m_aiEngine {nullptr};
    QPointer<QQuickWindow> m_activeWin;
    QPointer<QQuickItem> m_lessEditorItem;
    QPointer<QQuickItem> m_lastPickedLeaf;

    bool m_middleClickEnabled {true};
    bool m_pipetteActive {false};
    bool m_loupeActive {false};
    bool m_loupeLocked {false};
    bool m_keyLoupeActive {false};
    bool m_freehandLoupe {false};
    bool m_lessKeyHeld {false};
    bool m_lessDeferredInsert {false};
    bool m_sendingCleanupKey {false};
    bool m_pressing {false};
    bool m_draggingRect {false};
    bool m_instantCtrlCommit {false};
    bool m_suppressOverlay {false};
    quint32 m_keyLoupeScanCode {0};
    Qt::MouseButton m_pressButton {Qt::NoButton};
    QPointF m_pressPos;
    QPointF m_cursorPos;
    QRectF m_currentDragRect;
    QTimer m_loupeHoldTimer;
    QTimer m_lessHoldTimer;
    QTimer m_lessReleaseTimer;

    std::vector<MxInspectedNode> m_nodes;
    int m_selectedLayerIdx {-1};
    QVariantList m_liveBoxes;
    QVariantList m_layerStack;
    QVariantMap m_focusedSummary;

    bool m_flashVisible {false};
    QRectF m_flashRect;
    QString m_flashLabel;
    QTimer m_flashTimer;
};

} // namespace mx

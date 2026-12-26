#pragma once

#include <QColor>
#include <QImage>
#include <QPainter>
#include <QPointF>
#include <QQuickPaintedItem>
#include <QRectF>
#include <QTimer>
#include <QVariantList>
#include <QVariantMap>
#include <vector>

namespace mx {

struct SketchElement {
    QString id;
    int layer {1};         // 0 = Hintergrund/Foto, 1 = Skizze/Formen, 2 = Text/Stempel
    QString tool;          // "pen"|"marker"|"brush"|"eraser"|"line"|"arrow"|"rect"|"circle"|"text"|"card"|"stamp"|"image"|"fillRect"
    QColor color;
    qreal opacity {1.0};
    qreal width {4.0};
    bool filled {false};
    int fontSize {22};
    QString text;
    QImage image;
    QString imagePath;
    std::vector<QPointF> points;
};

class MxSketchCanvasItem : public QQuickPaintedItem {
    Q_OBJECT
    Q_PROPERTY(QString worldMode READ studioMode WRITE setStudioMode NOTIFY stateChanged)
    Q_PROPERTY(QString studioMode READ studioMode WRITE setStudioMode NOTIFY stateChanged)
    Q_PROPERTY(QString paperStyle READ paperStyle WRITE setPaperStyle NOTIFY stateChanged)
    Q_PROPERTY(bool snapGrid READ snapGrid WRITE setSnapGrid NOTIFY stateChanged)
    Q_PROPERTY(QString activeStamp READ activeStamp WRITE setActiveStamp NOTIFY stateChanged)
    Q_PROPERTY(QString liveMeasureText READ liveMeasureText NOTIFY stateChanged)
    Q_PROPERTY(QString activeTool READ activeTool WRITE setActiveTool NOTIFY stateChanged)
    Q_PROPERTY(QColor strokeColor READ strokeColor WRITE setStrokeColor NOTIFY stateChanged)
    Q_PROPERTY(QColor penColor READ strokeColor WRITE setStrokeColor NOTIFY stateChanged)
    Q_PROPERTY(qreal strokeOpacity READ strokeOpacity WRITE setStrokeOpacity NOTIFY stateChanged)
    Q_PROPERTY(qreal strokeWidth READ strokeWidth WRITE setStrokeWidth NOTIFY stateChanged)
    Q_PROPERTY(bool shapeFilled READ shapeFilled WRITE setShapeFilled NOTIFY stateChanged)
    Q_PROPERTY(QColor paperColor READ paperColor WRITE setPaperColor NOTIFY stateChanged)
    Q_PROPERTY(int activeLayer READ activeLayer WRITE setActiveLayer NOTIFY stateChanged)
    Q_PROPERTY(bool layer0Visible READ layer0Visible WRITE setLayer0Visible NOTIFY stateChanged)
    Q_PROPERTY(bool layer1Visible READ layer1Visible WRITE setLayer1Visible NOTIFY stateChanged)
    Q_PROPERTY(bool layer2Visible READ layer2Visible WRITE setLayer2Visible NOTIFY stateChanged)
    Q_PROPERTY(QString activeFolder READ activeFolder WRITE setActiveFolder NOTIFY stateChanged)
    Q_PROPERTY(QString activePageTitle READ activePageTitle WRITE setActivePageTitle NOTIFY stateChanged)
    Q_PROPERTY(QString selectedElementId READ selectedElementId NOTIFY stateChanged)
    Q_PROPERTY(bool hasSelection READ hasSelection NOTIFY stateChanged)
    Q_PROPERTY(bool hasCropRect READ hasCropRect NOTIFY stateChanged)
    Q_PROPERTY(QRectF cropRect READ cropRect NOTIFY stateChanged)
    Q_PROPERTY(bool canUndo READ canUndo NOTIFY stateChanged)
    Q_PROPERTY(bool canRedo READ canRedo NOTIFY stateChanged)
    Q_PROPERTY(int strokeCount READ strokeCount NOTIFY stateChanged)
    Q_PROPERTY(QString lastSavedPath READ lastSavedPath NOTIFY stateChanged)

public:
    explicit MxSketchCanvasItem(QQuickItem* parent = nullptr);

    void paint(QPainter* painter) override;

    QString studioMode() const { return m_studioMode; }
    void setStudioMode(const QString& m);
    QString paperStyle() const { return m_paperStyle; }
    void setPaperStyle(const QString& s);
    bool snapGrid() const { return m_snapGrid; }
    void setSnapGrid(bool on);
    QString activeStamp() const { return m_activeStamp; }
    void setActiveStamp(const QString& st);
    QString liveMeasureText() const { return m_liveMeasureText; }
    QString activeTool() const { return m_activeTool; }
    void setActiveTool(const QString& t);
    QColor strokeColor() const { return m_strokeColor; }
    void setStrokeColor(const QColor& c);
    qreal strokeOpacity() const { return m_strokeOpacity; }
    void setStrokeOpacity(qreal o);
    qreal strokeWidth() const { return m_strokeWidth; }
    void setStrokeWidth(qreal w);
    bool shapeFilled() const { return m_shapeFilled; }
    void setShapeFilled(bool f);
    QColor paperColor() const { return m_paperColor; }
    void setPaperColor(const QColor& c);

    int activeLayer() const { return m_activeLayer; }
    void setActiveLayer(int idx);
    bool layer0Visible() const { return m_layerVisible[0]; }
    void setLayer0Visible(bool v);
    bool layer1Visible() const { return m_layerVisible[1]; }
    void setLayer1Visible(bool v);
    bool layer2Visible() const { return m_layerVisible[2]; }
    void setLayer2Visible(bool v);

    QString activeFolder() const { return m_activeFolder; }
    void setActiveFolder(const QString& f);
    QString activePageTitle() const { return m_activePageTitle; }
    void setActivePageTitle(const QString& t);

    QString selectedElementId() const { return m_selectedId; }
    bool hasSelection() const { return !m_selectedId.isEmpty(); }
    bool hasCropRect() const { return m_cropRect.width() >= 10 && m_cropRect.height() >= 10; }
    QRectF cropRect() const { return m_cropRect; }
    bool canUndo() const { return !m_elements.empty(); }
    bool canRedo() const { return !m_redoStack.empty(); }
    int strokeCount() const { return static_cast<int>(m_elements.size()); }
    QString lastSavedPath() const { return m_lastSavedPath; }

    Q_INVOKABLE void beginPointer(qreal x, qreal y, bool shiftHeld = false);
    Q_INVOKABLE void movePointer(qreal x, qreal y, bool shiftHeld = false);
    Q_INVOKABLE void endPointer();

    // Rückwärtskompatible Aliase
    Q_INVOKABLE void beginStroke(qreal x, qreal y) { beginPointer(x, y, false); }
    Q_INVOKABLE void moveStroke(qreal x, qreal y) { movePointer(x, y, false); }
    Q_INVOKABLE void endStroke() { endPointer(); }

    Q_INVOKABLE void addOrUpdateTextElement(qreal x, qreal y, const QString& txt, int fontSize = 22, bool asCard = false, const QString& editId = QString());
    Q_INVOKABLE QColor pickColorAt(qreal x, qreal y);
    Q_INVOKABLE bool insertImageFile(const QString& filePath);
    Q_INVOKABLE bool loadBackgroundImage(const QString& filePath) { return insertImageFile(filePath); }
    Q_INVOKABLE bool pasteImageFromClipboard();
    Q_INVOKABLE void duplicateSelected();
    Q_INVOKABLE void deleteSelected();
    Q_INVOKABLE void clearSelection();
    Q_INVOKABLE void copyCropSelection() { executeCrop(false); }
    Q_INVOKABLE void cutCropSelection() { executeCrop(true); }
    Q_INVOKABLE void cancelCropSelection();

    Q_INVOKABLE void placePhilosophyTemplate(const QString& kind);
    Q_INVOKABLE void undo();
    Q_INVOKABLE void redo();
    Q_INVOKABLE void clearCanvas();
    Q_INVOKABLE void newBlankPage(const QString& titleHint = QString());

    Q_INVOKABLE QStringList listFolders() const;
    Q_INVOKABLE void createFolder(const QString& folderName);
    Q_INVOKABLE QVariantList listSavedSketches(const QString& filterFolder = QString()) const;
    Q_INVOKABLE bool loadSketchPage(const QString& jsonOrPngPath);
    Q_INVOKABLE bool duplicateSavedSketch(const QString& path);
    Q_INVOKABLE bool deleteSavedSketch(const QString& filePath);
    Q_INVOKABLE QString saveToHeimat(const QString& titleHint = QString());

signals:
    void stateChanged();
    void textEditRequested(qreal x, qreal y, QString existingText, int fontSize, bool isCard, QString elementId);
    void colorPicked(QColor picked);

private:
    QPointF snapPoint(qreal x, qreal y) const;
    QPointF snapAngle(const QPointF& a, const QPointF& b) const;
    QRectF elementBounds(const SketchElement& el) const;
    int hitTestElement(const QPointF& pt) const;
    int hitTestHandle(const QRectF& box, const QPointF& pt) const;
    void tryHoldShapeSnap();
    void executeCrop(bool cutOriginal);
    void drawSingleElement(QPainter* p, const SketchElement& el, bool isDarkPaper) const;
    void renderComposite(QPainter* p, const QSizeF& sz, bool includeGridAndSelection) const;
    QString sketchesRootDir() const;

    QString m_studioMode {QStringLiteral("kritzel")};
    QString m_paperStyle {QStringLiteral("dots")};
    bool m_snapGrid {false};
    QString m_activeStamp {QStringLiteral("☀️")};
    QString m_liveMeasureText;
    QString m_activeTool {QStringLiteral("pen")};
    QColor m_strokeColor {QColor(QStringLiteral("#181C24"))};
    qreal m_strokeOpacity {1.0};
    qreal m_strokeWidth {4.0};
    bool m_shapeFilled {false};
    QColor m_paperColor {QColor(QStringLiteral("#FAF6EE"))};
    int m_activeLayer {1};
    bool m_layerVisible[3] {true, true, true};
    QString m_activeFolder {QStringLiteral("Allgemein")};
    QString m_activePageTitle {QStringLiteral("Blatt 1")};
    QString m_activePageId;

    std::vector<SketchElement> m_elements;
    std::vector<SketchElement> m_redoStack;
    SketchElement m_draft;
    bool m_drawing {false};

    QString m_selectedId;
    int m_movingIdx {-1};
    QPointF m_dragStart;
    std::vector<QPointF> m_origPoints;
    int m_resizeHandle {-1}; // 0..7
    QRectF m_origBox;

    bool m_cropping {false};
    QPointF m_cropStart;
    QRectF m_cropRect;

    QTimer m_holdSnapTimer;
    QString m_lastSavedPath;
};

} // namespace mx

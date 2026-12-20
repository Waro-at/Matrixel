#pragma once

#include <QColor>
#include <QImage>
#include <QPainter>
#include <QPointF>
#include <QQuickPaintedItem>
#include <vector>

namespace mx {

struct SketchStroke {
    QString tool;      // "pen" | "marker" | "eraser" | "line" | "rect" | "circle" | "arrow" | "stamp"
    QColor color;
    qreal width {4.0};
    QString stampText; // fuer Zauberstempel oder Denkbuehnen-Beschriftung
    std::vector<QPointF> points;
};

class MxSketchCanvasItem : public QQuickPaintedItem {
    Q_OBJECT
    Q_PROPERTY(QString studioMode READ studioMode WRITE setStudioMode NOTIFY stateChanged)
    Q_PROPERTY(QString paperStyle READ paperStyle WRITE setPaperStyle NOTIFY stateChanged)
    Q_PROPERTY(bool snapGrid READ snapGrid WRITE setSnapGrid NOTIFY stateChanged)
    Q_PROPERTY(QString activeStamp READ activeStamp WRITE setActiveStamp NOTIFY stateChanged)
    Q_PROPERTY(QString liveMeasureText READ liveMeasureText NOTIFY stateChanged)
    Q_PROPERTY(QString activeTool READ activeTool WRITE setActiveTool NOTIFY stateChanged)
    Q_PROPERTY(QColor strokeColor READ strokeColor WRITE setStrokeColor NOTIFY stateChanged)
    Q_PROPERTY(qreal strokeWidth READ strokeWidth WRITE setStrokeWidth NOTIFY stateChanged)
    Q_PROPERTY(QColor paperColor READ paperColor WRITE setPaperColor NOTIFY stateChanged)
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

    qreal strokeWidth() const { return m_strokeWidth; }
    void setStrokeWidth(qreal w);

    QColor paperColor() const { return m_paperColor; }
    void setPaperColor(const QColor& c);

    bool canUndo() const { return !m_strokes.empty(); }
    bool canRedo() const { return !m_redoStack.empty(); }
    int strokeCount() const { return static_cast<int>(m_strokes.size()); }
    QString lastSavedPath() const { return m_lastSavedPath; }

    Q_INVOKABLE void beginStroke(qreal x, qreal y);
    Q_INVOKABLE void moveStroke(qreal x, qreal y);
    Q_INVOKABLE void endStroke();
    Q_INVOKABLE void placePhilosophyTemplate(const QString& kind); // "polarity" | "triad" | "origin_fruit"
    Q_INVOKABLE void undo();
    Q_INVOKABLE void redo();
    Q_INVOKABLE void clearCanvas();
    Q_INVOKABLE bool loadBackgroundImage(const QString& filePath);
    Q_INVOKABLE QString saveToHeimat(const QString& titleHint = QString());

signals:
    void stateChanged();

private:
    QPointF snapPoint(qreal x, qreal y) const;
    void renderScene(QPainter* p, const QSizeF& targetSize) const;

    QString m_studioMode {QStringLiteral("kritzel")}; // "kind" | "philosoph" | "technik" | "kritzel"
    QString m_paperStyle {QStringLiteral("dots")};    // "dots" | "grid" | "lined" | "blank"
    bool m_snapGrid {false};
    QString m_activeStamp {QStringLiteral("🌟")};
    QString m_liveMeasureText;
    QString m_activeTool {QStringLiteral("pen")};
    QColor m_strokeColor {QColor(QStringLiteral("#0f172a"))};
    qreal m_strokeWidth {4.0};
    QColor m_paperColor {QColor(QStringLiteral("#fbfdff"))};
    QImage m_bgImage;
    std::vector<SketchStroke> m_strokes;
    std::vector<SketchStroke> m_redoStack;
    bool m_drawing {false};
    QString m_lastSavedPath;
};

} // namespace mx

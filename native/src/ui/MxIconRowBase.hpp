#pragma once

#include <QElapsedTimer>
#include <QQuickItem>
#include <QTimer>
#include <QVariantList>

namespace mx {

class MxPersonalOsAdapter;
class MxWindowConfig;

/**
 * Zentrale C++20-Grundklasse für JEDE Symbol-Reihe im Betriebssystem ("Alle Icons in einer Reihe"):
 *  - Deterministische 1D-Reihe ohne Zeilenumbruch (Überlauf wandert nach Priorität ins Popover)
 *  - Volles visible / enabled / vectorShape / group-Trennstrich-Protokoll
 *  - Eingebauter Tremor-Entpreller & Verweil-Klick-Motor (dwellProgress 0..1)
 *  - 1-Taster- / Pfeiltasten-Durchlauf (focusedIndex, stepFocusNext, triggerFocused)
 */
class MxIconRowBase : public QQuickItem {
    Q_OBJECT
    Q_PROPERTY(QVariantList items READ items WRITE setItems NOTIFY rowLayoutChanged)
    Q_PROPERTY(QVariantList inlineItems READ inlineItems NOTIFY rowLayoutChanged)
    Q_PROPERTY(QVariantList overflowItems READ overflowItems NOTIFY rowLayoutChanged)
    Q_PROPERTY(int effectiveBtnWidth READ effectiveBtnWidth NOTIFY metricsChanged)
    Q_PROPERTY(int effectiveBtnHeight READ effectiveBtnHeight NOTIFY metricsChanged)
    Q_PROPERTY(int effectiveSpacing READ effectiveSpacing NOTIFY metricsChanged)
    Q_PROPERTY(int focusedIndex READ focusedIndex WRITE setFocusedIndex NOTIFY focusStateChanged)
    Q_PROPERTY(QString dwellActionId READ dwellActionId NOTIFY dwellStateChanged)
    Q_PROPERTY(qreal dwellProgress READ dwellProgress NOTIFY dwellStateChanged)
    Q_PROPERTY(int maxVisibleOverride READ maxVisibleOverride WRITE setMaxVisibleOverride NOTIFY rowLayoutChanged)
    Q_PROPERTY(qreal availableWidth READ availableWidth WRITE setAvailableWidth NOTIFY rowLayoutChanged)

public:
    explicit MxIconRowBase(QQuickItem* parent = nullptr);

    static void attachServices(MxWindowConfig* cfg, MxPersonalOsAdapter* personal);

    QVariantList items() const { return m_items; }
    void setItems(const QVariantList& list);

    QVariantList inlineItems() const;
    QVariantList overflowItems() const;

    int effectiveBtnWidth() const;
    int effectiveBtnHeight() const;
    int effectiveSpacing() const;

    int focusedIndex() const { return m_focusedIndex; }
    void setFocusedIndex(int idx);

    QString dwellActionId() const { return m_dwellActionId; }
    qreal dwellProgress() const { return m_dwellProgress; }

    int maxVisibleOverride() const { return m_maxVisibleOverride; }
    void setMaxVisibleOverride(int v);
    qreal availableWidth() const { return m_availableWidth; }
    void setAvailableWidth(qreal w);

    Q_INVOKABLE void triggerAction(const QString& actionId);
    Q_INVOKABLE void beginHoverAction(const QString& actionId, bool enabled);
    Q_INVOKABLE void endHoverAction(const QString& actionId);
    Q_INVOKABLE void stepFocusNext();
    Q_INVOKABLE void stepFocusPrevious();
    Q_INVOKABLE void triggerFocused();

signals:
    void rowLayoutChanged();
    void metricsChanged();
    void focusStateChanged();
    void dwellStateChanged();
    void actionTriggered(const QString& actionId);

protected:
    void geometryChange(const QRectF& newGeometry, const QRectF& oldGeometry) override;

private:
    QVariantList filteredItems() const;
    int maxInlineCount() const;
    void onDwellTick();

    static MxWindowConfig* s_cfg;
    static MxPersonalOsAdapter* s_personal;

    QVariantList m_items;
    int m_focusedIndex {-1};
    int m_maxVisibleOverride {0};
    qreal m_availableWidth {0.0};

    QElapsedTimer m_tremorTimer;
    QTimer m_dwellTimer;
    QElapsedTimer m_dwellElapsed;
    QString m_dwellActionId;
    qreal m_dwellProgress {0.0};
};

} // namespace mx

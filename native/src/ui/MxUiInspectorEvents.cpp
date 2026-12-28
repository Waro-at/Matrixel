#include "MxUiInspector.hpp"

#include <QCursor>
#include <QHoverEvent>
#include <QInputMethodEvent>
#include <QKeyEvent>
#include <QMouseEvent>
#include <QQuickItem>
#include <QQuickWindow>
#include <QWheelEvent>
#include <cmath>

namespace mx {

namespace {

bool isPlainLessKeyEvent(const QKeyEvent* ke) {
    if (!ke) return false;
    const Qt::KeyboardModifiers mods = ke->modifiers() & (Qt::ShiftModifier | Qt::ControlModifier | Qt::AltModifier | Qt::MetaModifier);
    if (mods != Qt::NoModifier) return false;
    return ke->key() == Qt::Key_Less || ke->text() == QLatin1String("<");
}

bool isModifiedLessKeyEvent(const QKeyEvent* ke) {
    if (!ke) return false;
    const bool hasCmd = (ke->modifiers() & (Qt::AltModifier | Qt::ControlModifier)) != 0;
    if (!hasCmd) return false;
    return ke->key() == Qt::Key_Less || ke->key() == Qt::Key_Greater || ke->key() == Qt::Key_Bar;
}

} // namespace

bool MxUiInspector::eventFilter(QObject* watched, QEvent* event) {
    if (!m_middleClickEnabled || !event || m_sendingCleanupKey) {
        return QObject::eventFilter(watched, event);
    }

    // 1) QT_IM_MODULE=compose schickt druckbare Zeichen wie '<' als QInputMethodEvent direkt ans Fokus-Item.
    //    Wir fangen '<' hier vor dem Einfügen ins Textfeld ab, damit '<' halten niemals "<<<<<<" schreibt!
    if (event->type() == QEvent::InputMethod) {
        auto* im = static_cast<QInputMethodEvent*>(event);
        if (im->commitString() == QLatin1String("<")) {
            m_lessReleaseTimer.stop();
            if (m_keyLoupeActive) return true;
            if (m_lessKeyHeld) {
                // Zweites Signal (Auto-Repeat) -> Nutzer hält '<' gedrückt -> sofort Dolmetscher-Lupe öffnen!
                m_lessHoldTimer.stop();
                m_lessDeferredInsert = false;
                openDolmetscherLoupe(true, false);
                return true;
            }
            QQuickWindow* win = resolveBestWindow(m_activeWin);
            QQuickItem* edItem = nullptr;
            bool hasSel = false;
            if (isEditableTextFocus(win, &edItem, &hasSel) && !hasSel) {
                m_lessKeyHeld = true;
                m_lessDeferredInsert = true;
                m_lessEditorItem = edItem;
                m_lessHoldTimer.start();
                return true;
            }
            m_lessKeyHeld = true;
            m_lessDeferredInsert = false;
            openDolmetscherLoupe(true, false);
            return true;
        }
        return QObject::eventFilter(watched, event);
    }

    // Alle übrigen Fenster-Events nur 1x pro QQuickWindow verarbeiten (verhindert Doppel-Zustellung an Child-Items)
    auto* win = qobject_cast<QQuickWindow*>(watched);
    if (!win) {
        if (event->type() == QEvent::ShortcutOverride) {
            auto* ke = static_cast<QKeyEvent*>(event);
            if (ke->key() == Qt::Key_F2 || isModifiedLessKeyEvent(ke) || (m_keyLoupeActive && ke->key() == Qt::Key_Less)) {
                event->accept();
                return true;
            }
        }
        return QObject::eventFilter(watched, event);
    }

    // 2) Tastendruck am Hauptfenster
    if (event->type() == QEvent::KeyPress) {
        auto* ke = static_cast<QKeyEvent*>(event);

        // F2: Freihändiger Dolmetscher-Schalter (Ein / Aus, schreibt nie in Textfelder)
        if (ke->key() == Qt::Key_F2) {
            if (!ke->isAutoRepeat()) {
                m_activeWin = win;
                toggleFreehandLoupe();
            }
            return true;
        }

        // Strg+Umschalt+I: Klassischer Pipetten-/Foto-Modus Ein/Aus
        if ((ke->modifiers() & Qt::ControlModifier) && (ke->modifiers() & Qt::ShiftModifier) && ke->key() == Qt::Key_I) {
            if (!ke->isAutoRepeat()) {
                m_activeWin = win;
                setPipetteActive(!m_pipetteActive);
            }
            return true;
        }

        // Esc: Jede offene Lupe / Pipette sofort schließen
        if (ke->key() == Qt::Key_Escape
            && (m_pipetteActive || m_loupeActive || m_draggingRect || m_pressing || m_lessKeyHeld)) {
            cancelInspection();
            return true;
        }

        // Alt+< oder Strg+< -> sofort Dolmetscher-Lupe (auch im Textfeld)
        if (isModifiedLessKeyEvent(ke)) {
            m_lessReleaseTimer.stop();
            m_activeWin = win;
            m_lessKeyHeld = true;
            m_lessDeferredInsert = false;
            m_keyLoupeScanCode = ke->nativeScanCode();
            if (!m_keyLoupeActive) openDolmetscherLoupe(true, false);
            return true;
        }

        // Einfache '<'-Taste (mit oder ohne aktivem Textfeld)
        if (isPlainLessKeyEvent(ke) || (m_keyLoupeScanCode != 0 && ke->nativeScanCode() == m_keyLoupeScanCode)) {
            m_lessReleaseTimer.stop();
            m_activeWin = win;
            if (m_keyLoupeActive) return true;

            if (m_lessKeyHeld || ke->isAutoRepeat()) {
                m_lessHoldTimer.stop();
                m_lessDeferredInsert = false;
                if (ke->nativeScanCode() != 0) m_keyLoupeScanCode = ke->nativeScanCode();
                openDolmetscherLoupe(true, false);
                return true;
            }

            QQuickItem* edItem = nullptr;
            bool hasSel = false;
            const bool inEditor = isEditableTextFocus(win, &edItem, &hasSel);
            m_keyLoupeScanCode = ke->nativeScanCode();
            m_lessKeyHeld = true;

            if (!inEditor) {
                m_lessDeferredInsert = false;
                openDolmetscherLoupe(true, false);
                return true;
            }

            if (!hasSel) {
                m_lessDeferredInsert = true;
                m_lessEditorItem = edItem;
                m_lessHoldTimer.start();
                return true;
            }
        }
    }

    // 3) Tasten-Loslassen (mit 30ms X11-Auto-Repeat-Entprellung)
    if (event->type() == QEvent::KeyRelease) {
        auto* ke = static_cast<QKeyEvent*>(event);
        const bool sameScan = (m_keyLoupeScanCode != 0 && ke->nativeScanCode() == m_keyLoupeScanCode);
        const bool isLess = sameScan || ke->key() == Qt::Key_Less || ke->key() == Qt::Key_Greater || ke->key() == Qt::Key_Bar;

        if (isLess && (m_lessKeyHeld || m_keyLoupeActive)) {
            if (!ke->isAutoRepeat()) {
                m_lessHoldTimer.stop();
                m_lessReleaseTimer.start();
            }
            return true;
        }

        // Wenn Alt+Mausrad die Lupe geöffnet hat, schließt das Loslassen von Alt sie sauber
        if ((ke->key() == Qt::Key_Alt || ke->key() == Qt::Key_AltGr) && m_keyLoupeActive && !m_lessKeyHeld && !m_freehandLoupe) {
            if (!ke->isAutoRepeat()) {
                cancelInspection();
                return true;
            }
        }
    }

    // 4) Mausbewegung ohne gedrückte Maustaste (HoverMove)
    if (event->type() == QEvent::HoverMove) {
        auto* he = static_cast<QHoverEvent*>(event);
        const QPointF pt = he->scenePosition();
        m_activeWin = win;

        if (m_lessKeyHeld && m_lessDeferredInsert && !m_keyLoupeActive) {
            if (std::hypot(pt.x() - m_cursorPos.x(), pt.y() - m_cursorPos.y()) > 8.0) {
                m_lessHoldTimer.stop();
                m_lessDeferredInsert = false;
                m_cursorPos = pt;
                openDolmetscherLoupe(true, false);
                return false;
            }
        }

        m_cursorPos = pt;
        if (m_loupeActive || m_pipetteActive) {
            rebuildPointInspection(win, m_cursorPos, true);
        }
        return QObject::eventFilter(watched, event);
    }

    // 5) Mausrad: Zwiebel-Schichten höher/tiefer blättern (auch direkt via '<'+Rad oder 'Alt'+Rad!)
    if (event->type() == QEvent::Wheel) {
        auto* we = static_cast<QWheelEvent*>(event);
        // Horizontales Kippen des ROG-Spatha-X-Mausrads ignorieren, nur echtes vertikales Drehen nutzen
        if (std::abs(we->angleDelta().y()) < 8) {
            return (m_loupeActive || m_pipetteActive) ? true : QObject::eventFilter(watched, event);
        }

        if (m_lessKeyHeld && !m_keyLoupeActive) {
            m_lessHoldTimer.stop();
            m_lessDeferredInsert = false;
            m_activeWin = win;
            openDolmetscherLoupe(true, false);
        } else if (!m_loupeActive && !m_pipetteActive && (we->modifiers() & Qt::AltModifier)
                   && !(we->modifiers() & (Qt::ControlModifier | Qt::ShiftModifier))) {
            m_activeWin = win;
            m_cursorPos = we->scenePosition();
            openDolmetscherLoupe(true, false);
            return true;
        }

        if ((m_pipetteActive || m_loupeActive) && !m_draggingRect) {
            const int step = (we->angleDelta().y() > 0) ? -1 : 1;
            stepSelectedLayer(step);
            return true;
        }
    }

    // 6) Maustaste drücken
    if (event->type() == QEvent::MouseButtonPress) {
        auto* me = static_cast<QMouseEvent*>(event);
        m_activeWin = win;

        // Während die Dolmetscher-Lupe aktiv ist:
        if (m_loupeActive) {
            if (me->button() == Qt::RightButton) {
                cancelInspection();
                return true;
            }
            if (me->button() == Qt::LeftButton) {
                // Bewusstes Übernehmen in den Chat per Strg+Linksklick (oder Linksklick während '<'/Mittelklick gehalten)
                if ((me->modifiers() & Qt::ControlModifier) || !m_freehandLoupe) {
                    commitCurrentInspection(win, false);
                    return true;
                }
            }
        }

        // Mittlere Maustaste (Mausrad drücken & halten):
        // - Allein halten = 100 % ruhige Dolmetscher-Lupe (schreibt NICHTS in den Chat, geht beim Loslassen sauber zu!)
        // - Strg + Mittlere Maustaste ziehen/klicken = Röntgen-Foto für den Chat
        if (me->button() == Qt::MiddleButton && !(me->modifiers() & Qt::ShiftModifier)) {
            m_pressing = true;
            m_pressButton = Qt::MiddleButton;
            m_pressPos = me->scenePosition();
            m_cursorPos = m_pressPos;
            m_draggingRect = false;
            m_freehandLoupe = false;
            m_instantCtrlCommit = (me->modifiers() & Qt::ControlModifier) != 0;

            if (!m_pipetteActive && !m_instantCtrlCommit) {
                m_loupeActive = true;
                m_loupeLocked = true;
                m_loupeHoldTimer.start();
            }
            rebuildPointInspection(win, m_pressPos, true);
            return true;
        }

        // Klassischer Pipetten-Schuss-Modus (über das 🔬-Icon oben eingeschaltet)
        if (m_pipetteActive) {
            if (me->button() == Qt::RightButton) {
                cancelInspection();
                return true;
            }
            if (me->button() == Qt::LeftButton) {
                m_pressing = true;
                m_pressButton = Qt::LeftButton;
                m_pressPos = me->scenePosition();
                m_cursorPos = m_pressPos;
                m_draggingRect = false;
                m_instantCtrlCommit = true;
                return true;
            }
        }
    }

    // 7) Mausbewegung bei gedrückter Taste
    if (event->type() == QEvent::MouseMove) {
        auto* me = static_cast<QMouseEvent*>(event);
        const QPointF pt = me->scenePosition();
        m_activeWin = win;
        m_cursorPos = pt;

        if (m_pressing) {
            const double dx = std::abs(pt.x() - m_pressPos.x());
            const double dy = std::abs(pt.y() - m_pressPos.y());
            const double dist = std::hypot(dx, dy);

            // Rechteck-Ziehen NUR im 🔬-Modus oder mit gehaltener Strg-Taste (damit Mittelklick-Halten frei gleiten kann!)
            if (!m_draggingRect && (m_pipetteActive || m_instantCtrlCommit) && dist > 20.0 && dx >= 8.0 && dy >= 8.0) {
                m_loupeHoldTimer.stop();
                m_loupeActive = false;
                m_draggingRect = true;
            }

            if (m_draggingRect) {
                rebuildAreaInspection(win, QRectF(m_pressPos, pt));
            } else if (m_loupeActive) {
                rebuildPointInspection(win, pt, true);
            }
            return true;
        }

        if (m_loupeActive || m_pipetteActive) {
            rebuildPointInspection(win, pt, true);
            return false;
        }
    }

    // 8) Maustaste loslassen
    if (event->type() == QEvent::MouseButtonRelease) {
        auto* me = static_cast<QMouseEvent*>(event);
        if (m_pressing && me->button() == m_pressButton) {
            m_loupeHoldTimer.stop();
            const QPointF pt = me->scenePosition();
            m_cursorPos = pt;
            m_pressing = false;

            if (m_draggingRect) {
                rebuildAreaInspection(win, QRectF(m_pressPos, pt));
                commitCurrentInspection(win, true);
                return true;
            }

            if (m_instantCtrlCommit || m_pipetteActive) {
                commitCurrentInspection(win, false);
                return true;
            }

            // Reiner Mittelklick-Dolmetscher: Beim Loslassen immer spurlos schließen (0 Chat-Spam!)
            cancelInspection();
            return true;
        }
    }

    return QObject::eventFilter(watched, event);
}

} // namespace mx

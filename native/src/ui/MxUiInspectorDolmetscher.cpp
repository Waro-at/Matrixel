#include "MxUiInspector.hpp"

#include <QColor>
#include <QFileInfo>
#include <QGuiApplication>
#include <QQuickWindow>
#include <QHash>
#include <QQmlContext>
#include <QQmlEngine>
#include <QQuickItem>
#include <QRegularExpression>
#include <QVariant>
#include <algorithm>
#include <cmath>

namespace mx {

bool MxUiInspector::isVisuallyConcreteLeaf(const QQuickItem* item, const QString& cls) {
    if (!item) return false;

    if (cls == QLatin1String("Item") || cls == QLatin1String("FocusScope")
        || cls == QLatin1String("Loader") || cls == QLatin1String("Repeater")
        || cls == QLatin1String("RowLayout") || cls == QLatin1String("ColumnLayout")
        || cls == QLatin1String("GridLayout") || cls == QLatin1String("StackLayout")
        || cls == QLatin1String("Row") || cls == QLatin1String("Column")
        || cls == QLatin1String("Grid") || cls == QLatin1String("Flow")) {
        return false;
    }

    if (cls == QLatin1String("Rectangle")) {
        bool hasFill = false;
        const QVariant cv = item->property("color");
        if (cv.isValid() && cv.canConvert<QColor>()) {
            hasFill = (cv.value<QColor>().alphaF() > 0.015);
        }
        bool hasBorder = false;
        const QVariant bv = item->property("border");
        if (QObject* borderObj = bv.value<QObject*>()) {
            const double bw = borderObj->property("width").toDouble();
            const QColor bc = borderObj->property("color").value<QColor>();
            hasBorder = (bw > 0.1 && bc.alphaF() > 0.015);
        }
        if (!hasFill && !hasBorder && item->objectName().isEmpty()) {
            return false;
        }
        return true;
    }

    if (item->flags().testFlag(QQuickItem::ItemHasContents)) return true;
    if (item->acceptedMouseButtons() != Qt::NoButton) return true;

    return cls.contains(QLatin1String("Text")) || cls.contains(QLatin1String("Button"))
        || cls.contains(QLatin1String("Image")) || cls.contains(QLatin1String("Icon"))
        || cls.contains(QLatin1String("Input")) || cls.contains(QLatin1String("Control"))
        || cls.contains(QLatin1String("Slider")) || cls.contains(QLatin1String("Check"));
}

QQuickItem* MxUiInspector::pickDeepestItem(QQuickItem* parent, const QPointF& scenePt) {
    if (!parent || !parent->isVisible() || parent->opacity() <= 0.01) return nullptr;
    if (isIgnoredOverlayBranch(parent)) return nullptr;

    const QString selfCls = cleanClassName(parent);
    const bool isPureCatcher = (selfCls == QLatin1String("MouseArea") || selfCls == QLatin1String("DropArea"));
    if (isPureCatcher && !parent->isEnabled() && parent->childItems().isEmpty()) {
        return nullptr;
    }

    const QPointF localPt = parent->mapFromScene(scenePt);
    const bool insideSelf = (localPt.x() >= 0.0 && localPt.y() >= 0.0
                             && localPt.x() <= parent->width() && localPt.y() <= parent->height());
    if (parent->clip() && !insideSelf) return nullptr;

    QList<QQuickItem*> children = parent->childItems();
    std::stable_sort(children.begin(), children.end(), [](const QQuickItem* a, const QQuickItem* b) {
        return a->z() < b->z();
    });

    QQuickItem* fallbackCatcherHit = nullptr;
    for (int i = children.size() - 1; i >= 0; --i) {
        if (QQuickItem* hit = pickDeepestItem(children[i], scenePt)) {
            const QString hitCls = cleanClassName(hit);
            const bool leafCatcher = (hitCls == QLatin1String("MouseArea") || hitCls == QLatin1String("DropArea"))
                                  && hit->childItems().isEmpty()
                                  && extractReadableLabel(hit).isEmpty();
            if (leafCatcher) {
                if (!fallbackCatcherHit) fallbackCatcherHit = hit;
                continue;
            }
            return hit;
        }
    }
    if (fallbackCatcherHit) {
        if (insideSelf && parent->width() >= 2.0 && parent->height() >= 2.0
            && isVisuallyConcreteLeaf(parent, selfCls)) {
            return parent;
        }
        return fallbackCatcherHit;
    }
    if (insideSelf && parent->width() >= 2.0 && parent->height() >= 2.0
        && isVisuallyConcreteLeaf(parent, selfCls)) {
        return parent;
    }
    return nullptr;
}

QString MxUiInspector::translateQtType(const QString& typeName) {
    static const QHash<QString, QString> kTypeMap = {
        {QStringLiteral("TextArea"),         QStringLiteral("Mehrzeilige Texteingabe")},
        {QStringLiteral("TextEdit"),         QStringLiteral("Mehrzeiliges Textfeld")},
        {QStringLiteral("TextField"),        QStringLiteral("Einzeiliges Eingabefeld")},
        {QStringLiteral("TextInput"),        QStringLiteral("Einzeilige Textzeile")},
        {QStringLiteral("Text"),             QStringLiteral("Text / Beschriftung")},
        {QStringLiteral("Label"),            QStringLiteral("Beschriftung")},
        {QStringLiteral("ColumnLayout"),     QStringLiteral("Stapel (oben → unten)")},
        {QStringLiteral("Column"),           QStringLiteral("Spalte (oben → unten)")},
        {QStringLiteral("RowLayout"),        QStringLiteral("Reihe (nebeneinander)")},
        {QStringLiteral("Row"),              QStringLiteral("Zeile (nebeneinander)")},
        {QStringLiteral("GridLayout"),       QStringLiteral("Raster-Gitter")},
        {QStringLiteral("Grid"),             QStringLiteral("Kachel-Gitter")},
        {QStringLiteral("StackLayout"),      QStringLiteral("Umschalt-Stapel")},
        {QStringLiteral("Flow"),             QStringLiteral("Fließ-Zeile (bricht um)")},
        {QStringLiteral("Flickable"),        QStringLiteral("Scroll-Fläche")},
        {QStringLiteral("ScrollView"),       QStringLiteral("Scroll-Rahmen")},
        {QStringLiteral("ListView"),         QStringLiteral("Rollbare Liste")},
        {QStringLiteral("GridView"),         QStringLiteral("Rollbares Kachelgitter")},
        {QStringLiteral("Rectangle"),        QStringLiteral("Fläche / Rahmenbox")},
        {QStringLiteral("Image"),            QStringLiteral("Bild / Grafik")},
        {QStringLiteral("BorderImage"),      QStringLiteral("Rahmen-Grafik")},
        {QStringLiteral("Canvas"),           QStringLiteral("Zeichenfläche")},
        {QStringLiteral("MouseArea"),        QStringLiteral("Maus-Klickzone")},
        {QStringLiteral("DropArea"),         QStringLiteral("Ablagezone (Reinziehen)")},
        {QStringLiteral("Button"),           QStringLiteral("Schaltfläche")},
        {QStringLiteral("ToolButton"),       QStringLiteral("Werkzeug-Knopf")},
        {QStringLiteral("AbstractButton"),   QStringLiteral("Schaltfläche")},
        {QStringLiteral("CheckBox"),         QStringLiteral("Häkchen-Schalter")},
        {QStringLiteral("Switch"),           QStringLiteral("Kippschalter")},
        {QStringLiteral("Slider"),           QStringLiteral("Schieberegler")},
        {QStringLiteral("ScrollBar"),        QStringLiteral("Bildlaufleiste")},
        {QStringLiteral("Loader"),           QStringLiteral("Nachlade-Halter")},
        {QStringLiteral("FocusScope"),       QStringLiteral("Tastatur-Fokusgruppe")},
        {QStringLiteral("Item"),             QStringLiteral("Gruppen-Halter (unsichtbar)")},
        {QStringLiteral("Popup"),            QStringLiteral("Aufklapp-Fenster")},
        {QStringLiteral("Pane"),             QStringLiteral("Unterlage / Tafel")},
        {QStringLiteral("Control"),          QStringLiteral("Steuerelement")}
    };

    const auto it = kTypeMap.constFind(typeName);
    if (it != kTypeMap.constEnd()) return it.value();
    if (typeName.contains(QLatin1String("SketchCanvas"))) return QStringLiteral("Skizzen-Malfläche");
    if (typeName.contains(QLatin1String("Terminal")))     return QStringLiteral("Terminal-Anzeige");
    if (typeName.contains(QLatin1String("Wayland")))      return QStringLiteral("Eingebettetes Linux-Programm");
    return typeName;
}

QString MxUiInspector::translateQmlComponent(const QString& qmlFile) {
    QString base = qmlFile;
    if (base.endsWith(QLatin1String(".qml"))) base.chop(4);

    static const QHash<QString, QString> kCompMap = {
        {QStringLiteral("MainStage"),                  QStringLiteral("Hauptbühne")},
        {QStringLiteral("SofaChatRolloOverlay"),       QStringLiteral("Chat-Rollo")},
        {QStringLiteral("NativeChatWorkspace"),        QStringLiteral("Chat-Arbeitsbereich")},
        {QStringLiteral("ChatComposerPanel"),          QStringLiteral("Chat-Eingabeleiste")},
        {QStringLiteral("ChatComposerStatusStrip"),    QStringLiteral("Status- & Rucksack-Leiste")},
        {QStringLiteral("ChatComposerGuardBanners"),   QStringLiteral("Chat-Warnbanner")},
        {QStringLiteral("ChatAttachmentTileStrip"),    QStringLiteral("Angehängte Bild-/Dateikacheln")},
        {QStringLiteral("ChatSpellStrip"),             QStringLiteral("Rechtschreib-Vorschläge")},
        {QStringLiteral("ChatRowCard"),                QStringLiteral("Chat-Nachrichtenblock")},
        {QStringLiteral("ChatMessageFooterAndMedia"),  QStringLiteral("Nachrichten-Fußzeile & Bilder")},
        {QStringLiteral("ChatPearlRail"),              QStringLiteral("Perlen-Sprungleiste (#1..#N)")},
        {QStringLiteral("ChatStatusNoticePill"),       QStringLiteral("Status-Meldungspille")},
        {QStringLiteral("ChatTerminalLogCapsule"),     QStringLiteral("Terminal-Befehlskapsel")},
        {QStringLiteral("ChatWelcomeView"),            QStringLiteral("Chat-Startbildschirm")},
        {QStringLiteral("ChatFoldersPanel"),           QStringLiteral("Chat-Ordnerliste")},
        {QStringLiteral("ChatMenuCapsuleView"),        QStringLiteral("Chat-Verlaufsliste")},
        {QStringLiteral("NativeVaultSidebar"),         QStringLiteral("Chat-Seitenleiste")},
        {QStringLiteral("MxCard"),                     QStringLiteral("Rahmen-Karte")},
        {QStringLiteral("MxButton"),                   QStringLiteral("Knopf")},
        {QStringLiteral("MxIconButton"),               QStringLiteral("Symbol-Knopf")},
        {QStringLiteral("MxIconRow"),                  QStringLiteral("Symbol-Leiste")},
        {QStringLiteral("MxInput"),                    QStringLiteral("Eingabefeld")},
        {QStringLiteral("MxTextArea"),                 QStringLiteral("Mehrzeiliges Textfeld")},
        {QStringLiteral("MxSelect"),                   QStringLiteral("Auswahl-Klappmenü")},
        {QStringLiteral("MxPopover"),                  QStringLiteral("Aufklapp-Blase")},
        {QStringLiteral("MxKontextMenu"),              QStringLiteral("Rechtsklick-Menü")},
        {QStringLiteral("MxModelSelector"),            QStringLiteral("KI-Modellwähler")},
        {QStringLiteral("MxModelSelectorRow"),         QStringLiteral("KI-Modellzeile")},
        {QStringLiteral("MxStripChartPill"),           QStringLiteral("Balken-Anzeigepille")},
        {QStringLiteral("MxSchiebeGriff"),             QStringLiteral("Zieh- & Schiebegriff")},
        {QStringLiteral("MxEdgeArrowPill"),            QStringLiteral("Rand-Aufklapppille")},
        {QStringLiteral("MxBadge"),                    QStringLiteral("Plakette / Schild")},
        {QStringLiteral("MxCheckBox"),                 QStringLiteral("Häkchen-Kästchen")},
        {QStringLiteral("MxSlider"),                   QStringLiteral("Schieberegler")},
        {QStringLiteral("MxCodeBlock"),                QStringLiteral("Code-Kasten")},
        {QStringLiteral("MxMarkdownTable"),            QStringLiteral("Tabelle")},
        {QStringLiteral("MxVectorIcon"),               QStringLiteral("Vektor-Symbol")},
        {QStringLiteral("MxRasterIcon"),               QStringLiteral("Bild-Symbol")},
        {QStringLiteral("SprachEingabeKnopf"),         QStringLiteral("Mikrofon-Knopf")},
        {QStringLiteral("MxWindow"),                   QStringLiteral("Fenster-Rahmen")},
        {QStringLiteral("MxWindowChrome"),             QStringLiteral("Schwebende Fenster-Titelperle")},
        {QStringLiteral("MxDockedWindowSeams"),        QStringLiteral("Magnet-Trennlinie (Tandem)")},
        {QStringLiteral("OsTopStageHeaderBar"),        QStringLiteral("Obere Kopfleiste (Eule)")},
        {QStringLiteral("OsDesktopWorkspace"),         QStringLiteral("Schreibtisch-Fläche")},
        {QStringLiteral("OsDesktopGridHost"),          QStringLiteral("Schreibtisch-Kachelgitter")},
        {QStringLiteral("OsSideDockColumn"),           QStringLiteral("Seiten-Andockspalte")},
        {QStringLiteral("OsDockStripWall"),            QStringLiteral("Rand-Leuchtleiste (gefaltete Fenster)")},
        {QStringLiteral("SystemMenuCapsuleView"),      QStringLiteral("Eulen-Systemmenü")},
        {QStringLiteral("SystemMenuCompassPane"),      QStringLiteral("Systemmenü-Kompass")},
        {QStringLiteral("NativeSettingsWorkspace"),    QStringLiteral("Einstellungen")},
        {QStringLiteral("FileManagerCapsuleView"),     QStringLiteral("Dateimanager")},
        {QStringLiteral("FileManagerPane"),            QStringLiteral("Dateimanager-Spalte")},
        {QStringLiteral("SketchStudioView"),           QStringLiteral("Skizzenbrett")},
        {QStringLiteral("TodosCapsuleView"),           QStringLiteral("Aufgaben-Brett")},
        {QStringLiteral("PinwandCapsuleView"),         QStringLiteral("Pinwand")},
        {QStringLiteral("KalenderCapsuleView"),        QStringLiteral("Wohnzimmer-Kalender")},
        {QStringLiteral("TrashCapsuleView"),           QStringLiteral("Papierkorb")},
        {QStringLiteral("PtyTerminalView"),            QStringLiteral("Linux-Terminal")},
        {QStringLiteral("ManualCapsuleView"),          QStringLiteral("Matrixel-Handbuch")},
        {QStringLiteral("MemoryCapsuleView"),          QStringLiteral("KI-Gedächtnis & Wissens-DB")}
    };

    const auto it = kCompMap.constFind(base);
    if (it != kCompMap.constEnd()) return it.value();

    QString spaced = base;
    spaced.replace(QRegularExpression(QStringLiteral("([a-z])([A-Z])")), QStringLiteral("\\1 \\2"));
    return spaced;
}

void MxUiInspector::populateDolmetscherFields(MxInspectedNode& node) {
    const QString compDe = translateQmlComponent(node.qmlFile);
    const QString typeDe = translateQtType(node.typeName);

    if (compDe == typeDe || node.typeName == QLatin1String("Item")) {
        node.plainRole = compDe;
    } else if (node.qmlFile.startsWith(QLatin1String("Mx"))
               && (node.typeName == QLatin1String("Rectangle") || node.typeName == QLatin1String("Control"))) {
        node.plainRole = QStringLiteral("%1 (%2)").arg(compDe, typeDe);
    } else {
        node.plainRole = typeDe;
    }
    node.plainWhere = compDe;

    QStringList hints;
    const int h = static_cast<int>(std::round(node.sceneRect.height()));
    const int ih = static_cast<int>(std::round(node.impH));
    if (ih > 4 && std::abs(ih - h) > 2) {
        if (ih > h) {
            hints << QStringLiteral("Inhalt bräuchte %1 px Höhe (aktuell %2 px)").arg(ih).arg(h);
        } else {
            hints << QStringLiteral("Eigenhöhe %1 px, auf %2 px gedehnt").arg(ih).arg(h);
        }
    }
    if (node.clips) {
        hints << QStringLiteral("schneidet Überhang am Rand ab (clip)");
    }
    node.plainHint = hints.join(QStringLiteral(" • "));
}

std::vector<QRectF> MxUiInspector::computeOnionRects(const std::vector<QRectF>& rawRects) {
    std::vector<QRectF> onion;
    onion.reserve(rawRects.size());
    constexpr double kOnionStep = 3.5;

    for (size_t i = 0; i < rawRects.size(); ++i) {
        const QRectF& raw = rawRects[i];
        QRectF cur = raw;
        if (raw.width() >= 4.0 && raw.height() >= 4.0) {
            const double minW = std::min(raw.width(), std::max(10.0, raw.width() * 0.54));
            const double minH = std::min(raw.height(), std::max(9.0, raw.height() * 0.54));

            for (size_t j = 0; j < i; ++j) {
                const QRectF& outerRaw = rawRects[j];
                if (outerRaw.width() < 4.0 || outerRaw.height() < 4.0) continue;
                // Nur echte äußere Zwiebelschalen (Eltern / deckungsgleiche Hüllen) einrücken, nie Nachbarn
                if (!outerRaw.adjusted(-3.0, -3.0, 3.0, 3.0).contains(raw)) continue;

                const QRectF& outerOnion = onion[j];
                if (cur.left() < outerOnion.left() + kOnionStep && cur.width() > minW) {
                    cur.setLeft(std::min(cur.right() - minW, outerOnion.left() + kOnionStep));
                }
                if (cur.top() < outerOnion.top() + kOnionStep && cur.height() > minH) {
                    cur.setTop(std::min(cur.bottom() - minH, outerOnion.top() + kOnionStep));
                }
                if (cur.right() > outerOnion.right() - kOnionStep && cur.width() > minW) {
                    cur.setRight(std::max(cur.left() + minW, outerOnion.right() - kOnionStep));
                }
                if (cur.bottom() > outerOnion.bottom() - kOnionStep && cur.height() > minH) {
                    cur.setBottom(std::max(cur.top() + minH, outerOnion.bottom() - kOnionStep));
                }
            }
        }
        onion.push_back(cur);
    }
    return onion;
}

std::vector<QRectF> MxUiInspector::computeBadgePlacements(const std::vector<QRectF>& boxRects,
                                                          const std::vector<QSizeF>& badgeSizes,
                                                          const QRectF& bounds) {
    std::vector<QRectF> placed;
    const size_t count = std::min(boxRects.size(), badgeSizes.size());
    placed.reserve(count);

    auto clampToBounds = [&](const QRectF& c) -> QRectF {
        const double minX = bounds.left() + 2.0;
        const double maxX = std::max(minX, bounds.right() - c.width() - 2.0);
        const double minY = bounds.top() + 2.0;
        const double maxY = std::max(minY, bounds.bottom() - c.height() - 2.0);
        return QRectF(std::clamp(c.x(), minX, maxX), std::clamp(c.y(), minY, maxY), c.width(), c.height());
    };

    auto collidesWithPlaced = [&](const QRectF& c) -> bool {
        const QRectF pad = c.adjusted(-2.0, -1.5, 2.0, 1.5);
        for (const auto& prev : placed) {
            if (prev.width() > 0.0 && prev.intersects(pad)) return true;
        }
        return false;
    };

    auto coversTinyBoxInterior = [&](const QRectF& c, size_t selfIdx) -> bool {
        for (size_t k = 0; k < count; ++k) {
            const QRectF& br = boxRects[k];
            if (br.width() < 2.0 || br.height() < 2.0) continue;
            if (br.width() < 46.0 && br.height() < 34.0) {
                const QRectF core = (k == selfIdx) ? br.adjusted(2.0, 2.0, -2.0, -2.0) : br;
                if (core.width() > 3.0 && core.height() > 3.0 && c.intersects(core)) return true;
            }
        }
        return false;
    };

    for (size_t i = 0; i < count; ++i) {
        const QRectF& r = boxRects[i];
        const double bw = std::max(18.0, badgeSizes[i].width());
        const double bh = std::max(14.0, badgeSizes[i].height());

        if (r.width() < 2.0 || r.height() < 2.0) {
            placed.emplace_back(0.0, 0.0, 0.0, 0.0);
            continue;
        }

        const bool isCompactItem = (r.height() < 34.0 || r.width() < 52.0);
        std::vector<QPointF> candidates;
        candidates.reserve(28);

        if (isCompactItem) {
            // Kleine Knöpfe/Leisten: Schild bevorzugt knapp außerhalb der Rahmenkante setzen,
            // damit der farbige Zwiebelrahmen + das Symbol im Inneren frei sichtbar bleiben!
            for (int dx = 0; dx <= 3; ++dx) {
                const double ox = r.left() + dx * (bw * 0.55);
                candidates.emplace_back(ox, r.bottom() + 3.0);
                candidates.emplace_back(ox, r.top() - bh - 3.0);
            }
            candidates.emplace_back(r.right() + 3.0, r.top() + (r.height() - bh) * 0.5);
            candidates.emplace_back(r.left() - bw - 3.0, r.top() + (r.height() - bh) * 0.5);
            candidates.emplace_back(r.left(), r.bottom() + bh + 6.0);
            candidates.emplace_back(r.left(), r.top() - 2.0 * bh - 6.0);
        }

        // Entlang der eigenen Zwiebel-Oberkante & Unterkante
        for (int step = 0; step < 8; ++step) {
            candidates.emplace_back(r.left() + 2.0 + step * (bw + 4.0), r.top() + 1.0);
        }
        for (int step = 0; step < 6; ++step) {
            candidates.emplace_back(r.left() + 2.0 + step * (bw + 4.0), r.bottom() - bh - 1.0);
        }
        for (int row = 1; row <= 4; ++row) {
            candidates.emplace_back(r.left() + 2.0, r.top() + 1.0 + row * (bh + 3.0));
        }

        QRectF chosen;
        bool foundClean = false;
        for (const QPointF& pt : candidates) {
            const QRectF cand = clampToBounds(QRectF(pt.x(), pt.y(), bw, bh));
            if (!collidesWithPlaced(cand) && !coversTinyBoxInterior(cand, i)) {
                chosen = cand;
                foundClean = true;
                break;
            }
        }
        if (!foundClean) {
            for (const QPointF& pt : candidates) {
                const QRectF cand = clampToBounds(QRectF(pt.x(), pt.y(), bw, bh));
                if (!collidesWithPlaced(cand)) {
                    chosen = cand;
                    foundClean = true;
                    break;
                }
            }
        }
        if (!foundClean) {
            chosen = clampToBounds(QRectF(r.left() + 2.0, r.top() + 1.0, bw, bh));
        }
        placed.push_back(chosen);
    }
    return placed;
}

QString MxUiInspector::paletteColorAt(int index, bool isSurround) {
    if (isSurround) {
        static const char* kSurround[] = { "#38bdf8", "#fbbf24", "#c084fc", "#2dd4bf" };
        return QString::fromLatin1(kSurround[std::abs(index) % 4]);
    }
    static const char* kPalette[] = {
        "#10b981", "#f97316", "#22d3ee", "#fb7185",
        "#a855f7", "#eab308", "#60a5fa", "#ec4899",
        "#84cc16", "#f43f5e", "#14b8a6", "#818cf8"
    };
    return QString::fromLatin1(kPalette[std::abs(index) % 12]);
}

bool MxUiInspector::isIgnoredOverlayBranch(const QQuickItem* item) {
    for (const QQuickItem* cur = item; cur; cur = cur->parentItem()) {
        const QString on = cur->objectName();
        if (on == QLatin1String("mxUiInspectorOverlay") || on == QLatin1String("tipOverlay")) {
            return true;
        }
    }
    return false;
}

QString MxUiInspector::cleanClassName(const QQuickItem* item) {
    if (!item) return QStringLiteral("Item");
    QString raw = QString::fromUtf8(item->metaObject()->className());
    const int qmlIdx = raw.indexOf(QLatin1String("_QMLTYPE_"));
    if (qmlIdx > 0) raw = raw.left(qmlIdx);
    const int qmlIdx2 = raw.indexOf(QLatin1String("_QML_"));
    if (qmlIdx2 > 0) raw = raw.left(qmlIdx2);
    if (raw.startsWith(QLatin1String("QQuick"))) raw = raw.mid(6);
    return raw.isEmpty() ? QStringLiteral("Item") : raw;
}

QString MxUiInspector::qmlSourceForItem(const QQuickItem* item) {
    for (const QQuickItem* cur = item; cur; cur = cur->parentItem()) {
        if (QQmlContext* ctx = QQmlEngine::contextForObject(cur)) {
            const QUrl u = ctx->baseUrl();
            if (!u.isEmpty()) {
                const QString fn = QFileInfo(u.path()).fileName();
                if (!fn.isEmpty()) return fn;
            }
        }
    }
    return QStringLiteral("MainStage.qml");
}

QString MxUiInspector::extractReadableLabel(const QQuickItem* item) {
    if (!item) return {};
    if (!item->objectName().isEmpty()) return QStringLiteral("#") + item->objectName();

    static const char* kProps[] = { "title", "text", "placeholderText", "tooltip", "toolTip", "iconName", "badgeLabel", "shape", "appId" };
    for (const char* prop : kProps) {
        const QVariant v = item->property(prop);
        if (v.isValid() && v.typeId() == QMetaType::QString) {
            QString s = v.toString().simplified();
            if (!s.isEmpty()) {
                if (s.size() > 30) s = s.left(29) + QStringLiteral("…");
                return QStringLiteral("\"%1\"").arg(s);
            }
        }
    }
    return {};
}

bool MxUiInspector::isMeaningfulLayer(const QQuickItem* item, const QString& parentQml, const QRectF& parentRect) {
    if (!item || !item->isVisible() || item->opacity() <= 0.01) return false;
    if (item->width() < 2.0 || item->height() < 2.0) return false;
    if (isIgnoredOverlayBranch(item)) return false;

    const QString qml = qmlSourceForItem(item);
    const QString cls = cleanClassName(item);
    const QString lbl = extractReadableLabel(item);
    const QRectF r(item->mapToScene(QPointF(0, 0)), QSizeF(item->width(), item->height()));

    if (qml != parentQml) return true;
    if (!lbl.isEmpty()) return true;
    if (item->clip()) return true;
    if (std::abs(item->implicitHeight() - item->height()) > 2.5 && item->implicitHeight() > 4.0) return true;

    if (cls.contains(QLatin1String("Layout")) || cls.contains(QLatin1String("View"))
        || cls.contains(QLatin1String("Flickable")) || cls.contains(QLatin1String("Button"))
        || cls.contains(QLatin1String("TextArea")) || cls.contains(QLatin1String("TextField"))
        || cls.contains(QLatin1String("TextEdit")) || cls.contains(QLatin1String("Control"))) {
        return true;
    }

    const bool sameAsParent = std::abs(r.x() - parentRect.x()) < 2.0
                           && std::abs(r.y() - parentRect.y()) < 2.0
                           && std::abs(r.width() - parentRect.width()) < 3.0
                           && std::abs(r.height() - parentRect.height()) < 3.0;
    if (sameAsParent && (cls == QLatin1String("Item") || cls == QLatin1String("MouseArea"))) {
        return false;
    }
    if (cls == QLatin1String("Rectangle")) {
        return isVisuallyConcreteLeaf(item, cls);
    }
    return cls != QLatin1String("Item");
}


QQuickItem* MxUiInspector::pickFallbackItem(QQuickItem* parent, const QPointF& scenePt) {
    if (!parent || !parent->isVisible() || parent->opacity() <= 0.01) return nullptr;
    if (isIgnoredOverlayBranch(parent)) return nullptr;
    const QPointF lp = parent->mapFromScene(scenePt);
    const bool inside = (lp.x() >= 0.0 && lp.y() >= 0.0 && lp.x() <= parent->width() && lp.y() <= parent->height());
    if (parent->clip() && !inside) return nullptr;

    QList<QQuickItem*> children = parent->childItems();
    std::stable_sort(children.begin(), children.end(), [](const QQuickItem* a, const QQuickItem* b) {
        return a->z() < b->z();
    });
    for (int i = children.size() - 1; i >= 0; --i) {
        if (QQuickItem* hit = pickFallbackItem(children[i], scenePt)) return hit;
    }
    if (inside && parent->width() >= 2.0 && parent->height() >= 2.0) return parent;
    return nullptr;
}

bool MxUiInspector::isEditableTextFocus(QQuickWindow* win, QQuickItem** outItem, bool* outHasSelection) {
    if (outItem) *outItem = nullptr;
    if (outHasSelection) *outHasSelection = false;
    if (!win) return false;
    QQuickItem* fi = win->activeFocusItem();
    if (!fi || !fi->isEnabled() || !fi->isVisible()) return false;

    const QString rawCls = QString::fromLatin1(fi->metaObject()->className());
    const bool textLike = rawCls.contains(QLatin1String("TextInput"), Qt::CaseInsensitive)
                       || rawCls.contains(QLatin1String("TextEdit"), Qt::CaseInsensitive)
                       || rawCls.contains(QLatin1String("TextArea"), Qt::CaseInsensitive)
                       || rawCls.contains(QLatin1String("TextField"), Qt::CaseInsensitive)
                       || rawCls.contains(QLatin1String("Terminal"), Qt::CaseInsensitive)
                       || fi->flags().testFlag(QQuickItem::ItemAcceptsInputMethod);
    if (!textLike) return false;

    const QVariant ro = fi->property("readOnly");
    if (ro.isValid() && ro.toBool()) return false;

    if (outItem) *outItem = fi;
    if (outHasSelection) {
        const QVariant sel = fi->property("selectedText");
        const bool isTerm = rawCls.contains(QLatin1String("Terminal"), Qt::CaseInsensitive);
        *outHasSelection = isTerm || (sel.isValid() && !sel.toString().isEmpty());
    }
    return true;
}

QQuickWindow* MxUiInspector::resolveBestWindow(QQuickWindow* preferred) {
    if (preferred && preferred->isVisible()) return preferred;
    if (auto* fw = qobject_cast<QQuickWindow*>(QGuiApplication::focusWindow())) {
        if (fw->isVisible()) return fw;
    }
    const auto wins = QGuiApplication::topLevelWindows();
    for (QWindow* w : wins) {
        if (auto* qw = qobject_cast<QQuickWindow*>(w)) {
            if (qw->isVisible()) return qw;
        }
    }
    return preferred;
}

} // namespace mx

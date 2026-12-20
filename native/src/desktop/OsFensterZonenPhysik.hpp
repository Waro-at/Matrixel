#pragma once

#include <QString>
#include <QVariantMap>

namespace mx {

class MxFileManager;

/**
 * Matrixel 15er-Schiebepuzzle- & Kantenperlen-Faltphysik (0-Konstanten-Blockraster):
 *  • Ganzes Fenster verschieben (✊):
 *      1) 💬 Rolloperle treffen        -> "chat-drop" (inkl. 🔒 KI-Schloss)
 *      2) Linker/Rechter/Oberer Rand   -> "realm-switch" (left-column / right-column / full-stage)
 *      3) Im dynamischen Block-Raster  -> "grid-place" (0 versehentliches Einfalten beim Verschieben!)
 *  • Kanten-Perle ziehen (Größer/Kleiner):
 *      1) Nach außen / innen           -> Blockweise vergrößern / verkleinern bis 1x1 Mindestblock
 *      2) Unter 1x1 Mindestblock ziehen -> "collapse" ("geht nicht mehr kleiner -> faltet sich am Rand!")
 */
class OsFensterZonenPhysik {
public:
    static QVariantMap evaluateWindowMove(double relX,
                                          double relY,
                                          double stageW,
                                          double stageH,
                                          double chatTargetX,
                                          double chatTargetY,
                                          int colSpan,
                                          int rowSpan,
                                          int gridCols,
                                          int gridRows);

    static QVariantMap evaluateEdgePull(const QString& dir,
                                        double relX,
                                        double relY,
                                        double stageW,
                                        double stageH,
                                        double chatTargetX,
                                        double chatTargetY,
                                        int startCol,
                                        int startRow,
                                        int colSpan,
                                        int rowSpan,
                                        int gridCols,
                                        int gridRows);

    static QString buildWindowChatContext(const QString& appType,
                                          const QString& title,
                                          const QString& icon,
                                          const QString& targetPath,
                                          MxFileManager* fileMgr);

private:
    static bool isChatDropHit(double relX, double relY, double chatTargetX, double chatTargetY);
};

} // namespace mx

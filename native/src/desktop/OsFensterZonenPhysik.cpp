#include "OsFensterZonenPhysik.hpp"
#include "../files/MxFileManager.hpp"

#include <QDir>
#include <QFileInfo>
#include <algorithm>
#include <cmath>

namespace mx {

namespace {
constexpr double kSideDockZonePx = 28.0;
constexpr double kTopMainStageZonePx = 18.0;
constexpr int kMinBlockSpan = 1; // 1 dynamischer Block = sinnvolle Mindestgröße eines Fensters!
}

bool OsFensterZonenPhysik::isChatDropHit(double relX, double relY, double chatTargetX, double chatTargetY) {
    if (chatTargetX <= -500.0 && chatTargetY <= -500.0) return false;
    return std::abs(relX - chatTargetX) <= 145.0 && std::abs(relY - chatTargetY) <= 34.0;
}

QVariantMap OsFensterZonenPhysik::evaluateWindowMove(double relX,
                                                     double relY,
                                                     double stageW,
                                                     double stageH,
                                                     double chatTargetX,
                                                     double chatTargetY,
                                                     int colSpan,
                                                     int rowSpan,
                                                     int gridCols,
                                                     int gridRows) {
    const int cols = std::max(1, gridCols);
    const int rows = std::max(1, gridRows);

    if (isChatDropHit(relX, relY, chatTargetX, chatTargetY)) {
        return {
            {QStringLiteral("kind"), QStringLiteral("chat-drop")},
            {QStringLiteral("label"), QStringLiteral("💬 Hier loslassen -> Mit KI im Chat besprechen")}
        };
    }

    if (stageW > 120.0 && stageH > 120.0) {
        if (relX <= kSideDockZonePx) {
            return {
                {QStringLiteral("kind"), QStringLiteral("realm-switch")},
                {QStringLiteral("targetRealm"), QStringLiteral("left-column")},
                {QStringLiteral("label"), QStringLiteral("◧ In linke Seitenleiste schieben")}
            };
        }
        if (relX >= stageW - kSideDockZonePx) {
            return {
                {QStringLiteral("kind"), QStringLiteral("realm-switch")},
                {QStringLiteral("targetRealm"), QStringLiteral("right-column")},
                {QStringLiteral("label"), QStringLiteral("◨ In rechte Seitenleiste schieben")}
            };
        }
        if (relY <= kTopMainStageZonePx) {
            return {
                {QStringLiteral("kind"), QStringLiteral("realm-switch")},
                {QStringLiteral("targetRealm"), QStringLiteral("full-stage")},
                {QStringLiteral("label"), QStringLiteral("⛶ Ganzen Hauptbildschirm übernehmen")}
            };
        }
    }

    int cs = std::clamp(colSpan, kMinBlockSpan, cols);
    int rs = std::clamp(rowSpan, kMinBlockSpan, rows);
    const double cellW = std::max(1.0, stageW / cols);
    const double cellH = std::max(1.0, stageH / rows);

    const int pointerCol = std::clamp(static_cast<int>(std::floor(relX / cellW)), 0, cols - 1);
    const int pointerRow = std::clamp(static_cast<int>(std::floor(relY / cellH)), 0, rows - 1);
    const int targetCol = std::clamp(pointerCol - (cs - 1) / 2, 0, cols - cs);
    const int targetRow = std::clamp(pointerRow - (rs - 1) / 2, 0, rows - rs);

    return {
        {QStringLiteral("kind"), QStringLiteral("grid-place")},
        {QStringLiteral("col"), targetCol},
        {QStringLiteral("row"), targetRow},
        {QStringLiteral("colSpan"), cs},
        {QStringLiteral("rowSpan"), rs},
        {QStringLiteral("label"), QStringLiteral("⊞ Im Schreibtisch-Raster platzieren (%1×%2 Blöcke)").arg(cs).arg(rs)}
    };
}

QVariantMap OsFensterZonenPhysik::evaluateEdgePull(const QString& dir,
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
                                                   int gridRows) {
    const int cols = std::max(1, gridCols);
    const int rows = std::max(1, gridRows);

    if (isChatDropHit(relX, relY, chatTargetX, chatTargetY)) {
        return {
            {QStringLiteral("kind"), QStringLiteral("chat-drop")},
            {QStringLiteral("label"), QStringLiteral("💬 Hier loslassen -> Mit KI im Chat besprechen")}
        };
    }

    const double cellW = std::max(1.0, stageW / cols);
    const double cellH = std::max(1.0, stageH / rows);
    const double rx = std::clamp(relX / std::max(1.0, stageW), 0.08, 0.92);
    const double ry = std::clamp(relY / std::max(1.0, stageH), 0.10, 0.90);

    const bool isRight = (dir == QLatin1String("east") || dir == QLatin1String("right"));
    const bool isLeft  = (dir == QLatin1String("west") || dir == QLatin1String("left"));
    const bool isBot   = (dir == QLatin1String("south") || dir == QLatin1String("bottom"));
    const bool isTop   = (dir == QLatin1String("north") || dir == QLatin1String("top"));

    // ANSCHLAG-REGEL (wie auf Walters Original-Screenshots):
    // Obere Pille bis Anschlag -> Vollbuehne | Linke/Rechte Pille bis Anschlag -> Spalte!
    if (isTop && relY <= 20.0) {
        return {{QStringLiteral("kind"), QStringLiteral("realm-switch")},
                {QStringLiteral("targetRealm"), QStringLiteral("full-stage")},
                {QStringLiteral("label"), QStringLiteral("⛶ Anschlag oben — Vollbühne übernehmen")}};
    }
    if (isLeft && relX <= 22.0) {
        return {{QStringLiteral("kind"), QStringLiteral("realm-switch")},
                {QStringLiteral("targetRealm"), QStringLiteral("left-column")},
                {QStringLiteral("label"), QStringLiteral("◧ Anschlag links — Als linke Seitenleiste andocken")}};
    }
    if (isRight && relX >= stageW - 22.0) {
        return {{QStringLiteral("kind"), QStringLiteral("realm-switch")},
                {QStringLiteral("targetRealm"), QStringLiteral("right-column")},
                {QStringLiteral("label"), QStringLiteral("◨ Anschlag rechts — Als rechte Seitenleiste andocken")}};
    }

    // WALTERS FALT-GESETZ: Nach innen ziehen macht das Fenster kleiner bis 1x1 Block;
    // zieht man weiter nach innen ("geht nicht mehr kleiner!"), faltet es sich dadurch!
    constexpr double kFoldThresholdBlocks = 0.62;

    if (isRight) {
        const double rawCols = (relX / cellW) - startCol;
        if (rawCols < kFoldThresholdBlocks) {
            return {{QStringLiteral("kind"), QStringLiteral("collapse")},
                    {QStringLiteral("wall"), QStringLiteral("center-left")},
                    {QStringLiteral("posRatio"), ry},
                    {QStringLiteral("label"), QStringLiteral("✨ Kleiner geht nicht — Links einfalten")}};
        }
    } else if (isLeft) {
        const int rightEdge = startCol + colSpan;
        const double rawCols = rightEdge - (relX / cellW);
        if (rawCols < kFoldThresholdBlocks) {
            return {{QStringLiteral("kind"), QStringLiteral("collapse")},
                    {QStringLiteral("wall"), QStringLiteral("center-right")},
                    {QStringLiteral("posRatio"), ry},
                    {QStringLiteral("label"), QStringLiteral("✨ Kleiner geht nicht — Rechts einfalten")}};
        }
    } else if (isBot) {
        const double rawRows = (relY / cellH) - startRow;
        if (rawRows < kFoldThresholdBlocks) {
            return {{QStringLiteral("kind"), QStringLiteral("collapse")},
                    {QStringLiteral("wall"), QStringLiteral("center-top")},
                    {QStringLiteral("posRatio"), rx},
                    {QStringLiteral("label"), QStringLiteral("✨ Kleiner geht nicht — Oben einfalten")}};
        }
    } else if (isTop) {
        const int bottomEdge = startRow + rowSpan;
        const double rawRows = bottomEdge - (relY / cellH);
        if (rawRows < kFoldThresholdBlocks) {
            return {{QStringLiteral("kind"), QStringLiteral("collapse")},
                    {QStringLiteral("wall"), QStringLiteral("center-bottom")},
                    {QStringLiteral("posRatio"), rx},
                    {QStringLiteral("label"), QStringLiteral("✨ Kleiner geht nicht — Unten einfalten")}};
        }
    }

    int c = startCol;
    int r = startRow;
    int cs = colSpan;
    int rs = rowSpan;
    const int curColEdge = std::clamp(static_cast<int>(std::round(relX / cellW)), 0, cols);
    const int curRowEdge = std::clamp(static_cast<int>(std::round(relY / cellH)), 0, rows);

    if (isRight) {
        cs = std::clamp(curColEdge - startCol, kMinBlockSpan, cols - startCol);
    } else if (isLeft) {
        const int rightEdge = std::min(cols, startCol + colSpan);
        c = std::clamp(curColEdge, 0, rightEdge - kMinBlockSpan);
        cs = rightEdge - c;
    } else if (isBot) {
        rs = std::clamp(curRowEdge - startRow, kMinBlockSpan, rows - startRow);
    } else if (isTop) {
        const int bottomEdge = std::min(rows, startRow + rowSpan);
        r = std::clamp(curRowEdge, 0, bottomEdge - kMinBlockSpan);
        rs = bottomEdge - r;
    }

    return {
        {QStringLiteral("kind"), QStringLiteral("grid-place")},
        {QStringLiteral("col"), c},
        {QStringLiteral("row"), r},
        {QStringLiteral("colSpan"), cs},
        {QStringLiteral("rowSpan"), rs},
        {QStringLiteral("label"), QStringLiteral("⊞ Fenstergröße: %1×%2 Blöcke").arg(cs).arg(rs)}
    };
}

QString OsFensterZonenPhysik::buildWindowChatContext(const QString& appType,
                                                     const QString& title,
                                                     const QString& icon,
                                                     const QString& targetPath,
                                                     MxFileManager* fileMgr) {
    const QString sym = icon.isEmpty() ? QStringLiteral("🪟") : icon;
    const bool locked = (fileMgr && !targetPath.isEmpty() && fileMgr->isPathKiLocked(targetPath))
                        || targetPath.contains(QLatin1String("/Privat"));

    if (locked) {
        return QStringLiteral("🔒 **KI-Schloss aktiv im Fenster „%1“** — Geschützte Inhalte wurden strikt NICHT übergeben.\n\nAllgemeine Frage zu „%1“: ")
            .arg(title);
    }

    QString summary;
    if (appType == QLatin1String("notepad") && !targetPath.isEmpty() && fileMgr) {
        summary = fileMgr->readTextFile(targetPath).left(1400).trimmed();
    } else if (appType == QLatin1String("files") && !targetPath.isEmpty()) {
        QDir dir(targetPath);
        const QFileInfoList infos = dir.entryInfoList(QDir::NoDotAndDotDot | QDir::AllEntries, QDir::DirsFirst | QDir::Name);
        QStringList names;
        for (int i = 0; i < std::min<int>(infos.size(), 18); ++i) {
            if (fileMgr && fileMgr->isPathKiLocked(infos[i].absoluteFilePath())) continue;
            names << ((infos[i].isDir() ? QStringLiteral("📁 ") : QStringLiteral("📄 ")) + infos[i].fileName());
        }
        summary = QStringLiteral("Geöffneter Ordner: %1\n%2").arg(targetPath, names.join(QStringLiteral(", ")));
    } else {
        summary = QStringLiteral("Geöffnetes Matrixel-OS-Fenster „%1“ (Modul: %2%3)")
                      .arg(title, appType, targetPath.isEmpty() ? QString() : QStringLiteral(" · ") + targetPath);
    }

    QStringList quoted;
    const QStringList lines = summary.split(QLatin1Char('\n'));
    for (int i = 0; i < std::min<int>(lines.size(), 22); ++i) {
        quoted << (QStringLiteral("> ") + lines[i]);
    }
    return QStringLiteral("%1 **Fenster „%2“ in den Chat gezogen:**\n%3\n\nMein Anliegen dazu: ")
        .arg(sym, title, quoted.join(QLatin1Char('\n')));
}

} // namespace mx

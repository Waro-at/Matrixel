import QtQuick

/**
 * Zentrale Design-Oberfläche & Single Source of Truth für reaktive Ecken-Radien.
 * Erbt von Rectangle (0 Shader-Overhead) und bindet den Eckenradius reaktiv an
 * Design.* (inkl. cornerStyle & radiusScale).
 */
Rectangle {
    id: surfaceRoot

    property string role: "card"
    property bool allowCustomRadius: false
    property real customRadius: 0

    readonly property int tokenRadius: {
        switch (role) {
        case "window":    return Design.radiusWindow;
        case "panel":     return Design.radiusPanel;
        case "control":   return Design.radiusControl;
        case "input":     return Design.radiusInput;
        case "chip":      return Design.radiusChip;
        case "table":     return Design.radiusTable;
        case "tooltip":   return Design.radiusTooltip;
        case "menu":      return Design.menuRadius;
        case "bead":      return Design.radiusBead;
        case "track":     return Design.radiusTrack;
        case "indicator": return Design.radiusIndicator;
        default:          return Design.radiusCard;
        }
    }

    radius: allowCustomRadius
        ? Math.max(0, customRadius)
        : Math.max(0, (width > 0 && height > 0)
                      ? Math.min(tokenRadius, Math.min(width, height) * 0.5)
                      : tokenRadius)
}

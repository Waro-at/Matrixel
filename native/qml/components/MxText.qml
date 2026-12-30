import QtQuick

/**
 * MxText — Hardware-adaptive Typografie-Grundkomponente (Design-System 2.0, Etappe 3)
 * - Direkt von QtQuick Text abgeleitet (0 Wrapper-Item-Overhead im SceneGraph)
 * - Bindet isHeading / isMono / sans, letterSpacing, lineHeight (ProportionalHeight) & Design.textPrimary
 * - Tier 2 (PC Vulkan / code === 2 / "curve") -> Text.CurveRendering
 *   Tier 0 (Pi 4 Eco) & Tier 1 (Balanced PC)  -> Text.QtRendering (0 Extra-Shader-Pass)
 * - 0 Binding-Loops: basePixelSize (> 0) skaliert einmalig mit FontRegistry.zoomScale,
 *   ansonsten werden die bereits gezoomten Design-Tokens genutzt.
 */
Text {
    id: root

    property bool isHeading: false
    property bool isMono: false
    property int basePixelSize: 0

    color: Design.textPrimary

    font.family: root.isHeading
                 ? FontRegistry.headingFamily
                 : (root.isMono ? FontRegistry.monoFamily : FontRegistry.sansFamily)

    font.pixelSize: root.basePixelSize > 0
                    ? Math.max(8, Math.round(root.basePixelSize * FontRegistry.zoomScale))
                    : (root.isHeading ? Design.fontSizeTitle : Design.fontSizeBody)

    font.weight: root.isHeading ? Font.Medium : Font.Normal
    font.letterSpacing: FontRegistry.letterSpacing

    verticalAlignment: Text.AlignVCenter
    lineHeightMode: Text.ProportionalHeight
    lineHeight: FontRegistry.lineHeight

    renderType: (MxHardware.textRenderTypeCode === 2
                 || MxHardware.tierIndex === 2
                 || MxHardware.textRenderType === "curve")
                ? Text.CurveRendering
                : Text.QtRendering
}

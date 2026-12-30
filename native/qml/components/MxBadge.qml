import QtQuick
import QtQuick.Layouts

MxSurface {
    id: badgeRoot
    role: "chip"
    property string text: ""
    property string tone: "accent" // "accent", "neutral", "warning"

    implicitWidth: badgeText.implicitWidth + 16
    implicitHeight: Math.round(22 * SettingsEngine.uiScale)
    color: tone === "neutral" ? Design.cardBg : Design.selectionBg
    border.width: 1
    border.color: tone === "neutral" ? Design.cardBorder : Design.accent

    Text {
        id: badgeText
        anchors.centerIn: parent
        text: badgeRoot.text
        color: badgeRoot.tone === "neutral" ? Design.textSecondary : Design.accent
        font.pixelSize: Math.round(11 * SettingsEngine.uiScale)
        font.weight: Font.Medium
    }
}

import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "components"

ColumnLayout {
    id: tigRoot
    property string instanceId: ""
    property int activeTab: 0
    property string selectedLang: "de"
    spacing: 8

    readonly property var langTabs: [
        { code: "de", lbl: "🇦🇹/🇩🇪 Deutsch" },
        { code: "en", lbl: "🇬🇧 English" },
        { code: "tr", lbl: "🇹🇷 Türkçe" },
        { code: "uk", lbl: "🇺🇦 Українська" },
        { code: "hr", lbl: "🇭🇷 Hrvatski" },
        { code: "ar", lbl: "🌍 العربية" }
    ]

    // 100 % Offline-Sprechkacheln mit gleichzeitiger Betreuer-Deutsch-Übersetzung
    readonly property var voiceCards: [
        { icon: "💧", de: "Ich habe Durst", en: "I am thirsty", tr: "Susadım", uk: "Я хочу пити", hr: "Žedan sam", ar: "أنا عطشان" },
        { icon: "🍎", de: "Ich habe Hunger", en: "I am hungry", tr: "Acıktım", uk: "Я голодний", hr: "Gladan sam", ar: "أنا جائع" },
        { icon: "💛", de: "Mir geht es gut!", en: "I feel great!", tr: "İyiyim!", uk: "Мені добре!", hr: "Dobro sam!", ar: "أنا بخير" },
        { icon: "🫂", de: "Bitte hilf mir kurz", en: "Please help me", tr: "Lütfen yardım et", uk: "Допоможи мені", hr: "Molim te pomozi mi", ar: "ساعدني من فضلك" },
        { icon: "🩹", de: "Mir tut etwas weh", en: "Something hurts", tr: "Bir yerim ağrıyor", uk: "Мені болить", hr: "Nešto me boli", ar: "يؤلمني شيء" },
        { icon: "🚻", de: "Ich muss zur Toilette", en: "I need the restroom", tr: "Tuvalete gitmeliyim", uk: "Мені потрібно в туалет", hr: "Moram na zahod", ar: "أحتاج إلى الحمام" },
        { icon: "😴", de: "Ich bin müde / Pause", en: "I need a rest", tr: "Yoruldum / Mola", uk: "Я втомився", hr: "Umoran sam", ar: "أنا متعب" },
        { icon: "🎵", de: "Lies mir etwas vor!", en: "Read me a story!", tr: "Bana masal oku!", uk: "Почитай мені казку!", hr: "Čitaj mi priču!", ar: "اقرأ لي قصة" },
        { icon: "✅", de: "Ja, genau das!", en: "Yes, please!", tr: "Evet, lütfen!", uk: "Так, будь ласка!", hr: "Da, molim!", ar: "نعم بالتأكيد" },
        { icon: "🛑", de: "Nein, lieber nicht", en: "No, thank you", tr: "Hayır, istemiyorum", uk: "Ні, дякую", hr: "Ne, hvala", ar: "لا شكراً" }
    ]

    readonly property var offlineStories: [
        {
            title: "🌟 Aro & der goldene Sternenfunke",
            body: "Hoch über den Tiroler Bergen tanzte ein kleiner goldener Sternenfunke namens Aro. Immer wenn ein Kind mutig lächelte, wurde sein Licht noch wärmer und heller. Aro flüsterte: Du bist genau richtig, so wie du bist – und in dir leuchtet eine riesige Kraft!"
        },
        {
            title: "🐯🦆 Die kleine Tigerente lernt gleiten",
            body: "Die kleine gestreifte Tigerente hatte anfangs wackelige Räder, doch der Bergfuchs baute ihr eine sanfte Leuchtspur. Schritt für Schritt rollte sie über Wiesen und Wolken und merkte: Wer seinen eigenen Rhythmus hat, kommt an die allerschönsten Orte!"
        },
        {
            title: "🦊 Der kluge Fuchs vom Waldbach",
            body: "Am klaren Gebirgsbach saß ein roter Fuchs und hörte dem Wasser zu. Jeder Tropfen war winzig klein, doch gemeinsam formten sie Melodien über glatte Kieselsteine. Atme ruhig ein und aus – heute wird ein guter, freundlicher Tag."
        }
    ]

    MxCard {
        Layout.fillWidth: true
        surfaceRole: true
        padding: 8
        implicitHeight: navRow.implicitHeight + 14

        RowLayout {
            id: navRow
            anchors.fill: parent
            spacing: 6

            MxButton { compact: true; activeState: tigRoot.activeTab === 0; text: "🗣️ Meine Stimme (6 Sprachen)"; onClicked: tigRoot.activeTab = 0 }
            MxButton { compact: true; activeState: tigRoot.activeTab === 1; text: "🧚 Geschichten-Apotheke"; onClicked: tigRoot.activeTab = 1 }
            MxButton { compact: true; activeState: tigRoot.activeTab === 2; text: "🧲 Verweil- & Einrast-Hilfe"; onClicked: tigRoot.activeTab = 2 }
            Item { Layout.fillWidth: true }
            MxButton {
                visible: VoiceTig.speaking
                compact: true; variant: "danger"
                text: "⏹ Stopp"
                onClicked: VoiceTig.stopSpeaking()
            }
        }
    }

    StackLayout {
        Layout.fillWidth: true
        Layout.fillHeight: true
        currentIndex: tigRoot.activeTab

        // REITER 0: MEINE STIMME (6 MUTTERSPRACHEN + BETREUER-DEUTSCH, 0€ LOKAL)
        ColumnLayout {
            spacing: 8

            Flow {
                Layout.fillWidth: true
                spacing: 5
                Repeater {
                    model: tigRoot.langTabs
                    delegate: MxButton {
                        compact: true
                        activeState: tigRoot.selectedLang === modelData.code
                        text: modelData.lbl
                        onClicked: tigRoot.selectedLang = modelData.code
                    }
                }
            }

            GridView {
                Layout.fillWidth: true
                Layout.fillHeight: true
                clip: true
                cellWidth: Math.max(185, Math.floor(width / Math.max(2, Math.floor(width / 210))))
                cellHeight: 92
                model: tigRoot.voiceCards

                delegate: Item {
                    width: GridView.view.cellWidth
                    height: GridView.view.cellHeight

                    MxCard {
                        anchors.fill: parent
                        anchors.margins: 4
                        clickable: true
                        padding: 8
                        onClicked: {
                            var phrase = modelData[tigRoot.selectedLang] || modelData.de;
                            VoiceTig.speakText(phrase, tigRoot.selectedLang);
                            StageCtrl.showOsToast("🗣️ " + phrase + (tigRoot.selectedLang !== "de" ? "  (DE: " + modelData.de + ")" : ""));
                        }

                        RowLayout {
                            anchors.fill: parent
                            spacing: 10
                            Text { text: modelData.icon; font.pixelSize: 28 }
                            ColumnLayout {
                                Layout.fillWidth: true
                                spacing: 3
                                Text {
                                    Layout.fillWidth: true; wrapMode: Text.WordWrap
                                    text: modelData[tigRoot.selectedLang] || modelData.de
                                    color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 13; font.weight: Font.Medium
                                }
                                Text {
                                    visible: tigRoot.selectedLang !== "de"
                                    Layout.fillWidth: true; elide: Text.ElideRight
                                    text: "Betreuer-DE: " + modelData.de
                                    color: Design.accent; font.family: Design.fontSans; font.pixelSize: 10
                                }
                            }
                        }
                    }
                }
            }
        }

        // REITER 1: GESCHICHTEN-APOTHEKE (OFFLINE-SCHATZTRUHE + WUNSCH-MÄRCHEN)
        ColumnLayout {
            spacing: 8

            MxCard {
                Layout.fillWidth: true
                padding: 8
                implicitHeight: wishRow.implicitHeight + 14
                RowLayout {
                    id: wishRow
                    anchors.fill: parent
                    spacing: 6
                    MxInput {
                        id: wishBox
                        Layout.fillWidth: true
                        placeholderText: "✨ Wunsch-Held oder Thema (z. B. kleiner Drache am Achensee)…"
                    }
                    MxButton {
                        variant: "primary"
                        text: "🧚 Wunsch-Märchen erfinden"
                        onClicked: {
                            var topic = wishBox.text.trim().length > 0 ? wishBox.text.trim() : "einer mutigen kleinen Tigerente und einem freundlichen Bergfuchs";
                            AiEngine.sendPrompt("🧚 Geschichten-Apotheke: Bitte erzähle ein warmherziges, mutmachendes Vorlese-Märchen (ca. 180 Wörter, kindgerecht und tröstlich) über " + topic + "!");
                            StageCtrl.showOsToast("🧚 Wunsch-Märchen wird im KI-Chat gewebt!");
                        }
                    }
                }
            }

            ListView {
                Layout.fillWidth: true
                Layout.fillHeight: true
                clip: true
                spacing: 6
                model: tigRoot.offlineStories

                delegate: MxCard {
                    width: ListView.view ? ListView.view.width : 420
                    implicitHeight: stCol.implicitHeight + 18
                    padding: 10

                    ColumnLayout {
                        id: stCol
                        anchors.fill: parent
                        spacing: 6
                        RowLayout {
                            Layout.fillWidth: true
                            Text {
                                Layout.fillWidth: true
                                text: modelData.title
                                color: Design.textPrimary; font.family: Design.fontSans; font.pixelSize: 13; font.weight: Font.Medium
                            }
                            MxButton {
                                compact: true; variant: "primary"
                                text: "🔊 Vorlesen (0 € offline)"
                                onClicked: VoiceTig.speakText(modelData.body, "de")
                            }
                        }
                        Text {
                            Layout.fillWidth: true; wrapMode: Text.WordWrap
                            text: modelData.body
                            color: Design.textSecondary; font.family: Design.fontSans; font.pixelSize: 12
                        }
                    }
                }
            }
        }

        // REITER 2: BARRIEREFREIE VERWEIL-KLICK- & MOTORIK-STEUERUNG
        MxCard {
            padding: 14
            ColumnLayout {
                anchors.fill: parent
                spacing: 10

                Text {
                    text: "🐯🦆 Freie Lebenshilfe-Edition (Schenkung ohne Lizenzkosten · 100 % lokal DSGVO-geschützt)"
                    color: Design.accent; font.family: Design.fontSans; font.pixelSize: 13; font.weight: Font.Medium
                    wrapMode: Text.WordWrap; Layout.fillWidth: true
                }
                Text {
                    text: "Der goldene Verweil-Ring löst Klicks allein durch ruhiges Halten des Zeigers ohne Fingerkraft aus."
                    color: Design.textSecondary; font.family: Design.fontSans; font.pixelSize: 12
                    wrapMode: Text.WordWrap; Layout.fillWidth: true
                }
                RowLayout {
                    spacing: 8
                    MxButton {
                        activeState: VoiceTig.tigerenteActive
                        variant: VoiceTig.tigerenteActive ? "primary" : "default"
                        text: VoiceTig.tigerenteActive ? "✅ Verweil-Ring AKTIV" : "🐯 Verweil-Ring einschalten"
                        onClicked: VoiceTig.tigerenteActive = !VoiceTig.tigerenteActive
                    }
                    Repeater {
                        model: [
                            { ms: 900,  lbl: "⚡ 0,9 s" },
                            { ms: 1300, lbl: "🌟 1,3 s (Sanft)" },
                            { ms: 1800, lbl: "🐢 1,8 s (Ruhig)" }
                        ]
                        delegate: MxButton {
                            compact: true
                            activeState: Math.abs(VoiceTig.dwellMs - modelData.ms) < 120
                            text: modelData.lbl
                            onClicked: VoiceTig.dwellMs = modelData.ms
                        }
                    }
                }
                Item { Layout.fillHeight: true }
            }
        }
    }
}

#include "ui/MxUiInspector.hpp"
#include "os/MxLauflichtMagnet.hpp"
#include "os/MxStageZoneNavigator.hpp"
#include "window/MxWindowTypes.hpp"
#include "ui/MxIconRowBase.hpp"
#include "ui/MxStripChartBase.hpp"
#include "os/MxPersonalOsAdapter.hpp"
#include "ai/MxModelSelectorBase.hpp"
#include "window/MxWindowConfig.hpp"
#include "window/MxWindowBase.hpp"
#include "compositor/MxWaylandSurfaceHub.hpp"
#include <QByteArray>
#include <QFile>
#include <QGuiApplication>
#include <QProcess>
#include <QQmlApplicationEngine>
#include <QQmlContext>
#include <QQuickStyle>
#include <QQuickWindow>
#include <unistd.h>

#include "ai/MxNativeAiEngine.hpp"
#include "memory/MxMemoryEngine.hpp"
#include "ai/MxHausBibliothekarEngine.hpp"
#include "ai/MxDocumentExporter.hpp"
#include "ai/MxConferenceEngine.hpp"
#include "ai/MxHeimatCompanionEngine.hpp"
#include "cockpit/MxSystemCockpit.hpp"
#include "compositor/MxWaylandAppLauncher.hpp"
#include "core/MxUmschichtungsController.hpp"
#include "easel/MxEaselEngine.hpp"
#include "files/MxFileManager.hpp"
#include "desktop/OsDesktopGridEngine.hpp"
#include "os/MxMiniSdkBridge.hpp"
#include "os/MxSuperDeckController.hpp"
#include "os/MxDisplayAndPolkit.hpp"
#include "os/MxVoiceAndTigerente.hpp"
#include "config/MxRootBroker.hpp"
#include "config/MxConfigEngine.hpp"
#include "os/MxSettingsEngine.hpp"
#include "os/MxSystemVaultAndMigration.hpp"
#include "os/MxOrchesterKatalog.hpp"
#include "os/MxTrashAndBackupEngine.hpp"
#include "orchester/MxOrchesterAndZoellner.hpp"
#include "i18n/MxSprachDienst.hpp"
#include "tools/MxOsToolsEngine.hpp"
#include "sketch/MxSketchStudio.hpp"
#include "sync/MxNotesAndSyncEngine.hpp"
#include "terminal/MxPtyTerminal.hpp"
#include "ui/MxDesignEngine.hpp"
#include "ui/MxFontRegistry.hpp"
#include "ui/MxSpellChecker.hpp"
#include "ui/MxPatternImageProvider.hpp"
#include "ui/MxIconImageProvider.hpp"
#include "ui/MxIconRegistry.hpp"
#include "ui/MxSoundEngine.hpp"
#include "vault/MxUnifiedSqliteDriver.hpp"
#include "vault/MxSqliteVault.hpp"

namespace {
QString detectSystemKeyboardLayout() {
    QFile f(QStringLiteral("/etc/default/keyboard"));
    if (f.open(QIODevice::ReadOnly | QIODevice::Text)) {
        while (!f.atEnd()) {
            const QString line = QString::fromUtf8(f.readLine()).trimmed();
            if (line.startsWith(QStringLiteral("XKBLAYOUT="))) {
                QString val = line.mid(10).trimmed();
                val.remove(QLatin1Char('"'));
                val.remove(QLatin1Char('\''));
                const QString primary = val.split(QLatin1Char(',')).value(0).trimmed();
                if (!primary.isEmpty()) return primary;
            }
        }
    }
    return QStringLiteral("de");
}
} // namespace

int main(int argc, char* argv[]) {
    qputenv("QML_DISABLE_DISK_CACHE", "1");
    qputenv("QT_IM_MODULE", "compose");
    qunsetenv("GTK_IM_MODULE");
    qunsetenv("XMODIFIERS");

    const QString sysKeyLayout = detectSystemKeyboardLayout();

    if (qEnvironmentVariableIsEmpty("QT_XCB_GL_INTEGRATION")) {
        qputenv("QT_XCB_GL_INTEGRATION", "xcb_egl");
    }
    QCoreApplication::setAttribute(Qt::AA_ShareOpenGLContexts);

    if (qEnvironmentVariableIsEmpty("XDG_RUNTIME_DIR")) {
        const QByteArray fallbackRuntime = QStringLiteral("/run/user/%1").arg(::getuid()).toUtf8();
        qputenv("XDG_RUNTIME_DIR", fallbackRuntime);
    }

    QGuiApplication app(argc, argv);
    mx::MxUnifiedSqliteDriver::registerDriver();
    app.setApplicationName(QStringLiteral("Matrixel Native OS"));
    app.setOrganizationName(QStringLiteral("Matrixel"));
    #ifdef MATRIXEL_NATIVE_VERSION
    app.setApplicationVersion(QStringLiteral(MATRIXEL_NATIVE_VERSION));
#else
    app.setApplicationVersion(QStringLiteral("2.42.1"));
#endif

    if (!qEnvironmentVariableIsEmpty("DISPLAY")) {
        QProcess::startDetached(QStringLiteral("setxkbmap"), {sysKeyLayout});
    }

    QQuickStyle::setStyle(QStringLiteral("Basic"));
    mx::MxHardwareProfile bootHwProfile;
    const auto resolveQtTextRender = [](const QString& mode) {
        if (mode == QLatin1String("qt")) return QQuickWindow::QtTextRendering;
        if (mode == QLatin1String("curve")) return QQuickWindow::CurveTextRendering;
        return QQuickWindow::NativeTextRendering;
    };
    QQuickWindow::setTextRenderType(resolveQtTextRender(bootHwProfile.textRenderType()));
    QObject::connect(&bootHwProfile, &mx::MxHardwareProfile::hardwareTierChanged, &app, [&bootHwProfile, resolveQtTextRender]() {
        QQuickWindow::setTextRenderType(resolveQtTextRender(bootHwProfile.textRenderType()));
    });
    qmlRegisterType<mx::MxSketchCanvasItem>("Matrixel.Native", 1, 0, "MxSketchCanvas");
    qmlRegisterType<mx::MxWindowBase>("Matrixel.Native", 1, 0, "MxWindowBase");
    qmlRegisterType<mx::MxAppCapsuleWindow>("Matrixel.Native", 1, 0, "MxAppCapsuleWindow");
    qmlRegisterType<mx::MxCompactToolWindow>("Matrixel.Native", 1, 0, "MxCompactToolWindow");
    qmlRegisterType<mx::MxWaylandAppWindow>("Matrixel.Native", 1, 0, "MxWaylandAppWindow");
    qmlRegisterType<mx::MxSidebarPanelWindow>("Matrixel.Native", 1, 0, "MxSidebarPanelWindow");
    qmlRegisterType<mx::MxChatRolloWindow>("Matrixel.Native", 1, 0, "MxChatRolloWindow");
    qmlRegisterType<mx::MxIconRowBase>("Matrixel.Native", 1, 0, "MxIconRowBase");
    qmlRegisterType<mx::MxLauflichtMagnet>("Matrixel.Native", 1, 0, "MxLauflichtMagnet");
    qmlRegisterType<mx::MxModelSelectorBase>("Matrixel.Native", 1, 0, "MxModelSelectorBase");
    qmlRegisterType<mx::MxStripChartBase>("Matrixel.Native", 1, 0, "MxStripChartBase");

    mx::MxSqliteVault sqliteVault;

    mx::MxSoundEngine soundEngine(&sqliteVault);
    mx::MxFontRegistry fontRegistry(&sqliteVault);
    mx::MxIconRegistry iconRegistry;
    mx::MxDesignEngine designEngine;
    designEngine.attachHardwareProfile(&bootHwProfile);
    designEngine.attachFontRegistry(&fontRegistry);
    designEngine.attachIconRegistry(&iconRegistry);
    designEngine.attachRuntimeServices(&sqliteVault, &soundEngine);

    mx::MxUmschichtungsController stageController(&sqliteVault);
    mx::MxWaylandAppLauncher appLauncher(stageController.waylandSocketName());
    mx::MxPtyTerminal ptyTerminal;
    mx::MxSystemCockpit systemCockpit;
    mx::MxFileManager fileManager(&appLauncher);
    mx::MxNativeAiEngine aiEngine(&sqliteVault, &ptyTerminal);
    mx::MxModelSelectorBase::attachCatalog(aiEngine.catalog());
    QObject::connect(&stageController, &mx::MxUmschichtungsController::securityChanged, &aiEngine, [&stageController, &aiEngine]() {
        aiEngine.setTerminalUnlockedLive(stageController.terminalUnlocked());
    });
    QObject::connect(&aiEngine, &mx::MxNativeAiEngine::activeConversationChanged, &stageController, [&stageController]() {
        stageController.setTerminalUnlocked(false);
    });
    QObject::connect(&aiEngine, &mx::MxNativeAiEngine::activeModelChanged, &stageController, [&stageController]() {
        stageController.setTerminalUnlocked(false);
    });
    QObject::connect(&aiEngine, &mx::MxNativeAiEngine::generatingChanged, &stageController, [&stageController, &aiEngine]() {
        if (!aiEngine.generating()) {
            stageController.setTerminalUnlocked(false);
        }
    });
    mx::MxOrchesterAndZoellner orchester(&sqliteVault);
    mx::MxVoiceAndTigerente voiceTig(&sqliteVault);
    aiEngine.setOrchester(&orchester);
    QObject::connect(&voiceTig, &mx::MxVoiceAndTigerente::audioClipCaptured,
                     &aiEngine, [&aiEngine, &stageController](const QString& wavPath, const QString& label) {
        if (wavPath.isEmpty()) return;
        aiEngine.attachFileForContext(wavPath, false);
        stageController.showOsToast(QStringLiteral("📎 Audio im Anhang: ") + label);
    });
    mx::MxNotesAndSyncEngine notesAndSync(&sqliteVault);
    mx::MxEaselEngine easelEngine(&aiEngine);
    mx::MxDisplayAndPolkit displayPolkit;
    mx::MxSettingsEngine settingsEngine(&sqliteVault, &aiEngine, &orchester, &notesAndSync);
    mx::MxOrchesterKatalog orchesterKatalog(&sqliteVault, &aiEngine, &systemCockpit, &voiceTig);
    mx::MxSystemVaultAndMigration systemVault(&sqliteVault, &settingsEngine, &aiEngine);
    mx::MxWindowConfig windowConfig;
    mx::MxPersonalOsAdapter personalOs(&sqliteVault);
    aiEngine.setPersonalOsAdapter(&personalOs);
    QObject::connect(&personalOs, &mx::MxPersonalOsAdapter::adaptationAnnounced,
                     &stageController, &mx::MxUmschichtungsController::showOsToast);
    mx::OsDesktopGridEngine desktopGrid(&sqliteVault, &fileManager);
    desktopGrid.setWindowConfig(&windowConfig);
    mx::MxWindowBase::attachSystemServices(&desktopGrid, &windowConfig, &personalOs);
    mx::MxStageZoneNavigator zoneNavigator(&desktopGrid);
    mx::MxLauflichtMagnet::attachNavigator(&zoneNavigator);
    mx::MxIconRowBase::attachServices(&windowConfig, &personalOs);
    mx::MxWaylandSurfaceHub waylandHub(&desktopGrid);
    mx::MxMiniSdkBridge miniSdkBridge(&sqliteVault, &fileManager);
    mx::MxHausBibliothekarEngine bibliothekar(&sqliteVault, &fileManager);
    mx::MxDocumentExporter docExporter;
    mx::MxConferenceEngine conferenceEngine(aiEngine.catalog());
    mx::MxHeimatCompanionEngine heimatCompanion(&sqliteVault, &voiceTig);
    mx::MxTrashAndBackupEngine trashBackup(&sqliteVault);
    mx::MxSprachDienst sprachDienst(&sqliteVault);
    mx::MxOsToolsEngine osTools(&sqliteVault);
    settingsEngine.attachSubsystems(&designEngine, &systemCockpit, &voiceTig, &osTools, &conferenceEngine);
    if (settingsEngine.autoReadAloud() != aiEngine.autoReadAloud()) {
        settingsEngine.setAutoReadAloud(aiEngine.autoReadAloud());
    }
    QObject::connect(&aiEngine, &mx::MxNativeAiEngine::composerStateChanged, &settingsEngine, [&]() {
        if (settingsEngine.autoReadAloud() != aiEngine.autoReadAloud()) {
            settingsEngine.setAutoReadAloud(aiEngine.autoReadAloud());
        }
    });
    QObject::connect(&settingsEngine, &mx::MxSettingsEngine::settingsChanged, &aiEngine, [&]() {
        if (aiEngine.autoReadAloud() != settingsEngine.autoReadAloud()) {
            aiEngine.setAutoReadAloud(settingsEngine.autoReadAloud());
        }
    });
    mx::MxRootBroker rootBroker;
    mx::MxConfigEngine configEngine(&settingsEngine, &rootBroker);
    mx::MxSpellChecker spellChecker(&sqliteVault);
    mx::MxMemoryEngine memoryEngine(&sqliteVault, &aiEngine, &orchesterKatalog, &orchester);
    aiEngine.setMemoryEngine(&memoryEngine);
    mx::MxSuperDeckDeps superDeckDeps{
        &sqliteVault, &desktopGrid, &miniSdkBridge, &fileManager,
        &systemCockpit, &notesAndSync, &trashBackup, &memoryEngine,
        &osTools, &voiceTig, &settingsEngine, &configEngine, &designEngine,
        &aiEngine, &stageController
    };
    mx::MxSuperDeckController superDeck(superDeckDeps);
    app.installEventFilter(&superDeck);
    QObject::connect(&orchesterKatalog, &mx::MxOrchesterKatalog::assignmentRecorded,
                     &settingsEngine, &mx::MxSettingsEngine::recordExternalChange);

    QObject::connect(&notesAndSync, &mx::MxNotesAndSyncEngine::conversationImportedToVault,
                     &aiEngine, &mx::MxNativeAiEngine::reloadConversationsFromVault);

    QObject::connect(&aiEngine, &mx::MxNativeAiEngine::designActionRequested,
                     &designEngine, &mx::MxDesignEngine::applyAiDesignActionJson);

    mx::MxUiInspector uiInspector(&stageController, &aiEngine);

    QQmlApplicationEngine engine;
    engine.addImageProvider(QStringLiteral("mxmedia"), new mx::MxEaselMediaImageProvider());
    auto* patternProvider = new mx::MxPatternImageProvider(&bootHwProfile);
    QObject::connect(&bootHwProfile, &mx::MxHardwareProfile::hardwareTierChanged, &app, [patternProvider]() {
        patternProvider->clearCache();
    });
    engine.addImageProvider(QStringLiteral("mxpattern"), patternProvider);
    auto* iconProvider = new mx::MxIconImageProvider(&iconRegistry, &bootHwProfile);
    QObject::connect(&bootHwProfile, &mx::MxHardwareProfile::hardwareTierChanged, &app, [iconProvider, &iconRegistry]() {
        iconProvider->clearCache();
        iconRegistry.bumpVersion();
    });
    engine.addImageProvider(QStringLiteral("mxicon"), iconProvider);
    engine.rootContext()->setContextProperty(QStringLiteral("SoundEngine"), &soundEngine);
    engine.addImageProvider(QStringLiteral("easelmedia"), new mx::MxEaselMediaImageProvider());
    engine.rootContext()->setContextProperty(QStringLiteral("SystemKeymapLayout"), sysKeyLayout);
    engine.rootContext()->setContextProperty(QStringLiteral("Vault"), &sqliteVault);
    engine.rootContext()->setContextProperty(QStringLiteral("SpellChecker"), &spellChecker);
    engine.rootContext()->setContextProperty(QStringLiteral("MemoryEngine"), &memoryEngine);
    engine.rootContext()->setContextProperty(QStringLiteral("Design"), &designEngine);
    engine.rootContext()->setContextProperty(QStringLiteral("FontRegistry"), &fontRegistry);
    engine.rootContext()->setContextProperty(QStringLiteral("MxFonts"), &fontRegistry);
    engine.rootContext()->setContextProperty(QStringLiteral("IconRegistry"), &iconRegistry);
    engine.rootContext()->setContextProperty(QStringLiteral("MxIcons"), &iconRegistry);
    engine.rootContext()->setContextProperty(QStringLiteral("HardwareProfile"), &bootHwProfile);
    engine.rootContext()->setContextProperty(QStringLiteral("MxHardware"), &bootHwProfile);
    engine.rootContext()->setContextProperty(QStringLiteral("StageCtrl"), &stageController);
    engine.rootContext()->setContextProperty(QStringLiteral("AppLauncher"), &appLauncher);
    engine.rootContext()->setContextProperty(QStringLiteral("PtyTerm"), &ptyTerminal);
    engine.rootContext()->setContextProperty(QStringLiteral("Cockpit"), &systemCockpit);
    engine.rootContext()->setContextProperty(QStringLiteral("FileMgr"), &fileManager);
    engine.rootContext()->setContextProperty(QStringLiteral("AiEngine"), &aiEngine);
    engine.rootContext()->setContextProperty(QStringLiteral("NotesSync"), &notesAndSync);
    engine.rootContext()->setContextProperty(QStringLiteral("Easel"), &easelEngine);
    engine.rootContext()->setContextProperty(QStringLiteral("DisplayPolkit"), &displayPolkit);
    engine.rootContext()->setContextProperty(QStringLiteral("Orchester"), &orchester);
    engine.rootContext()->setContextProperty(QStringLiteral("VoiceTig"), &voiceTig);
    engine.rootContext()->setContextProperty(QStringLiteral("SettingsEngine"), &settingsEngine);
    engine.rootContext()->setContextProperty(QStringLiteral("RootBroker"), &rootBroker);
    engine.rootContext()->setContextProperty(QStringLiteral("ConfigEngine"), &configEngine);
    engine.rootContext()->setContextProperty(QStringLiteral("OrchesterKatalog"), &orchesterKatalog);
    engine.rootContext()->setContextProperty(QStringLiteral("SystemVault"), &systemVault);
    engine.rootContext()->setContextProperty(QStringLiteral("WinCfg"), &windowConfig);
    engine.rootContext()->setContextProperty(QStringLiteral("PersonalOs"), &personalOs);
    engine.rootContext()->setContextProperty(QStringLiteral("ZoneNav"), &zoneNavigator);
    engine.rootContext()->setContextProperty(QStringLiteral("WaylandHub"), &waylandHub);
    engine.rootContext()->setContextProperty(QStringLiteral("DesktopGrid"), &desktopGrid);
    engine.rootContext()->setContextProperty(QStringLiteral("MiniSdk"), &miniSdkBridge);
    engine.rootContext()->setContextProperty(QStringLiteral("SuperDeck"), &superDeck);
    engine.rootContext()->setContextProperty(QStringLiteral("Bibliothekar"), &bibliothekar);
    engine.rootContext()->setContextProperty(QStringLiteral("DocExporter"), &docExporter);
    engine.rootContext()->setContextProperty(QStringLiteral("Conference"), &conferenceEngine);
    engine.rootContext()->setContextProperty(QStringLiteral("HeimatCompanion"), &heimatCompanion);
    engine.rootContext()->setContextProperty(QStringLiteral("TrashBackup"), &trashBackup);
    engine.rootContext()->setContextProperty(QStringLiteral("I18n"), &sprachDienst);
    engine.rootContext()->setContextProperty(QStringLiteral("OsTools"), &osTools);
    engine.rootContext()->setContextProperty(QStringLiteral("UiInspector"), &uiInspector);

    const QUrl url(QStringLiteral("qrc:/MainStage.qml"));
    QObject::connect(
        &engine,
        &QQmlApplicationEngine::objectCreated,
        &app,
        [url, &displayPolkit](QObject* obj, const QUrl& objUrl) {
            if (!obj && url == objUrl) {
                QCoreApplication::exit(-1);
                return;
            }
            if (obj) {
                if (auto* win = obj->findChild<QQuickWindow*>(QStringLiteral("mxMainWindow"))) {
                    displayPolkit.attachMainWindow(win);
                } else if (auto* directWin = qobject_cast<QQuickWindow*>(obj)) {
                    displayPolkit.attachMainWindow(directWin);
                }
            }
        },
        Qt::QueuedConnection
    );
    engine.load(url);

    return app.exec();
}

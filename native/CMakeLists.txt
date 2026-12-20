cmake_minimum_required(VERSION 3.22)
project(matrixel-native VERSION 2.38.1 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_AUTOMOC ON)
set(CMAKE_AUTORCC ON)

find_package(Qt6 REQUIRED COMPONENTS Core Gui Quick QuickControls2 QuickDialogs2 WaylandCompositor DBus Network Sql)

add_executable(matrixel-native
    src/main.cpp
    src/ui/MxDesignTokens.hpp
    src/ui/MxDesignCatalog.cpp
    src/ui/MxDesignEngine.hpp
    src/ui/MxDesignEngine.cpp
    src/core/MxUmschichtungsController.hpp
    src/core/MxUmschichtungsController.cpp
    src/compositor/MxWaylandAppLauncher.hpp
    src/compositor/MxWaylandAppLauncher.cpp
    src/terminal/MxPtyTerminal.hpp
    src/terminal/MxPtyTerminal.cpp
    src/cockpit/MxSystemCockpit.hpp
    src/cockpit/MxSystemCockpit.cpp
    src/files/MxFileManager.hpp
    src/files/MxFileManager.cpp
    src/desktop/OsFensterZonenPhysik.hpp
    src/desktop/OsFensterZonenPhysik.cpp
    src/os/MxMiniSdkBridge.hpp
    src/os/MxMiniSdkBridge.cpp
    src/desktop/OsDesktopGridEngine.hpp
    src/desktop/OsDesktopGridEngine.cpp
    src/window/MxWindowConfig.cpp
    src/window/MxWindowBase.cpp
    src/window/MxWindowBaseDrag.cpp
    src/window/MxWindowTypes.cpp
    src/ui/MxIconRowBase.cpp
    src/ui/MxStripChartBase.hpp
    src/ui/MxStripChartBase.cpp
    src/os/MxPersonalOsAdapter.cpp
    src/os/MxStageZoneNavigator.cpp
    src/os/MxLauflichtMagnet.cpp
    src/compositor/MxWaylandSurfaceHub.cpp
    src/desktop/OsDesktopGridPuzzle.cpp
    src/desktop/OsDesktopPuzzleSolver.cpp
    src/vault/MxSqliteVault.hpp
    src/vault/MxSqliteVault.cpp
    src/vault/MxSqliteVaultFolders.cpp
    src/vault/MxLocalVaultChatImporter.hpp
    src/vault/MxLocalVaultChatImporter.cpp
    src/easel/MxEaselEngine.hpp
    src/easel/MxEaselEngine.cpp
    src/ai/MxChatModels.hpp
    src/ai/MxChatModels.cpp
    src/ai/MxNativeModelCatalog.hpp
    src/ai/MxNativeModelCatalog.cpp
    src/ai/MxModelSelectorBase.cpp
    src/ai/MxNativeModelSlots.cpp
    src/ai/MxStreamProviders.hpp
    src/ai/MxStreamProviders.cpp
    src/ai/MxNativeAiEngine.hpp
    src/ai/MxNativeAiEngine.cpp
    src/ai/MxNativeAiSidebarActions.cpp
    src/memory/MxMemoryEngine.hpp
    src/memory/MxMemoryEngine.cpp
    src/memory/MxMemoryEngineDbSync.cpp
    src/ai/MxHausBibliothekarEngine.hpp
    src/ai/MxHausBibliothekarEngine.cpp
    src/ai/MxDocumentExporter.hpp
    src/ai/MxDocumentExporter.cpp
    src/ai/MxConferenceEngine.hpp
    src/ai/MxConferenceEngine.cpp
    src/sketch/MxSketchStudio.hpp
    src/sketch/MxSketchStudio.cpp
    src/sync/MxNotesAndSyncEngine.hpp
    src/sync/MxNotesAndSyncEngine.cpp
    src/os/MxDisplayAndPolkit.hpp
    src/os/MxDisplayAndPolkit.cpp
    src/os/MxVoiceAndTigerente.hpp
    src/os/MxVoiceAndTigerente.cpp
    src/os/MxSettingsEngine.hpp
    src/os/MxSettingsEngine.cpp
    src/os/MxSettingsEngineNetworkRooms.cpp
    src/os/MxSystemVaultAndMigration.hpp
    src/os/MxSystemVaultAndMigration.cpp
    src/os/MxOrchesterKatalog.hpp
    src/os/MxOrchesterKatalog.cpp
    src/os/MxTrashAndBackupEngine.hpp
    src/os/MxTrashAndBackupEngine.cpp
    src/orchester/MxOrchesterAndZoellner.hpp
    src/orchester/MxOrchesterAndZoellner.cpp
    src/i18n/MxSprachDienst.hpp
    src/i18n/MxSprachDienst.cpp
    src/tools/MxOsToolsEngine.hpp
    src/tools/MxOsToolsEngine.cpp
    qml/qml.qrc
)

target_include_directories(matrixel-native PRIVATE src)
target_compile_options(matrixel-native PRIVATE -Wall -Wextra -Werror=return-type -O2)

target_link_libraries(matrixel-native PRIVATE
    Qt6::Core
    Qt6::Gui
    Qt6::Quick
    Qt6::QuickControls2
    Qt6::QuickDialogs2
    Qt6::WaylandCompositor
    Qt6::DBus
    Qt6::Network
    Qt6::Sql
    util
)

cmake_minimum_required(VERSION 3.22)
project(matrixel-native VERSION 2.42.3 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_RUNTIME_OUTPUT_DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}/bin")
set(CMAKE_AUTOMOC ON)
set(CMAKE_AUTORCC ON)

if(NOT DEFINED CMAKE_PREFIX_PATH AND EXISTS "$ENV{HOME}/Qt/6.8.3/gcc_64")
    set(CMAKE_PREFIX_PATH "$ENV{HOME}/Qt/6.8.3/gcc_64")
endif()

find_package(Qt6 REQUIRED COMPONENTS Core Gui Quick QuickControls2 QuickDialogs2 WaylandCompositor DBus Network Sql Svg)
find_package(ZLIB REQUIRED)

get_target_property(_qt6_core_loc Qt6::Core IMPORTED_LOCATION)
if(NOT _qt6_core_loc)
    get_target_property(_qt6_core_loc Qt6::Core IMPORTED_LOCATION_RELEASE)
endif()
if(_qt6_core_loc)
    get_filename_component(_qt6_lib_dir "${_qt6_core_loc}" DIRECTORY)
    set(CMAKE_BUILD_RPATH "${_qt6_lib_dir}")
    set(CMAKE_INSTALL_RPATH "${_qt6_lib_dir}")
    set(CMAKE_BUILD_WITH_INSTALL_RPATH ON)
endif()

add_library(mx_core STATIC
    core/MxSqlite3Api.cpp
    core/MxCoreJson.cpp
    core/MxCoreCrypto.cpp
    core/MxCoreSchemaV3.cpp
    core/MxCoreHubStore.cpp
    core/MxCoreSyncEngine.cpp
    core/MxCoreSyncLock.cpp
    core/MxCoreBlockMover.cpp
    core/MxCoreMigrationV3.cpp
    core/MxCoreCalendarMemorySchema.cpp
    core/MxCoreCalendarMemoryMigration.cpp
)
target_include_directories(mx_core PUBLIC core)
target_compile_options(mx_core PRIVATE -Wall -Wextra -Werror=return-type -O2)
target_link_libraries(mx_core PUBLIC ${CMAKE_DL_LIBS})


add_executable(matrixel-native
    src/main.cpp
    src/ui/MxHardwareProfile.hpp
    src/ui/MxHardwareProfile.cpp
    src/ui/MxFontRegistry.hpp
    src/ui/MxFontRegistry.cpp
    src/ui/MxFontRegistryState.cpp
    src/ui/MxSvgRasterizer.hpp
    src/ui/MxSvgRasterizer.cpp
    src/ui/MxIconRegistry.hpp
    src/ui/MxIconRegistry.cpp
    src/ui/MxIconImageProvider.hpp
    src/ui/MxIconImageProvider.cpp
    src/ui/MxZipArchive.hpp
    src/ui/MxZipArchive.cpp
    src/ui/MxSoundEngine.hpp
    src/ui/MxSoundEngine.cpp
    src/ui/MxDesignTokens.hpp
    src/ui/MxDesignCatalog.cpp
    src/ui/MxDesignEngine.hpp
    src/ui/MxDesignEngine.cpp
    src/ui/MxDesignEngineBackdrop.cpp
    src/ui/MxDesignEngineCustom.cpp
    src/ui/MxDesignHotReload.cpp
    src/ui/MxThemeArchive.cpp
    src/ui/MxSpellChecker.cpp
    src/ui/MxUiInspector.hpp
    src/ui/MxUiInspector.cpp
    src/ui/MxUiInspectorRenderer.cpp
    src/ui/MxUiInspectorDolmetscher.cpp
    src/ui/MxUiInspectorEvents.cpp
    src/memory/MxMemorySuperCompress.cpp
    src/memory/MxMemoryLlmCurator.hpp
    src/memory/MxMemoryLlmCurator.cpp
    src/ui/MxPatternImageProvider.hpp
    src/ui/MxPatternImageProvider.cpp
    src/ui/MxPaletteSynthesizer.hpp
    src/ui/MxPaletteSynthesizer.cpp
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
    src/files/MxFileGalleryScanner.cpp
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
    src/os/MxSuperDeckController.hpp
    src/os/MxSuperDeckController.cpp
    src/os/MxSuperDeckInstantCards.cpp
    src/compositor/MxWaylandSurfaceHub.cpp
    src/desktop/OsDesktopGridPuzzle.cpp
    src/desktop/OsDesktopGridPartner.cpp
    src/desktop/OsDesktopGridDocking.cpp
    src/desktop/OsDesktopGridTandem.cpp
    src/desktop/OsDesktopPuzzleSolver.cpp
    src/vault/MxUnifiedSqliteDriver.hpp
    src/vault/MxUnifiedSqliteDriver.cpp
    src/vault/MxSqliteVault.hpp
    src/vault/MxSqliteVaultSchema.hpp
    src/vault/MxSqliteVaultSchema.cpp
    src/vault/MxTrueTimeEngine.hpp
    src/vault/MxTrueTimeEngine.cpp
    src/vault/MxSqliteVault.cpp
    src/vault/MxSqliteVaultMemory.cpp
    src/vault/MxSqliteVaultFolders.cpp
    src/vault/MxSqliteVaultSplitExport.cpp
    src/vault/MxSqliteVaultAttachmentParse.cpp
    src/vault/MxSqliteVaultKnowledge.cpp
    src/vault/MxSqliteVaultV3Ops.cpp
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
    src/ai/MxStreamProvidersCloud.cpp
    src/ai/MxNativeToolAgent.hpp
    src/ai/MxNativeToolAgent.cpp
    src/ai/MxNativeAiEngine.hpp
    src/ai/MxNativeAiEngine.cpp
    src/ai/MxNativeAiTurnRunner.cpp
    src/ai/MxNativeAiComposerCockpit.cpp
    src/ai/MxUniversalAttachmentDecoder.hpp
    src/ai/MxUniversalAttachmentDecoder.cpp
    src/ai/MxLocalWebResearcher.cpp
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
    src/ai/MxHeimatCompanionEngine.hpp
    src/ai/MxHeimatCompanionEngine.cpp
    src/ai/MxHeimatCompanionSpeechAndTurn.cpp
    src/sketch/MxSketchStudio.hpp
    src/sketch/MxSketchStudio.cpp
    src/sketch/MxSketchImageAndCrop.cpp
    src/sync/MxNotesAndSyncEngine.hpp
    src/sync/MxNotesAndSyncEngine.cpp
    src/sync/MxNotesAttachments.cpp
    src/sync/MxE2eeBlockCipher.hpp
    src/sync/MxE2eeBlockCipher.cpp
    src/sync/MxNotesBoardMutations.cpp
    src/sync/MxCoreNativeSyncClient.hpp
    src/sync/MxCoreNativeSyncClient.cpp
    src/os/MxDisplayAndPolkit.hpp
    src/os/MxDisplayAndPolkit.cpp
    src/os/MxVoiceAndTigerente.hpp
    src/os/MxVoiceAndTigerente.cpp
    src/os/MxVoiceStudio.cpp
    src/config/MxRootBroker.hpp
    src/config/MxRootBroker.cpp
    src/config/MxConfigSchema.hpp
    src/config/MxConfigSchema.cpp
    src/config/MxConfigSnapshotStore.hpp
    src/config/MxConfigSnapshotStore.cpp
    src/config/MxConfigEngine.hpp
    src/config/MxConfigEngine.cpp
    src/os/MxSettingsEngine.hpp
    src/os/MxSettingsEngine.cpp
    src/os/MxSettingsEngineNetworkRooms.cpp
    src/os/MxSettingsEngineE2eeSeals.cpp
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

target_include_directories(matrixel-native PRIVATE src core)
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
    Qt6::Svg
    ZLIB::ZLIB
    mx_core
    util
    ${CMAKE_DL_LIBS}
)

add_custom_command(TARGET matrixel-native POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E make_directory "${CMAKE_SOURCE_DIR}/bin"
    COMMAND ${CMAKE_COMMAND} -E copy_if_different "$<TARGET_FILE:matrixel-native>" "${CMAKE_SOURCE_DIR}/bin/matrixel-native"
    COMMENT "Synchronisiere matrixel-native nach native/bin"
)

target_compile_definitions(matrixel-native PRIVATE MATRIXEL_NATIVE_VERSION="${PROJECT_VERSION}")

install(DIRECTORY share/ DESTINATION share/matrixel)

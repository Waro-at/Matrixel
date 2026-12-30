cmake_minimum_required(VERSION 3.22.1)
project(mx_core_jni LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)

set(MX_CORE_DIR "${CMAKE_CURRENT_SOURCE_DIR}/../../../../../native/core")

add_library(sqlite3_static STATIC
    "${MX_CORE_DIR}/third_party/sqlite3/sqlite3.c"
)
target_compile_definitions(sqlite3_static PRIVATE
    SQLITE_THREADSAFE=1
    SQLITE_ENABLE_FTS5
    SQLITE_ENABLE_JSON1
    SQLITE_DEFAULT_WAL_SYNCHRONOUS=1
)
target_include_directories(sqlite3_static PUBLIC
    "${MX_CORE_DIR}/third_party/sqlite3"
)

add_library(mx_core_jni SHARED
    MxCoreJniBridge.cpp
    "${MX_CORE_DIR}/MxSqlite3Api.cpp"
    "${MX_CORE_DIR}/MxCoreJson.cpp"
    "${MX_CORE_DIR}/MxCoreCrypto.cpp"
    "${MX_CORE_DIR}/MxCorePortableCrypto.cpp"
    "${MX_CORE_DIR}/MxCorePortableX25519.cpp"
    "${MX_CORE_DIR}/MxCoreSchemaV3.cpp"
    "${MX_CORE_DIR}/MxCoreCalendarMemorySchema.cpp"
    "${MX_CORE_DIR}/MxCoreSyncEngine.cpp"
    "${MX_CORE_DIR}/MxCoreMobileVaultRead.cpp"
    "${MX_CORE_DIR}/MxCoreMobileVaultWrite.cpp"
    "${MX_CORE_DIR}/MxCoreMobileVaultBoardSearch.cpp"
    "${MX_CORE_DIR}/MxCoreMobileVaultBoardSync.cpp"
)

target_compile_definitions(mx_core_jni PRIVATE
    MX_STATIC_SQLITE3=1
    MX_SQLITE_STATIC_LINK=1
    MX_PORTABLE_CRYPTO=1
    MX_USE_PORTABLE_CRYPTO=1
)

target_include_directories(mx_core_jni PRIVATE
    "${MX_CORE_DIR}"
    "${MX_CORE_DIR}/third_party/sqlite3"
)

find_library(log-lib log)
target_link_libraries(mx_core_jni PRIVATE sqlite3_static ${log-lib})

# Android 15/16 16-KB Page-Size Kompatibilitaet
target_link_options(mx_core_jni PRIVATE "-Wl,-z,max-page-size=16384")

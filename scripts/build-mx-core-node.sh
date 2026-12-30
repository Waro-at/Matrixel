#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="${ROOT_DIR}/native/bin"
mkdir -p "${OUT_DIR}"

NODE_INC="/usr/include/node"
if [ ! -f "${NODE_INC}/node_api.h" ]; then
  NODE_INC="$(find /usr/include -name node_api.h -printf '%h\n' 2>/dev/null | head -n 1)"
fi

g++ -std=c++20 -O2 -fPIC -shared \
  -Wall -Wextra -Werror \
  -I"${NODE_INC}" \
  -I"${ROOT_DIR}/native/core" \
  "${ROOT_DIR}/native/core/MxSqlite3Api.cpp" \
  "${ROOT_DIR}/native/core/MxCoreJson.cpp" \
  "${ROOT_DIR}/native/core/MxCoreCrypto.cpp" \
  "${ROOT_DIR}/native/core/MxCoreSchemaV3.cpp" \
  "${ROOT_DIR}/native/core/MxCoreHubStore.cpp" \
  "${ROOT_DIR}/native/core/MxCoreSyncEngine.cpp" \
  "${ROOT_DIR}/native/core/MxCoreSyncLock.cpp" \
  "${ROOT_DIR}/native/core/MxCoreBlockMover.cpp" \
  "${ROOT_DIR}/native/core/MxCoreMigrationV3.cpp" \
  "${ROOT_DIR}/native/core/MxCoreCalendarMemorySchema.cpp" \
  "${ROOT_DIR}/native/core/MxCoreCalendarMemoryMigration.cpp" \
  "${ROOT_DIR}/native/core/napi/MxCoreNapiSqlBridge.cpp" \
  "${ROOT_DIR}/native/core/napi/MxCoreNapiAddon.cpp" \
  -ldl -lpthread \
  -o "${OUT_DIR}/mx_core.node.tmp"
mv -f "${OUT_DIR}/mx_core.node.tmp" "${OUT_DIR}/mx_core.node"

echo "[mx_core] Built ${OUT_DIR}/mx_core.node ($(du -h "${OUT_DIR}/mx_core.node" | cut -f1))"

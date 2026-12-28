#pragma once

#include "MxSqlite3Api.hpp"
#include <cstdint>
#include <string>
#include <string_view>
#include <vector>

namespace mx::core {

struct BlockMoveResult {
    bool ok = false;
    std::string batchId;
    std::string targetChatId;
    int64_t movedCount = 0;
    std::string error;
};

class MxCoreBlockMover {
public:
    // 1. Nachrichten-Bloecke (Mensch + 1..N KI-Antworten) ohne Text-Kopie per ID-Aenderung
    //    unter Beibehaltung von block_timestamp_ms in einen anderen Chat verschieben
    static BlockMoveResult moveBlocksToChat(MxSqlDb& db,
                                            const std::vector<std::string>& blockIds,
                                            std::string_view targetChatId,
                                            std::string_view operationMode = "manual_move",
                                            std::string_view description = {});

    // 2. Verschiebung mit 1 Klick vollstaendig rueckgaengig machen (inkl. altem komp_block_id)
    static bool undoMoveBatch(MxSqlDb& db, std::string_view batchId);

    // 3. Ausgewaehlte Bloecke in einen frisch angelegten Chat im selben Ordner/Raum auslagern
    static BlockMoveResult splitBlocksIntoNewChat(MxSqlDb& db,
                                                  std::string_view sourceChatId,
                                                  const std::vector<std::string>& blockIds,
                                                  std::string_view newChatTitle);
};

} // namespace mx::core

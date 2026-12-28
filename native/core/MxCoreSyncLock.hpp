#pragma once

#include <string>
#include <string_view>

namespace mx::core {

/**
 * Kernel-gestuetztes Single-Sync-Lock (POSIX flock + O_CLOEXEC) pro lokaler SQLite-Datei.
 *
 * Architektur-Garantie:
 * 1. Leader-Lock (<dbPath>.sync-leader.lock):
 *    Wird von matrixel-native ab Start gehalten. Solange dieser Kernel-flock aktiv ist,
 *    laesst ein paralleler Node-Server (matrixel.service) auf demselben PC seinen
 *    Hintergrund-Sync automatisch ruhen -> 0 Doppel-Sync, 0 FileWatcher-Ping-Pong.
 *    Beendet sich matrixel-native (auch bei SIGKILL), gibt der Linux-Kernel das Lock
 *    in 0 ms frei und matrixel.service uebernimmt nahtlos.
 *
 * 2. Run-Lock (<dbPath>.sync-run.lock):
 *    Serialisiert jeden einzelnen Sync-Durchlauf atomar, selbst bei manuellem Klick
 *    auf "Jetzt synchronisieren" in beiden Oberflaechen gleichzeitig.
 */
class MxSyncFileLock {
public:
    MxSyncFileLock() = default;
    ~MxSyncFileLock();

    MxSyncFileLock(const MxSyncFileLock&) = delete;
    MxSyncFileLock& operator=(const MxSyncFileLock&) = delete;

    MxSyncFileLock(MxSyncFileLock&& other) noexcept;
    MxSyncFileLock& operator=(MxSyncFileLock&& other) noexcept;

    bool tryAcquire(const std::string& lockFilePath, std::string_view ownerTag = {});
    void release();
    bool isHeld() const { return m_fd >= 0; }
    const std::string& lockPath() const { return m_path; }

    static bool isLockedByAnotherProcess(const std::string& lockFilePath);
    static std::string readHolderSummary(const std::string& lockFilePath);

    static std::string leaderLockPathForDb(const std::string& dbPath);
    static std::string runLockPathForDb(const std::string& dbPath);

private:
    int m_fd = -1;
    std::string m_path;
};

} // namespace mx::core

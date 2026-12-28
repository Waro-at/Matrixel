#include "MxCoreSyncLock.hpp"

#if defined(__unix__) || defined(__APPLE__)
#include <cerrno>
#include <cstring>
#include <fcntl.h>
#include <sys/file.h>
#include <sys/stat.h>
#include <unistd.h>
#endif

namespace mx::core {

MxSyncFileLock::~MxSyncFileLock() {
    release();
}

MxSyncFileLock::MxSyncFileLock(MxSyncFileLock&& other) noexcept
    : m_fd(other.m_fd), m_path(std::move(other.m_path)) {
    other.m_fd = -1;
    other.m_path.clear();
}

MxSyncFileLock& MxSyncFileLock::operator=(MxSyncFileLock&& other) noexcept {
    if (this != &other) {
        release();
        m_fd = other.m_fd;
        m_path = std::move(other.m_path);
        other.m_fd = -1;
        other.m_path.clear();
    }
    return *this;
}

bool MxSyncFileLock::tryAcquire(const std::string& lockFilePath, std::string_view ownerTag) {
    if (lockFilePath.empty()) return false;
    if (m_fd >= 0 && m_path == lockFilePath) {
        return true; // Bereits von dieser Instanz gehalten -> atomar behalten
    }
    release();

#if defined(__unix__) || defined(__APPLE__)
    int flags = O_CREAT | O_RDWR;
#ifdef O_CLOEXEC
    flags |= O_CLOEXEC;
#endif
    const int fd = ::open(lockFilePath.c_str(), flags, 0600);
    if (fd < 0) return false;

#ifndef O_CLOEXEC
    ::fcntl(fd, F_SETFD, FD_CLOEXEC);
#endif

    if (::flock(fd, LOCK_EX | LOCK_NB) != 0) {
        ::close(fd);
        return false;
    }

    // Diagnose-Metadaten schreiben (echte Wahrheit bleibt immer das Kernel-flock!)
    const std::string tag = ownerTag.empty() ? std::string("matrixel") : std::string(ownerTag);
    const std::string info = "pid=" + std::to_string(static_cast<long long>(::getpid())) +
                             " owner=" + tag + "\n";
    if (::ftruncate(fd, 0) == 0) {
        const ssize_t wr = ::pwrite(fd, info.data(), info.size(), 0);
        (void)wr;
    }

    m_fd = fd;
    m_path = lockFilePath;
    return true;
#else
    (void)ownerTag;
    m_fd = 1;
    m_path = lockFilePath;
    return true;
#endif
}

void MxSyncFileLock::release() {
#if defined(__unix__) || defined(__APPLE__)
    if (m_fd >= 0) {
        ::flock(m_fd, LOCK_UN);
        ::close(m_fd);
        m_fd = -1;
    }
#else
    m_fd = -1;
#endif
    m_path.clear();
}

bool MxSyncFileLock::isLockedByAnotherProcess(const std::string& lockFilePath) {
    if (lockFilePath.empty()) return false;
#if defined(__unix__) || defined(__APPLE__)
    int flags = O_RDWR;
#ifdef O_CLOEXEC
    flags |= O_CLOEXEC;
#endif
    const int fd = ::open(lockFilePath.c_str(), flags, 0600);
    if (fd < 0) {
        return false; // Lock-Datei existiert nicht -> kein aktiver Leader
    }
    if (::flock(fd, LOCK_EX | LOCK_NB) != 0) {
        const bool busy = (errno == EWOULDBLOCK || errno == EAGAIN);
        ::close(fd);
        return busy;
    }
    ::flock(fd, LOCK_UN);
    ::close(fd);
    return false;
#else
    return false;
#endif
}

std::string MxSyncFileLock::readHolderSummary(const std::string& lockFilePath) {
    if (lockFilePath.empty()) return {};
#if defined(__unix__) || defined(__APPLE__)
    int flags = O_RDONLY;
#ifdef O_CLOEXEC
    flags |= O_CLOEXEC;
#endif
    const int fd = ::open(lockFilePath.c_str(), flags);
    if (fd < 0) return {};
    char buf[256] = {0};
    const ssize_t n = ::pread(fd, buf, sizeof(buf) - 1, 0);
    ::close(fd);
    if (n <= 0) return {};
    std::string out(buf, static_cast<size_t>(n));
    while (!out.empty() && (out.back() == '\n' || out.back() == '\r' || out.back() == ' ')) {
        out.pop_back();
    }
    return out;
#else
    return {};
#endif
}

std::string MxSyncFileLock::leaderLockPathForDb(const std::string& dbPath) {
    return dbPath.empty() ? std::string() : (dbPath + ".sync-leader.lock");
}

std::string MxSyncFileLock::runLockPathForDb(const std::string& dbPath) {
    return dbPath.empty() ? std::string() : (dbPath + ".sync-run.lock");
}

} // namespace mx::core

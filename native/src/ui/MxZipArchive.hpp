#pragma once

#include <QByteArray>
#include <QString>
#include <vector>

namespace mx {

struct MxZipEntry {
    QString relativePath;
    QByteArray data;
};

class MxZipArchive {
public:
    static constexpr qint64 kMaxArchiveBytes = 32LL * 1024LL * 1024LL;          // 32 MB ZIP
    static constexpr qint64 kMaxSingleEntryBytes = 16LL * 1024LL * 1024LL;      // 16 MB Einzeldatei
    static constexpr qint64 kMaxTotalUncompressedBytes = 48LL * 1024LL * 1024LL;// 48 MB Gesamt-Entpackt
    static constexpr int kMaxEntries = 256;
    static constexpr qint64 kMaxCompressionRatio = 200;

    static bool isSafeRelativeAssetPath(const QString& rawPath, bool allowDirectorySlash = false, QString* outReason = nullptr);
    static bool isAllowedThemeAssetExtension(const QString& relativePath);

    static bool writeZip(const QString& zipFilePath,
                         const std::vector<MxZipEntry>& entries,
                         QString* outError = nullptr);

    static bool extractValidatedThemeZip(const QString& zipFilePath,
                                         const QString& destinationDir,
                                         QString* outError = nullptr);
};

} // namespace mx

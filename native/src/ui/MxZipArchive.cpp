#include "ui/MxZipArchive.hpp"

#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QSaveFile>
#include <QStringList>
#include <QtEndian>
#include <cstdint>
#include <cstring>
#include <zlib.h>

namespace mx {

namespace {

void appendU16LE(QByteArray& buf, uint16_t v) {
    uint16_t le = qToLittleEndian(v);
    buf.append(reinterpret_cast<const char*>(&le), sizeof(le));
}

void appendU32LE(QByteArray& buf, uint32_t v) {
    uint32_t le = qToLittleEndian(v);
    buf.append(reinterpret_cast<const char*>(&le), sizeof(le));
}

uint16_t readU16LE(const uchar* p) {
    uint16_t v = 0;
    std::memcpy(&v, p, sizeof(v));
    return qFromLittleEndian(v);
}

uint32_t readU32LE(const uchar* p) {
    uint32_t v = 0;
    std::memcpy(&v, p, sizeof(v));
    return qFromLittleEndian(v);
}

bool deflateRawZip(const QByteArray& input, QByteArray& output) {
    output.clear();
    if (input.isEmpty()) return true;

    z_stream zs {};
    if (deflateInit2(&zs, Z_DEFAULT_COMPRESSION, Z_DEFLATED, -MAX_WBITS, 8, Z_DEFAULT_STRATEGY) != Z_OK) {
        return false;
    }
    zs.next_in = reinterpret_cast<Bytef*>(const_cast<char*>(input.constData()));
    zs.avail_in = static_cast<uInt>(input.size());

    char chunk[32768];
    int ret = Z_OK;
    do {
        zs.next_out = reinterpret_cast<Bytef*>(chunk);
        zs.avail_out = sizeof(chunk);
        ret = deflate(&zs, Z_FINISH);
        if (ret == Z_STREAM_ERROR) {
            deflateEnd(&zs);
            return false;
        }
        const int have = static_cast<int>(sizeof(chunk)) - static_cast<int>(zs.avail_out);
        if (have > 0) output.append(chunk, have);
    } while (ret != Z_STREAM_END);

    deflateEnd(&zs);
    return true;
}

bool inflateRawZipBounded(const uchar* compPtr,
                          uint32_t compSize,
                          uint32_t expectedUncompSize,
                          qint64 remainingTotalBudget,
                          QByteArray& outData,
                          QString* outError) {
    outData.clear();
    outData.reserve(static_cast<qsizetype>(std::min<uint32_t>(expectedUncompSize, 1024U * 1024U)));

    z_stream zs {};
    if (inflateInit2(&zs, -MAX_WBITS) != Z_OK) {
        if (outError) *outError = QStringLiteral("zlib inflateInit2 fehlgeschlagen");
        return false;
    }
    zs.next_in = const_cast<Bytef*>(reinterpret_cast<const Bytef*>(compPtr));
    zs.avail_in = static_cast<uInt>(compSize);

    char chunk[32768];
    int ret = Z_OK;
    while (ret != Z_STREAM_END) {
        zs.next_out = reinterpret_cast<Bytef*>(chunk);
        zs.avail_out = sizeof(chunk);
        ret = inflate(&zs, Z_NO_FLUSH);
        if (ret != Z_OK && ret != Z_STREAM_END) {
            inflateEnd(&zs);
            if (outError) *outError = QStringLiteral("Korrupter Deflate-Datenstrom im Archiv");
            return false;
        }
        const int have = static_cast<int>(sizeof(chunk)) - static_cast<int>(zs.avail_out);
        if (have > 0) {
            if (outData.size() + have > MxZipArchive::kMaxSingleEntryBytes
                || outData.size() + have > remainingTotalBudget
                || static_cast<uint64_t>(outData.size() + have) > static_cast<uint64_t>(expectedUncompSize)) {
                inflateEnd(&zs);
                if (outError) *outError = QStringLiteral("Zip-Bomb-Schutz hat Entpacken gestoppt (Größenlimit überschritten)");
                return false;
            }
            outData.append(chunk, have);
        }
        if (ret != Z_STREAM_END && zs.avail_in == 0 && zs.avail_out == sizeof(chunk)) {
            inflateEnd(&zs);
            if (outError) *outError = QStringLiteral("Unvollständiger Deflate-Block im Archiv");
            return false;
        }
    }
    inflateEnd(&zs);

    if (static_cast<uint32_t>(outData.size()) != expectedUncompSize) {
        if (outError) *outError = QStringLiteral("Entpackte Dateigröße weicht vom ZIP-Header ab");
        return false;
    }
    return true;
}

} // namespace

bool MxZipArchive::isSafeRelativeAssetPath(const QString& rawPath, bool allowDirectorySlash, QString* outReason) {
    if (rawPath.isEmpty()) {
        if (outReason) *outReason = QStringLiteral("Leerer Archivpfad");
        return false;
    }
    for (QChar ch : rawPath) {
        if (ch.unicode() < 0x20 || ch == QLatin1Char('\\') || ch == QLatin1Char(':')) {
            if (outReason) *outReason = QStringLiteral("Ungültige Pfadzeichen oder Backslash im Archiv (%1)").arg(rawPath);
            return false;
        }
    }
    if (rawPath.startsWith(QLatin1Char('/')) || rawPath.startsWith(QLatin1Char('~'))) {
        if (outReason) *outReason = QStringLiteral("Absoluter Pfad im Archiv blockiert (%1)").arg(rawPath);
        return false;
    }

    QString trimmed = rawPath;
    if (allowDirectorySlash && trimmed.endsWith(QLatin1Char('/'))) {
        trimmed.chop(1);
        if (trimmed.isEmpty()) return true;
    } else if (trimmed.endsWith(QLatin1Char('/'))) {
        if (outReason) *outReason = QStringLiteral("Unerwarteter Ordner-Slash für Datei (%1)").arg(rawPath);
        return false;
    }

    const QStringList parts = trimmed.split(QLatin1Char('/'), Qt::KeepEmptyParts);
    if (parts.isEmpty() || parts.size() > 8) {
        if (outReason) *outReason = QStringLiteral("Unzulässige Verzeichnistiefe im Archiv (%1)").arg(rawPath);
        return false;
    }
    for (const QString& seg : parts) {
        if (seg.isEmpty() || seg == QLatin1String(".") || seg == QLatin1String("..")) {
            if (outReason) *outReason = QStringLiteral("Path-Traversal im Archiv blockiert (%1)").arg(rawPath);
            return false;
        }
    }
    return true;
}

bool MxZipArchive::isAllowedThemeAssetExtension(const QString& relativePath) {
    const QString ext = QFileInfo(relativePath).suffix().toLower();
    static const QStringList kAllowed = {
        QStringLiteral("json"), QStringLiteral("svg"), QStringLiteral("png"),
        QStringLiteral("webp"), QStringLiteral("jpg"), QStringLiteral("jpeg"),
        QStringLiteral("ttf"),  QStringLiteral("otf"), QStringLiteral("wav"),
        QStringLiteral("md")
    };
    return kAllowed.contains(ext);
}

bool MxZipArchive::writeZip(const QString& zipFilePath,
                            const std::vector<MxZipEntry>& entries,
                            QString* outError) {
    if (entries.empty() || static_cast<int>(entries.size()) > kMaxEntries) {
        if (outError) *outError = QStringLiteral("Ungültige Dateianzahl für .mxtheme Export");
        return false;
    }

    struct CdRecord {
        QByteArray utf8Name;
        uint16_t method {0};
        uint32_t crc {0};
        uint32_t compSize {0};
        uint32_t uncompSize {0};
        uint32_t localOffset {0};
    };

    QByteArray archiveBytes;
    std::vector<CdRecord> cdRecords;
    cdRecords.reserve(entries.size());

    for (const MxZipEntry& e : entries) {
        QString reason;
        if (!isSafeRelativeAssetPath(e.relativePath, false, &reason)) {
            if (outError) *outError = reason;
            return false;
        }
        if (e.data.size() > kMaxSingleEntryBytes) {
            if (outError) *outError = QStringLiteral("Datei zu groß für .mxtheme: %1").arg(e.relativePath);
            return false;
        }

        const QByteArray utf8Name = e.relativePath.toUtf8();
        const uint32_t uncompSize = static_cast<uint32_t>(e.data.size());
        uLong crcVal = ::crc32(0L, Z_NULL, 0);
        if (uncompSize > 0) {
            crcVal = ::crc32(crcVal, reinterpret_cast<const Bytef*>(e.data.constData()), uncompSize);
        }

        QByteArray compBytes;
        uint16_t method = 0;
        if (uncompSize > 0) {
            if (deflateRawZip(e.data, compBytes) && compBytes.size() < e.data.size()) {
                method = 8; // Deflate
            } else {
                compBytes = e.data;
                method = 0; // Store
            }
        }

        CdRecord rec;
        rec.utf8Name = utf8Name;
        rec.method = method;
        rec.crc = static_cast<uint32_t>(crcVal);
        rec.compSize = static_cast<uint32_t>(compBytes.size());
        rec.uncompSize = uncompSize;
        rec.localOffset = static_cast<uint32_t>(archiveBytes.size());
        cdRecords.push_back(rec);

        // Local File Header (PK\x03\x04)
        appendU32LE(archiveBytes, 0x04034b50U);
        appendU16LE(archiveBytes, 20);      // Version needed (2.0)
        appendU16LE(archiveBytes, 0x0800U); // UTF-8 filename flag
        appendU16LE(archiveBytes, rec.method);
        appendU16LE(archiveBytes, 0);       // Mod time
        appendU16LE(archiveBytes, 0x599EU); // Mod date (2026)
        appendU32LE(archiveBytes, rec.crc);
        appendU32LE(archiveBytes, rec.compSize);
        appendU32LE(archiveBytes, rec.uncompSize);
        appendU16LE(archiveBytes, static_cast<uint16_t>(utf8Name.size()));
        appendU16LE(archiveBytes, 0);       // Extra len
        archiveBytes.append(utf8Name);
        archiveBytes.append(compBytes);
    }

    const uint32_t cdStartOffset = static_cast<uint32_t>(archiveBytes.size());
    for (const CdRecord& rec : cdRecords) {
        appendU32LE(archiveBytes, 0x02014b50U);
        appendU16LE(archiveBytes, 0x0314U); // UNIX + 2.0
        appendU16LE(archiveBytes, 20);
        appendU16LE(archiveBytes, 0x0800U); // UTF-8
        appendU16LE(archiveBytes, rec.method);
        appendU16LE(archiveBytes, 0);
        appendU16LE(archiveBytes, 0x599EU);
        appendU32LE(archiveBytes, rec.crc);
        appendU32LE(archiveBytes, rec.compSize);
        appendU32LE(archiveBytes, rec.uncompSize);
        appendU16LE(archiveBytes, static_cast<uint16_t>(rec.utf8Name.size()));
        appendU16LE(archiveBytes, 0); // Extra
        appendU16LE(archiveBytes, 0); // Comment
        appendU16LE(archiveBytes, 0); // Disk start
        appendU16LE(archiveBytes, 0); // Internal attr
        appendU32LE(archiveBytes, 0100644U << 16); // Regular file 0644
        appendU32LE(archiveBytes, rec.localOffset);
        archiveBytes.append(rec.utf8Name);
    }
    const uint32_t cdByteSize = static_cast<uint32_t>(archiveBytes.size()) - cdStartOffset;

    // End of Central Directory (PK\x05\x06)
    appendU32LE(archiveBytes, 0x06054b50U);
    appendU16LE(archiveBytes, 0);
    appendU16LE(archiveBytes, 0);
    appendU16LE(archiveBytes, static_cast<uint16_t>(cdRecords.size()));
    appendU16LE(archiveBytes, static_cast<uint16_t>(cdRecords.size()));
    appendU32LE(archiveBytes, cdByteSize);
    appendU32LE(archiveBytes, cdStartOffset);
    appendU16LE(archiveBytes, 0);

    QDir().mkpath(QFileInfo(zipFilePath).absolutePath());
    QSaveFile sf(zipFilePath);
    if (!sf.open(QIODevice::WriteOnly)) {
        if (outError) *outError = QStringLiteral("Konnte .mxtheme Zieldatei nicht öffnen");
        return false;
    }
    sf.write(archiveBytes);
    if (!sf.commit()) {
        if (outError) *outError = QStringLiteral("Atomares Speichern von .mxtheme fehlgeschlagen");
        return false;
    }
    return true;
}

bool MxZipArchive::extractValidatedThemeZip(const QString& zipFilePath,
                                            const QString& destinationDir,
                                            QString* outError) {
    QFile f(zipFilePath);
    if (!f.exists() || f.size() < 22 || f.size() > kMaxArchiveBytes) {
        if (outError) *outError = QStringLiteral("Ungültige oder zu große .mxtheme Archivdatei");
        return false;
    }
    if (!f.open(QIODevice::ReadOnly)) {
        if (outError) *outError = QStringLiteral(".mxtheme Datei konnte nicht gelesen werden");
        return false;
    }

    const QByteArray raw = f.readAll();
    const uint64_t totalLen = static_cast<uint64_t>(raw.size());
    const auto* bytes = reinterpret_cast<const uchar*>(raw.constData());

    if (totalLen < 22 || (readU32LE(bytes) != 0x04034b50U && readU32LE(bytes) != 0x06054b50U)) {
        if (outError) *outError = QStringLiteral("Keine gültige ZIP/.mxtheme Signatur");
        return false;
    }

    // EOCD rückwärts suchen (max. 65535 Bytes Kommentar + 22 Bytes EOCD)
    int64_t eocdPos = -1;
    const int64_t minSearch = std::max<int64_t>(0, static_cast<int64_t>(totalLen) - 65557);
    for (int64_t pos = static_cast<int64_t>(totalLen) - 22; pos >= minSearch; --pos) {
        if (readU32LE(bytes + pos) == 0x06054b50U) {
            const uint16_t commentLen = readU16LE(bytes + pos + 20);
            if (static_cast<uint64_t>(pos + 22 + commentLen) == totalLen) {
                eocdPos = pos;
                break;
            }
        }
    }
    if (eocdPos < 0) {
        if (outError) *outError = QStringLiteral("Korruptes ZIP-Archiv (Central Directory Ende fehlt)");
        return false;
    }

    const uint16_t diskNo = readU16LE(bytes + eocdPos + 4);
    const uint16_t cdDisk = readU16LE(bytes + eocdPos + 6);
    const uint16_t entryCount = readU16LE(bytes + eocdPos + 10);
    const uint32_t cdSize = readU32LE(bytes + eocdPos + 12);
    const uint32_t cdOffset = readU32LE(bytes + eocdPos + 16);

    if (diskNo != 0 || cdDisk != 0 || entryCount == 0 || entryCount > kMaxEntries) {
        if (outError) *outError = QStringLiteral("Unzulässige Eintragsanzahl im .mxtheme Archiv (%1)").arg(entryCount);
        return false;
    }
    if (static_cast<uint64_t>(cdOffset) + static_cast<uint64_t>(cdSize) > static_cast<uint64_t>(eocdPos)) {
        if (outError) *outError = QStringLiteral("Korruptes Central Directory im .mxtheme Archiv");
        return false;
    }

    std::vector<MxZipEntry> unpackedEntries;
    unpackedEntries.reserve(entryCount);
    qint64 totalUnpackedBytes = 0;
    uint64_t cursor = cdOffset;

    for (uint16_t i = 0; i < entryCount; ++i) {
        if (cursor + 46 > static_cast<uint64_t>(cdOffset) + cdSize || readU32LE(bytes + cursor) != 0x02014b50U) {
            if (outError) *outError = QStringLiteral("Beschädigter Central-Directory-Eintrag #%1").arg(i);
            return false;
        }
        const uint16_t flags = readU16LE(bytes + cursor + 8);
        const uint16_t method = readU16LE(bytes + cursor + 10);
        const uint32_t expectedCrc = readU32LE(bytes + cursor + 16);
        const uint32_t compSize = readU32LE(bytes + cursor + 20);
        const uint32_t uncompSize = readU32LE(bytes + cursor + 24);
        const uint16_t nameLen = readU16LE(bytes + cursor + 28);
        const uint16_t extraLen = readU16LE(bytes + cursor + 30);
        const uint16_t commentLen = readU16LE(bytes + cursor + 32);
        const uint32_t extAttr = readU32LE(bytes + cursor + 38);
        const uint32_t localOffset = readU32LE(bytes + cursor + 42);

        if (cursor + 46 + nameLen + extraLen + commentLen > static_cast<uint64_t>(cdOffset) + cdSize) {
            if (outError) *outError = QStringLiteral("Abgeschnittener Dateiname im Central Directory");
            return false;
        }
        if ((flags & 0x0001U) != 0) {
            if (outError) *outError = QStringLiteral("Verschlüsselte ZIP-Archive werden nicht unterstützt");
            return false;
        }
        // UNIX Symlink (S_IFLNK = 0120000 = 0xA000) strikt ablehnen
        const uint16_t unixFileType = static_cast<uint16_t>((extAttr >> 16) & 0xF000U);
        if (unixFileType == 0xA000U) {
            if (outError) *outError = QStringLiteral("Symlink im .mxtheme Archiv aus Sicherheitsgründen blockiert");
            return false;
        }

        const QString relPath = QString::fromUtf8(reinterpret_cast<const char*>(bytes + cursor + 46), nameLen);
        cursor += 46 + nameLen + extraLen + commentLen;

        QString pathReason;
        const bool isDir = relPath.endsWith(QLatin1Char('/'));
        if (!isSafeRelativeAssetPath(relPath, true, &pathReason)) {
            if (outError) *outError = pathReason;
            return false;
        }
        if (isDir) continue;

        if (!isAllowedThemeAssetExtension(relPath)) {
            if (outError) *outError = QStringLiteral("Nicht erlaubter Dateityp im .mxtheme Archiv: %1").arg(relPath);
            return false;
        }
        if (uncompSize > kMaxSingleEntryBytes
            || totalUnpackedBytes + static_cast<qint64>(uncompSize) > kMaxTotalUncompressedBytes) {
            if (outError) *outError = QStringLiteral("Zip-Bomb-Schutz: Entpackgröße überschreitet Sicherheitslimit");
            return false;
        }
        if (uncompSize > 524288U && (compSize == 0U || (uncompSize / compSize) > kMaxCompressionRatio)) {
            if (outError) *outError = QStringLiteral("Zip-Bomb-Schutz: Verdächtige Kompressionsrate in %1").arg(relPath);
            return false;
        }

        // Local File Header prüfen
        if (static_cast<uint64_t>(localOffset) + 30 > totalLen || readU32LE(bytes + localOffset) != 0x04034b50U) {
            if (outError) *outError = QStringLiteral("Ungültiger Local-Header für %1").arg(relPath);
            return false;
        }
        const uint16_t locNameLen = readU16LE(bytes + localOffset + 26);
        const uint16_t locExtraLen = readU16LE(bytes + localOffset + 28);
        const uint64_t dataOffset = static_cast<uint64_t>(localOffset) + 30 + locNameLen + locExtraLen;
        if (dataOffset + compSize > static_cast<uint64_t>(cdOffset)) {
            if (outError) *outError = QStringLiteral("Überlappender/abgeschnittener Datenblock für %1").arg(relPath);
            return false;
        }

        QByteArray fileBytes;
        if (method == 0) {
            if (compSize != uncompSize) {
                if (outError) *outError = QStringLiteral("Inkonsistente Store-Größe in %1").arg(relPath);
                return false;
            }
            fileBytes = QByteArray(reinterpret_cast<const char*>(bytes + dataOffset), static_cast<qsizetype>(compSize));
        } else if (method == 8) {
            if (!inflateRawZipBounded(bytes + dataOffset, compSize, uncompSize,
                                      kMaxTotalUncompressedBytes - totalUnpackedBytes, fileBytes, outError)) {
                return false;
            }
        } else {
            if (outError) *outError = QStringLiteral("Nicht unterstützte ZIP-Kompressionsmethode (%1)").arg(method);
            return false;
        }

        uLong actualCrc = ::crc32(0L, Z_NULL, 0);
        if (!fileBytes.isEmpty()) {
            actualCrc = ::crc32(actualCrc, reinterpret_cast<const Bytef*>(fileBytes.constData()),
                                static_cast<uInt>(fileBytes.size()));
        }
        if (static_cast<uint32_t>(actualCrc) != expectedCrc) {
            if (outError) *outError = QStringLiteral("CRC32-Prüfsummenfehler in %1 (Archiv beschädigt)").arg(relPath);
            return false;
        }
        if (fileBytes.startsWith("\x7f""ELF") || fileBytes.startsWith("#!")) {
            if (outError) *outError = QStringLiteral("Ausführbarer Binär-/Skript-Inhalt im Archiv blockiert (%1)").arg(relPath);
            return false;
        }

        totalUnpackedBytes += fileBytes.size();
        unpackedEntries.push_back(MxZipEntry{relPath, fileBytes});
    }

    const QString cleanRoot = QDir::cleanPath(QFileInfo(destinationDir).absoluteFilePath());
    QDir().mkpath(cleanRoot);
    const QString rootPrefix = cleanRoot + QLatin1Char('/');

    for (const MxZipEntry& entry : unpackedEntries) {
        const QString targetPath = QDir::cleanPath(cleanRoot + QLatin1Char('/') + entry.relativePath);
        if (!targetPath.startsWith(rootPrefix)) {
            if (outError) *outError = QStringLiteral("Zielpfad außerhalb der Sandbox blockiert");
            return false;
        }
        QDir().mkpath(QFileInfo(targetPath).absolutePath());
        QSaveFile out(targetPath);
        if (!out.open(QIODevice::WriteOnly) || out.write(entry.data) != entry.data.size() || !out.commit()) {
            if (outError) *outError = QStringLiteral("Schreibfehler beim Entpacken von %1").arg(entry.relativePath);
            return false;
        }
    }
    return true;
}

} // namespace mx

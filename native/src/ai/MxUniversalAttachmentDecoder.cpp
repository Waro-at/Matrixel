#include "ai/MxUniversalAttachmentDecoder.hpp"
#include <QRegularExpression>

#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QProcess>
#include <QStandardPaths>
#include <QUuid>
#include <algorithm>

namespace mx {

namespace {
QString runToolCapture(const QString& bin, const QStringList& args, int timeoutMs = 6000, int maxBytes = 120000) {
    if (bin.isEmpty()) return {};
    QProcess p;
    p.start(bin, args);
    if (!p.waitForFinished(timeoutMs)) {
        p.kill();
        return {};
    }
    const QByteArray out = p.readAllStandardOutput().left(maxBytes);
    return QString::fromUtf8(out).trimmed();
}
} // namespace

DecodedUniversalAttachment MxUniversalAttachmentDecoder::decodeFile(const QString& filePath) {
    DecodedUniversalAttachment res;
    const QFileInfo fi(filePath);
    if (!fi.exists() || !fi.isFile()) {
        res.errorMessage = QStringLiteral("⚠️ Datei existiert nicht: ") + filePath;
        return res;
    }

    const QString ext = fi.suffix().toLower();
    res.sizeKb = std::max(1, static_cast<int>(fi.size() / 1024));

    // 1) AUDIO-DATEIEN (Stimmproben, Mikrofon, Musik, Sprachmemos -> nativ an KI + lokaler Player!)
    const QStringList audioExts = {
        QStringLiteral("wav"), QStringLiteral("mp3"), QStringLiteral("ogg"),
        QStringLiteral("m4a"), QStringLiteral("flac"), QStringLiteral("opus"),
        QStringLiteral("webm"), QStringLiteral("aac")
    };
    if (audioExts.contains(ext)) {
        res.kind = QStringLiteral("audio");
        QString targetPath = fi.absoluteFilePath();
        res.audioFormat = (ext == QLatin1String("mp3")) ? QStringLiteral("mp3") : QStringLiteral("wav");
        res.mimeType = (ext == QLatin1String("mp3")) ? QStringLiteral("audio/mp3") : QStringLiteral("audio/wav");

        // Andere Container (ogg/m4a/flac/opus/webm) automatisch per ffmpeg nach kompaktem 16kHz-WAV wandeln,
        // damit wirklich JEDER Provider (Gemini, OpenRouter, GPT-Audio) sie sofort versteht!
        if (ext != QLatin1String("wav") && ext != QLatin1String("mp3")) {
            const QString ffmpegBin = QStandardPaths::findExecutable(QStringLiteral("ffmpeg"));
            if (!ffmpegBin.isEmpty()) {
                const QString convWav = QDir::tempPath() + QStringLiteral("/mx-att-audio-")
                    + QUuid::createUuid().toString(QUuid::WithoutBraces).left(8) + QStringLiteral(".wav");
                const int rc = QProcess::execute(ffmpegBin, {
                    QStringLiteral("-y"), QStringLiteral("-i"), fi.absoluteFilePath(),
                    QStringLiteral("-ac"), QStringLiteral("1"),
                    QStringLiteral("-ar"), QStringLiteral("16000"),
                    convWav
                });
                if (rc == 0 && QFileInfo::exists(convWav)) {
                    targetPath = convWav;
                }
            }
        }

        QFile af(targetPath);
        if (!af.open(QIODevice::ReadOnly)) {
            res.errorMessage = QStringLiteral("⚠️ Audiodatei konnte nicht gelesen werden.");
            return res;
        }
        res.rawBytes = af.read(18 * 1024 * 1024); // bis 18 MB Audio direkt
        res.base64Payload = res.rawBytes.toBase64();
        res.sizeKb = std::max(1, static_cast<int>(res.rawBytes.size() / 1024));
        res.badgeLabel = QStringLiteral("🎙️ ") + fi.fileName() + QStringLiteral(" (%1 KB)").arg(res.sizeKb);

        const QString ffprobeBin = QStandardPaths::findExecutable(QStringLiteral("ffprobe"));
        const QString metaInfo = runToolCapture(ffprobeBin, {
            QStringLiteral("-v"), QStringLiteral("error"),
            QStringLiteral("-show_entries"), QStringLiteral("format=duration:stream=codec_name,sample_rate,channels"),
            QStringLiteral("-of"), QStringLiteral("default=noprint_wrappers=1"),
            fi.absoluteFilePath()
        }, 2500, 4096);

        res.textSummary = QStringLiteral("\n\n[🎙️ Angehängte Audio-/Stimmprobe: ") + fi.fileName()
            + QStringLiteral(" · Pfad: ") + fi.absoluteFilePath() + QStringLiteral("]")
            + (metaInfo.isEmpty() ? QString() : (QStringLiteral("\nAudio-Metadaten:\n```\n") + metaInfo + QStringLiteral("\n```")));
        res.ok = true;
        return res;
    }

    // 2) PDF-DOKUMENTE (Natives Inline-PDF + lokaler pdftotext-Volltext für alle Modelle!)
    if (ext == QLatin1String("pdf")) {
        res.kind = QStringLiteral("pdf");
        res.mimeType = QStringLiteral("application/pdf");
        QFile pf(fi.absoluteFilePath());
        if (pf.open(QIODevice::ReadOnly) && pf.size() <= 16 * 1024 * 1024) {
            res.rawBytes = pf.readAll();
            res.base64Payload = res.rawBytes.toBase64();
        }
        const QString pdfTxtBin = QStandardPaths::findExecutable(QStringLiteral("pdftotext"));
        const QString extracted = runToolCapture(pdfTxtBin, {QStringLiteral("-layout"), fi.absoluteFilePath(), QStringLiteral("-")}, 8000, 140000);
        res.badgeLabel = QStringLiteral("📕 ") + fi.fileName() + QStringLiteral(" (%1 KB)").arg(res.sizeKb);
        res.textSummary = QStringLiteral("\n\n[📕 PDF-Dokument im KI-Rucksack: ") + fi.fileName() + QStringLiteral("]\n")
            + (extracted.isEmpty() ? QStringLiteral("_(PDF als Originaldokument übergeben)_") : extracted);
        res.ok = true;
        return res;
    }

    // 3) ARCHIVE & OFFICE-CONTAINER (ZIP, DOCX, ODT, XLSX, EPUB, TAR.GZ)
    const QStringList zipDocExts = {QStringLiteral("docx"), QStringLiteral("odt"), QStringLiteral("xlsx"), QStringLiteral("pptx")};
    if (zipDocExts.contains(ext)) {
        res.kind = QStringLiteral("archive");
        const QString unzipBin = QStandardPaths::findExecutable(QStringLiteral("unzip"));
        QString xmlRaw = runToolCapture(unzipBin, {QStringLiteral("-p"), fi.absoluteFilePath()}, 5000, 160000);
        xmlRaw.remove(QRegularExpression(QStringLiteral("<[^>]+>")));
        xmlRaw = xmlRaw.simplified().left(90000);
        res.badgeLabel = QStringLiteral("📄 ") + fi.fileName() + QStringLiteral(" (%1 KB)").arg(res.sizeKb);
        res.textSummary = QStringLiteral("\n\n[📄 Office-Dokument: ") + fi.fileName() + QStringLiteral("]\n") + xmlRaw;
        res.ok = true;
        return res;
    }

    if (ext == QLatin1String("zip") || ext == QLatin1String("jar") || ext == QLatin1String("apk")) {
        res.kind = QStringLiteral("archive");
        const QString zipinfoBin = QStandardPaths::findExecutable(QStringLiteral("zipinfo"));
        const QString listing = runToolCapture(zipinfoBin, {QStringLiteral("-1"), fi.absoluteFilePath()}, 4000, 64000);
        res.badgeLabel = QStringLiteral("📦 ") + fi.fileName() + QStringLiteral(" (%1 KB)").arg(res.sizeKb);
        res.textSummary = QStringLiteral("\n\n[📦 Archiv-Inhaltsverzeichnis: ") + fi.fileName()
            + QStringLiteral(" · Pfad: ") + fi.absoluteFilePath() + QStringLiteral("]\n```\n") + listing + QStringLiteral("\n```");
        res.ok = true;
        return res;
    }

    if (ext == QLatin1String("sqlite") || ext == QLatin1String("db") || ext == QLatin1String("sqlite3")) {
        res.kind = QStringLiteral("archive");
        const QString sqlBin = QStandardPaths::findExecutable(QStringLiteral("sqlite3"));
        const QString schema = runToolCapture(sqlBin, {fi.absoluteFilePath(), QStringLiteral(".schema")}, 4000, 64000);
        res.badgeLabel = QStringLiteral("🗄️ ") + fi.fileName() + QStringLiteral(" (%1 KB)").arg(res.sizeKb);
        res.textSummary = QStringLiteral("\n\n[🗄️ SQLite-Datenbank: ") + fi.fileName()
            + QStringLiteral(" · Pfad: ") + fi.absoluteFilePath() + QStringLiteral("]\n```sql\n") + schema + QStringLiteral("\n```");
        res.ok = true;
        return res;
    }

    // 4) TEXT / CODE / JSON / CSV / LOGS + UNIVERSELLER FALLBACK FÜR JEDE BELIEBIGE DATEI!
    QFile f(fi.absoluteFilePath());
    if (!f.open(QIODevice::ReadOnly)) {
        res.errorMessage = QStringLiteral("⚠️ Datei konnte nicht geöffnet werden.");
        return res;
    }
    const QByteArray raw = f.read(128 * 1024);
    if (!raw.contains('\0')) {
        res.kind = QStringLiteral("text");
        res.badgeLabel = QStringLiteral("📄 ") + fi.fileName() + QStringLiteral(" (%1 KB)").arg(res.sizeKb);
        res.textSummary = QStringLiteral("\n\n[📄 Datei im KI-Rucksack: ") + fi.fileName()
            + QStringLiteral(" · Pfad: ") + fi.absoluteFilePath() + QStringLiteral("]\n```\n")
            + QString::fromUtf8(raw) + QStringLiteral("\n```");
        res.ok = true;
        return res;
    }

    // 5) BELIEBIGE BINÄRDATEI (Audio/Video/Firmware/Objektdatei): Niemals abweisen, sondern Header + Metadaten auswerten!
    res.kind = QStringLiteral("archive");
    const QString fileBin = QStandardPaths::findExecutable(QStringLiteral("file"));
    const QString fileDesc = runToolCapture(fileBin, {QStringLiteral("-b"), fi.absoluteFilePath()}, 2500, 2048);
    const QString hexHead = QString::fromLatin1(raw.left(96).toHex(' '));
    res.badgeLabel = QStringLiteral("🧩 ") + fi.fileName() + QStringLiteral(" (%1 KB)").arg(res.sizeKb);
    res.textSummary = QStringLiteral("\n\n[🧩 Binärdatei im KI-Rucksack: ") + fi.fileName()
        + QStringLiteral(" · Größe: %1 Bytes · Pfad: ").arg(fi.size()) + fi.absoluteFilePath() + QStringLiteral("]\n")
        + QStringLiteral("Dateityp: ") + fileDesc + QStringLiteral("\nHeader (Hex): `") + hexHead + QStringLiteral("`");
    res.ok = true;
    return res;
}

} // namespace mx

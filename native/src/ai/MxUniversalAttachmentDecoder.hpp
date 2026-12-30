#pragma once

#include <QByteArray>
#include <QString>

namespace mx {

struct DecodedUniversalAttachment {
    bool ok = false;
    QString kind;          // "audio" | "pdf" | "text" | "archive"
    QString mimeType;
    QString audioFormat;   // "wav" | "mp3"
    QByteArray rawBytes;
    QByteArray base64Payload;
    QString textSummary;
    QString badgeLabel;
    int sizeKb = 0;
    QString errorMessage;
};

class MxUniversalAttachmentDecoder {
public:
    static DecodedUniversalAttachment decodeFile(const QString& filePath);
};

} // namespace mx

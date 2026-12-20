#pragma once

#include <QObject>
#include <QString>

namespace mx {

class MxDocumentExporter : public QObject {
    Q_OBJECT
    Q_PROPERTY(QString lastExportPath READ lastExportPath NOTIFY exported)
    Q_PROPERTY(QString lastStatus READ lastStatus NOTIFY exported)

public:
    explicit MxDocumentExporter(QObject* parent = nullptr);

    QString lastExportPath() const { return m_lastExportPath; }
    QString lastStatus() const { return m_lastStatus; }

    Q_INVOKABLE QString exportDocument(const QString& title,
                                       const QString& markdownContent,
                                       const QString& format = QStringLiteral("pdf"),
                                       const QString& accentHex = QStringLiteral("#14b8a6"));
    Q_INVOKABLE bool printDocument(const QString& filePath);

signals:
    void exported(const QString& savedPath, const QString& message);

private:
    static QString markdownToStyledHtml(const QString& title, const QString& md, const QString& accentHex);
    static QString sanitizeFileSlug(const QString& raw);

    QString m_lastExportPath;
    QString m_lastStatus {QStringLiteral("Bereit für DIN-A4-PDF, Markdown & CSV")};
};

} // namespace mx

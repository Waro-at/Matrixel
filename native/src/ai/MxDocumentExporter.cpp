#include "MxDocumentExporter.hpp"

#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QPageLayout>
#include <QPageSize>
#include <QPdfWriter>
#include <QProcess>
#include <QRegularExpression>
#include <QTextDocument>

namespace mx {

MxDocumentExporter::MxDocumentExporter(QObject* parent) : QObject(parent) {}

QString MxDocumentExporter::sanitizeFileSlug(const QString& raw) {
    QString s = raw.trimmed();
    s.replace(QRegularExpression(QStringLiteral("[^a-zA-Z0-9äöüÄÖÜß_\\-]+")), QStringLiteral("-"));
    s.remove(QRegularExpression(QStringLiteral("(^-+|-+$)")));
    return s.isEmpty() ? QStringLiteral("Matrixel-Dokument") : s.left(56);
}

QString MxDocumentExporter::markdownToStyledHtml(const QString& title, const QString& md, const QString& accentHex) {
    QString html;
    html += QStringLiteral(
        "<html><head><meta charset='utf-8'><style>"
        "body { font-family: 'Noto Sans', 'DejaVu Sans', sans-serif; color: #16202a; font-size: 11pt; line-height: 1.5; }"
        ".banner { background-color: %1; color: #ffffff; padding: 14px 18px; border-radius: 8px; margin-bottom: 16px; }"
        ".banner h1 { margin: 0; font-size: 18pt; }"
        ".meta { font-size: 8.5pt; opacity: 0.9; margin-top: 4px; }"
        "h2 { color: %1; border-bottom: 1px solid #d7e2ec; padding-bottom: 4px; margin-top: 16px; font-size: 13.5pt; }"
        "h3 { color: #243746; margin-top: 12px; font-size: 11.5pt; }"
        "pre { background-color: #f3f6fa; border: 1px solid #dbe3ec; padding: 10px; font-family: monospace; font-size: 9.2pt; white-space: pre-wrap; }"
        "li { margin-bottom: 4px; }"
        "hr { border: none; border-top: 1px solid #dce4ec; margin: 14px 0; }"
        "</style></head><body>"
        "<div class='banner'><h1>%2</h1><div class='meta'>Matrixel Native OS · DIN-A4 Dokument · %3</div></div>")
        .arg(accentHex,
             title.toHtmlEscaped(),
             QDateTime::currentDateTime().toString(QStringLiteral("dd.MM.yyyy HH:mm")));

    const QStringList lines = md.split(QLatin1Char('\n'));
    bool inCode = false;
    bool inList = false;

    for (const QString& rawLine : lines) {
        const QString trimmed = rawLine.trimmed();
        if (trimmed.startsWith(QStringLiteral("```"))) {
            if (inList) { html += QStringLiteral("</ul>"); inList = false; }
            html += inCode ? QStringLiteral("</pre>") : QStringLiteral("<pre>");
            inCode = !inCode;
            continue;
        }
        if (inCode) {
            html += rawLine.toHtmlEscaped() + QLatin1Char('\n');
            continue;
        }
        if (trimmed.isEmpty()) {
            if (inList) { html += QStringLiteral("</ul>"); inList = false; }
            continue;
        }
        if (trimmed == QStringLiteral("---") || trimmed == QStringLiteral("***")) {
            if (inList) { html += QStringLiteral("</ul>"); inList = false; }
            html += QStringLiteral("<hr/>");
            continue;
        }
        auto inlineFmt = [](QString esc) {
            esc.replace(QRegularExpression(QStringLiteral("\\*\\*([^*]+)\\*\\*")), QStringLiteral("<b>\\1</b>"));
            esc.replace(QRegularExpression(QStringLiteral("`([^`]+)`")), QStringLiteral("<code style='background:#eef3f8;padding:1px 4px;'>\\1</code>"));
            return esc;
        };

        if (trimmed.startsWith(QStringLiteral("### "))) {
            if (inList) { html += QStringLiteral("</ul>"); inList = false; }
            html += QStringLiteral("<h3>%1</h3>").arg(inlineFmt(trimmed.mid(4).toHtmlEscaped()));
        } else if (trimmed.startsWith(QStringLiteral("## "))) {
            if (inList) { html += QStringLiteral("</ul>"); inList = false; }
            html += QStringLiteral("<h2>%1</h2>").arg(inlineFmt(trimmed.mid(3).toHtmlEscaped()));
        } else if (trimmed.startsWith(QStringLiteral("# "))) {
            if (inList) { html += QStringLiteral("</ul>"); inList = false; }
            html += QStringLiteral("<h2>%1</h2>").arg(inlineFmt(trimmed.mid(2).toHtmlEscaped()));
        } else if (trimmed.startsWith(QStringLiteral("- ")) || trimmed.startsWith(QStringLiteral("* ")) || trimmed.startsWith(QStringLiteral("• "))) {
            if (!inList) { html += QStringLiteral("<ul>"); inList = true; }
            html += QStringLiteral("<li>%1</li>").arg(inlineFmt(trimmed.mid(2).toHtmlEscaped()));
        } else {
            if (inList) { html += QStringLiteral("</ul>"); inList = false; }
            html += QStringLiteral("<p>%1</p>").arg(inlineFmt(trimmed.toHtmlEscaped()));
        }
    }
    if (inList) html += QStringLiteral("</ul>");
    if (inCode) html += QStringLiteral("</pre>");
    html += QStringLiteral("</body></html>");
    return html;
}

QString MxDocumentExporter::exportDocument(const QString& title, const QString& markdownContent,
                                           const QString& format, const QString& accentHex) {
    QString outDir = QDir::homePath() + QStringLiteral("/Matrixel-Heimat/Dokumente");
    if (!QDir(outDir).exists()) {
        const QString alt = QDir::homePath() + QStringLiteral("/Matrixel-Heimat/Dokument");
        if (QDir(alt).exists()) outDir = alt;
        else QDir().mkpath(outDir);
    }

    const QString fmt = format.trimmed().toLower().isEmpty() ? QStringLiteral("pdf") : format.trimmed().toLower();
    const QString stamp = QDateTime::currentDateTime().toString(QStringLiteral("yyyyMMdd-HHmmss"));
    const QString filePath = QStringLiteral("%1/%2-%3.%4")
                                 .arg(outDir, sanitizeFileSlug(title), stamp, fmt);

    if (fmt == QStringLiteral("pdf")) {
        QPdfWriter writer(filePath);
        writer.setPageSize(QPageSize(QPageSize::A4));
        writer.setPageMargins(QMarginsF(16, 16, 16, 16), QPageLayout::Millimeter);
        writer.setTitle(title);
        writer.setCreator(QStringLiteral("Matrixel Native OS C++20"));

        QTextDocument doc;
        doc.setHtml(markdownToStyledHtml(title.isEmpty() ? QStringLiteral("Matrixel Dokument") : title,
                                         markdownContent, accentHex));
        doc.print(&writer);
    } else {
        QFile f(filePath);
        if (f.open(QIODevice::WriteOnly | QIODevice::Truncate | QIODevice::Text)) {
            f.write(markdownContent.toUtf8());
            f.close();
        }
    }

    m_lastExportPath = filePath;
    m_lastStatus = QStringLiteral("📄 Gespeichert: %1").arg(QString(filePath).replace(QDir::homePath(), QStringLiteral("~")));
    emit exported(m_lastExportPath, m_lastStatus);
    return m_lastExportPath;
}

bool MxDocumentExporter::printDocument(const QString& filePath) {
    if (filePath.isEmpty() || !QFile::exists(filePath)) return false;
    const bool ok = QProcess::startDetached(QStringLiteral("lp"), QStringList{filePath});
    m_lastStatus = ok ? QStringLiteral("🖨️ Druckauftrag an CUPS / Canon gesendet!")
                      : QStringLiteral("⚠️ CUPS-Druckdienst (lp) nicht erreichbar.");
    emit exported(filePath, m_lastStatus);
    return ok;
}

} // namespace mx

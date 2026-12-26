#pragma once

#include <QString>
#include <QStringList>
#include <QVector>

namespace mx {

struct WebResearchHit {
    QString title;
    QString url;
    QString snippet;
    QString pageExcerpt;
};

class MxLocalWebResearcher {
public:
    // mode: "off" | "fast" (4 Treffer) | "thorough" (8 Treffer + Auszüge) | "deep" (12 Treffer + tiefe Seiten-Extraktion)
    static QString performBlockingResearch(const QString& userPrompt, const QString& mode, int* outHitCount = nullptr);

private:
    static QString cleanSearchQuery(const QString& prompt);
    static QByteArray fetchUrlBlocking(const QString& url, int timeoutMs);
    static QString htmlToPlainText(const QString& html, int maxChars);
    static QVector<WebResearchHit> searchDuckDuckGoHtml(const QString& query, int maxResults, int timeoutMs);
};

} // namespace mx

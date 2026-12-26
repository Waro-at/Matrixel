#include "MxLocalWebResearcher.hpp"

#include <QEventLoop>
#include <QNetworkAccessManager>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QRegularExpression>
#include <QTimer>
#include <QUrl>
#include <QUrlQuery>

namespace mx {

QString MxLocalWebResearcher::cleanSearchQuery(const QString& prompt) {
    QString s = prompt;
    s.remove(QRegularExpression(QStringLiteral("```[\\s\\S]*?```")));
    s = s.simplified();
    if (s.size() > 140) s = s.left(140);
    return s.trimmed();
}

QByteArray MxLocalWebResearcher::fetchUrlBlocking(const QString& url, int timeoutMs) {
    QNetworkAccessManager nam;
    QNetworkRequest req{QUrl(url)};
    req.setHeader(QNetworkRequest::UserAgentHeader,
                  QStringLiteral("Mozilla/5.0 (X11; Linux x86_64) MatrixelNativeOS/2.40"));
    req.setAttribute(QNetworkRequest::RedirectPolicyAttribute, QNetworkRequest::NoLessSafeRedirectPolicy);

    QEventLoop loop;
    QTimer timer;
    timer.setSingleShot(true);
    QNetworkReply* reply = nam.get(req);
    QObject::connect(reply, &QNetworkReply::finished, &loop, &QEventLoop::quit);
    QObject::connect(&timer, &QTimer::timeout, &loop, [&]() {
        if (reply->isRunning()) reply->abort();
        loop.quit();
    });
    timer.start(timeoutMs);
    loop.exec();

    QByteArray data;
    if (reply->error() == QNetworkReply::NoError) data = reply->read(350000);
    reply->deleteLater();
    return data;
}

QString MxLocalWebResearcher::htmlToPlainText(const QString& html, int maxChars) {
    QString s = html;
    s.remove(QRegularExpression(QStringLiteral("<(script|style|noscript|svg|header|footer|nav)[\\s\\S]*?</\\1>"),
                                QRegularExpression::CaseInsensitiveOption));
    s.replace(QRegularExpression(QStringLiteral("<(br|p|div|li|h[1-6]|tr)[^>]*>"),
                                 QRegularExpression::CaseInsensitiveOption), QStringLiteral("\n"));
    s.remove(QRegularExpression(QStringLiteral("<[^>]+>")));
    s.replace(QStringLiteral("&amp;"), QStringLiteral("&"));
    s.replace(QStringLiteral("&quot;"), QStringLiteral("\""));
    s.replace(QStringLiteral("&#39;"), QStringLiteral("'"));
    s.replace(QStringLiteral("&lt;"), QStringLiteral("<"));
    s.replace(QStringLiteral("&gt;"), QStringLiteral(">"));
    s.replace(QStringLiteral("&nbsp;"), QStringLiteral(" "));
    s = s.simplified();
    if (s.size() > maxChars) s = s.left(maxChars) + QStringLiteral(" …");
    return s;
}

QVector<WebResearchHit> MxLocalWebResearcher::searchDuckDuckGoHtml(const QString& query, int maxResults, int timeoutMs) {
    QVector<WebResearchHit> hits;
    if (query.isEmpty()) return hits;

    QUrl url(QStringLiteral("https://html.duckduckgo.com/html/"));
    QUrlQuery q;
    q.addQueryItem(QStringLiteral("q"), query);
    q.addQueryItem(QStringLiteral("kl"), QStringLiteral("de-de"));
    url.setQuery(q);

    const QString html = QString::fromUtf8(fetchUrlBlocking(url.toString(), timeoutMs));
    if (html.isEmpty()) return hits;

    QRegularExpression linkRe(
        QStringLiteral("<a[^>]*class=\"[^\"]*result__a[^\"]*\"[^>]*href=\"([^\"]+)\"[^>]*>([\\s\\S]*?)</a>"),
        QRegularExpression::CaseInsensitiveOption);
    QRegularExpression snipRe(
        QStringLiteral("<a[^>]*class=\"[^\"]*result__snippet[^\"]*\"[^>]*>([\\s\\S]*?)</a>"),
        QRegularExpression::CaseInsensitiveOption);

    auto linkIt = linkRe.globalMatch(html);
    auto snipIt = snipRe.globalMatch(html);

    while (linkIt.hasNext() && hits.size() < maxResults) {
        const auto m = linkIt.next();
        QString rawHref = m.captured(1);
        const QUrl parsedHref(rawHref.startsWith(QLatin1String("//")) ? (QStringLiteral("https:") + rawHref) : rawHref);
        const QUrlQuery hq(parsedHref);
        if (hq.hasQueryItem(QStringLiteral("uddg"))) {
            rawHref = QUrl::fromPercentEncoding(hq.queryItemValue(QStringLiteral("uddg")).toUtf8());
        }
        if (!rawHref.startsWith(QLatin1String("http"))) continue;

        WebResearchHit h;
        h.url = rawHref;
        h.title = htmlToPlainText(m.captured(2), 140);
        if (snipIt.hasNext()) h.snippet = htmlToPlainText(snipIt.next().captured(1), 340);
        hits.push_back(h);
    }
    return hits;
}

QString MxLocalWebResearcher::performBlockingResearch(const QString& userPrompt, const QString& mode, int* outHitCount) {
    if (outHitCount) *outHitCount = 0;
    if (mode == QLatin1String("off") || mode.isEmpty()) return {};

    const int maxHits = (mode == QLatin1String("deep")) ? 12 : ((mode == QLatin1String("thorough")) ? 8 : 4);
    const int deepPages = (mode == QLatin1String("deep")) ? 5 : ((mode == QLatin1String("thorough")) ? 3 : 0);
    const int excerptChars = (mode == QLatin1String("deep")) ? 2200 : 1100;

    // 1) Explizite URLs im Prompt immer direkt abrufen
    QVector<WebResearchHit> hits;
    QRegularExpression urlRe(QStringLiteral("https?://[^\\s<>()\\[\\]\"']+"));
    auto uit = urlRe.globalMatch(userPrompt);
    while (uit.hasNext() && hits.size() < 3) {
        QString u = uit.next().captured(0);
        while (u.endsWith('.') || u.endsWith(',') || u.endsWith(';') || u.endsWith(')')) u.chop(1);
        const QString pageTxt = htmlToPlainText(QString::fromUtf8(fetchUrlBlocking(u, 3500)), excerptChars);
        if (!pageTxt.isEmpty()) {
            hits.push_back({u, u, QStringLiteral("Direkt-Abruf aus Prompt"), pageTxt});
        }
    }

    // 2) Web-Suche mit gestaffelter Tiefe (damit auch lokale Ollama-Modelle reiche Ergebnisse bekommen!)
    const QString query = cleanSearchQuery(userPrompt);
    const auto webHits = searchDuckDuckGoHtml(query, maxHits, mode == QLatin1String("fast") ? 3200 : 5000);
    int fetchedPages = 0;
    for (auto h : webHits) {
        if (fetchedPages < deepPages) {
            const QString pageBody = htmlToPlainText(QString::fromUtf8(fetchUrlBlocking(h.url, 3000)), excerptChars);
            if (pageBody.size() > 120) {
                h.pageExcerpt = pageBody;
                ++fetchedPages;
            }
        }
        hits.push_back(h);
    }

    if (hits.isEmpty()) return {};
    if (outHitCount) *outHitCount = hits.size();

    const QString modeLabel = (mode == QLatin1String("deep")) ? QStringLiteral("TIEF")
                            : ((mode == QLatin1String("thorough")) ? QStringLiteral("GRÜNDLICH") : QStringLiteral("SCHNELL"));

    QString block = QStringLiteral("\n=== 🌐 LIVE-WEB-RECHERCHE (Stufe: %1 · %2 Treffer, auch für lokale Modelle aufbereitet) ===\n")
        .arg(modeLabel).arg(hits.size());
    for (int i = 0; i < hits.size(); ++i) {
        const auto& h = hits[i];
        block += QStringLiteral("[%1] %2\nURL: %3\n").arg(i + 1).arg(h.title, h.url);
        if (!h.snippet.isEmpty()) block += QStringLiteral("Kurzinfo: %1\n").arg(h.snippet);
        if (!h.pageExcerpt.isEmpty()) block += QStringLiteral("Seiten-Auszug: %1\n").arg(h.pageExcerpt);
        block += QStringLiteral("\n");
    }
    block += QStringLiteral("Nutze diese aktuellen Web-Quellen präzise und nenne relevante Quellen am Ende als Markdown-Links.\n");
    return block;
}

} // namespace mx

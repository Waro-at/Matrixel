#include "ui/MxSpellChecker.hpp"
#include "vault/MxSqliteVault.hpp"

#include <QDir>
#include <QElapsedTimer>
#include <QFile>
#include <QFileInfo>
#include <QRegularExpression>
#include <QSaveFile>
#include <algorithm>

namespace mx {

MxSpellChecker::MxSpellChecker(MxSqliteVault* vault, QObject* parent)
    : QObject(parent), m_vault(vault) {
    if (m_vault) {
        const QString savedMode = m_vault->getSetting(QStringLiteral("spell.mode"));
        if (!savedMode.isEmpty()) m_mode = savedMode;
        const QString savedLang = m_vault->getSetting(QStringLiteral("spell.lang"));
        if (!savedLang.isEmpty()) m_language = savedLang;
        const QString savedIgn = m_vault->getSetting(QStringLiteral("spell.ignoreCode"));
        if (!savedIgn.isEmpty()) m_ignoreCodeAndPaths = (savedIgn != QLatin1String("0"));
        const QString savedAuto = m_vault->getSetting(QStringLiteral("spell.autoTypos"));
        if (!savedAuto.isEmpty()) m_autoFixTypos = (savedAuto != QLatin1String("0"));
    }

    const QStringList tech = {
        QStringLiteral("matrixel"), QStringLiteral("walter"), QStringLiteral("romana"),
        QStringLiteral("tigerente"), QStringLiteral("qml"), QStringLiteral("qt"), QStringLiteral("qt6"),
        QStringLiteral("wayland"), QStringLiteral("tailscale"), QStringLiteral("ollama"),
        QStringLiteral("openrouter"), QStringLiteral("gemini"), QStringLiteral("claude"),
        QStringLiteral("anthropic"), QStringLiteral("openai"), QStringLiteral("mistral"),
        QStringLiteral("raspberry"), QStringLiteral("tresor"), QStringLiteral("airbag"),
        QStringLiteral("dirigent"), QStringLiteral("orchester"), QStringLiteral("hausgeist"),
        QStringLiteral("baumeister"), QStringLiteral("bibliothekar"), QStringLiteral("skizzenbrett"),
        QStringLiteral("pinwand"), QStringLiteral("rollo"), QStringLiteral("perlenleiste"),
        QStringLiteral("trockendock"), QStringLiteral("cmake"), QStringLiteral("ninja"),
        QStringLiteral("sqlite"), QStringLiteral("webp"), QStringLiteral("hunspell"),
        QStringLiteral("todo"), QStringLiteral("todos"), QStringLiteral("prompt"), QStringLiteral("tokens")
    };
    for (const QString& w : tech) m_builtinTechWords.insert(w);

    // Sichere klassische Buchstabendreher (Deutsch & Alltag)
    m_commonTypos = {
        {QStringLiteral("udn"), QStringLiteral("und")},
        {QStringLiteral("nud"), QStringLiteral("und")},
        {QStringLiteral("nciht"), QStringLiteral("nicht")},
        {QStringLiteral("nihct"), QStringLiteral("nicht")},
        {QStringLiteral("nich"), QStringLiteral("nicht")},
        {QStringLiteral("ahbe"), QStringLiteral("habe")},
        {QStringLiteral("ahb"), QStringLiteral("hab")},
        {QStringLiteral("wri"), QStringLiteral("wir")},
        {QStringLiteral("mcih"), QStringLiteral("mich")},
        {QStringLiteral("dcih"), QStringLiteral("dich")},
        {QStringLiteral("shcon"), QStringLiteral("schon")},
        {QStringLiteral("scohn"), QStringLiteral("schon")},
        {QStringLiteral("siend"), QStringLiteral("sind")},
        {QStringLiteral("isnd"), QStringLiteral("sind")},
        {QStringLiteral("dnak"), QStringLiteral("dank")},
        {QStringLiteral("dnake"), QStringLiteral("danke")},
        {QStringLiteral("fne"), QStringLiteral("für")},
        {QStringLiteral("kna"), QStringLiteral("kann")},
        {QStringLiteral("knan"), QStringLiteral("kann")},
        {QStringLiteral("acuh"), QStringLiteral("auch")},
        {QStringLiteral("auhc"), QStringLiteral("auch")},
        {QStringLiteral("nochmal"), QStringLiteral("nochmal")},
        {QStringLiteral("eien"), QStringLiteral("eine")},
        {QStringLiteral("ieen"), QStringLiteral("eine")},
        {QStringLiteral("mien"), QStringLiteral("mein")},
        {QStringLiteral("deis"), QStringLiteral("dies")},
        {QStringLiteral("wsa"), QStringLiteral("was")},
        {QStringLiteral("abre"), QStringLiteral("aber")},
        {QStringLiteral("baer"), QStringLiteral("aber")},
        {QStringLiteral("vieleicht"), QStringLiteral("vielleicht")},
        {QStringLiteral("standart"), QStringLiteral("Standard")},
        {QStringLiteral("teh"), QStringLiteral("the")}
    };

    loadUserDictionary();
    reloadDictionary();
}

MxSpellChecker::~MxSpellChecker() {
    unloadHunspell();
}

void MxSpellChecker::unloadHunspell() {
    if (m_hunHandle && m_fnDestroy) {
        m_fnDestroy(m_hunHandle);
    }
    m_hunHandle = nullptr;
}

QVariantList MxSpellChecker::availableLanguages() const {
    return {
        QVariantMap{{QStringLiteral("id"), QStringLiteral("de_AT")}, {QStringLiteral("name"), QStringLiteral("🇦🇹 Deutsch (Österreich)")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("de_DE")}, {QStringLiteral("name"), QStringLiteral("🇩🇪 Deutsch (Deutschland)")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("de_CH")}, {QStringLiteral("name"), QStringLiteral("🇨🇭 Deutsch (Schweiz)")}},
        QVariantMap{{QStringLiteral("id"), QStringLiteral("en_US")}, {QStringLiteral("name"), QStringLiteral("🇺🇸 English (US)")}}
    };
}

void MxSpellChecker::setMode(const QString& m) {
    const QString clean = (m == QLatin1String("off") || m == QLatin1String("auto")) ? m : QStringLiteral("highlight");
    if (m_mode == clean) return;
    m_mode = clean;
    if (m_vault) m_vault->setSetting(QStringLiteral("spell.mode"), m_mode);
    emit settingsChanged();
}

void MxSpellChecker::setLanguage(const QString& lang) {
    if (lang.trimmed().isEmpty() || m_language == lang.trimmed()) return;
    m_language = lang.trimmed();
    if (m_vault) m_vault->setSetting(QStringLiteral("spell.lang"), m_language);
    reloadDictionary();
    emit settingsChanged();
}

void MxSpellChecker::setIgnoreCodeAndPaths(bool on) {
    if (m_ignoreCodeAndPaths == on) return;
    m_ignoreCodeAndPaths = on;
    if (m_vault) m_vault->setSetting(QStringLiteral("spell.ignoreCode"), on ? QStringLiteral("1") : QStringLiteral("0"));
    emit settingsChanged();
}

void MxSpellChecker::setAutoFixTypos(bool on) {
    if (m_autoFixTypos == on) return;
    m_autoFixTypos = on;
    if (m_vault) m_vault->setSetting(QStringLiteral("spell.autoTypos"), on ? QStringLiteral("1") : QStringLiteral("0"));
    emit settingsChanged();
}

static QString userDictPath() {
    const QString dir = QDir::homePath() + QStringLiteral("/.local/share/matrixel");
    QDir().mkpath(dir);
    return dir + QStringLiteral("/user-dictionary.txt");
}

void MxSpellChecker::loadUserDictionary() {
    m_userDict.clear();
    QFile f(userDictPath());
    if (!f.open(QIODevice::ReadOnly | QIODevice::Text)) return;
    const QStringList lines = QString::fromUtf8(f.readAll()).split(QLatin1Char('\n'), Qt::SkipEmptyParts);
    for (const QString& l : lines) {
        const QString w = l.trimmed();
        if (!w.isEmpty()) m_userDict.insert(w);
    }
}

void MxSpellChecker::saveUserDictionary() const {
    QStringList sorted = m_userDict.values();
    sorted.sort(Qt::CaseInsensitive);
    QSaveFile sf(userDictPath());
    if (sf.open(QIODevice::WriteOnly | QIODevice::Text)) {
        sf.write(sorted.join(QLatin1Char('\n')).toUtf8());
        sf.commit();
    }
}

QStringList MxSpellChecker::userWords() const {
    QStringList list = m_userDict.values();
    list.sort(Qt::CaseInsensitive);
    return list;
}

void MxSpellChecker::addUserWord(const QString& word) {
    const QString w = word.trimmed();
    if (w.size() < 2) return;
    m_userDict.insert(w);
    m_suggestCache.clear();
    if (m_hunHandle && m_fnAdd) {
        const QByteArray enc = encodeForHunspell(w);
        m_fnAdd(m_hunHandle, enc.constData());
    }
    saveUserDictionary();
    emit userWordsChanged();
    emit settingsChanged();
}

void MxSpellChecker::removeUserWord(const QString& word) {
    if (m_userDict.remove(word.trimmed())) {
        saveUserDictionary();
        reloadDictionary();
        emit userWordsChanged();
        emit settingsChanged();
    }
}

void MxSpellChecker::clearAutoFixNotice() {
    if (m_lastAutoFixNotice.isEmpty()) return;
    m_lastAutoFixNotice.clear();
    emit autoFixTriggered();
}

void MxSpellChecker::reloadDictionary() {
    unloadHunspell();
    m_fallbackDict.clear();
    m_suggestCache.clear();
    m_hunIso88591 = false;

    const QString baseDir = QStringLiteral("/usr/share/hunspell/");
    QString aff = baseDir + m_language + QStringLiteral(".aff");
    QString dic = baseDir + m_language + QStringLiteral(".dic");
    if (!QFileInfo::exists(dic)) {
        aff = baseDir + QStringLiteral("de_DE.aff");
        dic = baseDir + QStringLiteral("de_DE.dic");
    }

    if (!m_hunLib.isLoaded()) {
        const QStringList candidates = {
            QStringLiteral("libhunspell-1.7.so.0"),
            QStringLiteral("hunspell-1.7"),
            QStringLiteral("libhunspell.so")
        };
        for (const QString& libName : candidates) {
            m_hunLib.setFileName(libName);
            if (m_hunLib.load()) break;
        }
        if (m_hunLib.isLoaded()) {
            m_fnCreate   = reinterpret_cast<FnCreate>(m_hunLib.resolve("Hunspell_create"));
            m_fnDestroy  = reinterpret_cast<FnDestroy>(m_hunLib.resolve("Hunspell_destroy"));
            m_fnSpell    = reinterpret_cast<FnSpell>(m_hunLib.resolve("Hunspell_spell"));
            m_fnSuggest  = reinterpret_cast<FnSuggest>(m_hunLib.resolve("Hunspell_suggest"));
            m_fnFreeList = reinterpret_cast<FnFreeList>(m_hunLib.resolve("Hunspell_free_list"));
            m_fnAdd      = reinterpret_cast<FnAdd>(m_hunLib.resolve("Hunspell_add"));
        }
    }

    if (QFileInfo::exists(aff)) {
        QFile af(aff);
        if (af.open(QIODevice::ReadOnly | QIODevice::Text)) {
            for (int li = 0; li < 40 && !af.atEnd(); ++li) {
                const QByteArray ln = af.readLine().trimmed().toUpper();
                if (ln.startsWith("SET ") && (ln.contains("ISO8859-1") || ln.contains("ISO-8859-1") || ln.contains("LATIN1"))) {
                    m_hunIso88591 = true;
                    break;
                }
            }
        }
    }

    if (m_fnCreate && m_fnSpell && QFileInfo::exists(aff) && QFileInfo::exists(dic)) {
        const QByteArray affB = aff.toUtf8();
        const QByteArray dicB = dic.toUtf8();
        m_hunHandle = m_fnCreate(affB.constData(), dicB.constData());
        if (m_hunHandle) {
            if (m_fnAdd) {
                for (const QString& uw : m_userDict) {
                    const QByteArray b = encodeForHunspell(uw);
                    m_fnAdd(m_hunHandle, b.constData());
                }
            }
            m_backendStatus = QStringLiteral("✅ System-Hunspell aktiv (%1 · %2 eigene Wörter)")
                                  .arg(m_language)
                                  .arg(m_userDict.size());
            return;
        }
    }

    // Fallback: Direktes Laden der .dic-Wortliste
    if (QFileInfo::exists(dic)) {
        QFile f(dic);
        if (f.open(QIODevice::ReadOnly | QIODevice::Text)) {
            while (!f.atEnd()) {
                const QByteArray line = f.readLine();
                const int slash = line.indexOf('/');
                const QString w = QString::fromUtf8(slash > 0 ? line.left(slash) : line).trimmed();
                if (w.size() >= 2) m_fallbackDict.insert(w.toLower());
            }
        }
    }
    m_backendStatus = !m_fallbackDict.isEmpty()
        ? QStringLiteral("✅ Wörterbuch aktiv (%1 Einträge)").arg(m_fallbackDict.size())
        : QStringLiteral("⚡ Basis-Dreher-Prüfung aktiv");
}

bool MxSpellChecker::shouldSkipToken(const QString& token) const {
    if (token.size() < 3 || token.size() > 42) return true;
    for (QChar ch : token) {
        if (ch.isDigit() || ch == QLatin1Char('_') || ch == QLatin1Char('/') || ch == QLatin1Char('.'))
            return true;
    }
    // Reine GROSSBUCHSTABEN-Abkürzungen (API, QML, CPU, SSD) ignorieren
    bool allUpper = true;
    for (QChar ch : token) {
        if (ch.isLetter() && !ch.isUpper()) { allUpper = false; break; }
    }
    if (allUpper) return true;
    if (m_builtinTechWords.contains(token.toLower())) return true;
    if (m_userDict.contains(token) || m_userDict.contains(token.toLower())) return true;
    return false;
}

QByteArray MxSpellChecker::encodeForHunspell(const QString& word) const {
    return m_hunIso88591 ? word.toLatin1() : word.toUtf8();
}

QString MxSpellChecker::decodeFromHunspell(const char* raw) const {
    if (!raw) return {};
    return m_hunIso88591 ? QString::fromLatin1(raw) : QString::fromUtf8(raw);
}

bool MxSpellChecker::checkWord(const QString& word) const {
    if (m_mode == QLatin1String("off")) return true;
    if (shouldSkipToken(word)) return true;
    if (m_commonTypos.contains(word.toLower())) return false;

    if (m_hunHandle && m_fnSpell) {
        const QByteArray enc = encodeForHunspell(word);
        if (m_fnSpell(m_hunHandle, enc.constData()) != 0) return true;
        if (word.at(0).isLower()) {
            const QString cap = word.at(0).toUpper() + word.mid(1);
            const QByteArray capEnc = encodeForHunspell(cap);
            if (m_fnSpell(m_hunHandle, capEnc.constData()) != 0) return true;
        }
        return false;
    }

    if (!m_fallbackDict.isEmpty()) {
        return m_fallbackDict.contains(word.toLower());
    }
    return true;
}

QStringList MxSpellChecker::suggestions(const QString& word, int maxCount) const {
    const auto cached = m_suggestCache.constFind(word);
    if (cached != m_suggestCache.cend()) {
        return cached.value().mid(0, maxCount);
    }
    QStringList out;
    const QString low = word.toLower();
    if (m_commonTypos.contains(low)) {
        out.append(m_commonTypos.value(low));
    }
    // Sehr lange deutsche Komposita (> 18 Zeichen) in Hunspell_suggest vermeiden -> verhindert 50ms+ Main-Thread-Hänger!
    if (m_hunHandle && m_fnSuggest && m_fnFreeList && word.size() <= 18) {
        char** slst = nullptr;
        const QByteArray enc = encodeForHunspell(word);
        const int n = m_fnSuggest(m_hunHandle, &slst, enc.constData());
        if (n > 0 && slst) {
            for (int i = 0; i < n && out.size() < 6; ++i) {
                const QString s = decodeFromHunspell(slst[i]);
                if (!out.contains(s, Qt::CaseSensitive)) out.append(s);
            }
            m_fnFreeList(m_hunHandle, &slst, n);
        }
    }
    if (m_suggestCache.size() > 512) m_suggestCache.clear();
    m_suggestCache.insert(word, out);
    return out.mid(0, maxCount);
}

QVariantList MxSpellChecker::inspectDraft(const QString& text, int maxIssues) const {
    QVariantList issues;
    if (m_mode == QLatin1String("off") || text.trimmed().isEmpty()) return issues;

    QString masked = text;
    if (m_ignoreCodeAndPaths) {
        static const QRegularExpression codeRx(QStringLiteral("`[^`]*`|https?://\\S+|/[A-Za-z0-9_./-]+"));
        auto it = codeRx.globalMatch(masked);
        while (it.hasNext()) {
            const auto m = it.next();
            masked.replace(m.capturedStart(), m.capturedLength(), QString(m.capturedLength(), QLatin1Char(' ')));
        }
    }

    // Aktuell getipptes letztes Wort am Ende noch nicht anmeckern, solange kein Leerzeichen dahinter steht
    const bool endsWithLetter = !masked.isEmpty() && masked.at(masked.size() - 1).isLetter();
    static const QRegularExpression wordRx(QStringLiteral("[A-Za-zÄÖÜäöüß]{3,}"));
    QElapsedTimer budget;
    budget.start();
    auto it = wordRx.globalMatch(masked);
    QSet<QString> seen;
    while (it.hasNext() && issues.size() < maxIssues && budget.elapsed() < 14) {
        const auto m = it.next();
        if (endsWithLetter && (m.capturedEnd() == masked.size())) continue;
        const QString w = m.captured(0);
        if (seen.contains(w)) continue;
        if (!checkWord(w)) {
            seen.insert(w);
            const QStringList sugs = suggestions(w, 4);
            issues.push_back(QVariantMap{
                {QStringLiteral("word"), w},
                {QStringLiteral("start"), static_cast<int>(m.capturedStart())},
                {QStringLiteral("length"), static_cast<int>(m.capturedLength())},
                {QStringLiteral("best"), sugs.isEmpty() ? QString() : sugs.first()},
                {QStringLiteral("suggestions"), sugs}
            });
        }
    }
    return issues;
}

QVariantMap MxSpellChecker::applySpaceAutoFix(const QString& text, int cursorPosition) {
    if (m_mode != QLatin1String("auto") || !m_autoFixTypos || cursorPosition < 4 || cursorPosition > text.size())
        return {{QStringLiteral("changed"), false}};

    const QChar trigger = text.at(cursorPosition - 1);
    if (!trigger.isSpace() && trigger != QLatin1Char(',') && trigger != QLatin1Char('.') && trigger != QLatin1Char('!') && trigger != QLatin1Char('?'))
        return {{QStringLiteral("changed"), false}};

    int end = cursorPosition - 1;
    int start = end;
    while (start > 0 && text.at(start - 1).isLetter()) --start;
    const int len = end - start;
    if (len < 3 || len > 24) return {{QStringLiteral("changed"), false}};

    const QString word = text.mid(start, len);
    const QString low = word.toLower();
    if (!m_commonTypos.contains(low)) return {{QStringLiteral("changed"), false}};

    QString repl = m_commonTypos.value(low);
    if (word.at(0).isUpper() && !repl.isEmpty()) repl[0] = repl.at(0).toUpper();
    if (repl == word) return {{QStringLiteral("changed"), false}};

    QString updated = text;
    updated.replace(start, len, repl);
    const int newCursor = cursorPosition + (repl.size() - len);
    m_lastAutoFixNotice = QStringLiteral("✍️ Auto-Korrektur: „%1“ → „%2“").arg(word, repl);
    emit autoFixTriggered();
    return {
        {QStringLiteral("changed"), true},
        {QStringLiteral("text"), updated},
        {QStringLiteral("cursor"), newCursor},
        {QStringLiteral("originalWord"), word},
        {QStringLiteral("replacedWord"), repl},
        {QStringLiteral("start"), start},
        {QStringLiteral("replacedLength"), static_cast<int>(repl.size())}
    };
}

QString MxSpellChecker::replaceWordAt(const QString& text, int startPos, int length, const QString& replacement) const {
    if (startPos < 0 || length <= 0 || startPos + length > text.size() || replacement.isEmpty()) return text;
    QString copy = text;
    copy.replace(startPos, length, replacement);
    return copy;
}

} // namespace mx

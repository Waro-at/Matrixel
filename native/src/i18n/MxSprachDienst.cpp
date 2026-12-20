#include "i18n/MxSprachDienst.hpp"
#include "vault/MxSqliteVault.hpp"

#include <QCoreApplication>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonDocument>
#include <QJsonObject>
#include <QVariantMap>
#include <algorithm>

namespace mx {

namespace {
QString sortedLanguageFallback(const QVariantList& langs, const QString& fallbackEn) {
    if (!langs.isEmpty()) {
        const QString first = langs.first().toMap().value(QStringLiteral("code")).toString();
        if (!first.isEmpty()) return first;
    }
    return fallbackEn;
}
} // namespace

MxSprachDienst::MxSprachDienst(MxSqliteVault* vault, QObject* parent)
    : QObject(parent)
    , m_vault(vault) {
    for (const QString& dir : localeDirectories()) {
        if (QDir(dir).exists()) m_watcher.addPath(dir);
    }
    connect(&m_watcher, &QFileSystemWatcher::directoryChanged, this, [this](const QString&) {
        reloadLocales();
    });
    connect(&m_watcher, &QFileSystemWatcher::fileChanged, this, [this](const QString& p) {
        if (QFile::exists(p) && !m_watcher.files().contains(p)) m_watcher.addPath(p);
        reloadLocales();
    });

    reloadLocales();
}

QStringList MxSprachDienst::localeDirectories() const {
    return {
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/locales"),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/locales"),
        QCoreApplication::applicationDirPath() + QStringLiteral("/../share/locales"),
        QDir::homePath() + QStringLiteral("/Matrixel/src/i18n/locales"),
        QStringLiteral("/usr/share/matrixel/locales")
    };
}

QString MxSprachDienst::resolveLocaleFile(const QString& code) const {
    for (const QString& dir : localeDirectories()) {
        const QString candidate = dir + QLatin1Char('/') + code + QStringLiteral(".json");
        if (QFileInfo::exists(candidate)) return candidate;
    }
    return {};
}

void MxSprachDienst::scanAvailableLocales() {
    struct FoundLang {
        int order {999};
        QString code;
        QString flag;
        QString label;
    };
    QHash<QString, FoundLang> byCode;

    const QStringList dirs = localeDirectories();
    for (int idx = dirs.size() - 1; idx >= 0; --idx) {
        QDir d(dirs[idx]);
        if (!d.exists()) continue;
        const QFileInfoList files = d.entryInfoList({QStringLiteral("*.json")}, QDir::Files, QDir::Name);
        for (const QFileInfo& fi : files) {
            QFile f(fi.absoluteFilePath());
            if (!f.open(QIODevice::ReadOnly)) continue;
            const QJsonObject obj = QJsonDocument::fromJson(f.readAll()).object();
            if (obj.isEmpty()) continue;

            const QJsonObject meta = obj.value(QStringLiteral("_meta")).toObject();
            const QString code = meta.value(QStringLiteral("code")).toString(fi.completeBaseName()).trimmed().toLower();
            if (code.isEmpty()) continue;

            FoundLang item;
            item.code = code;
            item.order = meta.value(QStringLiteral("order")).toInt(999);
            item.flag = meta.value(QStringLiteral("flag")).toString();
            item.label = meta.value(QStringLiteral("label")).toString(code.toUpper());
            byCode.insert(code, item);

            if (!m_watcher.files().contains(fi.absoluteFilePath())) {
                m_watcher.addPath(fi.absoluteFilePath());
            }
        }
    }

    std::vector<FoundLang> sorted;
    sorted.reserve(static_cast<std::size_t>(byCode.size()));
    for (auto it = byCode.cbegin(); it != byCode.cend(); ++it) sorted.push_back(it.value());

    std::sort(sorted.begin(), sorted.end(), [](const FoundLang& a, const FoundLang& b) {
        if (a.order != b.order) return a.order < b.order;
        return a.label.compare(b.label, Qt::CaseInsensitive) < 0;
    });

    m_availableLanguages.clear();
    for (const FoundLang& fl : sorted) {
        QVariantMap m;
        m.insert(QStringLiteral("code"), fl.code);
        m.insert(QStringLiteral("flag"), fl.flag);
        m.insert(QStringLiteral("label"), fl.label);
        m_availableLanguages.append(m);
    }

    m_defaultLang = sorted.empty() ? QString() : sorted.front().code;
}

void MxSprachDienst::loadLocaleJson(const QString& code, QHash<QString, QString>& target) const {
    target.clear();
    if (code.isEmpty()) return;
    const QString path = resolveLocaleFile(code);
    if (path.isEmpty()) return;

    QFile f(path);
    if (!f.open(QIODevice::ReadOnly)) return;
    const QJsonObject obj = QJsonDocument::fromJson(f.readAll()).object();
    for (auto it = obj.begin(); it != obj.end(); ++it) {
        if (it.value().isString()) {
            target.insert(it.key(), it.value().toString());
        }
    }
}

void MxSprachDienst::reloadLocales() {
    scanAvailableLocales();
    const QString enCode = QStringLiteral("en");
    if (!resolveLocaleFile(enCode).isEmpty()) {
        m_defaultLang = enCode;
    }
    if (m_currentLang.isEmpty() && m_vault) {
        const QString initial = sortedLanguageFallback(m_availableLanguages, m_defaultLang);
        m_currentLang = m_vault->getSetting(QStringLiteral("ui_lang"), initial).trimmed().toLower();
    }
    if (m_currentLang.isEmpty()) m_currentLang = m_defaultLang;

    // Universeller Fallback ist IMMER Englisch (en.json)!
    loadLocaleJson(m_defaultLang, m_fallbackStrings);
    if (m_currentLang == m_defaultLang) {
        m_strings = m_fallbackStrings;
    } else {
        loadLocaleJson(m_currentLang, m_strings);
    }
    ++m_rev;
    emit languageChanged();
}

void MxSprachDienst::setCurrentLang(const QString& code) {
    const QString clean = code.trimmed().toLower();
    if (clean.isEmpty() || clean == m_currentLang) return;
    m_currentLang = clean;
    if (m_vault) m_vault->setSetting(QStringLiteral("ui_lang"), m_currentLang);
    if (m_currentLang == m_defaultLang) {
        m_strings = m_fallbackStrings;
    } else {
        loadLocaleJson(m_currentLang, m_strings);
    }
    ++m_rev;
    emit languageChanged();
}

QString MxSprachDienst::t(const QString& key, const QString& fallback) const {
    auto it = m_strings.constFind(key);
    if (it != m_strings.constEnd() && !it.value().isEmpty()) return it.value();
    auto fb = m_fallbackStrings.constFind(key);
    if (fb != m_fallbackStrings.constEnd() && !fb.value().isEmpty()) return fb.value();
    return fallback.isEmpty() ? key : fallback;
}

} // namespace mx

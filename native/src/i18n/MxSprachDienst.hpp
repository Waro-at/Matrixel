#pragma once

#include <QFileSystemWatcher>
#include <QHash>
#include <QObject>
#include <QString>
#include <QVariantList>

namespace mx {

class MxSqliteVault;

class MxSprachDienst : public QObject {
    Q_OBJECT
    Q_PROPERTY(QString currentLang READ currentLang WRITE setCurrentLang NOTIFY languageChanged)
    Q_PROPERTY(QVariantList availableLanguages READ availableLanguages NOTIFY languageChanged)
    Q_PROPERTY(int loadedKeyCount READ loadedKeyCount NOTIFY languageChanged)
    Q_PROPERTY(int rev READ rev NOTIFY languageChanged)

public:
    explicit MxSprachDienst(MxSqliteVault* vault, QObject* parent = nullptr);

    QString currentLang() const { return m_currentLang; }
    void setCurrentLang(const QString& code);

    QVariantList availableLanguages() const { return m_availableLanguages; }
    int loadedKeyCount() const { return m_strings.size(); }
    int rev() const { return m_rev; }

    Q_INVOKABLE QString t(const QString& key, const QString& fallback = QString()) const;
    Q_INVOKABLE void reloadLocales();

signals:
    void languageChanged();

private:
    void scanAvailableLocales();
    void loadLocaleJson(const QString& code, QHash<QString, QString>& target) const;
    QStringList localeDirectories() const;
    QString resolveLocaleFile(const QString& code) const;

    MxSqliteVault* m_vault {nullptr};
    QFileSystemWatcher m_watcher;
    QString m_currentLang;
    QString m_defaultLang;
    QVariantList m_availableLanguages;
    QHash<QString, QString> m_strings;
    QHash<QString, QString> m_fallbackStrings;
    int m_rev {1};
};

} // namespace mx

#pragma once

#include <QHash>
#include <QLibrary>
#include <QObject>
#include <QSet>
#include <QString>
#include <QStringList>
#include <QVariantList>
#include <QVariantMap>

namespace mx {

class MxSqliteVault;

class MxSpellChecker : public QObject {
    Q_OBJECT
    // mode: "off" | "highlight" | "auto"
    Q_PROPERTY(QString mode READ mode WRITE setMode NOTIFY settingsChanged)
    Q_PROPERTY(QString language READ language WRITE setLanguage NOTIFY settingsChanged)
    Q_PROPERTY(bool ignoreCodeAndPaths READ ignoreCodeAndPaths WRITE setIgnoreCodeAndPaths NOTIFY settingsChanged)
    Q_PROPERTY(bool autoFixTypos READ autoFixTypos WRITE setAutoFixTypos NOTIFY settingsChanged)
    Q_PROPERTY(bool backendReady READ backendReady NOTIFY settingsChanged)
    Q_PROPERTY(QString backendStatus READ backendStatus NOTIFY settingsChanged)
    Q_PROPERTY(QStringList userWords READ userWords NOTIFY userWordsChanged)
    Q_PROPERTY(QVariantList availableLanguages READ availableLanguages CONSTANT)
    Q_PROPERTY(QString lastAutoFixNotice READ lastAutoFixNotice NOTIFY autoFixTriggered)

public:
    explicit MxSpellChecker(MxSqliteVault* vault, QObject* parent = nullptr);
    ~MxSpellChecker() override;

    QString mode() const { return m_mode; }
    void setMode(const QString& m);

    QString language() const { return m_language; }
    void setLanguage(const QString& lang);

    bool ignoreCodeAndPaths() const { return m_ignoreCodeAndPaths; }
    void setIgnoreCodeAndPaths(bool on);

    bool autoFixTypos() const { return m_autoFixTypos; }
    void setAutoFixTypos(bool on);

    bool backendReady() const { return m_hunHandle != nullptr || !m_fallbackDict.isEmpty(); }
    QString backendStatus() const { return m_backendStatus; }
    QStringList userWords() const;
    QVariantList availableLanguages() const;
    QString lastAutoFixNotice() const { return m_lastAutoFixNotice; }

    Q_INVOKABLE bool checkWord(const QString& word) const;
    Q_INVOKABLE QStringList suggestions(const QString& word, int maxCount = 5) const;
    Q_INVOKABLE QVariantList inspectDraft(const QString& text, int maxIssues = 6) const;
    Q_INVOKABLE QVariantMap applySpaceAutoFix(const QString& text, int cursorPosition);
    Q_INVOKABLE QString replaceWordAt(const QString& text, int startPos, int length, const QString& replacement) const;
    Q_INVOKABLE void addUserWord(const QString& word);
    Q_INVOKABLE void removeUserWord(const QString& word);
    Q_INVOKABLE void clearAutoFixNotice();

signals:
    void settingsChanged();
    void userWordsChanged();
    void autoFixTriggered();

private:
    void reloadDictionary();
    void unloadHunspell();
    void loadUserDictionary();
    void saveUserDictionary() const;
    bool shouldSkipToken(const QString& token) const;
    QByteArray encodeForHunspell(const QString& word) const;
    QString decodeFromHunspell(const char* raw) const;

    MxSqliteVault* m_vault {nullptr};
    QString m_mode {QStringLiteral("highlight")};
    QString m_language {QStringLiteral("de_AT")};
    bool m_ignoreCodeAndPaths {true};
    bool m_autoFixTypos {true};
    QString m_backendStatus;
    QString m_lastAutoFixNotice;

    QLibrary m_hunLib;
    void* m_hunHandle {nullptr};
    bool m_hunIso88591 {false};
    mutable QHash<QString, QStringList> m_suggestCache;
    using FnCreate  = void* (*)(const char*, const char*);
    using FnDestroy = void (*)(void*);
    using FnSpell   = int (*)(void*, const char*);
    using FnSuggest = int (*)(void*, char***, const char*);
    using FnFreeList= void (*)(void*, char***, int);
    using FnAdd     = int (*)(void*, const char*);

    FnCreate   m_fnCreate {nullptr};
    FnDestroy  m_fnDestroy {nullptr};
    FnSpell    m_fnSpell {nullptr};
    FnSuggest  m_fnSuggest {nullptr};
    FnFreeList m_fnFreeList {nullptr};
    FnAdd      m_fnAdd {nullptr};

    QSet<QString> m_fallbackDict;
    QSet<QString> m_userDict;
    QSet<QString> m_builtinTechWords;
    QHash<QString, QString> m_commonTypos;
};

} // namespace mx

#pragma once

#include <QHash>
#include <QObject>
#include <QString>
#include <QStringList>
#include <QVariantList>

namespace mx {

class MxSqliteVault;

struct PerPackTypographyOverride {
    QString sans;
    QString mono;
    QString heading;
    double letterSpacing {0.0};
    bool hasLetterSpacing {false};
    double lineHeight {1.35};
    bool hasLineHeight {false};

    bool isEmpty() const {
        return sans.isEmpty() && mono.isEmpty() && heading.isEmpty()
               && !hasLetterSpacing && !hasLineHeight;
    }
};

class MxFontRegistry : public QObject {
    Q_OBJECT
    Q_PROPERTY(QString sansFamily READ sansFamily NOTIFY typographyChanged)
    Q_PROPERTY(QString monoFamily READ monoFamily NOTIFY typographyChanged)
    Q_PROPERTY(QString headingFamily READ headingFamily NOTIFY typographyChanged)
    Q_PROPERTY(QString requestedSans READ requestedSans WRITE setRequestedSans NOTIFY typographyChanged)
    Q_PROPERTY(QString requestedMono READ requestedMono WRITE setRequestedMono NOTIFY typographyChanged)
    Q_PROPERTY(QString requestedHeading READ requestedHeading WRITE setRequestedHeading NOTIFY typographyChanged)
    Q_PROPERTY(qreal letterSpacing READ letterSpacing WRITE setLetterSpacing NOTIFY typographyChanged)
    Q_PROPERTY(qreal lineHeight READ lineHeight WRITE setLineHeight NOTIFY typographyChanged)
    Q_PROPERTY(int zoomPercent READ zoomPercent WRITE setZoomPercent NOTIFY zoomChanged)
    Q_PROPERTY(qreal zoomScale READ zoomScale WRITE setZoomScale NOTIFY zoomChanged)
    Q_PROPERTY(int loadedLocalFontCount READ loadedLocalFontCount NOTIFY fontsCatalogChanged)
    Q_PROPERTY(QString userFontsDir READ userFontsDir CONSTANT)
    Q_PROPERTY(QVariantList sansFontOptions READ sansFontOptions NOTIFY fontsCatalogChanged)
    Q_PROPERTY(QVariantList headingFontOptions READ headingFontOptions NOTIFY fontsCatalogChanged)
    Q_PROPERTY(QVariantList monoFontOptions READ monoFontOptions NOTIFY fontsCatalogChanged)
    Q_PROPERTY(QVariantList typographyPresets READ typographyPresets CONSTANT)
    Q_PROPERTY(bool hasUserOverride READ hasUserOverride NOTIFY typographyChanged)
    Q_PROPERTY(QString statusMessage READ statusMessage NOTIFY statusChanged)

public:
    explicit MxFontRegistry(MxSqliteVault* vault = nullptr, QObject* parent = nullptr);

    static QStringList defaultSearchDirectories();
    static QString userFontsDirectoryPath();
    static void scanAndLoadFonts(const QStringList& searchDirs);
    static bool registerLocalFontFile(const QString& filePath, QStringList* outFamilies = nullptr, QString* outError = nullptr);
    static int localFontFilesCount();
    static QStringList localLoadedFamilies();
    static QString findLocalFontFileForFamily(const QString& familyName);

    static QString resolveSansFamily(const QString& preferred);
    static QString resolveHeadingFamily(const QString& preferred, const QString& fallbackSans);
    static QString resolveReadingFamily(const QString& preferred, const QString& fallbackSans);
    static QString resolveMonoFamily(const QString& preferred);

    void attachVault(MxSqliteVault* vault);
    void syncFromPack(const QString& packId,
                      const QString& packSans,
                      const QString& packMono,
                      const QString& packHeading,
                      double packLetterSpacing,
                      double packLineHeight);

    QString sansFamily() const;
    QString monoFamily() const;
    QString headingFamily() const;

    QString requestedSans() const;
    QString requestedMono() const;
    QString requestedHeading() const;
    qreal letterSpacing() const;
    qreal lineHeight() const;

    int zoomPercent() const { return m_zoomPercent; }
    qreal zoomScale() const { return static_cast<qreal>(m_zoomPercent) / 100.0; }
    int loadedLocalFontCount() const { return localFontFilesCount(); }
    QString userFontsDir() const { return userFontsDirectoryPath(); }

    QVariantList sansFontOptions() const;
    QVariantList headingFontOptions() const;
    QVariantList monoFontOptions() const;
    QVariantList typographyPresets() const;
    bool hasUserOverride() const;
    QString statusMessage() const { return m_statusMsg; }

    Q_INVOKABLE void setRequestedSans(const QString& family);
    Q_INVOKABLE void setRequestedMono(const QString& family);
    Q_INVOKABLE void setRequestedHeading(const QString& family);
    Q_INVOKABLE void setLetterSpacing(qreal px);
    Q_INVOKABLE void setLineHeight(qreal factor);
    Q_INVOKABLE void setZoomPercent(int percent);
    Q_INVOKABLE void setZoomScale(qreal scale);

    Q_INVOKABLE bool loadLocalFontFile(const QString& filePath);
    Q_INVOKABLE bool importUserFontFile(const QString& sourcePath, const QString& targetRole = QStringLiteral("sans"));
    Q_INVOKABLE void rescanLocalFonts();
    void scanDirectoriesQuietly(const QStringList& searchDirs);
    Q_INVOKABLE void applyTypographyPreset(const QString& presetId);
    Q_INVOKABLE void resetToPackDefaults();

signals:
    void typographyChanged();
    void zoomChanged();
    void fontsCatalogChanged();
    void statusChanged();

private:
    static QString pickInstalledFamily(const QStringList& candidates, const QString& ultimateFallback);
    static bool hasValidSfntHeader(const QString& filePath, QString* outReason);
    static QHash<QString, QString>& cache();
    static QHash<QString, QStringList>& loadedFileMap();

    QVariantList buildRoleOptions(const QStringList& curated, bool monoOnly) const;
    QString stateFilePath() const;
    void loadPersistedState();
    void savePersistedState() const;
    void setStatus(const QString& msg);

    MxSqliteVault* m_vault {nullptr};
    QString m_activePackId {QStringLiteral("studio")};
    QString m_packSans {QStringLiteral("Inter")};
    QString m_packMono {QStringLiteral("JetBrains Mono")};
    QString m_packHeading;
    double m_packLetterSpacing {0.0};
    double m_packLineHeight {1.35};

    QHash<QString, PerPackTypographyOverride> m_overridesByPack;
    int m_zoomPercent {100}; // Hart geklemmt auf [85, 130]
    QString m_statusMsg;
};

} // namespace mx

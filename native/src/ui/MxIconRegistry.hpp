#pragma once

#include <QByteArray>
#include <QHash>
#include <QMutex>
#include <QObject>
#include <QSet>
#include <QString>
#include <QStringList>
#include <QVariantList>
#include <atomic>
#include <vector>

namespace mx {

class MxDesignEngine;

struct IconSetManifestSpec {
    QString id;
    QString name;
    QString description;
    QString version {QStringLiteral("2.0")};
    QString fallbackSet {QStringLiteral("studio-clean")};
    bool tintable {true};
    bool tintRaster {false};
    bool pixelPerfect {false};
    bool isCustom {false};
    QSet<QString> untintedIcons;
    QSet<QString> tintedIcons;
    QHash<QString, QString> aliases;
    QStringList rootDirs;
};

struct ResolvedIconCandidate {
    QString setId;
    QString iconName;
    QString filePath;
    bool isRaster {false};
    bool allowTint {true};
    bool pixelPerfect {false};
    int stage {4}; // 1=Pack, 2=UserSet, 3=SystemSet, 4=StudioCleanFallback
};

class MxIconRegistry : public QObject {
    Q_OBJECT
    Q_PROPERTY(QString activeSetId READ activeSetId WRITE setActiveSetId NOTIFY iconSetChanged)
    Q_PROPERTY(int iconSetVersion READ iconSetVersion NOTIFY iconSetChanged)
    Q_PROPERTY(QVariantList availableSets READ availableSets NOTIFY iconSetsCatalogChanged)
    Q_PROPERTY(QString userIconsDir READ userIconsDir CONSTANT)
    Q_PROPERTY(QString lastWarning READ lastWarning NOTIFY iconSetsCatalogChanged)

public:
    explicit MxIconRegistry(QObject* parent = nullptr);

    static MxIconRegistry* globalInstance();

    void attachDesignEngine(MxDesignEngine* designEngine);

    QString activeSetId() const;
    void setActiveSetId(const QString& setId);
    void syncFromPackSetId(const QString& packSetId, const QString& packId = QString());

    int iconSetVersion() const { return m_version.load(std::memory_order_relaxed); }
    void bumpVersion();

    QVariantList availableSets() const;
    static QString userIconsDir();
    static QStringList systemIconsRootDirs();
    static QString sanitizeIconToken(const QString& raw);
    static QString normalizeSetId(const QString& rawSetId, const QString& packId = QString());

    QString lastWarning() const;

    Q_INVOKABLE bool shouldTintIcon(const QString& setId,
                                    const QString& iconName,
                                    bool isRaster = false,
                                    const QByteArray& optionalSvgBytes = QByteArray()) const;

    Q_INVOKABLE QString resolveIconPath(const QString& setId,
                                        const QString& iconName,
                                        const QString& packId = QString()) const;

    std::vector<ResolvedIconCandidate> resolveCandidates(const QString& packId,
                                                         const QString& requestedSetId,
                                                         const QString& rawIconName) const;

    static QByteArray synthesizeFallbackSvg(const QString& cleanName);

    Q_INVOKABLE void reloadIconSets();
    QStringList watchedPathsSnapshot() const;

signals:
    void iconSetChanged();
    void iconSetsCatalogChanged();

private:
    bool parseSetManifestFile(const QString& manifestPath, IconSetManifestSpec& inoutSpec, QString* outErr) const;
    IconSetManifestSpec defaultBuiltinSpec(const QString& setId) const;

    mutable QMutex m_mutex;
    MxDesignEngine* m_designEngine {nullptr};
    QString m_activeSetId {QStringLiteral("studio-clean")};
    QHash<QString, IconSetManifestSpec> m_sets;
    QHash<QString, IconSetManifestSpec> m_lastValidCustomSpecs;
    QStringList m_setOrder;
    QStringList m_watchedPaths;
    QString m_lastWarning;
    std::atomic<int> m_version {1};
};

} // namespace mx

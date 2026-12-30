#pragma once

#include <QHash>
#include <QJsonObject>
#include <QObject>
#include <QString>

namespace mx {

class MxSqliteVault;

class MxSoundEngine : public QObject {
    Q_OBJECT
    Q_PROPERTY(QString activePackId READ activePackId WRITE setActivePackId NOTIFY soundChanged)
    Q_PROPERTY(QString activeProfile READ activeProfile WRITE setActiveProfile NOTIFY soundChanged)
    Q_PROPERTY(bool muted READ muted WRITE setMuted NOTIFY soundChanged)
    Q_PROPERTY(qreal volume READ volume WRITE setVolume NOTIFY soundChanged)

public:
    explicit MxSoundEngine(MxSqliteVault* vault = nullptr, QObject* parent = nullptr);

    QString activePackId() const { return m_activePackId; }
    void setActivePackId(const QString& packId);

    QString activeProfile() const { return m_activeProfile; }
    void setActiveProfile(const QString& profileId);

    bool muted() const { return m_muted; }
    void setMuted(bool mute);

    qreal volume() const { return m_volume; }
    void setVolume(qreal vol);

    Q_INVOKABLE void playEvent(const QString& eventName);
    Q_INVOKABLE void playPreview();
    Q_INVOKABLE void clearWaveCache();

signals:
    void soundChanged();

private:
    QString findCustomWav(const QString& eventName) const;
    QJsonObject loadSoundSpecJson() const;
    QString ensureSynthesizedWav(const QString& eventName, int volumePercent);
    static QByteArray buildWaveFromEventSpec(const QJsonObject& evObj, double gainScale);

    MxSqliteVault* m_vault {nullptr};
    QString m_activePackId;
    QString m_activeProfile {QStringLiteral("soft-wood")};
    bool m_muted {false};
    qreal m_volume {0.55};
    qint64 m_lastPlayMs {0};
    QString m_audioPlayerBin;
    QHash<QString, QString> m_wavCache;
};

} // namespace mx

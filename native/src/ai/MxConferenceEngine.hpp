#pragma once

#include "MxNativeModelCatalog.hpp"
#include "MxStreamProviders.hpp"
#include <QNetworkAccessManager>
#include <QObject>
#include <QString>
#include <QStringList>
#include <QVariantList>
#include <memory>

namespace mx {

class MxConferenceEngine : public QObject {
    Q_OBJECT
    Q_PROPERTY(QVariantList seats READ seats NOTIFY seatsChanged)
    Q_PROPERTY(QVariantList transcript READ transcript NOTIFY transcriptChanged)
    Q_PROPERTY(bool running READ running NOTIFY runningChanged)
    Q_PROPERTY(QString activeSpeakerLabel READ activeSpeakerLabel NOTIFY runningChanged)
    Q_PROPERTY(int totalRounds READ totalRounds WRITE setTotalRounds NOTIFY seatsChanged)

public:
    explicit MxConferenceEngine(MxNativeModelCatalog* catalog, QObject* parent = nullptr);

    QVariantList seats() const { return m_seats; }
    QVariantList transcript() const { return m_transcript; }
    bool running() const { return m_running; }
    QString activeSpeakerLabel() const { return m_activeSpeakerLabel; }
    int totalRounds() const { return m_totalRounds; }
    void setTotalRounds(int rounds);

    Q_INVOKABLE void resetDefaultSeats();
    Q_INVOKABLE void addSeat(const QString& roleTitle, const QString& modelFullId, const QString& personaHint);
    Q_INVOKABLE void removeSeat(int index);
    Q_INVOKABLE void setSeatModel(int index, const QString& modelFullId);

    Q_INVOKABLE void startConference(const QString& topic);
    Q_INVOKABLE void injectHumanTurn(const QString& speakerName, const QString& message);
    Q_INVOKABLE void stopConference();
    Q_INVOKABLE void clearTranscript();
    Q_INVOKABLE QString exportMarkdownTranscript() const;

signals:
    void seatsChanged();
    void transcriptChanged();
    void runningChanged();

private:
    void advanceNextSeat();

    MxNativeModelCatalog* m_catalog {nullptr};
    QNetworkAccessManager m_net;
    std::unique_ptr<IMxStreamProvider> m_provider;

    QVariantList m_seats;
    QVariantList m_transcript;
    QString m_topic;
    QString m_activeSpeakerLabel;
    int m_totalRounds {2};
    int m_currentRound {0};
    int m_currentSeatIdx {-1};
    bool m_running {false};
};

} // namespace mx

#pragma once

#include <QObject>
#include <QNetworkAccessManager>
#include <QVariantList>

namespace mx {

class MxSqliteVault;

class MxOrchesterAndZoellner : public QObject {
    Q_OBJECT
    Q_PROPERTY(bool zoellnerEnabled READ zoellnerEnabled WRITE setZoellnerEnabled NOTIFY zoellnerChanged)
    Q_PROPERTY(int maskedTotal READ maskedTotal NOTIFY zoellnerChanged)
    Q_PROPERTY(QString lastZoellnerNote READ lastZoellnerNote NOTIFY zoellnerChanged)
    Q_PROPERTY(QVariantList musicians READ musicians NOTIFY musiciansChanged)
    Q_PROPERTY(bool busy READ busy NOTIFY stateChanged)
    Q_PROPERTY(QString activeRoleLabel READ activeRoleLabel NOTIFY stateChanged)
    Q_PROPERTY(QString lastResult READ lastResult NOTIFY stateChanged)

public:
    explicit MxOrchesterAndZoellner(MxSqliteVault* vault, QObject* parent = nullptr);

    bool zoellnerEnabled() const { return m_zoellnerEnabled; }
    void setZoellnerEnabled(bool on);
    int maskedTotal() const { return m_maskedTotal; }
    QString lastZoellnerNote() const { return m_lastNote; }

    QVariantList musicians() const { return m_musicians; }
    bool busy() const { return m_busy; }
    QString activeRoleLabel() const { return m_activeRoleLabel; }
    QString lastResult() const { return m_lastResult; }

    // 0-ms lokaler C++20 Datenschutz-Zöllner (Luhn, IBAN, API-Keys)
    Q_INVOKABLE QString scrubPromptForCloud(const QString& input);
    Q_INVOKABLE void reloadMusicians();
    Q_INVOKABLE void delegateScoreSheet(const QString& roleId, const QString& scoreSheet, const QString& inputText);

signals:
    void zoellnerChanged();
    void musiciansChanged();
    void stateChanged();

private:
    static bool passesLuhn(const QString& digitsOnly);

    MxSqliteVault* m_vault = nullptr;
    QNetworkAccessManager m_net;
    bool m_zoellnerEnabled = true;
    int m_maskedTotal = 0;
    QString m_lastNote = QStringLiteral("🛡️ 0-ms Zöllner wachsam (IBAN · Luhn-Karten · API-Keys)");
    QVariantList m_musicians;
    bool m_busy = false;
    QString m_activeRoleLabel;
    QString m_lastResult;
};

} // namespace mx

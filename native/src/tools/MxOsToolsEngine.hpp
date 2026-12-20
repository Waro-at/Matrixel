#pragma once
#include "../vault/MxSqliteVault.hpp"
#include <QObject>
#include <QTimer>
#include <QVariantList>

namespace mx {

class MxOsToolsEngine : public QObject {
    Q_OBJECT
    Q_PROPERTY(int timerRemainingSec READ timerRemainingSec NOTIFY timerChanged)
    Q_PROPERTY(bool timerRunning READ timerRunning NOTIFY timerChanged)
    Q_PROPERTY(QString timerLabel READ timerLabel NOTIFY timerChanged)
    Q_PROPERTY(bool alarmRinging READ alarmRinging NOTIFY timerChanged)
    Q_PROPERTY(QVariantList processList READ processList NOTIFY processesChanged)
    Q_PROPERTY(double cpuLoadPercent READ cpuLoadPercent NOTIFY processesChanged)
    Q_PROPERTY(QString ramSummary READ ramSummary NOTIFY processesChanged)
    Q_PROPERTY(bool magnifierActive READ magnifierActive WRITE setMagnifierActive NOTIFY accessibilityChanged)
    Q_PROPERTY(double magnifierZoom READ magnifierZoom WRITE setMagnifierZoom NOTIFY accessibilityChanged)
    Q_PROPERTY(bool virtualKeyboardVisible READ virtualKeyboardVisible WRITE setVirtualKeyboardVisible NOTIFY accessibilityChanged)
    Q_PROPERTY(bool appLocked READ appLocked NOTIFY lockChanged)
    Q_PROPERTY(bool hasPinConfigured READ hasPinConfigured NOTIFY lockChanged)
    Q_PROPERTY(QVariantList calcHistory READ calcHistory NOTIFY calcChanged)

public:
    explicit MxOsToolsEngine(MxSqliteVault* vault, QObject* parent = nullptr);

    int timerRemainingSec() const { return m_remainingSec; }
    bool timerRunning() const { return m_timer.isActive(); }
    QString timerLabel() const;
    bool alarmRinging() const { return m_alarmRinging; }

    QVariantList processList() const { return m_processes; }
    double cpuLoadPercent() const { return m_cpuLoad; }
    QString ramSummary() const { return m_ramSummary; }

    bool magnifierActive() const { return m_magnifierActive; }
    void setMagnifierActive(bool on);
    double magnifierZoom() const { return m_magnifierZoom; }
    void setMagnifierZoom(double z);

    bool virtualKeyboardVisible() const { return m_vkVisible; }
    void setVirtualKeyboardVisible(bool v);

    bool appLocked() const { return m_locked; }
    bool hasPinConfigured() const;
    QVariantList calcHistory() const { return m_calcHistory; }

    Q_INVOKABLE void startTimerMinutes(int minutes, const QString& note = QString());
    Q_INVOKABLE void stopTimer();
    Q_INVOKABLE void snooze5Min();
    Q_INVOKABLE void dismissAlarm();

    Q_INVOKABLE void refreshProcesses();
    Q_INVOKABLE QString evaluateCalc(const QString& expression);
    Q_INVOKABLE void clearCalcHistory();

    Q_INVOKABLE void configurePin(const QString& pin);
    Q_INVOKABLE void lockNow();
    Q_INVOKABLE bool unlockWithPin(const QString& pin);
    Q_INVOKABLE void sendVirtualKey(const QString& keyToken);

signals:
    void timerChanged();
    void processesChanged();
    void accessibilityChanged();
    void lockChanged();
    void calcChanged();

private:
    MxSqliteVault* m_vault = nullptr;
    QTimer m_timer;
    int m_remainingSec = 0;
    QString m_timerNote;
    bool m_alarmRinging = false;

    QVariantList m_processes;
    double m_cpuLoad = 0.0;
    QString m_ramSummary;

    bool m_magnifierActive = false;
    double m_magnifierZoom = 1.6;
    bool m_vkVisible = false;
    bool m_locked = false;
    QVariantList m_calcHistory;
};

} // namespace mx

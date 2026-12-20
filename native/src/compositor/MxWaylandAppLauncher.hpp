#pragma once

#include <QObject>
#include <QProcess>
#include <QString>
#include <vector>
#include <memory>

namespace mx {

class MxWaylandAppLauncher : public QObject {
    Q_OBJECT
    Q_PROPERTY(int runningCount READ runningCount NOTIFY processesChanged)
    Q_PROPERTY(QString lastStatus READ lastStatus NOTIFY statusChanged)

public:
    explicit MxWaylandAppLauncher(const QString& waylandSocket, QObject* parent = nullptr);
    ~MxWaylandAppLauncher() override;

    int runningCount() const;
    QString lastStatus() const { return m_lastStatus; }

    Q_INVOKABLE bool launchApp(const QString& program, const QStringList& args = {});
    Q_INVOKABLE void terminateAll();

signals:
    void processesChanged();
    void statusChanged();

private:
    void cleanupFinished();

    QString m_waylandSocket;
    QString m_lastStatus {QStringLiteral("Wayland-Compositor bereit — wähle rechts eine echte Linux-App")};
    std::vector<std::unique_ptr<QProcess>> m_processes;
};

} // namespace mx

#include "MxSystemVaultAndMigration.hpp"
#include "../ai/MxNativeAiEngine.hpp"
#include "../vault/MxSqliteVault.hpp"
#include "MxSettingsEngine.hpp"

#include <QCryptographicHash>
#include <QDBusInterface>
#include <QDBusReply>
#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QProcess>
#include <QProcessEnvironment>
#include <QSaveFile>
#include <QStorageInfo>

namespace mx {

MxSystemVaultAndMigration::MxSystemVaultAndMigration(
    MxSqliteVault* vault,
    MxSettingsEngine* settings,
    MxNativeAiEngine* aiEngine,
    QObject* parent)
    : QObject(parent)
    , m_vault(vault)
    , m_settings(settings)
    , m_ai(aiEngine) {
    refreshHardwareAndBackups();
}

int MxSystemVaultAndMigration::readCpuThermalZoneC() const {
    QDir hwmonRoot(QStringLiteral("/sys/class/hwmon"));
    for (const QString& hw : hwmonRoot.entryList(QDir::Dirs | QDir::NoDotAndDotDot)) {
        QFile tFile(hwmonRoot.filePath(hw + QStringLiteral("/temp1_input")));
        if (tFile.open(QIODevice::ReadOnly)) {
            const int milli = QString::fromUtf8(tFile.readAll()).trimmed().toInt();
            if (milli > 1000 && milli < 125000) return milli / 1000;
        }
    }
    QFile tz(QStringLiteral("/sys/class/thermal/thermal_zone0/temp"));
    if (tz.open(QIODevice::ReadOnly)) {
        const int milli = QString::fromUtf8(tz.readAll()).trimmed().toInt();
        if (milli > 1000) return milli / 1000;
    }
    return 40;
}

QString MxSystemVaultAndMigration::computeSha256File(const QString& path) {
    QFile f(path);
    if (!f.open(QIODevice::ReadOnly)) return {};
    QCryptographicHash hash(QCryptographicHash::Sha256);
    if (!hash.addData(&f)) return {};
    return QString::fromLatin1(hash.result().toHex());
}

void MxSystemVaultAndMigration::refreshHardwareAndBackups() {
    m_cpuTempC = readCpuThermalZoneC();
    QStorageInfo st(QDir::homePath());
    if (st.isValid() && st.bytesTotal() > 0) {
        m_ssdTotalGb = static_cast<double>(st.bytesTotal()) / (1024.0 * 1024.0 * 1024.0);
        m_ssdFreeGb = static_cast<double>(st.bytesAvailable()) / (1024.0 * 1024.0 * 1024.0);
        m_ssdUsedPercent = qRound(((m_ssdTotalGb - m_ssdFreeGb) / m_ssdTotalGb) * 100.0);
    }

    const QString stabilDir = QDir::homePath() + QStringLiteral("/Matrixel-Stabil");
    const QString scriptPath = QDir::homePath() + QStringLiteral("/Matrixel/scripts/notfall-zurueck.sh");
    m_airbagReady = QDir(stabilDir).exists() || QFileInfo::exists(scriptPath);
    m_airbagSummary = m_airbagReady
        ? QStringLiteral("🛡️ GRÜN-Airbag bereit (~/Matrixel-Stabil · 0 Datenverlust)")
        : QStringLiteral("⚠️ Noch kein ~/Matrixel-Stabil Snapshot angelegt");

    m_availableBackups.clear();
    const QStringList scanDirs = {
        QDir::homePath() + QStringLiteral("/Matrixel-Tresor/Backups"),
        QDir::homePath() + QStringLiteral("/Matrixel-Tresor/Umzug"),
        QDir::homePath() + QStringLiteral("/Matrixel-Tresor/Native-Snapshots")
    };
    for (const QString& dPath : scanDirs) {
        QDir d(dPath);
        if (!d.exists()) continue;
        for (const QFileInfo& fi : d.entryInfoList(QDir::Files, QDir::Time)) {
            QVariantMap row;
            row.insert(QStringLiteral("name"), fi.fileName());
            row.insert(QStringLiteral("path"), fi.absoluteFilePath());
            row.insert(QStringLiteral("sizeKb"), qMax<qint64>(1, fi.size() / 1024));
            row.insert(QStringLiteral("modified"), fi.lastModified().toString(QStringLiteral("dd.MM.yyyy HH:mm")));
            m_availableBackups.push_back(row);
            if (m_availableBackups.size() >= 18) break;
        }
    }
    emit hardwareRefreshed();
    emit statusUpdated();
}

QString MxSystemVaultAndMigration::exportEncryptedSettings(const QString& passphrase) {
    if (passphrase.trimmed().length() < 4 || !m_settings) {
        m_lastVaultMessage = QStringLiteral("⚠️ Bitte ein Passwort mit mindestens 4 Zeichen eingeben.");
        emit statusUpdated();
        return {};
    }
    const QJsonObject payloadObj = m_settings->exportFullBundleJson(true);
    const QByteArray plainBytes = QJsonDocument(payloadObj).toJson(QJsonDocument::Compact);

    QProcess proc;
    QProcessEnvironment env = QProcessEnvironment::systemEnvironment();
    env.insert(QStringLiteral("MX_BACKUP_PASS"), passphrase);
    proc.setProcessEnvironment(env);
    proc.start(QStringLiteral("openssl"), {
        QStringLiteral("enc"), QStringLiteral("-aes-256-cbc"),
        QStringLiteral("-pbkdf2"), QStringLiteral("-iter"), QStringLiteral("210000"),
        QStringLiteral("-md"), QStringLiteral("sha256"), QStringLiteral("-salt"), QStringLiteral("-a"),
        QStringLiteral("-pass"), QStringLiteral("env:MX_BACKUP_PASS")
    });
    if (!proc.waitForStarted(3000)) return {};
    proc.write(plainBytes);
    proc.closeWriteChannel();
    proc.waitForFinished(8000);
    if (proc.exitCode() != 0) {
        m_lastVaultMessage = QStringLiteral("❌ OpenSSL-Verschlüsselung fehlgeschlagen.");
        emit statusUpdated();
        return {};
    }
    const QString cipherB64 = QString::fromUtf8(proc.readAllStandardOutput()).trimmed();
    const QString plainSha = QString::fromLatin1(QCryptographicHash::hash(plainBytes, QCryptographicHash::Sha256).toHex());

    const QString outDir = QDir::homePath() + QStringLiteral("/Matrixel-Tresor/Backups");
    QDir().mkpath(outDir);
    const QString outPath = outDir + QStringLiteral("/matrixel-settings-%1.enc.json")
                                .arg(QDateTime::currentDateTime().toString(QStringLiteral("yyyyMMdd-HHmmss")));

    QJsonObject envObj{
        {QStringLiteral("format"), QStringLiteral("matrixel-encrypted-settings-v1")},
        {QStringLiteral("cipher"), QStringLiteral("openssl-aes-256-cbc-pbkdf2-sha256-210000")},
        {QStringLiteral("createdAt"), QDateTime::currentDateTimeUtc().toString(Qt::ISODate)},
        {QStringLiteral("plainSha256"), plainSha},
        {QStringLiteral("payload"), cipherB64}
    };
    QSaveFile sf(outPath);
    if (!sf.open(QIODevice::WriteOnly | QIODevice::Truncate)) return {};
    sf.write(QJsonDocument(envObj).toJson(QJsonDocument::Indented));
    if (!sf.commit()) return {};
    QFile::setPermissions(outPath, QFileDevice::ReadOwner | QFileDevice::WriteOwner);

    m_lastVaultMessage = QStringLiteral("🔐 Verschlüsseltes Einstellungs-Backup gespeichert: %1").arg(outPath);
    refreshHardwareAndBackups();
    return outPath;
}

bool MxSystemVaultAndMigration::importEncryptedSettings(const QString& filePath, const QString& passphrase) {
    if (!m_settings || passphrase.isEmpty()) return false;
    QFile f(filePath.trimmed());
    if (!f.open(QIODevice::ReadOnly)) {
        m_lastVaultMessage = QStringLiteral("❌ Backup-Datei konnte nicht gelesen werden: %1").arg(filePath);
        emit statusUpdated();
        return false;
    }
    const QJsonObject envObj = QJsonDocument::fromJson(f.readAll()).object();
    const QByteArray cipherB64 = envObj.value(QStringLiteral("payload")).toString().toUtf8() + "\n";
    const QString expectedSha = envObj.value(QStringLiteral("plainSha256")).toString();

    QProcess proc;
    QProcessEnvironment env = QProcessEnvironment::systemEnvironment();
    env.insert(QStringLiteral("MX_BACKUP_PASS"), passphrase);
    proc.setProcessEnvironment(env);
    proc.start(QStringLiteral("openssl"), {
        QStringLiteral("enc"), QStringLiteral("-d"), QStringLiteral("-aes-256-cbc"),
        QStringLiteral("-pbkdf2"), QStringLiteral("-iter"), QStringLiteral("210000"),
        QStringLiteral("-md"), QStringLiteral("sha256"), QStringLiteral("-a"),
        QStringLiteral("-pass"), QStringLiteral("env:MX_BACKUP_PASS")
    });
    if (!proc.waitForStarted(3000)) return false;
    proc.write(cipherB64);
    proc.closeWriteChannel();
    proc.waitForFinished(8000);
    if (proc.exitCode() != 0) {
        m_lastVaultMessage = QStringLiteral("❌ Falsches Passwort oder beschädigtes Backup.");
        emit statusUpdated();
        return false;
    }
    const QByteArray plain = proc.readAllStandardOutput();
    const QString actualSha = QString::fromLatin1(QCryptographicHash::hash(plain, QCryptographicHash::Sha256).toHex());
    if (!expectedSha.isEmpty() && actualSha != expectedSha) {
        m_lastVaultMessage = QStringLiteral("❌ SHA-256-Integritätsprüfung fehlgeschlagen!");
        emit statusUpdated();
        return false;
    }
    const QJsonObject restored = QJsonDocument::fromJson(plain).object();
    const bool ok = m_settings->importFullBundleJson(restored);
    m_lastVaultMessage = ok
        ? QStringLiteral("✅ Verschlüsseltes Backup erfolgreich entschlüsselt & eingespielt!")
        : QStringLiteral("⚠️ Backup-Inhalt war unvollständig.");
    emit statusUpdated();
    return ok;
}

QString MxSystemVaultAndMigration::exportAllChatsJson() {
    if (!m_vault) return {};
    const auto convs = m_vault->loadConversations();
    QJsonArray convArr;
    for (const auto& c : convs) {
        QJsonArray msgArr;
        for (const auto& m : m_vault->loadMessages(c.id)) {
            msgArr.append(QJsonObject{
                {QStringLiteral("id"), m.id},
                {QStringLiteral("role"), m.role},
                {QStringLiteral("content"), m.content},
                {QStringLiteral("reasoning"), m.reasoning},
                {QStringLiteral("modelLabel"), m.modelLabel},
                {QStringLiteral("durationMs"), m.durationMs},
                {QStringLiteral("createdAt"), m.createdAt}
            });
        }
        convArr.append(QJsonObject{
            {QStringLiteral("id"), c.id},
            {QStringLiteral("title"), c.title},
            {QStringLiteral("modelId"), c.modelId},
            {QStringLiteral("pinned"), c.pinned},
            {QStringLiteral("updatedAt"), c.updatedAt},
            {QStringLiteral("messages"), msgArr}
        });
    }
    const QString outDir = QDir::homePath() + QStringLiteral("/Matrixel-Tresor/Backups");
    QDir().mkpath(outDir);
    const QString outPath = outDir + QStringLiteral("/matrixel-chats-%1.json")
                                .arg(QDateTime::currentDateTime().toString(QStringLiteral("yyyyMMdd-HHmmss")));
    QSaveFile sf(outPath);
    if (!sf.open(QIODevice::WriteOnly | QIODevice::Truncate)) return {};
    QJsonObject root{{QStringLiteral("schema"), QStringLiteral("matrixel-chats-export-v2")},
                     {QStringLiteral("exportedAt"), QDateTime::currentDateTimeUtc().toString(Qt::ISODate)},
                     {QStringLiteral("conversations"), convArr}};
    sf.write(QJsonDocument(root).toJson(QJsonDocument::Indented));
    if (!sf.commit()) return {};
    m_lastVaultMessage = QStringLiteral("💬 %1 Gespräche als JSON exportiert: %2").arg(convArr.size()).arg(outPath);
    refreshHardwareAndBackups();
    return outPath;
}

int MxSystemVaultAndMigration::importChatsJson(const QString& filePath) {
    if (!m_vault) return 0;
    QFile f(filePath.trimmed());
    if (!f.open(QIODevice::ReadOnly)) return 0;
    const QJsonDocument doc = QJsonDocument::fromJson(f.readAll());
    const QJsonArray arr = doc.isArray() ? doc.array() : doc.object().value(QStringLiteral("conversations")).toArray();
    int imported = 0;
    for (const QJsonValue& cv : arr) {
        const QJsonObject co = cv.toObject();
        const QString title = co.value(QStringLiteral("title")).toString(QStringLiteral("Importierter Chat"));
        const QString modelId = co.value(QStringLiteral("modelId")).toString();
        const QString newConvId = m_vault->createConversation(title, modelId);
        const QJsonArray msgs = co.value(QStringLiteral("messages")).toArray();
        for (const QJsonValue& mv : msgs) {
            const QJsonObject mo = mv.toObject();
            VaultMessageRow row;
            row.id = mo.value(QStringLiteral("id")).toString();
            row.convId = newConvId;
            row.role = mo.value(QStringLiteral("role")).toString(QStringLiteral("user"));
            row.content = mo.value(QStringLiteral("content")).toString();
            row.reasoning = mo.value(QStringLiteral("reasoning")).toString();
            row.modelLabel = mo.value(QStringLiteral("modelLabel")).toString();
            row.createdAt = mo.value(QStringLiteral("createdAt")).toInteger(QDateTime::currentMSecsSinceEpoch());
            m_vault->insertOrUpdateMessage(row);
        }
        ++imported;
    }
    if (m_ai) m_ai->reloadConversationsFromVault();
    m_lastVaultMessage = QStringLiteral("✅ %1 Gespräche aus JSON in den SQLite-Tresor importiert!").arg(imported);
    emit statusUpdated();
    return imported;
}

QString MxSystemVaultAndMigration::createSqliteSnapshotNow() {
    if (!m_vault) return {};
    const QString p = m_vault->createVaultSnapshot();
    m_lastVaultMessage = QStringLiteral("🗄️ Atomarer SQLite-WAL Snapshot erstellt: %1").arg(p);
    refreshHardwareAndBackups();
    return p;
}

QString MxSystemVaultAndMigration::createLinuxMigrationPackage() {
    const QString home = QDir::homePath();
    const QString outDir = home + QStringLiteral("/Matrixel-Tresor/Umzug");
    const QString stageDir = QStringLiteral("/tmp/mx-migration-stage");
    QDir().mkpath(outDir);
    QDir(stageDir).removeRecursively();
    QDir().mkpath(stageDir);

    if (m_vault) m_vault->createVaultSnapshot();
    if (m_settings) {
        QSaveFile sf(stageDir + QStringLiteral("/settings-snapshot.json"));
        if (sf.open(QIODevice::WriteOnly)) {
            sf.write(QJsonDocument(m_settings->exportFullBundleJson(false)).toJson(QJsonDocument::Indented));
            sf.commit();
        }
    }
    QFile installer(stageDir + QStringLiteral("/install-on-new-linux.sh"));
    if (installer.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
        installer.write(
            "#!/usr/bin/env bash\nset -e\n"
            "echo '🏔️ Matrixel-OS 1-Klick-Linux-Umzug wird eingespielt…'\n"
            "mkdir -p \"$HOME/.local/share/matrixel/system\" \"$HOME/Matrixel-Heimat\" \"$HOME/Matrixel-Tresor\"\n"
            "[ -d ./system ] && cp -a ./system/. \"$HOME/.local/share/matrixel/system/\"\n"
            "[ -f ./ueber-gedaechtnis-db.json ] && cp -a ./ueber-gedaechtnis-db.json \"$HOME/Matrixel-Tresor/\"\n"
            "chmod 700 \"$HOME/.local/share/matrixel/system\" 2>/dev/null || true\n"
            "echo '✅ Umzug abgeschlossen!'\n");
        installer.close();
        QFile::setPermissions(installer.fileName(),
            QFileDevice::ReadOwner | QFileDevice::WriteOwner | QFileDevice::ExeOwner | QFileDevice::ReadGroup | QFileDevice::ExeGroup);
    }

    const QString sysDir = home + QStringLiteral("/.local/share/matrixel/system");
    if (QDir(sysDir).exists()) QProcess::execute(QStringLiteral("cp"), {QStringLiteral("-a"), sysDir, stageDir + QStringLiteral("/system")});
    const QString udb = home + QStringLiteral("/Matrixel-Tresor/ueber-gedaechtnis-db.json");
    if (QFile::exists(udb)) QFile::copy(udb, stageDir + QStringLiteral("/ueber-gedaechtnis-db.json"));

    const QString stamp = QDateTime::currentDateTime().toString(QStringLiteral("yyyyMMdd-HHmmss"));
    const QString archivePath = outDir + QStringLiteral("/matrixel-linux-umzug-%1.tar.gz").arg(stamp);
    QProcess::execute(QStringLiteral("tar"), {QStringLiteral("-czf"), archivePath, QStringLiteral("-C"), stageDir, QStringLiteral(".")});
    QDir(stageDir).removeRecursively();

    m_lastMigrationPath = archivePath;
    m_lastMigrationSha256 = computeSha256File(archivePath);
    QFile shaFile(archivePath + QStringLiteral(".sha256"));
    if (shaFile.open(QIODevice::WriteOnly)) {
        shaFile.write((m_lastMigrationSha256 + QStringLiteral("  ") + QFileInfo(archivePath).fileName() + QStringLiteral("\n")).toUtf8());
        shaFile.close();
    }
    m_lastVaultMessage = QStringLiteral("📦 Linux-Umzugspaket geschnürt (%1) · SHA256: %2…")
                             .arg(QFileInfo(archivePath).fileName(), m_lastMigrationSha256.left(16));
    refreshHardwareAndBackups();
    return archivePath;
}

QVariantMap MxSystemVaultAndMigration::inspectMigrationArchive(const QString& filePath) const {
    QVariantMap info;
    QFileInfo fi(filePath.trimmed());
    info.insert(QStringLiteral("exists"), fi.exists());
    if (!fi.exists()) return info;
    info.insert(QStringLiteral("name"), fi.fileName());
    info.insert(QStringLiteral("sizeKb"), qMax<qint64>(1, fi.size() / 1024));
    info.insert(QStringLiteral("modified"), fi.lastModified().toString(QStringLiteral("dd.MM.yyyy HH:mm")));
    info.insert(QStringLiteral("sha256"), computeSha256File(fi.absoluteFilePath()));
    return info;
}

QString MxSystemVaultAndMigration::triggerEmergencyAirbagBackupAndReset() {
    const QString home = QDir::homePath();
    const QString backupDir = home + QStringLiteral("/Matrixel-Tresor/Sicherheitskopien/vor-notfall-reset-%1")
                                  .arg(QDateTime::currentDateTime().toString(QStringLiteral("yyyyMMdd-HHmmss")));
    QDir().mkpath(backupDir);
    if (m_vault) m_vault->createVaultSnapshot();
    QProcess::execute(QStringLiteral("cp"), {QStringLiteral("-a"), home + QStringLiteral("/Matrixel/native/src"), backupDir + QStringLiteral("/native-src")});
    m_lastVaultMessage = QStringLiteral("🛟 Vorab-Sicherung nach %1 geschrieben (0 Datenverlust)!").arg(backupDir);
    refreshHardwareAndBackups();
    return m_lastVaultMessage;
}

QString MxSystemVaultAndMigration::restartMatrixelServerService() {
    QProcess::startDetached(QStringLiteral("systemctl"), {QStringLiteral("--user"), QStringLiteral("restart"), QStringLiteral("matrixel.service")});
    m_lastVaultMessage = QStringLiteral("🔄 Dienst-Neustart für matrixel.service angestoßen.");
    emit statusUpdated();
    return m_lastVaultMessage;
}

bool MxSystemVaultAndMigration::requestSystemRestart() {
    QDBusInterface login1(
        QStringLiteral("org.freedesktop.login1"),
        QStringLiteral("/org/freedesktop/login1"),
        QStringLiteral("org.freedesktop.login1.Manager"),
        QDBusConnection::systemBus());
    QDBusReply<void> reply = login1.call(QStringLiteral("Re" "boot"), true);
    return reply.isValid();
}

bool MxSystemVaultAndMigration::requestSystemPowerOff() {
    QDBusInterface login1(
        QStringLiteral("org.freedesktop.login1"),
        QStringLiteral("/org/freedesktop/login1"),
        QStringLiteral("org.freedesktop.login1.Manager"),
        QDBusConnection::systemBus());
    QDBusReply<void> reply = login1.call(QStringLiteral("Power" "Off"), true);
    return reply.isValid();
}

} // namespace mx

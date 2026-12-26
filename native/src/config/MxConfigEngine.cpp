#include "config/MxConfigEngine.hpp"
#include "config/MxRootBroker.hpp"
#include "os/MxSettingsEngine.hpp"

#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonDocument>
#include <QJsonObject>
#include <cmath>

namespace mx {

MxConfigEngine::MxConfigEngine(MxSettingsEngine* legacyEngine, MxRootBroker* rootBroker, QObject* parent)
    : QObject(parent), m_legacy(legacyEngine), m_root(rootBroker) {
    m_schema.reloadAll();
    loadLayersFromDisk();
    if (m_legacy) {
        m_syncGuard = true;
        for (auto it = m_schema.definitions().begin(); it != m_schema.definitions().end(); ++it) {
            if (!it.value().legacyKey.isEmpty()) {
                pushToLegacyEngine(it.value(), getValue(it.key()));
            }
        }
        m_syncGuard = false;
    }

    m_airbagTimer.setInterval(1000);
    connect(&m_airbagTimer, &QTimer::timeout, this, [this]() {
        if (m_airbagSecLeft > 0) {
            --m_airbagSecLeft;
            if (m_airbagSecLeft <= 0) {
                cancelAirbag();
                return;
            }
            emit airbagChanged();
        }
    });

    if (m_legacy) {
        connect(m_legacy, &MxSettingsEngine::settingsChanged, this, [this]() {
            if (!m_syncGuard) syncFromLegacyEngine();
        });
        connect(m_legacy, &MxSettingsEngine::usersChanged, this, [this]() {
            loadLayersFromDisk();
            syncFromLegacyEngine();
            emit snapshotsChanged();
        });
    }
    if (m_root) {
        connect(m_root, &MxRootBroker::systemStateChanged, this, &MxConfigEngine::bumpRevision);
    }

    const QString uPath = userOverridesPath();
    const QString mPath = machineConfigPath();
    if (QFile::exists(uPath)) m_watcher.addPath(uPath);
    if (QFile::exists(mPath)) m_watcher.addPath(mPath);
    connect(&m_watcher, &QFileSystemWatcher::fileChanged, this, [this](const QString& changedPath) {
        if (QFile::exists(changedPath) && !m_watcher.files().contains(changedPath)) {
            m_watcher.addPath(changedPath);
        }
        if (!m_syncGuard) {
            loadLayersFromDisk();
            bumpRevision();
        }
    });
}

QString MxConfigEngine::activeUserId() const {
    return (m_legacy && !m_legacy->activeUserId().isEmpty()) ? m_legacy->activeUserId() : QStringLiteral("walter");
}

QString MxConfigEngine::activeLifeWorld() const {
    return m_legacy ? m_legacy->lifeWorld() : QStringLiteral("wohnzimmer");
}

QString MxConfigEngine::activeDepth() const {
    return m_legacy ? m_legacy->settingsDepth() : QStringLiteral("wohnzimmer");
}

QString MxConfigEngine::userOverridesPath() const {
    const QString dir = QDir::homePath() + QStringLiteral("/Matrixel-Heimat/users/") + activeUserId() + QStringLiteral("/.config");
    QDir().mkpath(dir);
    QFile::setPermissions(dir, QFileDevice::ReadOwner | QFileDevice::WriteOwner | QFileDevice::ExeOwner);
    return dir + QStringLiteral("/overrides.json");
}

QString MxConfigEngine::machineConfigPath() const {
    const QString dir = QDir::homePath() + QStringLiteral("/.local/share/matrixel/system");
    QDir().mkpath(dir);
    QFile::setPermissions(dir, QFileDevice::ReadOwner | QFileDevice::WriteOwner | QFileDevice::ExeOwner);
    return dir + QStringLiteral("/machine.json");
}

bool MxConfigEngine::saveJsonAtomic(const QString& path, const QVariantMap& map) const {
    const QString tmp = path + QStringLiteral(".tmp");
    QFile f(tmp);
    if (!f.open(QIODevice::WriteOnly | QIODevice::Truncate)) return false;
    f.write(QJsonDocument(QJsonObject::fromVariantMap(map)).toJson(QJsonDocument::Indented));
    f.flush();
    f.close();
    QFile::setPermissions(tmp, QFileDevice::ReadOwner | QFileDevice::WriteOwner);
    QFile::remove(path);
    return QFile::rename(tmp, path);
}

void MxConfigEngine::loadLayersFromDisk() {
    m_machineLayer.clear();
    m_userDelta.clear();
    QFile mf(machineConfigPath());
    if (mf.open(QIODevice::ReadOnly)) {
        m_machineLayer = QJsonDocument::fromJson(mf.readAll()).object().toVariantMap();
    }
    QFile uf(userOverridesPath());
    if (uf.open(QIODevice::ReadOnly)) {
        m_userDelta = QJsonDocument::fromJson(uf.readAll()).object().toVariantMap();
    }
}

QVariant MxConfigEngine::liveRootValue(const QString& key) const {
    if (!m_root) return {};
    if (key == QStringLiteral("linux.hostname"))       return m_root->currentHostname();
    if (key == QStringLiteral("linux.swappiness"))     return m_root->currentSwappiness();
    if (key == QStringLiteral("linux.inotifyWatches")) return m_root->currentInotifyWatches();
    if (key == QStringLiteral("linux.ufwEnabled"))     return m_root->ufwActive();
    return {};
}

QVariant MxConfigEngine::baseValueBelowUser(const MxSettingDef& d) const {
    if (d.scope == QStringLiteral("root")) {
        const QVariant live = liveRootValue(d.key);
        return live.isValid() ? live : d.defaultValue;
    }
    const QVariantMap lw = m_schema.lifeworldPresets(activeLifeWorld());
    if (lw.contains(d.key) && d.key != QStringLiteral("appearance.lifeWorld")) {
        return lw.value(d.key);
    }
    if (m_machineLayer.contains(d.key)) {
        return m_machineLayer.value(d.key);
    }
    return d.defaultValue;
}

QVariant MxConfigEngine::getValue(const QString& key) const {
    if (m_ramLayer.contains(key)) return m_ramLayer.value(key);
    const MxSettingDef d = m_schema.definition(key);
    if (d.key.isEmpty()) return {};
    if (d.scope == QStringLiteral("root")) {
        const QVariant live = liveRootValue(key);
        return live.isValid() ? live : d.defaultValue;
    }
    if (d.scope == QStringLiteral("machine")) {
        return m_machineLayer.contains(key) ? m_machineLayer.value(key) : d.defaultValue;
    }
    if (m_userDelta.contains(key)) return m_userDelta.value(key);
    return baseValueBelowUser(d);
}

QString MxConfigEngine::originLayer(const QString& key) const {
    if (m_ramLayer.contains(key)) return QStringLiteral("airbag");
    const MxSettingDef d = m_schema.definition(key);
    if (d.key.isEmpty()) return QStringLiteral("default");
    if (d.scope == QStringLiteral("root")) return QStringLiteral("root");
    if (d.scope == QStringLiteral("machine")) {
        return m_machineLayer.contains(key) ? QStringLiteral("machine") : QStringLiteral("default");
    }
    if (m_userDelta.contains(key)) return QStringLiteral("user");
    const QVariantMap lw = m_schema.lifeworldPresets(activeLifeWorld());
    if (lw.contains(key) && key != QStringLiteral("appearance.lifeWorld")) return QStringLiteral("lifeworld");
    if (m_machineLayer.contains(key)) return QStringLiteral("machine");
    return QStringLiteral("default");
}

bool MxConfigEngine::isModified(const QString& key) const {
    const MxSettingDef d = m_schema.definition(key);
    if (d.key.isEmpty() || d.scope == QStringLiteral("root")) return false;
    if (d.scope == QStringLiteral("machine")) return m_machineLayer.contains(key);
    return m_userDelta.contains(key);
}

int MxConfigEngine::modifiedCount() const {
    int count = 0;
    for (auto it = m_schema.definitions().begin(); it != m_schema.definitions().end(); ++it) {
        if (isModified(it.key())) ++count;
    }
    return count;
}

void MxConfigEngine::setOnlyModifiedFilter(bool on) {
    if (m_onlyModifiedFilter == on) return;
    m_onlyModifiedFilter = on;
    emit filterChanged();
    bumpRevision();
}

QVariant MxConfigEngine::coerceToSchemaType(const MxSettingDef& d, const QVariant& raw) const {
    if (d.type == QStringLiteral("bool")) return raw.toBool();
    if (d.type == QStringLiteral("int")) {
        int v = raw.toInt();
        if (d.hasRange) v = std::clamp(v, static_cast<int>(d.minVal), static_cast<int>(d.maxVal));
        return v;
    }
    if (d.type == QStringLiteral("double")) {
        double v = raw.toDouble();
        if (d.hasRange) v = std::clamp(v, d.minVal, d.maxVal);
        return std::round(v * 100.0) / 100.0;
    }
    return raw.toString().trimmed();
}

void MxConfigEngine::syncFromLegacyEngine() {
    if (!m_legacy) return;
    m_syncGuard = true;
    bool userDirty = false;
    bool machDirty = false;

    for (auto it = m_schema.definitions().begin(); it != m_schema.definitions().end(); ++it) {
        const MxSettingDef& d = it.value();
        if (d.legacyKey.isEmpty()) continue;
        const QVariant legVal = m_legacy->property(d.legacyKey.toUtf8().constData());
        if (!legVal.isValid()) continue;
        const QVariant clean = coerceToSchemaType(d, legVal);

        if (d.scope == QStringLiteral("machine")) {
            if (clean.toString() == d.defaultValue.toString()) {
                if (m_machineLayer.remove(d.key) > 0) machDirty = true;
            } else if (m_machineLayer.value(d.key).toString() != clean.toString()) {
                m_machineLayer.insert(d.key, clean);
                machDirty = true;
            }
        } else if (d.scope == QStringLiteral("user")) {
            const QVariant base = baseValueBelowUser(d);
            if (clean.toString() == base.toString()) {
                if (m_userDelta.remove(d.key) > 0) userDirty = true;
            } else if (m_userDelta.value(d.key).toString() != clean.toString()) {
                m_userDelta.insert(d.key, clean);
                userDirty = true;
            }
        }
    }

    if (machDirty) {
        saveJsonAtomic(machineConfigPath(), m_machineLayer);
        if (!m_watcher.files().contains(machineConfigPath())) m_watcher.addPath(machineConfigPath());
    }
    if (userDirty) {
        saveJsonAtomic(userOverridesPath(), m_userDelta);
        if (!m_watcher.files().contains(userOverridesPath())) m_watcher.addPath(userOverridesPath());
    }
    m_syncGuard = false;
    bumpRevision();
}

void MxConfigEngine::pushToLegacyEngine(const MxSettingDef& d, const QVariant& val) {
    if (!m_legacy || d.legacyKey.isEmpty()) return;
    m_syncGuard = true;
    m_legacy->setProperty(d.legacyKey.toUtf8().constData(), val);
    m_syncGuard = false;
}

bool MxConfigEngine::setValue(const QString& key, const QVariant& value) {
    const MxSettingDef d = m_schema.definition(key);
    if (d.key.isEmpty()) return false;
    const QVariant cleanVal = coerceToSchemaType(d, value);

    if (d.scope == QStringLiteral("root")) {
        if (!m_root) return false;
        bool ok = false;
        if (key == QStringLiteral("linux.hostname"))            ok = m_root->setSystemHostname(cleanVal.toString());
        else if (key == QStringLiteral("linux.swappiness"))     ok = m_root->setKernelSysctlInt(QStringLiteral("vm.swappiness"), cleanVal.toInt());
        else if (key == QStringLiteral("linux.inotifyWatches")) ok = m_root->setKernelSysctlInt(QStringLiteral("fs.inotify.max_user_watches"), cleanVal.toInt());
        else if (key == QStringLiteral("linux.ufwEnabled"))     ok = m_root->setUfwEnabled(cleanVal.toBool());
        bumpRevision();
        return ok;
    }

    if (d.airbagSeconds > 0 && cleanVal.toString() != getValue(key).toString()) {
        m_airbagKey       = key;
        m_airbagTitle     = d.title;
        m_airbagCandidate = cleanVal;
        m_airbagSecLeft   = d.airbagSeconds;
        m_ramLayer.insert(key, cleanVal);
        pushToLegacyEngine(d, cleanVal);
        m_airbagTimer.start();
        emit airbagChanged();
        bumpRevision();
        return true;
    }

    commitValidatedValue(d, cleanVal);
    return true;
}

void MxConfigEngine::commitValidatedValue(const MxSettingDef& d, const QVariant& cleanVal) {
    m_syncGuard = true;
    if (d.scope == QStringLiteral("machine")) {
        if (cleanVal.toString() == d.defaultValue.toString()) m_machineLayer.remove(d.key);
        else m_machineLayer.insert(d.key, cleanVal);
        saveJsonAtomic(machineConfigPath(), m_machineLayer);
    } else {
        const QVariant base = baseValueBelowUser(d);
        if (cleanVal.toString() == base.toString()) m_userDelta.remove(d.key);
        else m_userDelta.insert(d.key, cleanVal);
        saveJsonAtomic(userOverridesPath(), m_userDelta);
    }
    m_syncGuard = false;
    pushToLegacyEngine(d, cleanVal);
    m_statusBanner = QStringLiteral("✅ Gespeichert: %1").arg(d.title);
    emit statusChanged();
    bumpRevision();
}

void MxConfigEngine::confirmAirbag() {
    if (m_airbagKey.isEmpty()) return;
    const MxSettingDef d = m_schema.definition(m_airbagKey);
    const QVariant val   = m_airbagCandidate;
    m_airbagTimer.stop();
    m_ramLayer.remove(m_airbagKey);
    m_airbagKey.clear();
    m_airbagSecLeft = 0;
    commitValidatedValue(d, val);
    m_statusBanner = QStringLiteral("🛟 Anzeige-Airbag bestätigt: %1 dauerhaft übernommen.").arg(d.title);
    emit airbagChanged();
    emit statusChanged();
}

void MxConfigEngine::cancelAirbag() {
    if (m_airbagKey.isEmpty()) return;
    const MxSettingDef d = m_schema.definition(m_airbagKey);
    m_airbagTimer.stop();
    m_ramLayer.remove(m_airbagKey);
    m_airbagKey.clear();
    m_airbagSecLeft = 0;
    const QVariant safePrev = getValue(d.key);
    pushToLegacyEngine(d, safePrev);
    m_statusBanner = QStringLiteral("🛟 Airbag-Schutz: %1 sicher auf vorherigen Wert zurückgestellt.").arg(d.title);
    emit airbagChanged();
    emit statusChanged();
    bumpRevision();
}

bool MxConfigEngine::resetKey(const QString& key) {
    const MxSettingDef d = m_schema.definition(key);
    if (d.key.isEmpty() || d.scope == QStringLiteral("root")) return false;
    if (m_airbagKey == key) {
        m_airbagTimer.stop();
        m_airbagSecLeft = 0;
        m_airbagKey.clear();
        m_airbagTitle.clear();
        emit airbagChanged();
    }
    m_ramLayer.remove(key);
    m_syncGuard = true;
    if (d.scope == QStringLiteral("machine")) {
        m_machineLayer.remove(key);
        saveJsonAtomic(machineConfigPath(), m_machineLayer);
    } else {
        m_userDelta.remove(key);
        saveJsonAtomic(userOverridesPath(), m_userDelta);
    }
    m_syncGuard = false;
    const QVariant restored = getValue(key);
    pushToLegacyEngine(d, restored);
    m_statusBanner = QStringLiteral("↺ Auf Werks-/Lebenswelt-Standard zurückgestellt: %1").arg(d.title);
    emit statusChanged();
    bumpRevision();
    return true;
}

int MxConfigEngine::resetAllUserOverrides() {
    const int count = m_userDelta.size();
    if (count == 0) return 0;
    createSnapshot(QStringLiteral("Auto-Sicherung vor Komplett-Reset"), QStringLiteral("Automatisch vor Delta-Reset angelegt"));
    const QStringList keys = m_userDelta.keys();
    m_userDelta.clear();
    saveJsonAtomic(userOverridesPath(), m_userDelta);
    for (const QString& k : keys) {
        const MxSettingDef d = m_schema.definition(k);
        if (!d.key.isEmpty()) pushToLegacyEngine(d, getValue(k));
    }
    m_statusBanner = QStringLiteral("↺ Alle %1 persönlichen Abweichungen zurückgestellt (Sicherung unter Profile angelegt).").arg(count);
    emit statusChanged();
    bumpRevision();
    return count;
}

QVariantMap MxConfigEngine::buildSettingRowMap(const MxSettingDef& d) const {
    return QVariantMap{
        {QStringLiteral("key"), d.key},
        {QStringLiteral("center"), d.center},
        {QStringLiteral("branch"), d.branch},
        {QStringLiteral("scope"), d.scope},
        {QStringLiteral("tier"), d.tier},
        {QStringLiteral("type"), d.type},
        {QStringLiteral("value"), getValue(d.key)},
        {QStringLiteral("defaultValue"), d.defaultValue},
        {QStringLiteral("origin"), originLayer(d.key)},
        {QStringLiteral("modified"), isModified(d.key)},
        {QStringLiteral("min"), d.minVal},
        {QStringLiteral("max"), d.maxVal},
        {QStringLiteral("step"), d.stepVal},
        {QStringLiteral("hasRange"), d.hasRange},
        {QStringLiteral("airbagSeconds"), d.airbagSeconds},
        {QStringLiteral("unit"), d.unit},
        {QStringLiteral("title"), d.title},
        {QStringLiteral("description"), d.description},
        {QStringLiteral("options"), d.options},
        {QStringLiteral("sourcePack"), d.sourcePack}
    };
}

QVariantList MxConfigEngine::branchesForCenter(const QString& centerId) const {
    return m_schema.branchesForCenter(centerId, activeLifeWorld());
}

QVariantList MxConfigEngine::settingsForBranch(const QString& centerId, const QString& branchId) const {
    QVariantList out;
    const bool isCockpit = (activeDepth() == QStringLiteral("cockpit"));
    for (auto it = m_schema.definitions().begin(); it != m_schema.definitions().end(); ++it) {
        const MxSettingDef& d = it.value();
        if (d.center != centerId || d.branch != branchId) continue;
        if (!isCockpit && d.tier == QStringLiteral("cockpit") && !isModified(d.key)) continue;
        if (m_onlyModifiedFilter && !isModified(d.key)) continue;
        out.append(buildSettingRowMap(d));
    }
    return out;
}

QVariantList MxConfigEngine::allModifiedSettings() const {
    QVariantList out;
    for (auto it = m_schema.definitions().begin(); it != m_schema.definitions().end(); ++it) {
        if (isModified(it.key())) out.append(buildSettingRowMap(it.value()));
    }
    return out;
}

static QStringList expandGermanSearchTerms(const QString& q) {
    QStringList terms{q};
    static const QList<QStringList> synGroups = {
        {QStringLiteral("ansicht"), QStringLiteral("anzeige"), QStringLiteral("darstellung"), QStringLiteral("optik"), QStringLiteral("aussehen"), QStringLiteral("design"), QStringLiteral("bildschirm"), QStringLiteral("hell"), QStringLiteral("dunkel"), QStringLiteral("farbe")},
        {QStringLiteral("ton"), QStringLiteral("klang"), QStringLiteral("lautstärke"), QStringLiteral("lautstaerke"), QStringLiteral("lautsprecher"), QStringLiteral("audio")},
        {QStringLiteral("internet"), QStringLiteral("netz"), QStringLiteral("netzwerk"), QStringLiteral("wifi"), QStringLiteral("wlan")},
        {QStringLiteral("rechtschreibung"), QStringLiteral("korrektur"), QStringLiteral("autokorrektur"), QStringLiteral("tippfehler"), QStringLiteral("wörterbuch"), QStringLiteral("woerterbuch")},
        {QStringLiteral("hilfe"), QStringLiteral("anleitung"), QStringLiteral("start"), QStringLiteral("handbuch"), QStringLiteral("erklaerung")}
    };
    for (const QStringList& grp : synGroups) {
        for (const QString& w : grp) {
            if (w.contains(q) || q.contains(w)) {
                for (const QString& target : grp) {
                    if (!terms.contains(target)) terms.append(target);
                }
                break;
            }
        }
    }
    return terms;
}

static bool matchesAnyTerm(const QString& hay, const QStringList& terms) {
    for (const QString& t : terms) {
        if (!t.isEmpty() && hay.contains(t)) return true;
    }
    return false;
}

QVariantList MxConfigEngine::searchAll(const QString& query) const {
    const QString q = query.trimmed().toLower();
    if (q.isEmpty()) return {};
    const QStringList terms = expandGermanSearchTerms(q);
    QVariantList hits;

    for (const QVariant& bVar : m_schema.allBranches()) {
        const QVariantMap b = bVar.toMap();
        const QString hay = (b.value(QStringLiteral("title")).toString() + QLatin1Char(' ') +
                             b.value(QStringLiteral("sub")).toString() + QLatin1Char(' ') +
                             b.value(QStringLiteral("keywords")).toString()).toLower();
        if (matchesAnyTerm(hay, terms)) {
            const QString cId = b.value(QStringLiteral("center")).toString();
            const QVariantMap cm = m_schema.centerMeta(cId);
            QVariantMap item = b;
            item.insert(QStringLiteral("hitKind"), QStringLiteral("branch"));
            item.insert(QStringLiteral("centerTitle"), cm.value(QStringLiteral("title")).toString());
            item.insert(QStringLiteral("centerIcon"), cm.value(QStringLiteral("fallbackIcon")).toString());
            hits.append(item);
        }
    }

    for (auto it = m_schema.definitions().begin(); it != m_schema.definitions().end(); ++it) {
        const MxSettingDef& d = it.value();
        const QString hay = (d.title + QLatin1Char(' ') + d.description + QLatin1Char(' ') + d.keywords + QLatin1Char(' ') + d.key).toLower();
        if (matchesAnyTerm(hay, terms)) {
            const QVariantMap cm = m_schema.centerMeta(d.center);
            hits.append(QVariantMap{
                {QStringLiteral("hitKind"), QStringLiteral("setting")},
                {QStringLiteral("id"), d.branch},
                {QStringLiteral("key"), d.key},
                {QStringLiteral("center"), d.center},
                {QStringLiteral("centerTitle"), cm.value(QStringLiteral("title")).toString()},
                {QStringLiteral("centerIcon"), cm.value(QStringLiteral("fallbackIcon")).toString()},
                {QStringLiteral("icon"), d.scope == QStringLiteral("root") ? QStringLiteral("🐧") : QStringLiteral("⚙️")},
                {QStringLiteral("title"), d.title},
                {QStringLiteral("sub"), d.description}
            });
        }
        if (hits.size() >= 18) break;
    }
    return hits;
}

QVariantMap MxConfigEngine::currentEffectiveMap() const {
    QVariantMap m;
    for (auto it = m_schema.definitions().begin(); it != m_schema.definitions().end(); ++it) {
        m.insert(it.key(), getValue(it.key()));
    }
    return m;
}

QVariantList MxConfigEngine::snapshots() const {
    return m_snapshots.listSnapshots(activeUserId());
}

bool MxConfigEngine::createSnapshot(const QString& name, const QString& note) {
    const QJsonObject leg = m_legacy ? m_legacy->exportFullBundleJson(false) : QJsonObject{};
    QString createdId;
    const bool ok = m_snapshots.saveSnapshot(activeUserId(), name, note, m_userDelta, m_machineLayer, leg, &createdId);
    if (ok) {
        m_statusBanner = QStringLiteral("📸 Schnappschuss „%1“ gespeichert.").arg(name.trimmed().isEmpty() ? createdId : name.trimmed());
        emit snapshotsChanged();
        emit statusChanged();
    }
    return ok;
}

QVariantList MxConfigEngine::previewSnapshotDiff(const QString& snapshotId) const {
    return m_snapshots.computeDiff(activeUserId(), snapshotId, currentEffectiveMap(), m_schema);
}

bool MxConfigEngine::applySnapshot(const QString& snapshotId) {
    const QJsonObject snap = m_snapshots.loadSnapshotObject(activeUserId(), snapshotId);
    if (snap.isEmpty()) return false;

    const QJsonObject curLeg = m_legacy ? m_legacy->exportFullBundleJson(false) : QJsonObject{};
    m_snapshots.saveSnapshot(activeUserId(), QStringLiteral("Vor Profilwechsel (Auto)"),
                             QStringLiteral("Automatische Sicherung vor ") + snap.value(QStringLiteral("name")).toString(),
                             m_userDelta, m_machineLayer, curLeg);

    m_syncGuard = true;
    m_userDelta    = snap.value(QStringLiteral("userDelta")).toObject().toVariantMap();
    m_machineLayer = snap.value(QStringLiteral("machineDelta")).toObject().toVariantMap();
    saveJsonAtomic(userOverridesPath(), m_userDelta);
    saveJsonAtomic(machineConfigPath(), m_machineLayer);
    m_syncGuard = false;

    if (m_legacy && snap.contains(QStringLiteral("legacyBundle"))) {
        m_legacy->importFullBundleJson(snap.value(QStringLiteral("legacyBundle")).toObject());
    }
    for (auto it = m_schema.definitions().begin(); it != m_schema.definitions().end(); ++it) {
        const MxSettingDef& d = it.value();
        if (!d.legacyKey.isEmpty() && d.scope != QStringLiteral("root")) {
            pushToLegacyEngine(d, getValue(d.key));
        }
    }
    m_statusBanner = QStringLiteral("✅ Profil „%1“ aktiviert (Vorzustand automatisch gesichert).").arg(snap.value(QStringLiteral("name")).toString());
    emit snapshotsChanged();
    emit statusChanged();
    bumpRevision();
    return true;
}

bool MxConfigEngine::deleteSnapshot(const QString& snapshotId) {
    const bool ok = m_snapshots.deleteSnapshot(activeUserId(), snapshotId);
    if (ok) emit snapshotsChanged();
    return ok;
}

void MxConfigEngine::reloadSchemasAndLayers() {
    m_schema.reloadAll();
    loadLayersFromDisk();
    syncFromLegacyEngine();
    emit snapshotsChanged();
    bumpRevision();
}

void MxConfigEngine::bumpRevision() {
    ++m_revision;
    emit configChanged();
}

} // namespace mx

#include "../vault/MxSqliteVault.hpp"
#include "desktop/OsDesktopGridEngine.hpp"
#include <QFile>
#include <QJsonArray>
#include <QJsonDocument>

#include <QFileInfo>
#include <algorithm>

namespace mx {

void OsDesktopGridEngine::requestPartnerFilePicker(const QString& targetRole,
                                                   const QString& targetLabel,
                                                   const QString& callerCapsuleId) {
    if (m_partnerSessionActive) {
        cancelPartnerSession();
    }

    m_partnerSavedGeoms.clear();
    m_partnerTargetRole = targetRole.isEmpty() ? QStringLiteral("chat") : targetRole;
    m_partnerTargetLabel = targetLabel.isEmpty() ? QStringLiteral("Chat-Zentrale") : targetLabel;
    m_partnerCallerId = callerCapsuleId;

    const int cols = std::max(2, m_gridCols);
    const int leftHalfSpan = std::max(1, cols / 2);
    const int rightStartCol = leftHalfSpan;
    const int rightSpan = std::max(1, cols - rightStartCol);

    // Platz machen: Alle offenen Grid-Fenster, die in die rechte Hälfte ragen, merken & sichtbar schmaler rücken!
    for (auto& cap : m_capsules) {
        if (cap.folded || cap.realm != QLatin1String("grid")) continue;
        if (cap.appType == QLatin1String("files")) continue;
        if (cap.col + cap.colSpan > leftHalfSpan) {
            m_partnerSavedGeoms.push_back({cap.instanceId, cap.realm, cap.col, cap.row, cap.colSpan, cap.rowSpan});
            cap.col = std::min(cap.col, std::max(0, leftHalfSpan - 1));
            cap.colSpan = std::max(1, leftHalfSpan - cap.col);
        }
    }

    // Prüfen, ob bereits ein Dateimanager offen ist, sonst temporären Partner-Dateimanager andocken
    int existingFmIdx = -1;
    for (size_t i = 0; i < m_capsules.size(); ++i) {
        if (m_capsules[i].appType == QLatin1String("files") && m_capsules[i].instanceId != callerCapsuleId) {
            existingFmIdx = static_cast<int>(i);
            break;
        }
    }

    if (existingFmIdx >= 0) {
        auto& fm = m_capsules[static_cast<size_t>(existingFmIdx)];
        m_partnerSavedGeoms.push_back({fm.instanceId, fm.realm, fm.col, fm.row, fm.colSpan, fm.rowSpan});
        m_partnerSpawnedTemporary = false;
        m_partnerCapsuleId = fm.instanceId;
        fm.folded = false;
        if (!callerCapsuleId.isEmpty()) {
            fm.realm = QStringLiteral("grid");
            fm.col = rightStartCol;
            fm.row = 0;
            fm.colSpan = rightSpan;
            fm.rowSpan = std::max(1, m_gridRows);
        } else {
            fm.realm = QStringLiteral("right-column");
        }
    } else {
        m_partnerSpawnedTemporary = true;
        const QString created = spawnCapsule(QStringLiteral("files"),
                                             QStringLiteral("Auswahl → ") + m_partnerTargetLabel,
                                             QStringLiteral("🔗"),
                                             m_heimatRoot,
                                             false);
        m_partnerCapsuleId = created;
        const int cIdx = findCapsuleIndex(created);
        if (cIdx >= 0) {
            auto& fm = m_capsules[static_cast<size_t>(cIdx)];
            fm.folded = false;
            if (!callerCapsuleId.isEmpty()) {
                fm.realm = QStringLiteral("grid");
                fm.col = rightStartCol;
                fm.row = 0;
                fm.colSpan = rightSpan;
                fm.rowSpan = std::max(1, m_gridRows);
            } else {
                fm.realm = QStringLiteral("right-column");
            }
        }
    }

    m_partnerSessionActive = true;
    emit capsulesChanged();
    if (!m_partnerCapsuleId.isEmpty()) { const int pi = findCapsuleIndex(m_partnerCapsuleId); if (pi >= 0) enforceZeroOverlap(pi, true); }
    emit partnerSessionChanged();
}

void OsDesktopGridEngine::commitPartnerFile(const QString& filePath) {
    if (!m_partnerSessionActive || filePath.isEmpty()) return;
    const QFileInfo fi(filePath);
    if (!fi.exists() || fi.isDir()) return;
    bool locked = false;
    QFile lf(fi.absolutePath() + QStringLiteral("/.mx-ki-locks.json"));
    if (lf.exists() && lf.open(QIODevice::ReadOnly)) {
        for (const auto& v : QJsonDocument::fromJson(lf.readAll()).array()) {
            if (v.toString() == fi.fileName()) { locked = true; break; }
        }
    }
    const QString role = m_partnerTargetRole;
    cancelPartnerSession();
    emit partnerFileChosen(role, fi.absoluteFilePath(), locked);
}

void OsDesktopGridEngine::cancelPartnerSession() {
    if (!m_partnerSessionActive) return;
    const QString tempId = m_partnerSpawnedTemporary ? m_partnerCapsuleId : QString();
    const auto saved = m_partnerSavedGeoms;

    m_partnerSessionActive = false;
    m_partnerSpawnedTemporary = false;
    m_partnerTargetRole.clear();
    m_partnerTargetLabel.clear();
    m_partnerCapsuleId.clear();
    m_partnerCallerId.clear();
    m_partnerSavedGeoms.clear();

    if (!tempId.isEmpty()) {
        closeCapsule(tempId);
    }

    // Alle verkleinerten Fenster wachsen automatisch auf ihre ursprüngliche Größe zurück!
    for (const auto& g : saved) {
        const int idx = findCapsuleIndex(g.instanceId);
        if (idx >= 0) {
            auto& c = m_capsules[static_cast<size_t>(idx)];
            c.realm = g.realm;
            c.col = g.col;
            c.row = g.row;
            c.colSpan = g.colSpan;
            c.rowSpan = g.rowSpan;
        }
    }

    emit capsulesChanged();
    emit partnerSessionChanged();
}

QString OsDesktopGridEngine::bondedPartnerOf(const QString& instanceId) const {
    return m_bondedPairs.value(instanceId);
}

QString OsDesktopGridEngine::bondedPartnerPath(const QString& instanceId) const {
    const QString pid = m_bondedPairs.value(instanceId);
    if (pid.isEmpty()) return {};
    const int idx = findCapsuleIndex(pid);
    if (idx < 0) return {};
    return m_capsules[static_cast<size_t>(idx)].targetPath;
}

QString OsDesktopGridEngine::spawnBondedTwin(const QString& sourceInstanceId, const QString& appType, const QString& targetPath) {
    const int srcIdx = findCapsuleIndex(sourceInstanceId);
    if (srcIdx < 0) return {};

    const QString existingPartner = m_bondedPairs.value(sourceInstanceId);
    if (!existingPartner.isEmpty()) {
        const int pIdx = findCapsuleIndex(existingPartner);
        if (pIdx >= 0) {
            const auto pCap = m_capsules[static_cast<size_t>(pIdx)];
            auto& sCap = m_capsules[static_cast<size_t>(srcIdx)];
            const int minCol = std::min(sCap.col, pCap.col);
            const int maxRight = std::max(sCap.col + sCap.colSpan, pCap.col + pCap.colSpan);
            sCap.col = minCol;
            sCap.colSpan = std::min(m_gridCols - minCol, maxRight - minCol);
        }
        unbondCapsule(sourceInstanceId);
        closeCapsule(existingPartner);
        return {};
    }

    auto& src = m_capsules[static_cast<size_t>(srcIdx)];
    const QString effApp = appType.isEmpty() ? src.appType : appType;
    const QString effPath = targetPath.isEmpty() ? (src.targetPath.isEmpty() ? m_heimatRoot : src.targetPath) : targetPath;

    int leftCol = src.col;
    int totalSpan = std::max(2, src.colSpan);
    if (leftCol + totalSpan > m_gridCols) leftCol = std::max(0, m_gridCols - totalSpan);
    const int leftSpan = std::max(1, totalSpan / 2);
    const int rightSpan = std::max(1, totalSpan - leftSpan);
    src.col = leftCol;
    src.colSpan = leftSpan;

    const QString twinTitle = (effApp == QStringLiteral("files")) ? QStringLiteral("Dateien (Partner)") : (src.title + QStringLiteral(" II"));
    const QString twinId = spawnCapsule(effApp, twinTitle, src.icon, effPath, true);
    const int tIdx = findCapsuleIndex(twinId);
    if (tIdx >= 0) {
        auto& twin = m_capsules[static_cast<size_t>(tIdx)];
        twin.realm = QStringLiteral("grid");
        twin.col = std::min(m_gridCols - 1, leftCol + leftSpan);
        twin.row = src.row;
        twin.colSpan = std::min(m_gridCols - twin.col, rightSpan);
        twin.rowSpan = src.rowSpan;
        twin.folded = false;
        m_bondedPairs.insert(sourceInstanceId, twinId);
        m_bondedPairs.insert(twinId, sourceInstanceId);
        saveCapsulesToVault();
        emit capsulesChanged();
    }
    return twinId;
}

void OsDesktopGridEngine::unbondCapsule(const QString& instanceId) {
    const QString other = m_bondedPairs.take(instanceId);
    if (!other.isEmpty()) {
        m_bondedPairs.remove(other);
        emit capsulesChanged();
    }
}


QString OsDesktopGridEngine::getUiPref(const QString& key, const QString& fallback) const {
    if (!m_vault || key.isEmpty()) return fallback;
    return m_vault->getSetting(QStringLiteral("ui.") + key, fallback);
}

void OsDesktopGridEngine::setUiPref(const QString& key, const QString& value) {
    if (!m_vault || key.isEmpty()) return;
    m_vault->setSetting(QStringLiteral("ui.") + key, value);
}

} // namespace mx

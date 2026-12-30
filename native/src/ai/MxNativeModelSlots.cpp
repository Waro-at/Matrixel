#include "ai/MxNativeModelCatalog.hpp"

#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <algorithm>

namespace mx {

void MxNativeModelCatalog::loadFavoritesAndPreselection() {
    m_favorites.clear();
    m_preselected.clear();
    if (!m_vault) return;

    const QByteArray favRaw = m_vault->getSetting(QStringLiteral("ai.favoriteModels"), QStringLiteral("[]")).toUtf8();
    for (const QJsonValue& v : QJsonDocument::fromJson(favRaw).array()) {
        const QString s = v.toString().trimmed();
        if (!s.isEmpty()) m_favorites.insert(s);
    }

    const QString preStr = m_vault->getSetting(QStringLiteral("ai.preselectedModels"), QString());
    if (!preStr.isEmpty()) {
        m_preselectionInitialized = true;
        for (const QJsonValue& v : QJsonDocument::fromJson(preStr.toUtf8()).array()) {
            const QString s = v.toString().trimmed();
            if (!s.isEmpty()) m_preselected.insert(s);
        }
    }
}

void MxNativeModelCatalog::saveFavoritesToVault() const {
    if (!m_vault) return;
    QJsonArray arr;
    for (const QString& s : m_favorites) arr.append(s);
    m_vault->setSetting(QStringLiteral("ai.favoriteModels"),
                        QString::fromUtf8(QJsonDocument(arr).toJson(QJsonDocument::Compact)));
}

void MxNativeModelCatalog::savePreselectionToVault() const {
    if (!m_vault) return;
    QJsonArray arr;
    for (const QString& s : m_preselected) arr.append(s);
    m_vault->setSetting(QStringLiteral("ai.preselectedModels"),
                        QString::fromUtf8(QJsonDocument(arr).toJson(QJsonDocument::Compact)));
}

void MxNativeModelCatalog::ensureInitialPreselectionSeeded() {
    // Lokale 0-€-Modelle & Favoriten sind immer freigeschaltet
    for (const auto& m : m_ollamaModels) m_preselected.insert(m.fullId);
    for (const QString& f : m_favorites) m_preselected.insert(f);
    if (!m_activeModelId.isEmpty()) m_preselected.insert(m_activeModelId);

    if (m_preselectionInitialized || m_cloudModels.empty()) return;

    // Erstinitialisierung: Kompakte, kuratierte Vorauswahl (~10-14 Spitzenmodelle statt 746!)
    int seededCloud = 0;
    for (const QString& pat : m_curatedPatterns) {
        int perPattern = 0;
        for (const auto& m : m_cloudModels) {
            if (m.rawModelId.contains(pat, Qt::CaseInsensitive)) {
                m_preselected.insert(m.fullId);
                ++seededCloud;
                if (++perPattern >= 2) break;
            }
        }
        if (seededCloud >= 16) break;
    }
    if (seededCloud == 0) {
        for (std::size_t i = 0; i < qMin<std::size_t>(10, m_cloudModels.size()); ++i) {
            m_preselected.insert(m_cloudModels[i].fullId);
        }
    }
    m_preselectionInitialized = true;
    savePreselectionToVault();
}

void MxNativeModelCatalog::loadSlotsFromVault() {
    m_slots.clear();
    if (!m_vault) return;
    const QByteArray raw = m_vault->getSetting(QStringLiteral("ai.modelSlots.v2"), QStringLiteral("{}")).toUtf8();
    const QJsonObject root = QJsonDocument::fromJson(raw).object();
    for (auto it = root.begin(); it != root.end(); ++it) {
        const QJsonObject o = it.value().toObject();
        ModelSlotMemory sm;
        sm.selectedId = o.value(QStringLiteral("selectedId")).toString();
        sm.pinnedStandardId = o.value(QStringLiteral("pinnedStandardId")).toString();
        sm.previousId = o.value(QStringLiteral("previousId")).toString();
        sm.lastNonNoAiId = o.value(QStringLiteral("lastNonNoAiId")).toString(sm.selectedId);
        sm.noAi = o.value(QStringLiteral("noAi")).toBool(false);
        sm.temperature = o.value(QStringLiteral("temperature")).toDouble(0.7);
        sm.thinkingDepth = o.value(QStringLiteral("thinkingDepth")).toString(QStringLiteral("medium"));
        for (const QJsonValue& rv : o.value(QStringLiteral("recentIds")).toArray()) {
            const QString s = rv.toString();
            if (!s.isEmpty()) sm.recentIds.append(s);
        }
        m_slots.insert(it.key(), sm);
    }
}

void MxNativeModelCatalog::saveSlotsToVault() const {
    if (!m_vault) return;
    QJsonObject root;
    for (auto it = m_slots.cbegin(); it != m_slots.cend(); ++it) {
        QJsonObject o;
        o.insert(QStringLiteral("selectedId"), it.value().selectedId);
        o.insert(QStringLiteral("pinnedStandardId"), it.value().pinnedStandardId);
        o.insert(QStringLiteral("previousId"), it.value().previousId);
        o.insert(QStringLiteral("lastNonNoAiId"), it.value().lastNonNoAiId);
        o.insert(QStringLiteral("noAi"), it.value().noAi);
        o.insert(QStringLiteral("temperature"), it.value().temperature);
        o.insert(QStringLiteral("thinkingDepth"), it.value().thinkingDepth);
        o.insert(QStringLiteral("recentIds"), QJsonArray::fromStringList(it.value().recentIds));
        root.insert(it.key(), o);
    }
    m_vault->setSetting(QStringLiteral("ai.modelSlots.v2"),
                        QString::fromUtf8(QJsonDocument(root).toJson(QJsonDocument::Compact)));
}

void MxNativeModelCatalog::toggleFavorite(const QString& fullId) {
    if (fullId.isEmpty()) return;
    if (m_favorites.contains(fullId)) {
        m_favorites.remove(fullId);
    } else {
        m_favorites.insert(fullId);
        m_preselected.insert(fullId);
        savePreselectionToVault();
    }
    saveFavoritesToVault();
    ++m_slotRev;
    rebuildCombinedList();
    emit slotsChanged();
}

void MxNativeModelCatalog::toggleModelPreselection(const QString& fullId) {
    if (fullId.isEmpty()) return;
    if (m_preselected.contains(fullId)) m_preselected.remove(fullId);
    else m_preselected.insert(fullId);
    savePreselectionToVault();
    ++m_slotRev;
    emit catalogChanged();
    emit slotsChanged();
}

bool MxNativeModelCatalog::isModelPreselected(const QString& fullId) const {
    return fullId.startsWith(QStringLiteral("ollama::")) || m_preselected.contains(fullId) || m_favorites.contains(fullId);
}

QString MxNativeModelCatalog::resolveStandardForSlot(const QString& slotId, const QString& capability) const {
    if (slotId == QLatin1String("chat.fenster")) {
        const QString dirEff = effectiveSlotModelId(QStringLiteral("os.dirigent"), capability);
        if (!dirEff.isEmpty()) return dirEff;
    }
    const ModelSlotMemory sm = m_slots.value(slotId);
    if (!sm.pinnedStandardId.isEmpty()) return sm.pinnedStandardId;

    if (capability == QLatin1String("image")) {
        const ModelSlotMemory imgDef = m_slots.value(QStringLiteral("atelier.bild"));
        if (!imgDef.pinnedStandardId.isEmpty()) return imgDef.pinnedStandardId;
        return firstAvailableModelId(QStringLiteral("image"));
    }

    // Der Dirigent ("os.dirigent") thront über allem!
    if (slotId != QLatin1String("os.dirigent")) {
        const ModelSlotMemory dirSlot = m_slots.value(QStringLiteral("os.dirigent"));
        if (!dirSlot.selectedId.isEmpty() && dirSlot.selectedId != QLatin1String("__none__"))
            return dirSlot.selectedId;
        if (!dirSlot.pinnedStandardId.isEmpty())
            return dirSlot.pinnedStandardId;
    }

    const ModelSlotMemory mainSlot = m_slots.value(QStringLiteral("chat.fenster"));
    if (!mainSlot.pinnedStandardId.isEmpty()) return mainSlot.pinnedStandardId;
    if (!m_activeModelId.isEmpty()) return m_activeModelId;
    return firstAvailableModelId(capability);
}

QString MxNativeModelCatalog::effectiveSlotModelId(const QString& slotId, const QString& capability) const {
    const ModelSlotMemory sm = m_slots.value(slotId);
    if (sm.noAi) return QStringLiteral("__none__");
    if (!sm.selectedId.isEmpty()) return sm.selectedId;
    return resolveStandardForSlot(slotId, capability);
}

QVariantMap MxNativeModelCatalog::slotSummary(const QString& slotId,
                                              const QString& capability,
                                              const QString& explicitModelId,
                                              bool allowInherit) const {
    QVariantMap out;
    const ModelSlotMemory sm = m_slots.value(slotId);
    const QString standardId = resolveStandardForSlot(slotId, capability);

    const bool isDirigentThrone = (slotId == QLatin1String("os.dirigent"));
    const bool hasExplicitArg = !explicitModelId.isEmpty();
    const bool isNoAi = hasExplicitArg ? (explicitModelId == QLatin1String("__none__")) : sm.noAi;
    const bool followsDirigent = !isDirigentThrone && !isNoAi
        && (hasExplicitArg ? false : (sm.selectedId.isEmpty() && sm.pinnedStandardId.isEmpty()));

    QString resolvedId = hasExplicitArg ? explicitModelId : effectiveSlotModelId(slotId, capability);
    if (resolvedId.isEmpty()) resolvedId = standardId;

    out.insert(QStringLiteral("slotId"), slotId);
    out.insert(QStringLiteral("modelId"), resolvedId);
    out.insert(QStringLiteral("standardId"), standardId);
    out.insert(QStringLiteral("noAi"), isNoAi);
    out.insert(QStringLiteral("inheriting"), followsDirigent || (allowInherit && !hasExplicitArg && sm.selectedId.isEmpty()));
    out.insert(QStringLiteral("isDirigentThrone"), isDirigentThrone);
    out.insert(QStringLiteral("temperature"), sm.temperature);
    out.insert(QStringLiteral("thinkingDepth"), sm.thinkingDepth);

    if (isNoAi) {
        out.insert(QStringLiteral("title"), QStringLiteral("Keine KI"));
        out.insert(QStringLiteral("subtitle"), QStringLiteral("Entwurfs- & Notizmodus"));
        out.insert(QStringLiteral("isLocal"), true);
        out.insert(QStringLiteral("isFavorite"), false);
        out.insert(QStringLiteral("isPinnedStandard"), false);
        out.insert(QStringLiteral("isWarmVram"), false);
        return out;
    }

    const NativeModelDescriptor d = findModel(resolvedId);
    if (followsDirigent) {
        out.insert(QStringLiteral("title"), QStringLiteral("Dirigent wählt aus"));
        out.insert(QStringLiteral("subtitle"),
                   QStringLiteral("🎻 Aktuell: ") + (d.cleanTitle.isEmpty() ? resolvedId : d.cleanTitle));
        out.insert(QStringLiteral("provider"), d.provider);
        out.insert(QStringLiteral("providerLabel"), d.providerLabel);
        out.insert(QStringLiteral("isLocal"), d.provider == QLatin1String("ollama"));
        out.insert(QStringLiteral("isFavorite"), m_favorites.contains(d.fullId));
        out.insert(QStringLiteral("isPinnedStandard"), false);
        out.insert(QStringLiteral("isWarmVram"), d.isWarmVram);
        out.insert(QStringLiteral("supportsThinking"), d.supportsThinking);
        out.insert(QStringLiteral("supportsVision"), d.supportsVision);
        out.insert(QStringLiteral("supportsImage"), d.supportsImage);
        return out;
    }

    QStringList subParts;
    if (isDirigentThrone) subParts << QStringLiteral("👑 Ober-Dirigent des Hauses");
    subParts << (d.providerLabel.isEmpty() ? d.provider : d.providerLabel);
    if (d.isWarmVram) subParts << extIcon(QStringLiteral("model.warmVram")) + QStringLiteral(" Warm");
    subParts << QStringLiteral("T ") + QString::number(sm.temperature, 'f', 1);
    if (d.supportsThinking) subParts << extIcon(QStringLiteral("model.thinking")) + QLatin1Char(' ') + sm.thinkingDepth.toUpper();

    out.insert(QStringLiteral("title"), isDirigentThrone ? (QStringLiteral("Dirigent: ") + d.cleanTitle) : d.cleanTitle);
    out.insert(QStringLiteral("subtitle"), subParts.join(QStringLiteral(" · ")));
    out.insert(QStringLiteral("provider"), d.provider);
    out.insert(QStringLiteral("providerLabel"), d.providerLabel);
    out.insert(QStringLiteral("isLocal"), d.provider == QLatin1String("ollama"));
    out.insert(QStringLiteral("isFavorite"), m_favorites.contains(d.fullId));
    out.insert(QStringLiteral("isPinnedStandard"), d.fullId == standardId && !sm.pinnedStandardId.isEmpty());
    out.insert(QStringLiteral("isWarmVram"), d.isWarmVram);
    out.insert(QStringLiteral("supportsThinking"), d.supportsThinking);
    out.insert(QStringLiteral("supportsVision"), d.supportsVision);
    out.insert(QStringLiteral("supportsImage"), d.supportsImage);
    return out;
}

QVariantList MxNativeModelCatalog::querySlotModels(const QString& slotId,
                                                   const QString& tabFilter,
                                                   const QString& searchQuery,
                                                   bool showFullCatalog,
                                                   bool localOnly,
                                                   const QString& capability) const {
    const ModelSlotMemory sm = m_slots.value(slotId);
    const QString standardId = resolveStandardForSlot(slotId, capability);
    const QString q = searchQuery.trimmed();
    const bool wantImageTab = (tabFilter == QLatin1String("image")) || (tabFilter.isEmpty() && capability == QLatin1String("image"));

    auto matchesTabAndLock = [&](const NativeModelDescriptor& m) -> bool {
        if (localOnly && m.provider != QLatin1String("ollama")) return false;
        if (tabFilter == QLatin1String("local")) return m.provider == QLatin1String("ollama");
        if (tabFilter == QLatin1String("cloud")) return m.provider != QLatin1String("ollama") && !m.supportsImage;
        if (wantImageTab) return m.supportsImage;
        // Im Tab "all" bei normalen Text-Bereichen keine reinen Bildgeneratoren einstreuen
        if (capability != QLatin1String("image") && m.supportsImage && m.fullId != standardId) return false;
        return true;
    };

    auto matchesSearch = [&](const NativeModelDescriptor& m) -> bool {
        if (q.isEmpty()) return true;
        return m.cleanTitle.contains(q, Qt::CaseInsensitive)
            || m.rawModelId.contains(q, Qt::CaseInsensitive)
            || m.providerLabel.contains(q, Qt::CaseInsensitive)
            || m.badge.contains(q, Qt::CaseInsensitive);
    };

    std::vector<NativeModelDescriptor> primary;
    std::vector<NativeModelDescriptor> catalogExtras;

    for (const auto& m : m_allModels) {
        if (!matchesTabAndLock(m) || !matchesSearch(m)) continue;
        const bool isStd = (m.fullId == standardId);
        const bool isFav = m_favorites.contains(m.fullId);
        const bool isRec = sm.recentIds.contains(m.fullId) || (m.fullId == sm.selectedId);
        const bool inPre = isModelPreselected(m.fullId);

        if (showFullCatalog || isStd || isFav || isRec || inPre) {
            primary.push_back(m);
        } else if (!q.isEmpty()) {
            // Nahtloser Zwei-Stufen-Suchdurchgriff in die 746 Katalog-Modelle!
            catalogExtras.push_back(m);
        }
    }

    // EXAKTES SORTIER-GESETZ: #1 🕒 Letzte Auswahl oben -> #2 ⭐ Favoriten -> #3 📌 Bereichs-Standard -> #4 🏠 Lokal 0€ (Warm zuerst) -> #5 ☁️ Vorauswahl Cloud
    const ModelSlotMemory globalDir = m_slots.value(QStringLiteral("os.dirigent"));
    QStringList combinedRecent = sm.recentIds;
    for (const QString& gr : globalDir.recentIds) {
        if (!combinedRecent.contains(gr)) combinedRecent.append(gr);
    }
    std::stable_sort(primary.begin(), primary.end(), [&](const NativeModelDescriptor& a, const NativeModelDescriptor& b) {
        auto rank = [&](const NativeModelDescriptor& x) -> int {
            const int recIdx = combinedRecent.indexOf(x.fullId);
            if (recIdx >= 0 && recIdx < 4) return recIdx; // 0..3: Letzte Auswahl ganz oben!
            if (m_favorites.contains(x.fullId)) return 5;
            if (x.fullId == standardId) return 6;
            if (x.provider == QLatin1String("ollama")) return x.isWarmVram ? 10 : 11;
            if (isModelPreselected(x.fullId)) return 12;
            return 20;
        };
        const int ra = rank(a);
        const int rb = rank(b);
        if (ra != rb) return ra < rb;
        return a.cleanTitle.compare(b.cleanTitle, Qt::CaseInsensitive) < 0;
    });

    auto makeRow = [&](const NativeModelDescriptor& m, bool isExtraCatalogHit) -> QVariantMap {
        const bool isStd = (m.fullId == standardId);
        const bool isFav = m_favorites.contains(m.fullId);
        const bool isRec = sm.recentIds.contains(m.fullId);
        const bool inPre = isModelPreselected(m.fullId);

        QString role = QStringLiteral("curated");
        const bool isTopRec = combinedRecent.indexOf(m.fullId) >= 0 && combinedRecent.indexOf(m.fullId) < 4;
        if (isExtraCatalogHit) role = QStringLiteral("catalog");
        else if (isTopRec) role = QStringLiteral("recent");
        else if (isFav) role = QStringLiteral("favorite");
        else if (isStd) role = QStringLiteral("standard");

        QVariantMap row;
        row.insert(QStringLiteral("id"), m.fullId);
        row.insert(QStringLiteral("title"), m.cleanTitle);
        row.insert(QStringLiteral("rawId"), m.rawModelId);
        row.insert(QStringLiteral("provider"), m.provider);
        row.insert(QStringLiteral("providerLabel"), m.providerLabel);
        row.insert(QStringLiteral("badge"), m.badge);
        row.insert(QStringLiteral("sectionRole"), role);
        row.insert(QStringLiteral("isStandard"), isStd);
        row.insert(QStringLiteral("isFavorite"), isFav);
        row.insert(QStringLiteral("isRecent"), isRec);
        row.insert(QStringLiteral("inPreselection"), inPre);
        row.insert(QStringLiteral("isLocal"), m.provider == QLatin1String("ollama"));
        row.insert(QStringLiteral("isWarmVram"), m.isWarmVram);
        row.insert(QStringLiteral("supportsVision"), m.supportsVision);
        row.insert(QStringLiteral("supportsThinking"), m.supportsThinking);
        row.insert(QStringLiteral("supportsImage"), m.supportsImage);
        row.insert(QStringLiteral("supportsTools"), m.supportsTools);
        row.insert(QStringLiteral("contextK"), m.contextLength >= 1000 ? (m.contextLength / 1000) : 0);
        return row;
    };

    QVariantList result;
    int total = 0;
    for (const auto& m : primary) {
        result.append(makeRow(m, false));
        if (++total >= m_maxDropdownItems) return result;
    }
    for (const auto& m : catalogExtras) {
        result.append(makeRow(m, true));
        if (++total >= m_maxDropdownItems) break;
    }
    return result;
}

QString MxNativeModelCatalog::selectSlotModel(const QString& slotId, const QString& modelId, bool unlockIntoPreselection) {
    ModelSlotMemory& sm = m_slots[slotId];
    if (modelId == QLatin1String("__none__")) {
        setSlotNoAi(slotId, true);
        return QStringLiteral("__none__");
    }

    if (!sm.selectedId.isEmpty() && sm.selectedId != modelId && sm.selectedId != QLatin1String("__none__")) {
        sm.previousId = sm.selectedId;
    }
    sm.noAi = false;
    sm.selectedId = modelId;
    if (!modelId.isEmpty()) {
        sm.lastNonNoAiId = modelId;
        sm.recentIds.removeAll(modelId);
        sm.recentIds.prepend(modelId);
        while (sm.recentIds.size() > 6) sm.recentIds.removeLast();

        if (unlockIntoPreselection && !m_preselected.contains(modelId)) {
            m_preselected.insert(modelId);
            savePreselectionToVault();
        }
    }
    saveSlotsToVault();
    ++m_slotRev;
    emit slotsChanged();

    if (slotId == QLatin1String("chat.fenster")) {
        const QString eff = modelId.isEmpty() ? resolveStandardForSlot(slotId, QStringLiteral("chat")) : modelId;
        if (!eff.isEmpty()) emit mainChatModelSelected(eff);
    }
    return modelId;
}

void MxNativeModelCatalog::setSlotNoAi(const QString& slotId, bool noAi) {
    ModelSlotMemory& sm = m_slots[slotId];
    if (noAi) {
        if (!sm.selectedId.isEmpty() && sm.selectedId != QLatin1String("__none__")) {
            sm.lastNonNoAiId = sm.selectedId;
        }
        sm.noAi = true;
    } else {
        sm.noAi = false;
        if (sm.selectedId.isEmpty() || sm.selectedId == QLatin1String("__none__")) {
            sm.selectedId = sm.lastNonNoAiId.isEmpty() ? resolveStandardForSlot(slotId, QStringLiteral("chat")) : sm.lastNonNoAiId;
        }
        if (slotId == QLatin1String("chat.fenster") && !sm.selectedId.isEmpty()) {
            emit mainChatModelSelected(sm.selectedId);
        }
    }
    saveSlotsToVault();
    ++m_slotRev;
    emit slotsChanged();
}

bool MxNativeModelCatalog::toggleSlotNoAi(const QString& slotId) {
    const bool next = !m_slots.value(slotId).noAi;
    setSlotNoAi(slotId, next);
    return next;
}

bool MxNativeModelCatalog::isSlotNoAi(const QString& slotId) const {
    return m_slots.value(slotId).noAi;
}

void MxNativeModelCatalog::togglePinSlotStandard(const QString& slotId, const QString& modelId) {
    if (modelId.isEmpty()) return;
    ModelSlotMemory& sm = m_slots[slotId];
    if (sm.pinnedStandardId == modelId) sm.pinnedStandardId.clear();
    else sm.pinnedStandardId = modelId;
    m_preselected.insert(modelId);
    savePreselectionToVault();
    saveSlotsToVault();
    ++m_slotRev;
    emit slotsChanged();
}

QString MxNativeModelCatalog::pendulumSlot(const QString& slotId, const QString& capability) {
    ModelSlotMemory& sm = m_slots[slotId];
    const QString stdId = resolveStandardForSlot(slotId, capability);
    const QString curId = effectiveSlotModelId(slotId, capability);

    QString target = stdId;
    if (curId == stdId) {
        if (!sm.previousId.isEmpty() && sm.previousId != stdId) {
            target = sm.previousId;
        } else {
            for (const QString& r : sm.recentIds) {
                if (r != stdId) { target = r; break; }
            }
            if (target == stdId) {
                for (const QString& f : m_favorites) {
                    if (f != stdId) { target = f; break; }
                }
            }
        }
    }
    return target.isEmpty() ? curId : selectSlotModel(slotId, target, false);
}

void MxNativeModelCatalog::setSlotTemperature(const QString& slotId, double temp) {
    ModelSlotMemory& sm = m_slots[slotId];
    sm.temperature = qBound(0.0, temp, 2.0);
    saveSlotsToVault();
    ++m_slotRev;
    emit slotsChanged();
}

double MxNativeModelCatalog::slotTemperature(const QString& slotId) const {
    return m_slots.contains(slotId) ? m_slots.value(slotId).temperature : 0.7;
}

void MxNativeModelCatalog::setSlotThinkingDepth(const QString& slotId, const QString& depth) {
    ModelSlotMemory& sm = m_slots[slotId];
    if (sm.thinkingDepth == depth) return;
    sm.thinkingDepth = depth;
    saveSlotsToVault();
    ++m_slotRev;
    emit slotsChanged();
    if (slotId == QLatin1String("chat.fenster") || slotId == QLatin1String("os.dirigent") || slotId == QLatin1String("chat.fenster")) emit mainChatThinkingChanged(depth);
}

QString MxNativeModelCatalog::slotThinkingDepth(const QString& slotId) const {
    return m_slots.contains(slotId) ? m_slots.value(slotId).thinkingDepth : QStringLiteral("medium");
}

} // namespace mx

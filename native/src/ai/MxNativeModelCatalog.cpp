#include "ai/MxNativeModelCatalog.hpp"
#include "ui/MxDesignTokens.hpp"

#include <QCoreApplication>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkInterface>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <algorithm>

namespace mx {

MxNativeModelCatalog::MxNativeModelCatalog(MxSqliteVault* vault, QObject* parent)
    : QObject(parent)
    , m_vault(vault) {
    loadSelectorConfigAndIcons();
    loadFavoritesAndPreselection();
    loadSlotsFromVault();

    const QString sysDir = QDir::homePath() + QStringLiteral("/.local/share/matrixel/system");
    const QStringList watchedCandidates = {
        sysDir + QStringLiteral("/ki-stimmbuch.json"),
        sysDir + QStringLiteral("/model-catalog.json"),
        sysDir + QStringLiteral("/native-keys.json"),
        sysDir + QStringLiteral("/native-settings.json"),
        sysDir + QStringLiteral("/icons.json"),
        sysDir + QStringLiteral("/model-selector.default.json")
    };
    for (const QString& p : watchedCandidates) {
        if (QFileInfo::exists(p)) m_watcher.addPath(p);
    }
    connect(&m_watcher, &QFileSystemWatcher::fileChanged, this, [this](const QString& p) {
        if (QFileInfo::exists(p) && !m_watcher.files().contains(p)) m_watcher.addPath(p);
        loadSelectorConfigAndIcons();
        loadApiKeysFromVaultAndEnv();
        loadSystemCatalogAndStimmbuch();
        rebuildCombinedList();
    });

    refreshAll();
}

QString MxNativeModelCatalog::extIcon(const QString& key) const {
    return m_icons.value(key);
}

bool MxNativeModelCatalog::matchesKeywordList(const QString& text, const QStringList& words) const {
    for (const QString& w : words) {
        if (!w.isEmpty() && text.contains(w, Qt::CaseInsensitive)) return true;
    }
    return false;
}

void MxNativeModelCatalog::loadSelectorConfigAndIcons() {
    const QStringList iconPaths = {
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/icons.json"),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/system/icons.json"),
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/icons.default.json"),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/system/icons.default.json"),
        QCoreApplication::applicationDirPath() + QStringLiteral("/../share/system/icons.default.json")
    };
    m_icons = MxDesignCatalog::loadIconsFromFiles(iconPaths);

    // Von Basis-Standarddatei (.default.json) bis Benutzer-Override (.json) schichtweise überlagern!
    const QStringList cfgPathsLowToHigh = {
        QCoreApplication::applicationDirPath() + QStringLiteral("/../share/system/model-selector.default.json"),
        QDir::homePath() + QStringLiteral("/Matrixel/native/share/system/model-selector.default.json"),
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/model-selector.default.json"),
        QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/model-selector.json")
    };

    QJsonObject cfg;
    for (const QString& p : cfgPathsLowToHigh) {
        QFile f(p);
        if (f.exists() && f.open(QIODevice::ReadOnly)) {
            const QJsonObject layer = QJsonDocument::fromJson(f.readAll()).object();
            for (auto it = layer.begin(); it != layer.end(); ++it) {
                cfg.insert(it.key(), it.value());
            }
        }
    }

    m_maxDropdownItems = qMax(30, cfg.value(QStringLiteral("maxDropdownItems")).toInt(180));
    m_ollamaTagsUrl = cfg.value(QStringLiteral("ollamaTagsUrl")).toString();
    m_ollamaPsUrl = cfg.value(QStringLiteral("ollamaPsUrl")).toString();

    QFile nf(QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/native-settings.json"));
    if (nf.exists() && nf.open(QIODevice::ReadOnly)) {
        const QJsonObject ns = QJsonDocument::fromJson(nf.readAll()).object();
        const QJsonArray profs = ns.value(QStringLiteral("localEngineProfiles")).toArray();
        if (!profs.isEmpty()) {
            QString base = profs.first().toObject().value(QStringLiteral("lanUrl")).toString().trimmed();
            while (base.endsWith(QLatin1Char('/'))) base.chop(1);
            if (!base.isEmpty()) {
                m_ollamaTagsUrl = base + QStringLiteral("/api/tags");
                m_ollamaPsUrl = base + QStringLiteral("/api/ps");
            }
        }
    }

    m_providerRules.clear();
    for (const QJsonValue& v : cfg.value(QStringLiteral("providers")).toArray()) {
        const QJsonObject o = v.toObject();
        ProviderRule pr;
        pr.id = o.value(QStringLiteral("id")).toString();
        pr.keyName = o.value(QStringLiteral("keyName")).toString();
        pr.iconKey = o.value(QStringLiteral("iconKey")).toString();
        pr.label = o.value(QStringLiteral("label")).toString(pr.id);
        if (!pr.id.isEmpty() && !pr.keyName.isEmpty()) m_providerRules.push_back(std::move(pr));
    }

    auto readList = [](const QJsonArray& arr) {
        QStringList out;
        for (const QJsonValue& v : arr) {
            const QString s = v.toString().trimmed();
            if (!s.isEmpty()) out.append(s);
        }
        return out;
    };
    m_curatedPatterns = readList(cfg.value(QStringLiteral("curatedPreselectionPatterns")).toArray());
    m_imageKeywords = readList(cfg.value(QStringLiteral("imageModelKeywords")).toArray());
    m_thinkingKeywords = readList(cfg.value(QStringLiteral("thinkingModelKeywords")).toArray());

    m_defaultThinkingDepth = cfg.value(QStringLiteral("defaultThinkingDepth")).toString();
    m_temperatureSpec = cfg.value(QStringLiteral("temperatureRange")).toObject().toVariantMap();
    m_thinkingLevels = cfg.value(QStringLiteral("thinkingLevels")).toArray().toVariantList();
    m_selectorTabs = cfg.value(QStringLiteral("selectorTabs")).toArray().toVariantList();
}

void MxNativeModelCatalog::loadApiKeysFromVaultAndEnv() {
    m_apiKeys.clear();
    QFile kf(QDir::homePath() + QStringLiteral("/.local/share/matrixel/system/native-keys.json"));
    if (kf.exists() && kf.open(QIODevice::ReadOnly)) {
        const QJsonObject ko = QJsonDocument::fromJson(kf.readAll()).object();
        for (auto it = ko.begin(); it != ko.end(); ++it) {
            const QString val = it.value().toString().trimmed();
            if (!val.isEmpty()) {
                m_apiKeys.insert(it.key(), val);
                qputenv(it.key().toUtf8().constData(), val.toUtf8());
            }
        }
    }

    for (const auto& pr : m_providerRules) {
        if (!m_apiKeys.contains(pr.keyName)) {
            const QString envVal = qEnvironmentVariable(pr.keyName.toUtf8().constData()).trimmed();
            if (!envVal.isEmpty()) m_apiKeys.insert(pr.keyName, envVal);
        }
    }

    const QStringList candidates = {
        QDir::homePath() + QStringLiteral("/Matrixel/.env.local"),
        QDir::homePath() + QStringLiteral("/Matrixel/.env"),
        QDir::homePath() + QStringLiteral("/Matrixel-Tresor/geheim-env/.env")
    };
    for (const QString& path : candidates) {
        QFile f(path);
        if (!f.exists() || !f.open(QIODevice::ReadOnly | QIODevice::Text)) continue;
        while (!f.atEnd()) {
            const QString line = QString::fromUtf8(f.readLine()).trimmed();
            if (line.isEmpty() || line.startsWith(QLatin1Char('#'))) continue;
            const int eq = line.indexOf(QLatin1Char('='));
            if (eq <= 0) continue;
            const QString k = line.left(eq).trimmed();
            QString v = line.mid(eq + 1).trimmed();
            if ((v.startsWith(QLatin1Char('"')) && v.endsWith(QLatin1Char('"'))) ||
                (v.startsWith(QLatin1Char('\'')) && v.endsWith(QLatin1Char('\'')))) {
                v = v.mid(1, v.size() - 2);
            }
            if (!v.isEmpty() && !m_apiKeys.contains(k)) {
                m_apiKeys.insert(k, v);
                qputenv(k.toUtf8().constData(), v.toUtf8());
            }
        }
    }
}

QString MxNativeModelCatalog::apiKeyForProvider(const QString& providerId) const {
    for (const auto& pr : m_providerRules) {
        if (pr.id == providerId) return m_apiKeys.value(pr.keyName);
    }
    return {};
}

void MxNativeModelCatalog::checkNetworkReachability() {
    bool hasExternalIf = false;
    const auto ifs = QNetworkInterface::allInterfaces();
    for (const QNetworkInterface& iface : ifs) {
        const auto flags = iface.flags();
        if (flags.testFlag(QNetworkInterface::IsUp)
            && flags.testFlag(QNetworkInterface::IsRunning)
            && !flags.testFlag(QNetworkInterface::IsLoopBack)
            && !iface.addressEntries().isEmpty()) {
            hasExternalIf = true;
            break;
        }
    }
    m_onlineReachable = hasExternalIf;
}

void MxNativeModelCatalog::loadSystemCatalogAndStimmbuch() {
    m_cloudModels.clear();
    const QString sysDir = QDir::homePath() + QStringLiteral("/.local/share/matrixel/system");

    QFile sf(sysDir + QStringLiteral("/ki-stimmbuch.json"));
    if (sf.exists() && sf.open(QIODevice::ReadOnly)) {
        const QJsonObject so = QJsonDocument::fromJson(sf.readAll()).object();
        const QString voice = so.value(QStringLiteral("vorleseStimme")).toObject().value(QStringLiteral("standardStimme")).toString();
        m_stimmbuchStatus = QStringLiteral("%1 Stimmbuch v%2 · %3")
            .arg(extIcon(QStringLiteral("model.orchestra")))
            .arg(so.value(QStringLiteral("version")).toInt(1))
            .arg(voice);
    }

    QFile cf(sysDir + QStringLiteral("/model-catalog.json"));
    if (cf.exists() && cf.open(QIODevice::ReadOnly)) {
        const QJsonObject byProv = QJsonDocument::fromJson(cf.readAll()).object().value(QStringLiteral("modelsByProvider")).toObject();
        for (const auto& pr : m_providerRules) {
            if (m_apiKeys.value(pr.keyName).isEmpty()) continue; // 0-Geister-Modelle-Gesetz!
            const QString pIcon = extIcon(QStringLiteral("providers.") + pr.iconKey);
            const QJsonArray arr = byProv.value(pr.id).toArray();
            for (const QJsonValue& val : arr) {
                const QJsonObject o = val.toObject();
                const QString id = o.value(QStringLiteral("id")).toString();
                const QString rawName = o.value(QStringLiteral("name")).toString(id);
                if (id.isEmpty() || id.endsWith(QStringLiteral(":batch")) || rawName.contains(QStringLiteral("(batch)"), Qt::CaseInsensitive)) continue;

                const QJsonObject caps = o.value(QStringLiteral("capabilities")).toObject();
                NativeModelDescriptor d;
                d.provider = pr.id;
                d.providerLabel = pr.label;
                d.rawModelId = id;
                d.fullId = pr.id + QStringLiteral("::") + id;
                d.cleanTitle = rawName;
                d.displayName = pIcon.isEmpty() ? rawName : (pIcon + QLatin1Char(' ') + rawName);
                d.contextLength = o.value(QStringLiteral("contextLength")).toInt(caps.value(QStringLiteral("contextLength")).toInt(0));
                d.supportsThinking = caps.value(QStringLiteral("supportsThinking")).toBool(matchesKeywordList(id, m_thinkingKeywords));
                d.supportsVision = caps.value(QStringLiteral("supportsVision")).toBool(false);
                d.supportsImage = caps.value(QStringLiteral("supportsImage")).toBool(matchesKeywordList(id + QLatin1Char(' ') + rawName, m_imageKeywords));
                d.supportsTools = !d.supportsImage;

                QStringList tags;
                if (d.supportsThinking) tags << extIcon(QStringLiteral("model.thinking"));
                if (d.supportsVision) tags << extIcon(QStringLiteral("model.vision"));
                if (d.supportsImage) tags << extIcon(QStringLiteral("model.image"));
                if (d.contextLength >= 1000) tags << QString::number(d.contextLength / 1000) + QLatin1Char('k');
                const QString price = o.value(QStringLiteral("priceHint")).toString();
                if (!price.isEmpty()) tags << price;
                d.badge = tags.isEmpty() ? pr.label : tags.join(QStringLiteral(" · "));
                m_cloudModels.push_back(std::move(d));
            }
        }
    }

    // Eigene Benutzer-Cloud-Modelle aus native-settings.json einbinden
    QFile nf(sysDir + QStringLiteral("/native-settings.json"));
    if (nf.exists() && nf.open(QIODevice::ReadOnly)) {
        const QJsonArray customArr = QJsonDocument::fromJson(nf.readAll()).object().value(QStringLiteral("customCloudModels")).toArray();
        for (const QJsonValue& cv : customArr) {
            const QJsonObject co = cv.toObject();
            const QString prov = co.value(QStringLiteral("provider")).toString();
            const QString id = co.value(QStringLiteral("id")).toString();
            if (prov.isEmpty() || id.isEmpty() || apiKeyForProvider(prov).isEmpty()) continue;
            NativeModelDescriptor d;
            d.provider = prov;
            d.providerLabel = prov.toUpper();
            d.rawModelId = id;
            d.fullId = prov + QStringLiteral("::") + id;
            d.cleanTitle = co.value(QStringLiteral("label")).toString(id);
            d.displayName = extIcon(QStringLiteral("providers.") + prov) + QLatin1Char(' ') + d.cleanTitle;
            d.supportsThinking = matchesKeywordList(id, m_thinkingKeywords);
            d.supportsImage = matchesKeywordList(id, m_imageKeywords);
            d.badge = d.providerLabel;
            m_cloudModels.push_back(std::move(d));
        }
    }
}

void MxNativeModelCatalog::probeOllamaTagsAndVram() {
    if (m_ollamaTagsUrl.isEmpty()) return;

    if (!m_ollamaPsUrl.isEmpty()) {
        QNetworkRequest psReq{QUrl(m_ollamaPsUrl)};
        psReq.setTransferTimeout(1500);
        QNetworkReply* psRep = m_net.get(psReq);
        connect(psRep, &QNetworkReply::finished, this, [this, psRep]() {
            m_warmOllamaNames.clear();
            if (psRep->error() == QNetworkReply::NoError) {
                const QJsonArray models = QJsonDocument::fromJson(psRep->readAll()).object().value(QStringLiteral("models")).toArray();
                for (const QJsonValue& v : models) {
                    const QString name = v.toObject().value(QStringLiteral("name")).toString();
                    if (!name.isEmpty()) m_warmOllamaNames.insert(name);
                }
            }
            for (auto& m : m_ollamaModels) m.isWarmVram = m_warmOllamaNames.contains(m.rawModelId);
            rebuildCombinedList();
            psRep->deleteLater();
        });
    }

    QNetworkRequest req{QUrl(m_ollamaTagsUrl)};
    req.setTransferTimeout(2000);
    QNetworkReply* reply = m_net.get(req);
    connect(reply, &QNetworkReply::finished, this, [this, reply]() {
        std::vector<NativeModelDescriptor> localFound;
        if (reply->error() == QNetworkReply::NoError) {
            const QString locIcon = extIcon(QStringLiteral("model.local"));
            const QJsonArray arr = QJsonDocument::fromJson(reply->readAll()).object().value(QStringLiteral("models")).toArray();
            for (const QJsonValue& v : arr) {
                const QJsonObject o = v.toObject();
                const QString name = o.value(QStringLiteral("name")).toString();
                if (name.isEmpty() || name.contains(QStringLiteral("embed"), Qt::CaseInsensitive)) continue;
                const QString paramSize = o.value(QStringLiteral("details")).toObject().value(QStringLiteral("parameter_size")).toString();

                NativeModelDescriptor d;
                d.provider = QStringLiteral("ollama");
                d.providerLabel = QStringLiteral("Lokal 0€");
                d.rawModelId = name;
                d.fullId = QStringLiteral("ollama::") + name;
                d.cleanTitle = name;
                d.displayName = locIcon + QStringLiteral(" Lokal 0€ · ") + name;
                d.supportsThinking = matchesKeywordList(name, m_thinkingKeywords);
                d.supportsVision = name.contains(QStringLiteral("vision"), Qt::CaseInsensitive)
                                || name.contains(QStringLiteral("llava"), Qt::CaseInsensitive)
                                || name.contains(QStringLiteral("vl"), Qt::CaseInsensitive);
                d.isWarmVram = m_warmOllamaNames.contains(name);
                d.badge = QStringLiteral("0€ GPU") + (paramSize.isEmpty() ? QString() : QStringLiteral(" · ") + paramSize);
                localFound.push_back(std::move(d));
            }
        }
        m_ollamaModels = std::move(localFound);
        rebuildCombinedList();
        reply->deleteLater();
    });
}

void MxNativeModelCatalog::refreshAll() {
    checkNetworkReachability();
    loadSelectorConfigAndIcons();
    loadApiKeysFromVaultAndEnv();
    loadSystemCatalogAndStimmbuch();
    rebuildCombinedList();
    probeOllamaTagsAndVram();
}

void MxNativeModelCatalog::rebuildCombinedList() {
    m_allModels.clear();
    m_allModels.reserve(m_ollamaModels.size() + m_cloudModels.size());
    for (auto m : m_ollamaModels) {
        m.isWarmVram = m_warmOllamaNames.contains(m.rawModelId);
        m_allModels.push_back(std::move(m));
    }
    for (const auto& m : m_cloudModels) m_allModels.push_back(m);

    ensureInitialPreselectionSeeded();

    std::stable_sort(m_allModels.begin(), m_allModels.end(), [this](const NativeModelDescriptor& a, const NativeModelDescriptor& b) {
        auto rank = [this](const NativeModelDescriptor& x) -> int {
            if (x.fullId == m_activeModelId) return 0;
            if (m_favorites.contains(x.fullId)) return 1;
            if (x.provider == QLatin1String("ollama")) return x.isWarmVram ? 2 : 3;
            if (m_preselected.contains(x.fullId)) return 4;
            return 5;
        };
        const int ra = rank(a);
        const int rb = rank(b);
        if (ra != rb) return ra < rb;
        return a.cleanTitle.compare(b.cleanTitle, Qt::CaseInsensitive) < 0;
    });

    rebuildFilteredVariantList();
}

void MxNativeModelCatalog::rebuildFilteredVariantList() {
    m_filteredModels.clear();
    const QString q = m_filterQuery.trimmed();
    int count = 0;

    for (const auto& m : m_allModels) {
        const bool fav = m_favorites.contains(m.fullId);
        if (m_providerFilter == QLatin1String("favorites") && !fav) continue;
        if (m_providerFilter != QLatin1String("all")
            && m_providerFilter != QLatin1String("favorites")
            && m.provider != m_providerFilter) {
            continue;
        }
        if (!q.isEmpty()) {
            const bool hit = m.displayName.contains(q, Qt::CaseInsensitive)
                || m.rawModelId.contains(q, Qt::CaseInsensitive)
                || m.badge.contains(q, Qt::CaseInsensitive);
            if (!hit) continue;
        }
        QVariantMap row;
        row.insert(QStringLiteral("id"), m.fullId);
        row.insert(QStringLiteral("provider"), m.provider);
        row.insert(QStringLiteral("label"), m.displayName);
        row.insert(QStringLiteral("cleanTitle"), m.cleanTitle);
        row.insert(QStringLiteral("badge"), m.badge);
        row.insert(QStringLiteral("favorite"), fav);
        row.insert(QStringLiteral("supportsThinking"), m.supportsThinking);
        row.insert(QStringLiteral("supportsVision"), m.supportsVision);
        row.insert(QStringLiteral("supportsImage"), m.supportsImage);
        row.insert(QStringLiteral("isWarmVram"), m.isWarmVram);
        m_filteredModels.push_back(row);
        if (++count >= m_maxDropdownItems) break;
    }
    emit catalogChanged();
}

void MxNativeModelCatalog::setFilterQuery(const QString& q) {
    if (m_filterQuery == q) return;
    m_filterQuery = q;
    emit filterChanged();
    rebuildFilteredVariantList();
}

void MxNativeModelCatalog::setProviderFilter(const QString& p) {
    if (m_providerFilter == p) return;
    m_providerFilter = p;
    emit filterChanged();
    rebuildFilteredVariantList();
}

void MxNativeModelCatalog::setActiveModelForSort(const QString& fullId) {
    if (m_activeModelId == fullId) return;
    m_activeModelId = fullId;
    if (!fullId.isEmpty()) {
        ModelSlotMemory& mainSlot = m_slots[QStringLiteral("chat.fenster")];
        mainSlot.selectedId = fullId;
        mainSlot.lastNonNoAiId = fullId;
    }
    rebuildCombinedList();
}

NativeModelDescriptor MxNativeModelCatalog::findModel(const QString& fullId) const {
    const QString trimmedId = fullId.trimmed();
    if (trimmedId.isEmpty() || trimmedId == QLatin1String("__none__")) return {};
    for (const auto& m : m_allModels) {
        if (m.fullId == trimmedId || m.rawModelId == trimmedId) return m;
    }

    QString prov;
    QString raw;
    const int dbl = trimmedId.indexOf(QStringLiteral("::"));
    if (dbl > 0) {
        prov = trimmedId.left(dbl).toLower();
        raw = trimmedId.mid(dbl + 2);
    } else {
        const int sgl = trimmedId.indexOf(QLatin1Char(':'));
        if (sgl > 0) {
            const QString cand = trimmedId.left(sgl).toLower();
            if (cand == QLatin1String("openrouter") || cand == QLatin1String("gemini")
                || cand == QLatin1String("openai") || cand == QLatin1String("anthropic")
                || cand == QLatin1String("mistral") || cand == QLatin1String("ollama")) {
                prov = cand;
                raw = trimmedId.mid(sgl + 1);
            }
        }
    }
    while (raw.startsWith(QLatin1Char(':'))) raw.remove(0, 1);
    if (prov.isEmpty()) {
        const QString tl = trimmedId.toLower();
        if (tl.startsWith(QLatin1String("gemini-")) || tl.startsWith(QLatin1String("models/gemini"))) {
            prov = QStringLiteral("gemini");
        } else if (tl.contains(QLatin1Char('/'))) {
            prov = QStringLiteral("openrouter");
        } else {
            prov = QStringLiteral("ollama");
        }
        raw = trimmedId;
    }
    if (raw.trimmed().isEmpty()) return {};

    // Tote Google-Direct Stealth-Slugs automatisch auf aktive OpenRouter-Slugs umleiten
    const QString rawLower = raw.toLower();
    if (prov == QLatin1String("gemini")) {
        if (rawLower.contains(QLatin1String("gemini-4-neon")) || rawLower.contains(QLatin1String("gemini-neon-latest"))) {
            prov = QStringLiteral("openrouter");
            raw = QStringLiteral("google/gemini-neon-latest");
        } else if (rawLower.contains(QLatin1String("gemini-4-carbon")) || rawLower.contains(QLatin1String("gemini-carbon-latest"))) {
            prov = QStringLiteral("openrouter");
            raw = QStringLiteral("~google/gemini-carbon-latest");
        } else if (rawLower.contains(QLatin1String("gemini-4-argon")) || rawLower.contains(QLatin1String("gemini-argon-latest"))) {
            prov = QStringLiteral("openrouter");
            raw = QStringLiteral("google/gemini-argon-latest");
        }
    }

    const QString canonicalId = prov + QStringLiteral("::") + raw;
    for (const auto& m : m_allModels) {
        if (m.fullId == canonicalId || (m.provider == prov && m.rawModelId == raw)) return m;
    }
    const QString altRaw = raw.startsWith(QLatin1Char('~')) ? raw.mid(1) : (QStringLiteral("~") + raw);
    for (const auto& m : m_allModels) {
        if (m.provider == prov && m.rawModelId == altRaw) return m;
    }

    NativeModelDescriptor fallback;
    fallback.fullId = canonicalId;
    fallback.provider = prov;
    fallback.providerLabel = prov;
    fallback.rawModelId = raw;
    fallback.cleanTitle = raw.isEmpty() ? QStringLiteral("KI-Modell") : raw;
    fallback.displayName = fallback.cleanTitle;
    fallback.badge = prov.toUpper();
    fallback.supportsThinking = rawLower.contains(QLatin1String("gemini")) || rawLower.contains(QLatin1String("claude"))
        || rawLower.contains(QLatin1String("deepseek-r1")) || rawLower.contains(QLatin1String("qwq"));
    fallback.supportsVision = rawLower.contains(QLatin1String("gemini")) || rawLower.contains(QLatin1String("claude"))
        || rawLower.contains(QLatin1String("gpt-4"));
    fallback.supportsTools = true;
    return fallback;
}

QString MxNativeModelCatalog::firstAvailableModelId(const QString& capability) const {
    const bool wantImage = (capability == QLatin1String("image"));
    for (const auto& m : m_allModels) {
        if (wantImage && m.supportsImage && m_preselected.contains(m.fullId)) return m.fullId;
        if (!wantImage && !m.supportsImage && (m.provider == QLatin1String("ollama") || m_preselected.contains(m.fullId))) return m.fullId;
    }
    for (const auto& m : m_allModels) {
        if (wantImage == m.supportsImage) return m.fullId;
    }
    return m_allModels.empty() ? QString() : m_allModels.front().fullId;
}

bool MxNativeModelCatalog::isValidThinkingDepth(const QString& depth) const {
    for (const QVariant& v : m_thinkingLevels) {
        if (v.toMap().value(QStringLiteral("id")).toString() == depth) return true;
    }
    return false;
}

} // namespace mx

#pragma once

#include <QJsonObject>
#include <QNetworkAccessManager>
#include <QObject>
#include <QString>
#include <QTimer>
#include <QVariantList>
#include <QVariantMap>

namespace mx {

class MxSqliteVault;
class MxNativeAiEngine;
class MxOrchesterAndZoellner;
class MxNotesAndSyncEngine;
class MxDesignEngine;
class MxSystemCockpit;
class MxVoiceAndTigerente;
class MxOsToolsEngine;
class MxConferenceEngine;

class MxSettingsEngine : public QObject {
    Q_OBJECT
    // Steuerleiste, Darstellung & Angst-Bremse (ChangeJournal)
    Q_PROPERTY(QString settingsDepth READ settingsDepth WRITE setSettingsDepth NOTIFY settingsChanged)
    Q_PROPERTY(QString presentationMode READ presentationMode WRITE setPresentationMode NOTIFY settingsChanged)
    Q_PROPERTY(QString activeBranch READ activeBranch WRITE setActiveBranch NOTIFY settingsChanged)
    Q_PROPERTY(QString lastChangeLabel READ lastChangeLabel NOTIFY journalChanged)
    Q_PROPERTY(int undoHistoryCount READ undoHistoryCount NOTIFY journalChanged)
    Q_PROPERTY(QVariantList cockpitTelemetry READ cockpitTelemetry NOTIFY settingsChanged)

    // Identität, Konto, 2-Schlüssel-E2EE & PIN
    Q_PROPERTY(QString activeUserId READ activeUserId NOTIFY settingsChanged)
    Q_PROPERTY(QString activeUserName READ activeUserName WRITE setActiveUserName NOTIFY settingsChanged)
    Q_PROPERTY(QString activeUserLabel READ activeUserName NOTIFY settingsChanged)
    Q_PROPERTY(QString activeUserIcon READ activeUserIcon WRITE setActiveUserIcon NOTIFY settingsChanged)
    Q_PROPERTY(QString activeUserAvatar READ activeUserAvatar WRITE setActiveUserAvatar NOTIFY settingsChanged)
    Q_PROPERTY(QVariantList availableAvatars READ availableAvatars CONSTANT)
    Q_PROPERTY(QString activeUserRole READ activeUserRole NOTIFY settingsChanged)
    Q_PROPERTY(QString greetingLine READ greetingLine NOTIFY settingsChanged)
    Q_PROPERTY(QString personalE2eeKeyId READ personalE2eeKeyId NOTIFY keysChanged)
    Q_PROPERTY(QString sharedE2eeKeyId READ sharedE2eeKeyId NOTIFY keysChanged)
    Q_PROPERTY(int piSealRevision READ piSealRevision NOTIFY keysChanged)
    Q_PROPERTY(int pinAutoLockMinutes READ pinAutoLockMinutes WRITE setPinAutoLockMinutes NOTIFY settingsChanged)

    // Aussehen, 12 Welten, Lebenswelt, Zoom & 3 Composer-Warner
    Q_PROPERTY(QString lightMood READ lightMood WRITE setLightMood NOTIFY settingsChanged)
    Q_PROPERTY(QString accentPalette READ accentPalette WRITE setAccentPalette NOTIFY settingsChanged)
    Q_PROPERTY(QString lifeWorld READ lifeWorld WRITE setLifeWorld NOTIFY settingsChanged)
    Q_PROPERTY(QString uiMode READ uiMode WRITE setUiMode NOTIFY settingsChanged)
    Q_PROPERTY(double uiScale READ uiScale WRITE setUiScale NOTIFY settingsChanged)
    Q_PROPERTY(bool warnArchive READ warnArchive WRITE setWarnArchive NOTIFY settingsChanged)
    Q_PROPERTY(bool warnWebSearch READ warnWebSearch WRITE setWarnWebSearch NOTIFY settingsChanged)
    Q_PROPERTY(bool warnThinking READ warnThinking WRITE setWarnThinking NOTIFY settingsChanged)

    // Stimme, Sprache & KI-Charakter
    Q_PROPERTY(bool autoReadAloud READ autoReadAloud WRITE setAutoReadAloud NOTIFY settingsChanged)
    Q_PROPERTY(bool startupChime READ startupChime WRITE setStartupChime NOTIFY settingsChanged)
    Q_PROPERTY(QString ttsVoiceEngine READ ttsVoiceEngine WRITE setTtsVoiceEngine NOTIFY settingsChanged)
    Q_PROPERTY(QString sttEngine READ sttEngine WRITE setSttEngine NOTIFY settingsChanged)
    Q_PROPERTY(QString defaultThinkingMode READ defaultThinkingMode WRITE setDefaultThinkingMode NOTIFY settingsChanged)
    Q_PROPERTY(QString customSystemPrompt READ customSystemPrompt WRITE setCustomSystemPrompt NOTIFY settingsChanged)

    // Alle 5 Cloud-Provider, Lokale Engine-Profile & Bild-Atelier-Server
    Q_PROPERTY(QString openRouterMasked READ openRouterMasked NOTIFY keysChanged)
    Q_PROPERTY(QString geminiMasked READ geminiMasked NOTIFY keysChanged)
    Q_PROPERTY(QString openAiMasked READ openAiMasked NOTIFY keysChanged)
    Q_PROPERTY(QString anthropicMasked READ anthropicMasked NOTIFY keysChanged)
    Q_PROPERTY(QString mistralMasked READ mistralMasked NOTIFY keysChanged)
    Q_PROPERTY(QVariantList cloudProviders READ cloudProviders NOTIFY keysChanged)
    Q_PROPERTY(QVariantList customCloudModels READ customCloudModels NOTIFY keysChanged)
    Q_PROPERTY(QVariantMap modelDefaults READ modelDefaults NOTIFY settingsChanged)
    Q_PROPERTY(QString ollamaUrl READ ollamaUrl WRITE setOllamaUrl NOTIFY keysChanged)
    Q_PROPERTY(int localOllamaCount READ localOllamaCount NOTIFY keysChanged)
    Q_PROPERTY(QVariantList localEngineProfiles READ localEngineProfiles NOTIFY settingsChanged)
    Q_PROPERTY(QString activeLocalProfileId READ activeLocalProfileId WRITE setActiveLocalProfileId NOTIFY settingsChanged)
    Q_PROPERTY(QString easelServerType READ easelServerType WRITE setEaselServerType NOTIFY settingsChanged)
    Q_PROPERTY(QString easelServerUrl READ easelServerUrl WRITE setEaselServerUrl NOTIFY settingsChanged)
    Q_PROPERTY(bool easelFreeOllamaVram READ easelFreeOllamaVram WRITE setEaselFreeOllamaVram NOTIFY settingsChanged)
    Q_PROPERTY(bool easelLocalUpscale READ easelLocalUpscale WRITE setEaselLocalUpscale NOTIFY settingsChanged)

    // Benutzer, Linux-Räume (chmod 0700), Speicher & Mounts
    Q_PROPERTY(QVariantList osUsers READ osUsers NOTIFY usersChanged)
    Q_PROPERTY(QString activeWorkspaceRealm READ activeWorkspaceRealm WRITE setActiveWorkspaceRealm NOTIFY settingsChanged)
    Q_PROPERTY(QString chmodStatusText READ chmodStatusText NOTIFY roomsChanged)
    Q_PROPERTY(QString heimatBasePath READ heimatBasePath CONSTANT)
    Q_PROPERTY(QString aiDefaultPolicy READ aiDefaultPolicy WRITE setAiDefaultPolicy NOTIFY roomsChanged)
    Q_PROPERTY(QVariantList linuxRooms READ linuxRooms NOTIFY roomsChanged)
    Q_PROPERTY(QVariantList extraMounts READ extraMounts NOTIFY roomsChanged)

    // Netzwerk: 1-TB-Pi, Tailscale, Kopplung, SSH, Wake-on-LAN & Supabase
    Q_PROPERTY(QString piLanUrl READ piLanUrl WRITE setPiLanUrl NOTIFY settingsChanged)
    Q_PROPERTY(QString piTailscaleUrl READ piTailscaleUrl WRITE setPiTailscaleUrl NOTIFY settingsChanged)
    Q_PROPERTY(QString networkMode READ networkMode WRITE setNetworkMode NOTIFY settingsChanged)
    Q_PROPERTY(bool syncAutoSse READ syncAutoSse WRITE setSyncAutoSse NOTIFY settingsChanged)
    Q_PROPERTY(int piLanPingMs READ piLanPingMs NOTIFY networkStatusChanged)
    Q_PROPERTY(int piTailscalePingMs READ piTailscalePingMs NOTIFY networkStatusChanged)
    Q_PROPERTY(QString sshTarget READ sshTarget WRITE setSshTarget NOTIFY settingsChanged)
    Q_PROPERTY(int sshPort READ sshPort WRITE setSshPort NOTIFY settingsChanged)
    Q_PROPERTY(QVariantList wakeOnLanDevices READ wakeOnLanDevices NOTIFY settingsChanged)
    Q_PROPERTY(QString supabaseUrl READ supabaseUrl WRITE setSupabaseUrl NOTIFY settingsChanged)
    Q_PROPERTY(QString supabaseEmail READ supabaseEmail WRITE setSupabaseEmail NOTIFY settingsChanged)
    Q_PROPERTY(QString supabaseMaskedKey READ supabaseMaskedKey NOTIFY keysChanged)

    // Module, .mxapp-Kapseln, Konferenz & Tigerente
    Q_PROPERTY(QVariantMap stageToggles READ stageToggles NOTIFY settingsChanged)
    Q_PROPERTY(QVariantList mxAppCapsules READ mxAppCapsules NOTIFY capsulesChanged)
    Q_PROPERTY(QString conferenceRoomCode READ conferenceRoomCode WRITE setConferenceRoomCode NOTIFY settingsChanged)
    Q_PROPERTY(QString conferencePassphrase READ conferencePassphrase WRITE setConferencePassphrase NOTIFY settingsChanged)
    Q_PROPERTY(QVariantList conferencePersonas READ conferencePersonas NOTIFY settingsChanged)

    Q_PROPERTY(QString tigGrowthStage READ tigGrowthStage WRITE setTigGrowthStage NOTIFY settingsChanged)
    Q_PROPERTY(int tigSnapRadiusPx READ tigSnapRadiusPx WRITE setTigSnapRadiusPx NOTIFY settingsChanged)
    Q_PROPERTY(int tigTremorStrength READ tigTremorStrength WRITE setTigTremorStrength NOTIFY settingsChanged)
    Q_PROPERTY(bool tigScanMode READ tigScanMode WRITE setTigScanMode NOTIFY settingsChanged)
    Q_PROPERTY(int tigScanIntervalMs READ tigScanIntervalMs WRITE setTigScanIntervalMs NOTIFY settingsChanged)
    Q_PROPERTY(bool tigClickSound READ tigClickSound WRITE setTigClickSound NOTIFY settingsChanged)
    Q_PROPERTY(QString tigMotherTongue READ tigMotherTongue WRITE setTigMotherTongue NOTIFY settingsChanged)
    Q_PROPERTY(QVariantList tigerentenRecipes READ tigerentenRecipes CONSTANT)

    Q_PROPERTY(QString statusBanner READ statusBanner NOTIFY statusChanged)

public:
    explicit MxSettingsEngine(
        MxSqliteVault* vault,
        MxNativeAiEngine* aiEngine,
        MxOrchesterAndZoellner* orchester,
        MxNotesAndSyncEngine* notesSync,
        QObject* parent = nullptr);

    void attachSubsystems(
        MxDesignEngine* design,
        MxSystemCockpit* cockpit,
        MxVoiceAndTigerente* voiceTig,
        MxOsToolsEngine* osTools,
        MxConferenceEngine* conference);

    // Getter & Setter
    QString settingsDepth() const { return m_state.value(QStringLiteral("settingsDepth"), QStringLiteral("wohnzimmer")).toString(); }
    void setSettingsDepth(const QString& d);
    QString presentationMode() const { return m_state.value(QStringLiteral("presentationMode"), QStringLiteral("stage")).toString(); }
    void setPresentationMode(const QString& m);
    QString activeBranch() const { return m_activeBranch; }
    void setActiveBranch(const QString& b);
    QString lastChangeLabel() const { return m_lastChangeLabel; }
    int undoHistoryCount() const { return static_cast<int>(m_undoStack.size()); }
    QVariantList cockpitTelemetry() const;

    QString activeUserId() const { return m_activeUserId; }
    QString activeUserName() const;
    void setActiveUserName(const QString& name);
    QString activeUserIcon() const;
    void setActiveUserIcon(const QString& icon);
    QString activeUserAvatar() const;
    void setActiveUserAvatar(const QString& avatarPath);
    QVariantList availableAvatars() const;
    QString activeUserRole() const;
    QString greetingLine() const;
    QString personalE2eeKeyId() const { return m_personalKeyId; }
    QString sharedE2eeKeyId() const { return m_sharedKeyId; }
    int piSealRevision() const { return m_piSealRevision; }
    int pinAutoLockMinutes() const { return m_state.value(QStringLiteral("pinAutoLockMinutes"), 0).toInt(); }
    void setPinAutoLockMinutes(int mins);

    QString lightMood() const { return m_state.value(QStringLiteral("lightMood"), QStringLiteral("dark")).toString(); }
    void setLightMood(const QString& mood);
    QString accentPalette() const { return m_state.value(QStringLiteral("accentPalette"), QStringLiteral("emerald")).toString(); }
    void setAccentPalette(const QString& pal);
    QString lifeWorld() const { return m_state.value(QStringLiteral("lifeWorld"), QStringLiteral("wohnzimmer")).toString(); }
    void setLifeWorld(const QString& world);
    QString uiMode() const { return m_state.value(QStringLiteral("uiMode"), QStringLiteral("full")).toString(); }
    void setUiMode(const QString& mode);
    double uiScale() const { return m_state.value(QStringLiteral("uiScale"), 1.0).toDouble(); }
    void setUiScale(double scale);
    bool warnArchive() const { return m_state.value(QStringLiteral("warnArchive"), true).toBool(); }
    void setWarnArchive(bool v);
    bool warnWebSearch() const { return m_state.value(QStringLiteral("warnWebSearch"), true).toBool(); }
    void setWarnWebSearch(bool v);
    bool warnThinking() const { return m_state.value(QStringLiteral("warnThinking"), true).toBool(); }
    void setWarnThinking(bool v);

    bool autoReadAloud() const { return m_state.value(QStringLiteral("autoReadAloud"), false).toBool(); }
    void setAutoReadAloud(bool v);
    bool startupChime() const { return m_state.value(QStringLiteral("startupChime"), true).toBool(); }
    void setStartupChime(bool v);
    QString ttsVoiceEngine() const { return m_state.value(QStringLiteral("ttsVoiceEngine"), QStringLiteral("piper")).toString(); }
    void setTtsVoiceEngine(const QString& v);
    QString sttEngine() const { return m_state.value(QStringLiteral("sttEngine"), QStringLiteral("whisper-local")).toString(); }
    void setSttEngine(const QString& v);
    QString defaultThinkingMode() const { return m_state.value(QStringLiteral("defaultThinkingMode"), QStringLiteral("auto")).toString(); }
    void setDefaultThinkingMode(const QString& m);
    QString customSystemPrompt() const { return m_state.value(QStringLiteral("customSystemPrompt")).toString(); }
    void setCustomSystemPrompt(const QString& p);

    QString openRouterMasked() const { return maskSecret(m_keys.value(QStringLiteral("OPENROUTER_API_KEY"))); }
    QString geminiMasked() const { return maskSecret(m_keys.value(QStringLiteral("GEMINI_API_KEY"))); }
    QString openAiMasked() const { return maskSecret(m_keys.value(QStringLiteral("OPENAI_API_KEY"))); }
    QString anthropicMasked() const { return maskSecret(m_keys.value(QStringLiteral("ANTHROPIC_API_KEY"))); }
    QString mistralMasked() const { return maskSecret(m_keys.value(QStringLiteral("MISTRAL_API_KEY"))); }
    QVariantList cloudProviders() const;
    QVariantList customCloudModels() const { return m_state.value(QStringLiteral("customCloudModels")).toList(); }
    QVariantMap modelDefaults() const { return m_state.value(QStringLiteral("modelDefaults")).toMap(); }
    QString ollamaUrl() const { return m_state.value(QStringLiteral("ollamaUrl"), QStringLiteral("http://127.0.0.1:11434")).toString(); }
    void setOllamaUrl(const QString& url);
    int localOllamaCount() const;
    QVariantList localEngineProfiles() const { return m_state.value(QStringLiteral("localEngineProfiles")).toList(); }
    QString activeLocalProfileId() const { return m_state.value(QStringLiteral("activeLocalProfileId"), QStringLiteral("local-ollama")).toString(); }
    void setActiveLocalProfileId(const QString& id);
    QString easelServerType() const { return m_state.value(QStringLiteral("easelServerType"), QStringLiteral("comfyui")).toString(); }
    void setEaselServerType(const QString& t);
    QString easelServerUrl() const { return m_state.value(QStringLiteral("easelServerUrl"), QStringLiteral("http://127.0.0.1:8188")).toString(); }
    void setEaselServerUrl(const QString& u);
    bool easelFreeOllamaVram() const { return m_state.value(QStringLiteral("easelFreeOllamaVram"), true).toBool(); }
    void setEaselFreeOllamaVram(bool v);
    bool easelLocalUpscale() const { return m_state.value(QStringLiteral("easelLocalUpscale"), false).toBool(); }
    void setEaselLocalUpscale(bool v);

    QVariantList osUsers() const { return m_osUsers; }
    QString activeWorkspaceRealm() const { return m_state.value(QStringLiteral("activeWorkspaceRealm"), QStringLiteral("personal")).toString(); }
    void setActiveWorkspaceRealm(const QString& r);
    QString chmodStatusText() const { return m_chmodStatusText; }
    QString heimatBasePath() const;
    QString aiDefaultPolicy() const { return m_state.value(QStringLiteral("aiDefaultPolicy"), QStringLiteral("garden")).toString(); }
    void setAiDefaultPolicy(const QString& p);
    QVariantList linuxRooms() const { return m_linuxRooms; }
    QVariantList extraMounts() const { return m_state.value(QStringLiteral("extraMounts")).toList(); }

    QString piLanUrl() const { return m_state.value(QStringLiteral("piLanUrl"), QStringLiteral("http://192.168.0.145:3000")).toString(); }
    void setPiLanUrl(const QString& url);
    QString piTailscaleUrl() const { return m_state.value(QStringLiteral("piTailscaleUrl"), QStringLiteral("http://100.122.208.56:3000")).toString(); }
    void setPiTailscaleUrl(const QString& url);
    QString networkMode() const { return m_state.value(QStringLiteral("networkMode"), QStringLiteral("heim")).toString(); }
    void setNetworkMode(const QString& mode);
    bool syncAutoSse() const { return m_state.value(QStringLiteral("syncAutoSse"), true).toBool(); }
    void setSyncAutoSse(bool v);
    int piLanPingMs() const { return m_piLanPingMs; }
    int piTailscalePingMs() const { return m_piTailscalePingMs; }
    QString sshTarget() const { return m_state.value(QStringLiteral("sshTarget"), QStringLiteral("matrixel@192.168.0.145")).toString(); }
    void setSshTarget(const QString& t);
    int sshPort() const { return m_state.value(QStringLiteral("sshPort"), 22).toInt(); }
    void setSshPort(int p);
    QVariantList wakeOnLanDevices() const { return m_state.value(QStringLiteral("wakeOnLanDevices")).toList(); }
    QString supabaseUrl() const { return m_state.value(QStringLiteral("supabaseUrl")).toString(); }
    void setSupabaseUrl(const QString& u);
    QString supabaseEmail() const { return m_state.value(QStringLiteral("supabaseEmail")).toString(); }
    void setSupabaseEmail(const QString& e);
    QString supabaseMaskedKey() const { return maskSecret(m_keys.value(QStringLiteral("SUPABASE_ANON_KEY"))); }

    QVariantMap stageToggles() const { return m_state.value(QStringLiteral("stageToggles")).toMap(); }
    QVariantList mxAppCapsules() const { return m_mxAppCapsules; }
    QString conferenceRoomCode() const { return m_state.value(QStringLiteral("conferenceRoomCode"), QStringLiteral("MX-TIROL")).toString(); }
    void setConferenceRoomCode(const QString& c);
    QString conferencePassphrase() const { return m_state.value(QStringLiteral("conferencePassphrase")).toString(); }
    void setConferencePassphrase(const QString& p);
    QVariantList conferencePersonas() const { return m_state.value(QStringLiteral("conferencePersonas")).toList(); }

    QString tigGrowthStage() const { return m_state.value(QStringLiteral("tigGrowthStage"), QStringLiteral("kinder")).toString(); }
    void setTigGrowthStage(const QString& s);
    int tigSnapRadiusPx() const { return m_state.value(QStringLiteral("tigSnapRadiusPx"), 48).toInt(); }
    void setTigSnapRadiusPx(int px);
    int tigTremorStrength() const { return m_state.value(QStringLiteral("tigTremorStrength"), 65).toInt(); }
    void setTigTremorStrength(int pct);
    bool tigScanMode() const { return m_state.value(QStringLiteral("tigScanMode"), false).toBool(); }
    void setTigScanMode(bool on);
    int tigScanIntervalMs() const { return m_state.value(QStringLiteral("tigScanIntervalMs"), 1600).toInt(); }
    void setTigScanIntervalMs(int ms);
    bool tigClickSound() const { return m_state.value(QStringLiteral("tigClickSound"), true).toBool(); }
    void setTigClickSound(bool on);
    QString tigMotherTongue() const { return m_state.value(QStringLiteral("tigMotherTongue"), QStringLiteral("de")).toString(); }
    void setTigMotherTongue(const QString& code);
    QVariantList tigerentenRecipes() const;

    QString statusBanner() const { return m_statusBanner; }

    // Invokables für alle 11 Äste
    Q_INVOKABLE QVariantList orderedBranches() const;
    Q_INVOKABLE QVariantList searchSettings(const QString& query) const;
    Q_INVOKABLE void recordExternalChange(const QString& label);
    Q_INVOKABLE bool undoLastChange();

    Q_INVOKABLE bool saveApiKey(const QString& providerKeyName, const QString& secretValue);
    Q_INVOKABLE void testCloudProvider(const QString& providerId);
    Q_INVOKABLE void addCustomCloudModel(const QString& providerId, const QString& modelId, const QString& label);
    Q_INVOKABLE void removeCustomCloudModel(const QString& fullId);
    Q_INVOKABLE void setModelDefaultParams(double temp, double topP, int maxTokens, const QString& thinking);
    Q_INVOKABLE void saveLocalEngineProfile(const QString& id, const QString& name, const QString& kind,
                                            const QString& lanUrl, const QString& tailscaleUrl,
                                            int numCtx, double temp, const QString& keepAlive);
    Q_INVOKABLE void removeLocalEngineProfile(const QString& id);
    Q_INVOKABLE void testEaselServer();

    Q_INVOKABLE bool setPersonalE2eePassphrase(const QString& passphrase, bool forceOverwrite = false);
    Q_INVOKABLE bool setSharedE2eePassphrase(const QString& passphrase, bool forceOverwrite = false);
    Q_INVOKABLE QString previewKeyCheckId(const QString& draft) const;
    Q_INVOKABLE void refreshPiRoomSeals();
    Q_INVOKABLE QVariantMap evaluatePersonalKeyState(const QString& draft) const;
    Q_INVOKABLE QVariantMap evaluateSharedKeyState(const QString& draft) const;
    void pushSealToPiAsync(const QString& ownerId, const QString& passphrase, bool forceOverwrite);
    Q_INVOKABLE void resetSystemPrompt();

    Q_INVOKABLE void switchUserProfile(const QString& userIdOrName);
    Q_INVOKABLE QString createOsUser(const QString& name, const QString& emoji, const QString& role);
    Q_INVOKABLE void updateOsUser(const QString& userId, const QString& name, const QString& emoji, const QString& role);
    Q_INVOKABLE bool deleteOsUser(const QString& userId);
    Q_INVOKABLE void ensureAllLinuxRooms();
    Q_INVOKABLE QString repairChmodPermissions();
    Q_INVOKABLE void refreshRoomsAndKeys();
    Q_INVOKABLE void toggleRoomAiLock(const QString& roomName);
    Q_INVOKABLE void addExtraMount(const QString& label, const QString& mountPath, bool aiAllowed);
    Q_INVOKABLE void removeExtraMount(const QString& mountPath);

    Q_INVOKABLE void pingHeimServers();
    Q_INVOKABLE QString generateHouseCouplingCode() const;
    Q_INVOKABLE bool applyHouseCouplingCode(const QString& code);
    Q_INVOKABLE void testSshConnection();
    Q_INVOKABLE void saveWakeDevice(const QString& id, const QString& name, const QString& mac, const QString& broadcastIp);
    Q_INVOKABLE void removeWakeDevice(const QString& id);
    Q_INVOKABLE void wakeDeviceNow(const QString& id);
    Q_INVOKABLE void saveSupabaseSecret(const QString& anonKey);
    Q_INVOKABLE void testSupabaseConnection();
    Q_INVOKABLE void syncAllPiChatsToVault();

    Q_INVOKABLE void setStageEnabled(const QString& stageKey, bool enabled);
    Q_INVOKABLE void scanMxAppCapsules();
    Q_INVOKABLE void toggleMxAppCapsule(const QString& appId, bool enabled);
    Q_INVOKABLE void saveConferencePersona(const QString& id, const QString& name, const QString& emoji,
                                           const QString& modelId, const QString& mode, const QString& prompt);
    Q_INVOKABLE void removeConferencePersona(const QString& id);
    Q_INVOKABLE void applyTigerentenRecipe(const QString& recipeId);

    Q_INVOKABLE QVariantList localOllamaModels() const;
    Q_INVOKABLE QString autoAssignLocalOrchestra();
    Q_INVOKABLE bool assignMusicianModel(const QString& roleId, const QString& modelId);

    QJsonObject exportFullBundleJson(bool includeSecrets) const;
    bool importFullBundleJson(const QJsonObject& bundle);

signals:
    void settingsChanged();
    void keysChanged();
    void usersChanged();
    void roomsChanged();
    void capsulesChanged();
    void networkStatusChanged();
    void journalChanged();
    void statusChanged();

private:
    static QString maskSecret(const QString& raw);
    static QString deriveKeyFingerprint(const QString& raw);
    QString systemConfigDir() const;
    void loadAllFromDisk();
    void saveStateToDisk(const QString& changeLabel = QString());
    void loadOsUsersFromDisk();
    void saveOsUsersToDisk();
    void loadKeysFromDisk();
    bool writeNativeKeysFile() const;
    void scanLinuxRooms();
    void setKeyValueWithUndo(const QString& key, const QVariant& value, const QString& changeLabel);

    MxSqliteVault* m_vault {nullptr};
    MxNativeAiEngine* m_ai {nullptr};
    MxOrchesterAndZoellner* m_orchester {nullptr};
    MxNotesAndSyncEngine* m_notesSync {nullptr};
    MxDesignEngine* m_design {nullptr};
    MxSystemCockpit* m_cockpit {nullptr};
    MxVoiceAndTigerente* m_voiceTig {nullptr};
    MxOsToolsEngine* m_osTools {nullptr};
    MxConferenceEngine* m_conference {nullptr};

    QNetworkAccessManager m_net;
    QTimer m_autoLockTimer;

    QVariantMap m_state;
    QMap<QString, QString> m_keys;
    QVariantList m_osUsers;
    QString m_activeUserId {QStringLiteral("walter")};
    QString m_activeBranch {QStringLiteral("intelligence")};

    QList<QPair<QString, QVariantMap>> m_undoStack;
    QString m_lastChangeLabel;

    QString m_personalKeyId {QStringLiteral("Nicht gesetzt")};
    QString m_sharedKeyId {QStringLiteral("Nicht gesetzt")};
    QString m_piPersonalState {QStringLiteral("loading")};
    QString m_piPersonalKeyId;
    QString m_piPersonalSample;
    QString m_piSharedState {QStringLiteral("loading")};
    QString m_piSharedKeyId;
    QString m_piSharedSample;
    int m_piSealRevision {0};
    QString m_chmodStatusText;
    QVariantList m_linuxRooms;
    QVariantList m_mxAppCapsules;
    int m_piLanPingMs {-1};
    int m_piTailscalePingMs {-1};
    QString m_statusBanner {QStringLiteral("⚙️ System-Zentrale bereit · Alle 11 Äste live verdrahtet")};
};

} // namespace mx

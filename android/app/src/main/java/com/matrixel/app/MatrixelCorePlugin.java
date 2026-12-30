package com.matrixel.app;

import android.content.Context;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.File;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "MatrixelCore")
public class MatrixelCorePlugin extends Plugin {
    static {
        System.loadLibrary("mx_core_jni");
    }

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean syncInFlight = new AtomicBoolean(false);
    private volatile boolean vaultReady = false;
    private volatile String lastOpenErrorJson = "";
    private volatile String activeUserId = "walter";
    private volatile String activeDisplayName = "Walter";

    private static native String nativeOpenVault(String dbPath, String userId, String displayName, String keyPairFilePath);
    private static native String nativeGetStatusJson(String userId, String passphrase);
    private static native String nativeReadCatalogJson(String userId);
    private static native String nativeReadSingleChatJson(String chatId, long tailBlocks);
    private static native String nativeSearchChatsJson(String query);
    private static native String nativeReadBoardJson(String userId);
    private static native String nativeUpsertConversationsJson(String payloadJson, String defaultUserId);
    private static native String nativeUpsertBoardJson(String boardJson, String ownerUserId);
    private static native String nativeBuildPushBatchJson(String userId, String passphrase, long limit);
    private static native String nativeAckPushBatchJson(String userId, long maxOutboxSeq);
    private static native String nativeCurrentPullWindowJson(String userId);
    private static native String nativeApplyPullPageJson(String userId, String pageResponseJson, String keysJsonArray);

    private synchronized void ensureOpenInternal(String userId, String displayName) {
        String uid = (userId != null && !userId.trim().isEmpty()) ? userId.trim().toLowerCase() : activeUserId;
        String dn = (displayName != null && !displayName.trim().isEmpty()) ? displayName.trim() : activeDisplayName;
        Context ctx = getContext();
        File dir = new File(ctx.getFilesDir(), "matrixel");
        if (!dir.exists()) {
            dir.mkdirs();
        }
        File dbFile = new File(dir, "matrixel-chats.sqlite");
        File keyFile = new File(dir, "user-identity-x25519-" + uid + ".json");
        String openRaw = nativeOpenVault(dbFile.getAbsolutePath(), uid, dn, keyFile.getAbsolutePath());
        try {
            JSONObject openObj = new JSONObject(openRaw != null ? openRaw : "{}");
            if (!openObj.optBoolean("ok", false)) {
                vaultReady = false;
                lastOpenErrorJson = openObj.toString();
                return;
            }
        } catch (Exception e) {
            vaultReady = false;
            lastOpenErrorJson = "{\"ok\":false,\"error\":\"open_json_parse_failed\"}";
            return;
        }
        lastOpenErrorJson = "";
        activeUserId = uid;
        activeDisplayName = dn;
        vaultReady = true;
    }

    private void resolveRawJson(PluginCall call, String rawJson) {
        try {
            JSObject obj = new JSObject(rawJson != null && !rawJson.isEmpty() ? rawJson : "{\"ok\":false}");
            call.resolve(obj);
        } catch (Exception e) {
            call.reject("Invalid JSON from native core: " + e.getMessage());
        }
    }

    private String firstNonEmpty(String a, String b) {
        if (a != null && !a.trim().isEmpty()) return a.trim();
        if (b != null && !b.trim().isEmpty()) return b.trim();
        return "";
    }

    @PluginMethod
    public void ensureOpen(PluginCall call) {
        final String uid = call.getString("userId", activeUserId);
        final String dn = call.getString("displayName", activeDisplayName);
        executor.execute(() -> {
            ensureOpenInternal(uid, dn);
            if (!vaultReady && !lastOpenErrorJson.isEmpty()) {
                resolveRawJson(call, lastOpenErrorJson);
                return;
            }
            resolveRawJson(call, nativeGetStatusJson(activeUserId, ""));
        });
    }

    @PluginMethod
    public void openVault(PluginCall call) {
        ensureOpen(call);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        final String uid = call.getString("userId", activeUserId);
        final String pass = call.getString("passphrase", "");
        executor.execute(() -> {
            ensureOpenInternal(uid, activeDisplayName);
            resolveRawJson(call, nativeGetStatusJson(activeUserId, pass != null ? pass : ""));
        });
    }

    @PluginMethod
    public void readCatalog(PluginCall call) {
        final String uid = call.getString("userId", activeUserId);
        executor.execute(() -> {
            ensureOpenInternal(uid, activeDisplayName);
            resolveRawJson(call, nativeReadCatalogJson(activeUserId));
        });
    }

    @PluginMethod
    public void readSingleChat(PluginCall call) {
        final String chatId = call.getString("chatId", "");
        final int tailBlocks = call.getInt("tailBlocks", 120);
        executor.execute(() -> {
            if (!vaultReady) ensureOpenInternal(activeUserId, activeDisplayName);
            resolveRawJson(call, nativeReadSingleChatJson(chatId != null ? chatId : "", tailBlocks));
        });
    }

    @PluginMethod
    public void searchChats(PluginCall call) {
        final String query = call.getString("query", "");
        executor.execute(() -> {
            if (!vaultReady) ensureOpenInternal(activeUserId, activeDisplayName);
            resolveRawJson(call, nativeSearchChatsJson(query != null ? query : ""));
        });
    }

    @PluginMethod
    public void readBoard(PluginCall call) {
        final String uid = call.getString("userId", activeUserId);
        executor.execute(() -> {
            ensureOpenInternal(uid, activeDisplayName);
            resolveRawJson(call, nativeReadBoardJson(activeUserId));
        });
    }

    @PluginMethod
    public void upsertConversations(PluginCall call) {
        final String payload = firstNonEmpty(call.getString("payloadJson", ""), call.getString("diffJson", "{}"));
        final String uid = call.getString("userId", activeUserId);
        executor.execute(() -> {
            ensureOpenInternal(uid, activeDisplayName);
            resolveRawJson(call, nativeUpsertConversationsJson(payload.isEmpty() ? "{}" : payload, activeUserId));
        });
    }

    @PluginMethod
    public void applyDiff(PluginCall call) {
        upsertConversations(call);
    }

    @PluginMethod
    public void upsertBoard(PluginCall call) {
        final String boardJson = call.getString("boardJson", "{}");
        final String uid = call.getString("userId", activeUserId);
        executor.execute(() -> {
            ensureOpenInternal(uid, activeDisplayName);
            resolveRawJson(call, nativeUpsertBoardJson(boardJson != null ? boardJson : "{}", activeUserId));
        });
    }

    @PluginMethod
    public void writeBoard(PluginCall call) {
        upsertBoard(call);
    }

    private String normalizeBaseUrl(String raw) {
        if (raw == null) return "";
        String t = raw.trim();
        while (t.endsWith("/")) t = t.substring(0, t.length() - 1);
        return t;
    }

    private String selectReachableHub(String primaryUrl, String fallbackUrl, String bearerToken) {
        List<String> candidates = new ArrayList<>();
        String p = normalizeBaseUrl(primaryUrl);
        String f = normalizeBaseUrl(fallbackUrl);
        if (!p.isEmpty()) candidates.add(p);
        if (!f.isEmpty() && !candidates.contains(f)) candidates.add(f);

        for (String base : candidates) {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(base + "/api/home-sync/v3/status");
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(2500);
                conn.setReadTimeout(4500);
                if (bearerToken != null && !bearerToken.isEmpty()) {
                    conn.setRequestProperty("Authorization", "Bearer " + bearerToken);
                    conn.setRequestProperty("apikey", bearerToken);
                }
                int code = conn.getResponseCode();
                if (code >= 200 && code < 500) {
                    return base;
                }
            } catch (Exception ignored) {
            } finally {
                if (conn != null) conn.disconnect();
            }
        }
        return !p.isEmpty() ? p : f;
    }

    private String httpRequestJson(String method, String fullUrl, String bodyJson, String bearerToken) throws Exception {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(fullUrl);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod(method);
            conn.setConnectTimeout(6000);
            conn.setReadTimeout(25000);
            conn.setRequestProperty("Accept", "application/json");
            if (bearerToken != null && !bearerToken.isEmpty()) {
                conn.setRequestProperty("Authorization", "Bearer " + bearerToken);
                conn.setRequestProperty("apikey", bearerToken);
            }
            if (bodyJson != null) {
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                byte[] bytes = bodyJson.getBytes(StandardCharsets.UTF_8);
                conn.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(bytes);
                }
            }
            int status = conn.getResponseCode();
            InputStream is = (status >= 200 && status < 300) ? conn.getInputStream() : conn.getErrorStream();
            StringBuilder sb = new StringBuilder();
            if (is != null) {
                try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = br.readLine()) != null) {
                        sb.append(line);
                    }
                }
            }
            if (status < 200 || status >= 300) {
                throw new RuntimeException("HTTP " + status + ": " + sb);
            }
            return sb.toString();
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    @PluginMethod
    public void syncNow(PluginCall call) {
        final String uid = call.getString("userId", activeUserId);
        final String dn = call.getString("displayName", activeDisplayName);
        final String primaryUrl = firstNonEmpty(call.getString("hubUrl", ""), call.getString("primaryUrl", ""));
        final String fallbackUrl = firstNonEmpty(call.getString("fallbackHubUrl", ""), call.getString("fallbackUrl", ""));
        final String bearerToken = firstNonEmpty(call.getString("bearerToken", ""), call.getString("authToken", ""));
        final String primaryPass = call.getString("passphrase", "");
        final JSArray extraKeysArr = call.getArray("keys");

        executor.execute(() -> {
            if (!syncInFlight.compareAndSet(false, true)) {
                JSObject busy = new JSObject();
                busy.put("ok", true);
                busy.put("busy", true);
                busy.put("pushed", 0);
                busy.put("applied", 0);
                call.resolve(busy);
                return;
            }
            try {
                ensureOpenInternal(uid, dn);
                JSONArray keyCandidates = new JSONArray();
                if (primaryPass != null && !primaryPass.trim().isEmpty()) {
                    keyCandidates.put(primaryPass.trim());
                }
                if (extraKeysArr != null) {
                    for (int i = 0; i < extraKeysArr.length(); i++) {
                        String k = extraKeysArr.optString(i, "").trim();
                        if (!k.isEmpty() && !k.equals(primaryPass != null ? primaryPass.trim() : "")) {
                            keyCandidates.put(k);
                        }
                    }
                }
                if (keyCandidates.length() == 0) {
                    JSObject noKey = new JSObject();
                    noKey.put("ok", false);
                    noKey.put("error", "missing_e2ee_passphrase");
                    call.resolve(noKey);
                    return;
                }
                final String pushPass = keyCandidates.getString(0);
                final String keysJson = keyCandidates.toString();
                final String baseHub = selectReachableHub(primaryUrl, fallbackUrl, bearerToken);
                if (baseHub.isEmpty()) {
                    JSObject noHub = new JSObject();
                    noHub.put("ok", false);
                    noHub.put("error", "missing_hub_url");
                    call.resolve(noHub);
                    return;
                }

                // 1. Outbox-Push
                long totalPushed = 0;
                for (int round = 0; round < 16; round++) {
                    String batchRaw = nativeBuildPushBatchJson(activeUserId, pushPass, 250);
                    JSONObject built = new JSONObject(batchRaw);
                    if (!built.optBoolean("ok", false)) break;
                    long maxSeq = built.optLong("maxOutboxSeq", 0);
                    long count = built.optLong("count", 0);
                    JSONArray records = built.optJSONArray("records");
                    if (records == null || records.length() == 0 || count <= 0 || maxSeq <= 0) break;

                    String pushRespRaw = httpRequestJson("POST", baseHub + "/api/home-sync/v3/push", batchRaw, bearerToken);
                    JSONObject pushResp = new JSONObject(pushRespRaw);
                    if (!pushResp.optBoolean("ok", false)) {
                        throw new RuntimeException(pushResp.optString("error", "push_rejected"));
                    }
                    nativeAckPushBatchJson(activeUserId, maxSeq);
                    totalPushed += records.length();
                    if (records.length() < 250) break;
                }

                // 2. Stufen-Pull (0..5) atomar über sync_pull_windows
                long totalApplied = 0;
                long totalPulled = 0;
                long totalCryptoSkipped = 0;
                long lastHeadSeq = 0;
                for (int pageIdx = 0; pageIdx < 350; pageIdx++) {
                    JSONObject win = new JSONObject(nativeCurrentPullWindowJson(activeUserId));
                    long sinceSeq = win.optLong("sinceSeq", 0);
                    long targetSeq = win.optLong("targetSeq", 0);
                    long offsetPos = win.optLong("offsetPos", 0);

                    String url = baseHub + "/api/home-sync/v3/pull?user_id="
                            + URLEncoder.encode(activeUserId, "UTF-8")
                            + "&since_seq=" + sinceSeq
                            + "&target_seq=" + targetSeq
                            + "&offset=" + offsetPos
                            + "&limit=750";
                    String pageRaw = httpRequestJson("GET", url, null, bearerToken);
                    JSONObject pageObj = new JSONObject(pageRaw);
                    if (!pageObj.optBoolean("ok", false)) {
                        throw new RuntimeException(pageObj.optString("error", "pull_failed"));
                    }
                    JSONArray pageRecords = pageObj.optJSONArray("records");
                    int count = pageRecords != null ? pageRecords.length() : 0;
                    totalPulled += count;

                    JSONObject appliedObj = new JSONObject(nativeApplyPullPageJson(activeUserId, pageRaw, keysJson));
                    if (!appliedObj.optBoolean("ok", false)) {
                        throw new RuntimeException(appliedObj.optString("error", "apply_pull_failed"));
                    }
                    long pageApplied = appliedObj.optLong("applied", 0);
                    totalApplied += pageApplied;
                    totalCryptoSkipped += appliedObj.optLong("decryptErrorCount", 0);
                    lastHeadSeq = appliedObj.optLong("newLastPulledSeq", lastHeadSeq);

                    boolean windowCompleted = appliedObj.optBoolean("windowCompleted", true);
                    boolean hasMore = pageObj.optBoolean("hasMore", false);

                    // Sofort-Katalog-Event schon nach den ersten Stufen (dep_level 0..2 = Chats & To-Dos)
                    if (hasMore && !windowCompleted && pageApplied > 0 && (pageIdx == 0 || pageIdx % 12 == 0)) {
                        JSObject prog = new JSObject();
                        prog.put("page", pageIdx);
                        prog.put("pulled", totalPulled);
                        prog.put("applied", totalApplied);
                        prog.put("hasMore", true);
                        notifyListeners("vaultProgress", prog);
                    }

                    if (windowCompleted || !hasMore || count == 0) {
                        break;
                    }
                }

                JSONObject stObj = new JSONObject(nativeGetStatusJson(activeUserId, pushPass));
                boolean decryptFailed = (totalPulled > 0 && totalApplied == 0 && totalCryptoSkipped > 0);

                JSObject res = new JSObject();
                res.put("ok", true);
                res.put("hubUrl", baseHub);
                res.put("pushed", totalPushed);
                res.put("pulled", totalPulled);
                res.put("applied", totalApplied);
                res.put("skippedCrypto", totalCryptoSkipped);
                res.put("decryptFailed", decryptFailed);
                res.put("lastPulledSeq", stObj.optLong("lastPulledSeq", lastHeadSeq));
                res.put("pendingOutbox", stObj.optLong("pendingOutbox", 0));
                res.put("chatCount", stObj.optLong("chatCount", 0));
                res.put("todoCount", stObj.optLong("todoCount", 0));
                call.resolve(res);
            } catch (Exception ex) {
                JSObject err = new JSObject();
                err.put("ok", false);
                err.put("error", ex.getMessage() != null ? ex.getMessage() : "sync_failed");
                call.resolve(err);
            } finally {
                syncInFlight.set(false);
            }
        });
    }
}

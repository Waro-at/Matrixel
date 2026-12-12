package com.matrixel.app;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.widget.Toast;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "MatrixelMedia")
public class MatrixelMediaPlugin extends Plugin {

    private void showToast(final String msg) {
        if (getActivity() != null) {
            getActivity().runOnUiThread(() ->
                Toast.makeText(getContext(), msg, Toast.LENGTH_SHORT).show()
            );
        }
    }

    private byte[] decodeSourceBytes(String source) throws Exception {
        if (source.startsWith("data:")) {
            int comma = source.indexOf(',');
            if (comma < 0) throw new IllegalArgumentException("Ungültige Data-URL");
            String meta = source.substring(0, comma);
            String payload = source.substring(comma + 1);
            if (meta.contains(";base64")) {
                return Base64.decode(payload.replaceAll("\\s+", ""), Base64.DEFAULT);
            }
            return Uri.decode(payload).getBytes(StandardCharsets.UTF_8);
        }
        if (source.startsWith("http://") || source.startsWith("https://")) {
            HttpURLConnection conn = (HttpURLConnection) new URL(source).openConnection();
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.connect();
            try (InputStream in = conn.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
                return out.toByteArray();
            } finally {
                conn.disconnect();
            }
        }
        return Base64.decode(source.replaceAll("\\s+", ""), Base64.DEFAULT);
    }

    @PluginMethod
    public void saveImage(final PluginCall call) {
        final String source = call.getString("source", "");
        final String rawName = call.getString("filename", "matrixel-bild.png");
        if (source == null || source.trim().isEmpty()) {
            call.reject("Keine Bildquelle übergeben");
            return;
        }

        new Thread(() -> {
            try {
                byte[] bytes = decodeSourceBytes(source.trim());
                String mime = "image/png";
                if (source.startsWith("data:image/jpeg") || rawName.toLowerCase().endsWith(".jpg") || rawName.toLowerCase().endsWith(".jpeg")) {
                    mime = "image/jpeg";
                } else if (source.startsWith("data:image/webp") || rawName.toLowerCase().endsWith(".webp")) {
                    mime = "image/webp";
                }
                boolean isJpegBytes = bytes.length >= 3 && (bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xFF) == 0xD8;
                boolean isWebpBytes = bytes.length >= 12 && bytes[0] == 'R' && bytes[1] == 'I' && bytes[8] == 'W';
                boolean isPngBytes = bytes.length >= 4 && (bytes[0] & 0xFF) == 0x89 && bytes[1] == 'P';
                if (isJpegBytes) mime = "image/jpeg";
                else if (isWebpBytes) mime = "image/webp";
                else if (isPngBytes) mime = "image/png";
                String ext = mime.equals("image/jpeg") ? ".jpg" : mime.equals("image/webp") ? ".webp" : ".png";
                String baseName = rawName.replaceAll("[^a-zA-Z0-9._-]", "_").replaceAll("(?i)(\\.(png|jpe?g|webp|gif))+$", "");
                if (baseName.isEmpty()) baseName = "matrixel-bild";
                String safeName = baseName + "-" + (System.currentTimeMillis() % 100000) + ext;
                

                ContentResolver resolver = getContext().getContentResolver();
                Uri uri;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Images.Media.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Images.Media.MIME_TYPE, mime);
                    values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Matrixel");
                    values.put(MediaStore.Images.Media.IS_PENDING, 1);
                    uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) throw new RuntimeException("Galerie-Eintrag fehlgeschlagen");
                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out == null) throw new RuntimeException("Kein Schreibzugriff auf Galerie");
                        out.write(bytes);
                    }
                    values.clear();
                    values.put(MediaStore.Images.Media.IS_PENDING, 0);
                    resolver.update(uri, values, null, null);
                } else {
                    File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "Matrixel");
                    if (!dir.exists()) dir.mkdirs();
                    File file = new File(dir, safeName);
                    try (FileOutputStream out = new FileOutputStream(file)) { out.write(bytes); }
                    MediaScannerConnection.scanFile(getContext(), new String[]{file.getAbsolutePath()}, new String[]{mime}, null);
                    uri = Uri.fromFile(file);
                }

                
                JSObject ret = new JSObject();
                ret.put("ok", true);
                ret.put("uri", uri.toString());
                call.resolve(ret);
            } catch (Exception e) {
                showToast("⚠️ Speichern fehlgeschlagen: " + e.getMessage());
                JSObject ret = new JSObject();
                ret.put("ok", false);
                ret.put("error", e.getMessage());
                call.resolve(ret);
            }
        }).start();
    }

    @PluginMethod
    public void saveFile(final PluginCall call) {
        final String base64Data = call.getString("base64Data", "");
        final String textContent = call.getString("content", "");
        final String rawName = call.getString("filename", "matrixel-export.json");
        final String mime = call.getString("mimeType", "application/octet-stream");

        new Thread(() -> {
            try {
                byte[] bytes;
                if (base64Data != null && !base64Data.isEmpty()) {
                    bytes = decodeSourceBytes(base64Data);
                } else {
                    bytes = (textContent != null ? textContent : "").getBytes(StandardCharsets.UTF_8);
                }
                String safeName = rawName.replaceAll("[^a-zA-Z0-9._-]", "_");
                Uri uri;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentResolver resolver = getContext().getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, mime);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Matrixel");
                    values.put(MediaStore.Downloads.IS_PENDING, 1);
                    uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) throw new RuntimeException("Download-Eintrag fehlgeschlagen");
                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out == null) throw new RuntimeException("Kein Schreibzugriff auf Downloads");
                        out.write(bytes);
                    }
                    values.clear();
                    values.put(MediaStore.Downloads.IS_PENDING, 0);
                    resolver.update(uri, values, null, null);
                } else {
                    File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "Matrixel");
                    if (!dir.exists()) dir.mkdirs();
                    File file = new File(dir, safeName);
                    try (FileOutputStream out = new FileOutputStream(file)) { out.write(bytes); }
                    uri = Uri.fromFile(file);
                }

                showToast("✅ Gespeichert in Downloads/Matrixel/" + safeName);
                JSObject ret = new JSObject();
                ret.put("ok", true);
                ret.put("uri", uri.toString());
                call.resolve(ret);
            } catch (Exception e) {
                JSObject ret = new JSObject();
                ret.put("ok", false);
                ret.put("error", e.getMessage());
                call.resolve(ret);
            }
        }).start();
    }

    @PluginMethod
    public void copyText(final PluginCall call) {
        final String text = call.getString("text", "");
        if (getActivity() == null) {
            call.reject("Keine Activity");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null) {
                    cm.setPrimaryClip(ClipData.newPlainText("Matrixel", text != null ? text : ""));
                }
                JSObject ret = new JSObject();
                ret.put("ok", true);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void readText(final PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                android.content.ClipboardManager clipboard = (android.content.ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
                String text = "";
                if (clipboard != null && clipboard.hasPrimaryClip() && clipboard.getPrimaryClip() != null && clipboard.getPrimaryClip().getItemCount() > 0) {
                    CharSequence cs = clipboard.getPrimaryClip().getItemAt(0).coerceToText(getContext());
                    if (cs != null) text = cs.toString();
                }
                JSObject ret = new JSObject();
                ret.put("text", text);
                call.resolve(ret);
            } catch (Exception ex) {
                call.reject("Clipboard-Fehler: " + ex.getMessage(), ex);
            }
        });
    }

    @PluginMethod
    public void captureWebView(final PluginCall call) {
        if (getActivity() == null || getBridge() == null || getBridge().getWebView() == null) {
            call.reject("WebView unavailable");
            return;
        }
        getActivity().runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    android.webkit.WebView webView = getBridge().getWebView();
                    int w = Math.max(1, webView.getWidth());
                    int h = Math.max(1, webView.getHeight());
                    android.graphics.Bitmap bmp = android.graphics.Bitmap.createBitmap(w, h, android.graphics.Bitmap.Config.ARGB_8888);
                    android.graphics.Canvas canvas = new android.graphics.Canvas(bmp);
                    webView.draw(canvas);
                    java.io.ByteArrayOutputStream baos = new java.io.ByteArrayOutputStream();
                    bmp.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, baos);
                    bmp.recycle();
                    String b64 = android.util.Base64.encodeToString(baos.toByteArray(), android.util.Base64.NO_WRAP);
                    JSObject ret = new JSObject();
                    ret.put("ok", true);
                    ret.put("dataUrl", "data:image/png;base64," + b64);
                    call.resolve(ret);
                } catch (Exception ex) {
                    call.reject("captureWebView failed: " + ex.getMessage());
                }
            }
        });
    }

}

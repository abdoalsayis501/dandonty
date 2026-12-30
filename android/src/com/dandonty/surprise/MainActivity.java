package com.dandonty.surprise;

import android.app.Activity;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Hosts the exact offline Dandonty web experience over a virtual HTTPS origin
 * (https://dandonty.local/) using Android's built-in shouldInterceptRequest,
 * so Web Crypto (PBKDF2 + AES-256-GCM), ES modules, Web Audio, Canvas 2D, and
 * bundled offline Arabic fonts all work with 100% parity and zero internet.
 */
public class MainActivity extends Activity {
    private static final String VIRTUAL_HOST = "dandonty.local";
    private static final String START_URL = "https://" + VIRTUAL_HOST + "/index.html";
    private static final int BG_COLOR = Color.parseColor("#0B0306");

    private WebView webView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Deliberately ignore savedInstanceState so every fresh app launch
        // begins from the Password Gate without skipping any scene.
        super.onCreate(null);

        Window window = getWindow();
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        window.getDecorView().setBackgroundColor(BG_COLOR);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            window.setStatusBarColor(BG_COLOR);
            window.setNavigationBarColor(BG_COLOR);
        }

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(BG_COLOR);
        root.setLayoutParams(new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));

        // Handle edge-to-edge system bars & keyboard cleanly on Android 11-16
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime()
                );
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return insets;
            });
        }

        webView = new WebView(this);
        webView.setBackgroundColor(BG_COLOR);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        // Explicitly disable DOM/WebStorage persistence so every launch restarts fresh
        settings.setDomStorageEnabled(false);
        settings.setDatabaseEnabled(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setTextZoom(100);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);

        webView.addJavascriptInterface(new DandontyBridge(), "DandontyNative");
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri != null && VIRTUAL_HOST.equalsIgnoreCase(uri.getHost())) {
                    return serveAsset(uri.getPath(), request.getRequestHeaders());
                }
                // Block any unexpected external requests cleanly so app stays 100% offline-private
                return new WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", null, null);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return true;
                if (VIRTUAL_HOST.equalsIgnoreCase(uri.getHost())) return false;
                String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
                if ("whatsapp".equals(scheme) || "https".equals(scheme)) {
                    openWhatsAppIntent(uri.toString(), uri.toString());
                }
                return true;
            }
        });

        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));
        setContentView(root);

        webView.loadUrl(START_URL);
    }

    private class DandontyBridge {
        @android.webkit.JavascriptInterface
        public void openWhatsApp(final String waMeUrl, final String deepLink) {
            runOnUiThread(() -> openWhatsAppIntent(waMeUrl, deepLink));
        }
    }

    private void openWhatsAppIntent(String waMeUrl, String deepLink) {
        // 1. Try native WhatsApp deep link directly targeting WhatsApp / Business
        String[] packages = new String[] { "com.whatsapp", "com.whatsapp.w4b" };
        for (String pkg : packages) {
            try {
                android.content.Intent intent = new android.content.Intent(
                        android.content.Intent.ACTION_VIEW,
                        Uri.parse(deepLink)
                );
                intent.setPackage(pkg);
                intent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
                return;
            } catch (Exception ignored) {
                // Try next package
            }
        }

        // 2. Fallback to https://wa.me/... (system browser or chooser if available)
        try {
            android.content.Intent webIntent = new android.content.Intent(
                    android.content.Intent.ACTION_VIEW,
                    Uri.parse(waMeUrl)
            );
            webIntent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(webIntent);
            return;
        } catch (Exception ignored) {
            // 3. No handler installed -> show friendly in-app toast without crashing
        }

        if (webView != null) {
            webView.evaluateJavascript(
                    "window.__dandontyToast && window.__dandontyToast('تطبيق واتساب غير مثبت على هذا الجهاز حاليًا 💚');",
                    null
            );
        }
    }

    private WebResourceResponse serveAsset(String rawPath, Map<String, String> requestHeaders) {
        String path = (rawPath == null || rawPath.isEmpty() || "/".equals(rawPath))
                ? "index.html"
                : rawPath.replaceFirst("^/+", "");

        // Prevent path traversal
        if (path.contains("..")) {
            return new WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", null, null);
        }

        String mime = guessMime(path);
        String encoding = isTextMime(mime) ? "utf-8" : null;
        String rangeHeader = null;
        if (requestHeaders != null) {
            for (Map.Entry<String, String> e : requestHeaders.entrySet()) {
                if ("range".equalsIgnoreCase(e.getKey())) {
                    rangeHeader = e.getValue();
                    break;
                }
            }
        }

        Map<String, String> headers = new HashMap<>();
        headers.put("Access-Control-Allow-Origin", "https://" + VIRTUAL_HOST);
        headers.put("Cache-Control", "no-store");
        headers.put("X-Content-Type-Options", "nosniff");

        // Serve media (.mp4, .m4a, .mp3) with zero-copy HTTP Range / 206 Partial Content support
        if (isMediaMime(mime)) {
            headers.put("Accept-Ranges", "bytes");
            try {
                byte[] data;
                long total;
                // Prefer openFd() for uncompressed assets (zero full-file copy on every Range probe!)
                try (android.content.res.AssetFileDescriptor afd = getAssets().openFd("www/" + path)) {
                    total = afd.getLength();
                    if (rangeHeader != null && rangeHeader.toLowerCase(Locale.ROOT).startsWith("bytes=")) {
                        String spec = rangeHeader.substring(6).trim();
                        int comma = spec.indexOf(',');
                        if (comma >= 0) spec = spec.substring(0, comma).trim();
                        int dash = spec.indexOf('-');
                        if (dash >= 0) {
                            String startStr = spec.substring(0, dash).trim();
                            String endStr = spec.substring(dash + 1).trim();
                            long start = startStr.isEmpty() ? 0 : Long.parseLong(startStr);
                            long end = endStr.isEmpty() ? total - 1 : Math.min(Long.parseLong(endStr), total - 1);
                            if (start >= 0 && start <= end && start < total) {
                                int len = (int) (end - start + 1);
                                java.io.FileInputStream fis = afd.createInputStream();
                                long skipped = 0;
                                while (skipped < start) {
                                    long s = fis.skip(start - skipped);
                                    if (s <= 0) break;
                                    skipped += s;
                                }
                                data = readExactly(fis, len);
                                fis.close();
                                headers.put("Content-Range", "bytes " + start + "-" + end + "/" + total);
                                headers.put("Content-Length", String.valueOf(data.length));
                                return new WebResourceResponse(mime, null, 206, "Partial Content", headers, new java.io.ByteArrayInputStream(data));
                            }
                        }
                    }
                    java.io.FileInputStream fis = afd.createInputStream();
                    data = readExactly(fis, (int) total);
                    fis.close();
                    headers.put("Content-Length", String.valueOf(data.length));
                    return new WebResourceResponse(mime, null, 200, "OK", headers, new java.io.ByteArrayInputStream(data));
                } catch (IOException compressedFallback) {
                    InputStream full = getAssets().open("www/" + path);
                    java.io.ByteArrayOutputStream baos = new java.io.ByteArrayOutputStream();
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = full.read(buf)) != -1) {
                        baos.write(buf, 0, n);
                    }
                    full.close();
                    data = baos.toByteArray();
                    total = data.length;
                    if (rangeHeader != null && rangeHeader.toLowerCase(Locale.ROOT).startsWith("bytes=")) {
                        String spec = rangeHeader.substring(6).trim();
                        int comma = spec.indexOf(',');
                        if (comma >= 0) spec = spec.substring(0, comma).trim();
                        int dash = spec.indexOf('-');
                        if (dash >= 0) {
                            String startStr = spec.substring(0, dash).trim();
                            String endStr = spec.substring(dash + 1).trim();
                            long start = startStr.isEmpty() ? 0 : Long.parseLong(startStr);
                            long end = endStr.isEmpty() ? total - 1 : Math.min(Long.parseLong(endStr), total - 1);
                            if (start >= 0 && start <= end && start < total) {
                                int len = (int) (end - start + 1);
                                headers.put("Content-Range", "bytes " + start + "-" + end + "/" + total);
                                headers.put("Content-Length", String.valueOf(len));
                                return new WebResourceResponse(mime, null, 206, "Partial Content", headers, new java.io.ByteArrayInputStream(data, (int) start, len));
                            }
                        }
                    }
                    headers.put("Content-Length", String.valueOf(total));
                    return new WebResourceResponse(mime, null, 200, "OK", headers, new java.io.ByteArrayInputStream(data));
                }
            } catch (Exception e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, null);
            }
        }

        try {
            InputStream stream = getAssets().open("www/" + path);
            return new WebResourceResponse(mime, encoding, 200, "OK", headers, stream);
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, null);
        }
    }

    private static byte[] readExactly(InputStream in, int length) throws IOException {
        byte[] out = new byte[length];
        int offset = 0;
        while (offset < length) {
            int r = in.read(out, offset, length - offset);
            if (r < 0) break;
            offset += r;
        }
        if (offset == length) return out;
        byte[] trimmed = new byte[offset];
        System.arraycopy(out, 0, trimmed, 0, offset);
        return trimmed;
    }

    private static boolean isMediaMime(String mime) {
        return mime.startsWith("video/") || mime.startsWith("audio/");
    }

    private static String guessMime(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html")) return "text/html";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".webmanifest")) return "application/manifest+json";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".woff")) return "font/woff";
        if (lower.endsWith(".ttf")) return "font/ttf";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".mp4")) return "video/mp4";
        if (lower.endsWith(".webm")) return "video/webm";
        if (lower.endsWith(".m4a")) return "audio/mp4";
        if (lower.endsWith(".mp3")) return "audio/mpeg";
        if (lower.endsWith(".bin")) return "application/octet-stream";
        return "application/octet-stream";
    }

    private static boolean isTextMime(String mime) {
        return mime.startsWith("text/")
                || mime.equals("application/javascript")
                || mime.equals("application/json")
                || mime.equals("application/manifest+json")
                || mime.equals("image/svg+xml");
    }

    private void notifyWebLifecycle(String state) {
        if (webView != null) {
            try {
                webView.evaluateJavascript(
                        "window.__dandontyLifecycle && window.__dandontyLifecycle('" + state + "');",
                        null
                );
            } catch (Exception ignored) {
                // Ignore safely
            }
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
            webView.resumeTimers();
            notifyWebLifecycle("resume");
        }
    }

    @Override
    protected void onPause() {
        notifyWebLifecycle("pause");
        if (webView != null) {
            webView.onPause();
            webView.pauseTimers();
        }
        super.onPause();
    }

    @Override
    protected void onStop() {
        notifyWebLifecycle("pause");
        if (webView != null) {
            webView.onPause();
            webView.pauseTimers();
        }
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        notifyWebLifecycle("destroy");
        if (webView != null) {
            webView.stopLoading();
            webView.loadUrl("about:blank");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        finish();
    }
}

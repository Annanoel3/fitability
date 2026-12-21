package com.mediocreatbest.fitability;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.Window;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * The one screen of the FitAbility phone app: Capacitor's built-in browser
 * showing fitability.base44.app, with a copy of its screens kept on the phone
 * for when there is no signal (public/sw.js). Since Dec 21 2026 this is the
 * same way ADHDone's and GenCare's Android apps work (capacitor.config.ts);
 * up to build 10 the pages were packed inside the app.
 *
 * Ported from ADHDone's MainActivity:
 *   1. the page is never drawn under the phone's status bar or navigation bar;
 *   2. sound can play without a tap first (the app speaks workout coaching);
 *   3. a link to anywhere else opens outside the app, never inside it;
 *   4. the fitability://signin link that ends a Google sign-in in the browser
 *      sheet is passed on to the pages (NotifyBridge.openSignIn);
 *   5. the very first open with no signal (nothing saved on the phone yet)
 *      shows the app's own "No Internet Connection" page, the same one
 *      ADHDone's and GenCare's show.
 */
public class MainActivity extends BridgeActivity {

    private static final String TAG = "FitAbility";

    // 5: the page that could not load, for "Try Again".
    private String lastLoadedUrl = null;
    private boolean isShowingOfflinePage = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Register plugins BEFORE super.onCreate() so Capacitor picks them up
        registerPlugin(NotifyBridge.class);
        super.onCreate(savedInstanceState);
        // Cold start: the app may have been started by the sign-in sheet's return link.
        handleIncomingIntent(getIntent());

        // A phone with no working built-in browser: Capacitor shows its own
        // message and there is nothing to set up.
        if (getBridge() == null || getBridge().getWebView() == null) {
            return;
        }
        setUpWebView();
        keepPageClearOfSystemBars();
        layOutBelowStatusBarOnOlderPhones();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        // Warm start (launchMode=singleTask): the sign-in sheet's return link while already running
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingIntent(intent);
    }

    // ── 4: back from the Google sign-in sheet ────────────────────────────

    private void handleIncomingIntent(Intent intent) {
        if (intent == null) {
            return;
        }

        // Back from the sign-in sheet (NotifyBridge.openSignIn): the page
        // fitability.base44.app/app-sign-in sends the person here with a
        // fitability://signin link once they have signed in. Android has already
        // closed the sheet (it sat on top of this screen; launchMode
        // singleTask). The pages are told and fetch the sign-in themselves;
        // nothing in the link is trusted or acted on here.
        Uri back = intent.getData();
        if (Intent.ACTION_VIEW.equals(intent.getAction()) && back != null
                && "fitability".equalsIgnoreCase(back.getScheme())) {
            Log.d(TAG, "handleIncomingIntent: back from the sign-in sheet");
            NotifyBridge.deliverSignInReturn(back.toString());
            // Not redelivered if the activity is recreated.
            intent.setData(null);
            return;
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        // The phone switched between light and dark while the app was open.
        layOutBelowStatusBarOnOlderPhones();
    }

    // ── 2 and 3: sound without a tap, and links that leave the app ───────

    private void setUpWebView() {
        WebView webView = getBridge().getWebView();

        // The app speaks workout coaching and plays timer sounds on its own;
        // they must not wait for a tap. (Capacitor sets this too; it is said
        // here so it never depends on Capacitor's default.)
        webView.getSettings().setMediaPlaybackRequiresUserGesture(false);

        // Capacitor's own client is kept (it is what serves the pages from
        // inside the app); this only adds the "links that leave the app" rule
        // in front of it.
        getBridge().setWebViewClient(new BridgeWebViewClient(getBridge()) {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request != null && request.isForMainFrame() && openOutsideTheApp(request.getUrl())) {
                    return true;
                }
                return super.shouldOverrideUrlLoading(view, request);
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                super.onPageStarted(view, url, favicon);
                if (url != null && !url.startsWith("data:")) {
                    lastLoadedUrl = url;
                    isShowingOfflinePage = false;
                }
            }

            // 5: no signal and no saved copy yet (the very first open). Once the
            // app has opened with signal, public/sw.js answers instead and this
            // page is not needed. The same page as ADHDone's and GenCare's.
            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request != null && request.isForMainFrame() && !isShowingOfflinePage) {
                    isShowingOfflinePage = true;
                    String retryUrl = lastLoadedUrl != null ? lastLoadedUrl : "https://fitability.base44.app/";
                    String offlinePage = "<!DOCTYPE html><html><head>"
                        + "<meta name='viewport' content='width=device-width, initial-scale=1.0'>"
                        + "<style>*{box-sizing:border-box;margin:0;padding:0}"
                        + "body{font-family:-apple-system,BlinkMacSystemFont,sans-serif;background:#f0f4f8;"
                        + "display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;text-align:center}"
                        + ".card{background:#fff;border-radius:20px;padding:40px 28px;max-width:320px;box-shadow:0 4px 24px rgba(0,0,0,.08)}"
                        + ".icon{font-size:56px;margin-bottom:20px}"
                        + "h1{font-size:22px;font-weight:700;color:#1a1a2e;margin-bottom:12px}"
                        + "p{font-size:15px;color:#4b5563;line-height:1.6;margin-bottom:28px}"
                        + ".btn{display:block;background:#F59E0B;color:#000;text-decoration:none;padding:14px 36px;border-radius:12px;font-size:16px;font-weight:600;width:100%}"
                        + "</style></head><body><div class='card'>"
                        + "<div class='icon'>&#128246;</div>"
                        + "<h1>No Internet Connection</h1>"
                        + "<p>FitAbility couldn't reach the internet. Check your signal and try again.</p>"
                        + "<a class='btn' href='" + htmlAttr(retryUrl) + "'>Try Again</a>"
                        + "</div></body></html>";
                    // base64, so the page's own % signs are never read as escapes.
                    view.loadData(Base64.encodeToString(offlinePage.getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP),
                            "text/html; charset=utf-8", "base64");
                }
            }
        });
    }

    /**
     * Decides where a link goes. The app's own pages stay in the app. A web
     * link to anywhere else opens in the phone's browser (or in the app that
     * owns the link). tel:, mailto:, sms: and geo: links go to the phone's
     * dialer, mail, messages and maps apps.
     *
     * @return true when the link was handed to another app (or could not be,
     *         but is not something the app's built-in browser should load).
     */
    private boolean openOutsideTheApp(Uri url) {
        if (url == null || url.getScheme() == null) {
            return false;
        }
        String scheme = url.getScheme().toLowerCase(Locale.US);

        if ("http".equals(scheme) || "https".equals(scheme)) {
            if (isOwnPage(url)) {
                return false;
            }
            try {
                Intent view = new Intent(Intent.ACTION_VIEW, url);
                view.addCategory(Intent.CATEGORY_BROWSABLE);
                view.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(view);
                Log.d(TAG, "openOutsideTheApp: opened a web link in the phone's browser");
            } catch (ActivityNotFoundException e) {
                Log.w(TAG, "openOutsideTheApp: no browser on this phone");
            } catch (Exception e) {
                Log.w(TAG, "openOutsideTheApp: could not open the link: " + e.getMessage());
            }
            // Handled either way: another site is never loaded inside the app.
            return true;
        }

        return launchExternalScheme(url, scheme);
    }

    /** A web address made safe to put inside an HTML attribute. */
    private static String htmlAttr(String value) {
        return value.replace("&", "&amp;").replace("'", "&#39;")
                .replace("\"", "&quot;").replace("<", "&lt;").replace(">", "&gt;");
    }

    /** True for the app's own pages (fitability.base44.app, the address the app loads). */
    private boolean isOwnPage(Uri url) {
        try {
            Uri app = Uri.parse(getBridge().getAppUrl());
            String host = url.getHost();
            String scheme = url.getScheme();
            return host != null && scheme != null
                    && host.equalsIgnoreCase(app.getHost())
                    && scheme.equalsIgnoreCase(app.getScheme());
        } catch (Exception e) {
            // Not sure: leave it to Capacitor's own rule.
            return true;
        }
    }

    /**
     * Hands non-web links to the phone's apps. The built-in browser cannot
     * load sms:/tel:/mailto:/geo: links itself (the tap would do nothing or
     * show an error page). Ported from ADHDone.
     *
     * @return true when the link was one of these (opened, or no app could
     *         open it); false for anything else, which Capacitor then handles.
     */
    private boolean launchExternalScheme(Uri uri, String scheme) {
        boolean isMessaging = "sms".equals(scheme) || "smsto".equals(scheme)
                || "mms".equals(scheme) || "mmsto".equals(scheme);
        boolean isMail = "mailto".equals(scheme);
        boolean isDial = "tel".equals(scheme);
        boolean isGeo = "geo".equals(scheme);

        if (!isMessaging && !isMail && !isDial && !isGeo) {
            return false;
        }

        // Messaging and mail are "send to this address" actions; dial and maps are views.
        Intent intent = new Intent(
                (isMessaging || isMail) ? Intent.ACTION_SENDTO : Intent.ACTION_VIEW, uri);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

        // Some messaging apps (Samsung Messages among them) prefill from the sms_body extra
        // rather than the ?body= query parameter, so set both.
        if (isMessaging) {
            String body = extractQueryParam(uri, "body");
            if (body != null) {
                intent.putExtra("sms_body", body);
            }
        }

        try {
            startActivity(intent);
            Log.d(TAG, "launchExternalScheme: opened " + scheme + ": externally");
        } catch (ActivityNotFoundException e) {
            Log.w(TAG, "launchExternalScheme: no app handles " + scheme + ":");
        } catch (Exception e) {
            Log.w(TAG, "launchExternalScheme: failed to open " + scheme + ": " + e.getMessage());
        }
        // Consumed either way — letting the built-in browser attempt it only yields an error page.
        return true;
    }

    /**
     * Reads a query parameter from a possibly-opaque URI. Uri.getQueryParameter() throws on
     * opaque URIs such as "sms:+15550100?body=hi", so the scheme-specific part is parsed by
     * hand.
     */
    private String extractQueryParam(Uri uri, String key) {
        try {
            String ssp = uri.getSchemeSpecificPart();
            if (ssp == null) {
                return null;
            }
            int q = ssp.indexOf('?');
            if (q < 0) {
                return null;
            }
            for (String param : ssp.substring(q + 1).split("&")) {
                if (param.startsWith(key + "=")) {
                    return URLDecoder.decode(param.substring(key.length() + 1), "UTF-8");
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "extractQueryParam failed: " + e.getMessage());
        }
        return null;
    }

    // ── 1: never draw the page under the phone's bars ────────────────────

    /**
     * Android 15 and up (this app targets SDK 36) draw every app edge to edge:
     * the app's window runs underneath the status bar at the top and the
     * navigation bar at the bottom. Left alone, the top of a page would sit
     * under the clock and its bottom buttons under the navigation bar.
     *
     * So the room the bars take (and a camera cut-out, and the keyboard while
     * it is open) is added as padding around the built-in browser, and the
     * browser itself is told there is nothing left to avoid. The pages need
     * to do nothing: they always get a clear rectangle.
     *
     * Capacitor has a rule of its own for this, which does the same thing
     * unless the page asks to draw under the bars (viewport-fit=cover). This
     * replaces it so the answer never depends on what a page asks for.
     *
     * On Android 14 and below the phone lays the app out between the bars by
     * itself, and nothing is padded here (see layOutBelowStatusBarOnOlderPhones).
     */
    private void keepPageClearOfSystemBars() {
        View parent = (View) getBridge().getWebView().getParent();
        if (parent == null) {
            return;
        }
        ViewCompat.setOnApplyWindowInsetsListener(parent, (v, insets) -> {
            int barsAndCutout = WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout();
            Insets bars = insets.getInsets(barsAndCutout);
            Insets keyboard = insets.getInsets(WindowInsetsCompat.Type.ime());
            boolean keyboardVisible = insets.isVisible(WindowInsetsCompat.Type.ime());

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
                v.setPadding(bars.left, bars.top, bars.right, keyboardVisible ? keyboard.bottom : bars.bottom);
            }

            // The bars are dealt with: pass on "no bars to avoid" (the same
            // way Capacitor's own rule does it).
            return new WindowInsetsCompat.Builder(insets)
                    .setInsets(barsAndCutout, Insets.of(0, 0, 0, 0))
                    .build();
        });
        ViewCompat.requestApplyInsets(parent);
    }

    /**
     * Android 14 and below. Capacitor's StatusBar plugin starts with "the page
     * is drawn underneath the status bar" and a see-through bar, which would put
     * the top of every page under the clock. ADHDone's pages undo that with a
     * plugin call; FitAbility's pages make no such call, so it is undone here:
     * the page is laid out below the status bar, and the bar gets a plain
     * colour that follows the phone's light or dark setting, with clock and
     * icons that can be read on it.
     *
     * Android 15 and up ignore all of this (the bars there are always
     * see-through; keepPageClearOfSystemBars handles them), so it is skipped.
     */
    @SuppressWarnings("deprecation")
    private void layOutBelowStatusBarOnOlderPhones() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            return;
        }
        try {
            Window window = getWindow();
            View decor = window.getDecorView();

            int flags = decor.getSystemUiVisibility();
            flags &= ~View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN;
            flags &= ~View.SYSTEM_UI_FLAG_LAYOUT_STABLE;
            decor.setSystemUiVisibility(flags);

            boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                    == Configuration.UI_MODE_NIGHT_YES;
            window.setStatusBarColor(night ? Color.BLACK : Color.WHITE);
            // Dark clock and icons on the white bar, light ones on the black bar.
            WindowCompat.getInsetsController(window, decor).setAppearanceLightStatusBars(!night);
        } catch (Exception e) {
            Log.w(TAG, "layOutBelowStatusBarOnOlderPhones: " + e.getMessage());
        }
    }

    // Back navigation is owned by the @capacitor/app plugin, which registers an
    // OnBackPressedCallback on the dispatcher (predictive-back compatible) and emits the
    // "backButton" event to the pages. There is no onBackPressed() override here on purpose.
}

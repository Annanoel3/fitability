package com.mediocreatbest.fitability;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import com.onesignal.OneSignal;
import com.onesignal.user.subscriptions.IPushSubscription;

import kotlin.coroutines.Continuation;
import kotlin.coroutines.CoroutineContext;
import kotlin.coroutines.EmptyCoroutineContext;
import kotlin.coroutines.intrinsics.IntrinsicsKt;

import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * NotifyBridge — the one custom Capacitor plugin in FitAbility. It connects the pages to
 * the phone for four things: push notifications (the native OneSignal SDK), the phone's
 * own account key, opening links outside the app, and the Google sign-in sheet.
 *
 * Called from the pages as: window.Capacitor.Plugins.NotifyBridge.<method>()
 *
 * Ported from ADHDone's NotifyBridge and cut down to the methods FitAbility's pages call:
 *   login({ externalId })           -> { playerId, externalId, token, optedIn, subscribed }
 *   logout()                        -> nothing
 *   getPlayerId()                   -> { playerId }
 *   requestPermission()             -> { granted }
 *   keepPhoneAccount({ key, secret }) -> { kept: true }, or rejects when it was not kept
 *   getPhoneAccount()               -> { key, secret } (two empty strings when none is kept)
 *   forgetPhoneAccount()            -> nothing
 *   openUrl({ url })                -> nothing, or rejects when it could not be opened
 *   openSignIn({ url })             -> { way: "tab" | "browser" }, or rejects when it could not be opened
 *   closeSignIn()                   -> nothing
 *   getSignInReturn()               -> { url } (an empty string when no return link is waiting)
 *   openPlayStore()                 -> nothing, or rejects when it could not be opened
 * and one event the pages can listen for: "signInReturn" { url }.
 */
@CapacitorPlugin(name = "NotifyBridge")
public class NotifyBridge extends Plugin {

    private static final String TAG = "NotifyBridge";

    // ── The sign-in sheet (ported from ADHDone) ──────────────────────────
    // Google does not let people sign in inside an app's built-in browser, and
    // FitAbility's pages are inside the app, at no web address Google could
    // send the person back to. So Continue with Google opens the website's
    // sign-in page in a browser sheet on top of the app (a Custom Tab: the
    // phone's real browser, where the person is usually signed in already).
    // When they have signed in, the page sends them back with a
    // fitability://signin link. The manifest gives that link to MainActivity;
    // because the sheet sat on top of MainActivity in the same task
    // (launchMode singleTask), Android closes the sheet as it delivers the
    // link, and the pages are told with the "signInReturn" event. The sign-in
    // itself is never in that link: the pages fetch it, locked, from the
    // signInHandoff function (src/lib/browserSignIn.js has the whole story).
    private static final String EVENT_SIGN_IN_RETURN = "signInReturn";
    private static final int SIGN_IN_RETURN_MAX = 2000;
    /** The plugin the running pages talk to, for deliverSignInReturn(). */
    private static NotifyBridge live = null;
    /** The link the sheet came back with, until the pages have asked for it. */
    private static String waitingSignInReturn = null;

    @Override
    public void load() {
        Log.d(TAG, "NotifyBridge loaded");
        super.load();
        live = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (live == this) {
            live = null;
        }
        super.handleOnDestroy();
    }

    // ── Push notifications (OneSignal) ───────────────────────────────────

    /** Associate the signed-in person's id with this phone's OneSignal player ID */
    @PluginMethod
    public void login(PluginCall call) {
        String externalId = call.getString("externalId");
        if (externalId == null || externalId.isEmpty()) {
            call.reject("External ID is required");
            return;
        }
        try {
            OneSignal.login(externalId);

            String playerId = getPlayerId();
            JSObject result = new JSObject();
            result.put("playerId", playerId);
            result.put("externalId", externalId);

            // Honest readiness. OneSignal.login() is asynchronous, so on a fresh install the
            // token is usually still empty here — "subscribed" says whether this phone can
            // actually receive a push right now, rather than implying success.
            String token = "";
            boolean optedIn = false;
            try {
                IPushSubscription sub = OneSignal.getUser().getPushSubscription();
                if (sub != null) {
                    String subToken = sub.getToken();
                    token = subToken != null ? subToken : "";
                    optedIn = sub.getOptedIn();
                }
            } catch (Exception e) {
                Log.w(TAG, "Could not read push subscription state: " + e.getMessage());
            }

            boolean subscribed = !token.isEmpty() && optedIn;
            result.put("token", token);
            result.put("optedIn", optedIn);
            result.put("subscribed", subscribed);

            Log.d(TAG, "login: playerId=" + playerId + " hasToken=" + !token.isEmpty()
                    + " optedIn=" + optedIn + " subscribed=" + subscribed);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Failed to login: " + e.getMessage());
        }
    }

    /** Remove the external user ID association (call on logout) */
    @PluginMethod
    public void logout(PluginCall call) {
        try {
            OneSignal.logout();
            call.resolve();
        } catch (Exception e) {
            call.reject("Failed to logout: " + e.getMessage());
        }
    }

    /** Get the OneSignal Player ID for this phone */
    @PluginMethod
    public void getPlayerId(PluginCall call) {
        try {
            JSObject result = new JSObject();
            result.put("playerId", getPlayerId());
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Failed to get Player ID: " + e.getMessage());
        }
    }

    /**
     * Shows the phone's own "Allow notifications?" question (POST_NOTIFICATIONS, needed
     * on Android 13 and up). Resolves { granted: true | false }.
     */
    @PluginMethod
    public void requestPermission(PluginCall call) {
        // The pages wait for this answer, so it is given exactly once, whichever
        // way OneSignal hands it over (see below).
        final AtomicBoolean answered = new AtomicBoolean(false);
        try {
            Object returned = OneSignal.getNotifications().requestPermission(true, new Continuation<Boolean>() {
                @Override
                public CoroutineContext getContext() {
                    return EmptyCoroutineContext.INSTANCE;
                }

                @Override
                public void resumeWith(Object result) {
                    if (answered.compareAndSet(false, true)) {
                        resolvePermission(call, result);
                    }
                }
            });
            // OneSignal's requestPermission is a Kotlin "suspend" function. Called from
            // Java it normally returns a "still working" marker and gives its answer to
            // the Continuation above later. If it ever has the answer straight away, it
            // returns the answer here instead and never calls the Continuation; without
            // this the pages would wait for ever.
            if (returned != IntrinsicsKt.getCOROUTINE_SUSPENDED() && answered.compareAndSet(false, true)) {
                resolvePermission(call, returned);
            }
        } catch (Exception e) {
            if (answered.compareAndSet(false, true)) {
                call.reject("Failed to request permission: " + e.getMessage());
            }
        }
    }

    /**
     * `result` is the granted Boolean, or a kotlin.Result.Failure if OneSignal's
     * coroutine threw. Either way the pages get a plain yes or no.
     */
    private void resolvePermission(PluginCall call, Object result) {
        boolean granted = (result instanceof Boolean) && (Boolean) result;
        JSObject response = new JSObject();
        response.put("granted", granted);
        Log.d(TAG, "requestPermission: granted=" + granted);
        call.resolve(response);
    }

    private String getPlayerId() {
        String id = OneSignal.getUser().getOnesignalId();
        if (id == null || id.isEmpty()) {
            IPushSubscription sub = OneSignal.getUser().getPushSubscription();
            if (sub != null) id = sub.getId();
        }
        return id != null ? id : "";
    }

    // ── The phone's own account ──────────────────────────────────────────
    //
    // A phone can have an account with no sign-up screen. The only way back
    // into that account is a random key and secret the phone keeps. The pages
    // hold them in the built-in browser's storage; these three methods keep a
    // second copy in the app's own preferences file, which is what matters:
    //  - it is still there if the built-in browser's storage is ever cleared;
    //  - it is NOT in any list of files left out of the phone's backup
    //    (res/xml/backup_rules.xml, data_extraction_rules.xml), so Android's
    //    own backup carries it to a new phone and puts it back after a
    //    reinstall. That is on purpose: this must travel with the person, or
    //    their progress is lost with the phone.
    // Nothing but those two random strings (and when they were kept) is in
    // the file. They are never written to the log.
    private static final String PHONE_ACCOUNT_PREFS = "fitability_phone_account";
    private static final String PHONE_ACCOUNT_KEY = "key";
    private static final String PHONE_ACCOUNT_SECRET = "secret";

    private SharedPreferences phoneAccountPrefs() {
        return getContext().getApplicationContext()
                .getSharedPreferences(PHONE_ACCOUNT_PREFS, Context.MODE_PRIVATE);
    }

    /**
     * Keeps this phone's account key and secret. Resolves { kept: true } only when they
     * were written to disk and read back the same; rejects otherwise.
     */
    @PluginMethod
    public void keepPhoneAccount(PluginCall call) {
        String key = call.getString("key");
        String secret = call.getString("secret");
        if (key == null || secret == null
                || !key.matches("^[a-f0-9]{32}$") || !secret.matches("^[A-Za-z0-9_-]{43}$")) {
            call.reject("key and secret are required");
            return;
        }
        try {
            boolean written = phoneAccountPrefs().edit()
                    .putString(PHONE_ACCOUNT_KEY, key)
                    .putString(PHONE_ACCOUNT_SECRET, secret)
                    .putLong("kept_at", System.currentTimeMillis())
                    .commit();
            if (!written) {
                call.reject("could not be kept");
                return;
            }
            // Read it back: only say "kept" when what is stored is what was sent.
            SharedPreferences prefs = phoneAccountPrefs();
            if (!key.equals(prefs.getString(PHONE_ACCOUNT_KEY, null))
                    || !secret.equals(prefs.getString(PHONE_ACCOUNT_SECRET, null))) {
                call.reject("could not be kept");
                return;
            }
            JSObject result = new JSObject();
            result.put("kept", true);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Failed to keep: " + e.getMessage());
        }
    }

    /**
     * What keepPhoneAccount kept: { key, secret }. When nothing is kept (or it could not
     * be read) both are empty strings, so the pages can tell "none" without an error.
     */
    @PluginMethod
    public void getPhoneAccount(PluginCall call) {
        JSObject result = new JSObject();
        String key = "";
        String secret = "";
        try {
            SharedPreferences prefs = phoneAccountPrefs();
            String keptKey = prefs.getString(PHONE_ACCOUNT_KEY, null);
            String keptSecret = prefs.getString(PHONE_ACCOUNT_SECRET, null);
            if (keptKey != null && keptSecret != null) {
                key = keptKey;
                secret = keptSecret;
            }
        } catch (Exception e) {
            Log.w(TAG, "getPhoneAccount: " + e.getMessage());
        }
        result.put("key", key);
        result.put("secret", secret);
        call.resolve(result);
    }

    /** Drops them (the account was deleted, or it now has a sign-in and the person logged out). */
    @PluginMethod
    public void forgetPhoneAccount(PluginCall call) {
        try {
            phoneAccountPrefs().edit().clear().commit();
        } catch (Exception e) {
            Log.w(TAG, "forgetPhoneAccount: " + e.getMessage());
        }
        call.resolve();
    }

    // ── Links that leave the app ─────────────────────────────────────────

    /**
     * Opens a web link in the phone's browser (or in the app that owns the link).
     * The pages are inside the app and the app's built-in browser shows nothing
     * else, so a link to another site is opened this way. Web links only.
     */
    @PluginMethod
    public void openUrl(PluginCall call) {
        String url = call.getString("url", "");
        Uri uri;
        try {
            uri = Uri.parse(url == null ? "" : url.trim());
        } catch (Exception e) {
            call.reject("Not a link");
            return;
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.US);
        if (!"http".equals(scheme) && !"https".equals(scheme)) {
            call.reject("Only web links open here");
            return;
        }
        try {
            Intent view = new Intent(Intent.ACTION_VIEW, uri);
            view.addCategory(Intent.CATEGORY_BROWSABLE);
            view.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(view);
            call.resolve();
        } catch (Exception e) {
            Log.w(TAG, "openUrl: could not open the link", e);
            call.reject("Could not open the link: " + e.getMessage());
        }
    }

    // ── The Google sign-in sheet ─────────────────────────────────────────

    /**
     * Opens a sign-in page in a browser sheet on top of the app (a Custom
     * Tab). https links only. Resolves { way: "tab" } when a
     * browser that can show a sheet took it, { way: "browser" } when the link
     * went to the phone's browser the ordinary way. { browser: "<package>" }
     * asks for one particular browser when it can show a sheet (the pages
     * send none today: the phone's own default browser is used).
     */
    @PluginMethod
    public void openSignIn(PluginCall call) {
        String url = call.getString("url", "");
        android.net.Uri uri;
        try {
            uri = android.net.Uri.parse(url == null ? "" : url.trim());
        } catch (Exception e) {
            call.reject("Not a link");
            return;
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(java.util.Locale.US);
        if (!"https".equals(scheme)) {
            call.reject("Only https links open here");
            return;
        }
        android.app.Activity activity = getActivity();
        if (activity == null) {
            call.reject("No screen to open it over");
            return;
        }
        // A new sign-in: a return left over from an earlier one is not wanted.
        waitingSignInReturn = null;

        JSObject ret = new JSObject();
        try {
            // Which browser shows the sheet: the one asked for if it can, else the
            // phone's default browser if it can. null: none can be found.
            String wanted = call.getString("browser", "");
            String pkg = null;
            try {
                if (wanted != null && !wanted.trim().isEmpty()) {
                    pkg = androidx.browser.customtabs.CustomTabsClient.getPackageName(
                            activity, java.util.Collections.singletonList(wanted.trim()), true);
                }
                if (pkg == null) {
                    pkg = androidx.browser.customtabs.CustomTabsClient.getPackageName(activity, null);
                }
            } catch (Exception e) {
                Log.w(TAG, "openSignIn: could not look for a browser", e);
            }

            androidx.browser.customtabs.CustomTabsIntent tab =
                    new androidx.browser.customtabs.CustomTabsIntent.Builder()
                            .setShowTitle(false)
                            .setShareState(androidx.browser.customtabs.CustomTabsIntent.SHARE_STATE_OFF)
                            .build();
            // Tells the page it was this app that opened it (document.referrer),
            // which a link somebody was sent can never say.
            tab.intent.putExtra(android.content.Intent.EXTRA_REFERRER,
                    android.net.Uri.parse("android-app://" + activity.getPackageName()));
            if (pkg != null) {
                tab.intent.setPackage(pkg);
            }
            // From the activity, with no NEW_TASK: the sheet goes on top of
            // MainActivity in this task, which is what lets the return link
            // close it.
            tab.launchUrl(activity, uri);
            ret.put("way", pkg != null ? "tab" : "browser");
            call.resolve(ret);
            return;
        } catch (Exception e) {
            Log.w(TAG, "openSignIn: no browser sheet, trying the browser itself", e);
        }
        try {
            android.content.Intent view = new android.content.Intent(android.content.Intent.ACTION_VIEW, uri);
            view.addCategory(android.content.Intent.CATEGORY_BROWSABLE);
            view.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.startActivity(view);
            ret.put("way", "browser");
            call.resolve(ret);
        } catch (Exception e) {
            Log.w(TAG, "openSignIn: could not open the sign-in page", e);
            call.reject("Could not open the sign-in page: " + e.getMessage());
        }
    }

    /**
     * Closes the sign-in sheet from the app's side: brings MainActivity back
     * to the front of its task, which removes whatever sits on top of it. For
     * the pages when they have the sign-in before the sign-in page has sent
     * the person back. Does nothing visible when no sheet is open.
     */
    @PluginMethod
    public void closeSignIn(PluginCall call) {
        android.app.Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        try {
            android.content.Intent front = new android.content.Intent(activity, MainActivity.class);
            front.addFlags(android.content.Intent.FLAG_ACTIVITY_CLEAR_TOP
                    | android.content.Intent.FLAG_ACTIVITY_SINGLE_TOP);
            activity.startActivity(front);
            call.resolve();
        } catch (Exception e) {
            Log.w(TAG, "closeSignIn: could not come back to the front", e);
            call.reject("Could not close the sign-in page: " + e.getMessage());
        }
    }

    /**
     * The fitability://signin link the sheet came back with, once: { url } or
     * { url: "" }. For an app that was started by that link (the phone had
     * closed it while the sheet was in front), where the event below fired
     * before the pages were listening.
     */
    @PluginMethod
    public void getSignInReturn(PluginCall call) {
        JSObject result = new JSObject();
        result.put("url", waitingSignInReturn == null ? "" : waitingSignInReturn);
        waitingSignInReturn = null;
        call.resolve(result);
    }

    /** MainActivity hands over the fitability://signin link the sheet came back with. */
    static void deliverSignInReturn(String link) {
        String value = link == null ? "" : link;
        if (value.length() > SIGN_IN_RETURN_MAX) {
            value = value.substring(0, SIGN_IN_RETURN_MAX);
        }
        waitingSignInReturn = value;
        NotifyBridge plugin = live;
        if (plugin == null) {
            Log.d(TAG, "signInReturn: held until the pages ask");
            return;
        }
        try {
            JSObject payload = new JSObject();
            payload.put("url", value);
            plugin.notifyListeners(EVENT_SIGN_IN_RETURN, payload, true);
            Log.d(TAG, "signInReturn: told the pages");
        } catch (Exception e) {
            Log.w(TAG, "signInReturn: could not tell the pages", e);
        }
    }

    /**
     * Opens FitAbility's own page in the Play Store app. Falls back to the Play
     * web page in the phone's browser when the Play Store app isn't there.
     */
    @PluginMethod
    public void openPlayStore(PluginCall call) {
        String pkg = getContext().getPackageName();
        try {
            Intent market = new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + pkg));
            market.setPackage("com.android.vending");
            market.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(market);
            call.resolve();
            return;
        } catch (ActivityNotFoundException e) {
            Log.w(TAG, "openPlayStore: no Play Store app, trying the web page");
        } catch (Exception e) {
            Log.w(TAG, "openPlayStore: Play Store app refused, trying the web page", e);
        }
        try {
            Intent web = new Intent(Intent.ACTION_VIEW,
                    Uri.parse("https://play.google.com/store/apps/details?id=" + pkg));
            web.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(web);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open the Play Store: " + e.getMessage());
        }
    }
}

package com.mediocreatbest.fitability;

import android.app.Application;

import com.onesignal.OneSignal;
import com.onesignal.debug.LogLevel;

public class MainApplication extends Application {

    // OneSignal App ID for FitAbility (a public id, the same one the pages use).
    private static final String ONESIGNAL_APP_ID = "067a47c8-a2c2-4307-8461-a329aaff6a2b";

    @Override
    public void onCreate() {
        super.onCreate();

        // Enable verbose logging only for debug builds
        if (BuildConfig.DEBUG) {
            OneSignal.getDebug().setLogLevel(LogLevel.VERBOSE);
        }

        // Initialize OneSignal
        // NOTE: Always initialize in Application class, not MainActivity
        OneSignal.initWithContext(this, ONESIGNAL_APP_ID);

        // NOTE: Do NOT call requestPermission() here — it causes a NullPointerException
        // due to missing coroutine context. The pages ask at a calm moment through
        // NotifyBridge.requestPermission() instead.
    }
}

# ============================================================================
# FitAbility R8 / ProGuard rules (taken from ADHDone's, trimmed to what
# FitAbility uses)
#
# Several dependencies already ship consumer rules that are applied
# automatically; those are noted below so we do not duplicate them. What is
# added here is (a) our own classes, which have no consumer rules, and
# (b) the WebView / reflection cases R8 cannot see.
# ============================================================================

# ---------------------------------------------------------------------------
# Attributes
# ---------------------------------------------------------------------------
# Capacitor dispatches plugin calls via annotations, so annotation metadata
# must survive. Signature/InnerClasses/EnclosingMethod keep generics and
# anonymous classes (e.g. the Kotlin Continuation in NotifyBridge) intact.
-keepattributes *Annotation*
-keepattributes Signature
-keepattributes InnerClasses
-keepattributes EnclosingMethod
-keepattributes Exceptions

# Readable crash reports. Keeps line numbers while still obfuscating names;
# deobfuscate with app/build/outputs/mapping/release/mapping.txt.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# ---------------------------------------------------------------------------
# WebView bridge
# ---------------------------------------------------------------------------
# The pages run in a WebView; anything exposed to JavaScript is called purely
# by name and is invisible to R8.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# ---------------------------------------------------------------------------
# Capacitor
# ---------------------------------------------------------------------------
# NOTE: @capacitor/android already ships consumer rules that keep
# "public class * extends com.getcapacitor.Plugin { *; }" plus @CapacitorPlugin
# annotated classes and their @PluginMethod / @ActivityCallback /
# @PermissionCallback methods. These are belt-and-braces for the bridge itself.
-keep class com.getcapacitor.** { *; }
-keep interface com.getcapacitor.** { *; }
-dontwarn com.getcapacitor.**

# Plugins are looked up from assets/capacitor.plugins.json by classpath string:
# @capacitor/app, splash-screen, status-bar (com.capacitorjs.plugins),
# @capacitor-community/admob (com.getcapacitor.community, kept above too) and
# capacitor-voice-recorder (com.tchvu3).
-keep class com.capacitorjs.plugins.** { *; }
-keep class com.getcapacitor.community.** { *; }
-keep class com.tchvu3.capacitorvoicerecorder.** { *; }

# ---------------------------------------------------------------------------
# Our own native code
# ---------------------------------------------------------------------------
# MainActivity and MainApplication are named in the manifest; NotifyBridge is
# registered with registerPlugin() and its methods are called by name from the
# pages. None of these have consumer rules, so they are kept explicitly.
-keep class com.mediocreatbest.fitability.** { *; }
-keepclassmembers class com.mediocreatbest.fitability.** { *; }

# ---------------------------------------------------------------------------
# WorkManager (OneSignal schedules its own background work with it)
# ---------------------------------------------------------------------------
# NOTE: work-runtime ships consumer rules keeping "* extends Worker" and the
# ListenableWorker (Context, WorkerParameters) constructor. Repeated here
# because workers are instantiated purely by class name.
-keep class * extends androidx.work.Worker { *; }
-keep class * extends androidx.work.ListenableWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}
-keep class androidx.work.** { *; }
-dontwarn androidx.work.**

# ---------------------------------------------------------------------------
# OneSignal
# ---------------------------------------------------------------------------
# NOTE: core / notifications / in-app-messages / location / otel ship their own
# consumer rules. The kmp and umbrella OneSignal artifacts do not, hence this.
-keep class com.onesignal.** { *; }
-keep interface com.onesignal.** { *; }
-dontwarn com.onesignal.**

# ---------------------------------------------------------------------------
# Google Play Services / AdMob / Firebase
# ---------------------------------------------------------------------------
# Learned on ADHDone (its v23 -> v24): with R8 on, push registration stopped
# working. The OneSignal classes themselves were kept, but its *transitive*
# push dependencies were not: R8 removed com.google.android.gms.cloudmessaging
# and com.google.android.datatransport entries. FCM token acquisition runs
# through gms.cloudmessaging, and Firebase delivers through datatransport, so
# with those shrunk the device never obtained a push token and never appeared
# in OneSignal.
#
# Only those packages (plus AdMob's public API and Firebase) are kept verbatim.
# The rest of com.google.android.gms, most of it AdMob's internals, ships its
# own consumer rules and is meant to be shrunk like any other library; keeping
# all of it drags Play's "optimization" score down.
-keep class com.google.android.gms.cloudmessaging.** { *; }
-keep class com.google.android.datatransport.** { *; }
-keep class com.google.android.gms.ads.** { *; }
-keep class com.google.firebase.** { *; }
-dontwarn com.google.android.gms.**
-dontwarn com.google.android.datatransport.**
-dontwarn com.google.firebase.**

# ---------------------------------------------------------------------------
# Kotlin
# ---------------------------------------------------------------------------
# NotifyBridge implements kotlin.coroutines.Continuation for OneSignal's
# suspend-function bridge (requestPermission).
-keep class kotlin.coroutines.** { *; }
-keep class kotlin.Metadata { *; }
-dontwarn kotlin.**
-dontwarn org.jetbrains.annotations.**

# kotlin.coroutines above is the *stdlib* package and does nothing for
# kotlinx.coroutines, the coroutines library OneSignal 5.x is built on. On
# ADHDone R8 removed and renamed its classes until this was added.
-keep class kotlinx.coroutines.** { *; }
-keepnames class kotlinx.coroutines.**
-dontwarn kotlinx.coroutines.**

# ---------------------------------------------------------------------------
# JSON / enums
# ---------------------------------------------------------------------------
# org.json is used with explicit string keys (no reflective field mapping), but
# enum valueOf/values() are resolved by name and must not be stripped.
-keepclassmembers enum * {
    public static **[] values();
    public static ** valueOf(java.lang.String);
}
-dontwarn org.json.**

# ---------------------------------------------------------------------------
# Misc
# ---------------------------------------------------------------------------
-dontwarn androidx.**
-dontwarn com.google.common.**

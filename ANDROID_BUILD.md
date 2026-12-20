# Building the FitAbility Android app

FitAbility's phone app is a Capacitor app, set up the same way as ADHDone's
Android project. It is built on the Windows PC in Android Studio.

## The one thing that is different from ADHDone on Android

**The pages are inside the app.** The app does not open a website. `npm run build`
builds the pages, `npx cap sync android` copies them into the app, and the app
opens its own copy (at `https://localhost`, inside the phone). Base44 is only the
backend: the data and the backend functions.

What that means:

- **A change to a page reaches phones only with a new app build** uploaded to
  Play. Publishing in Base44 does not change what the phone app shows.
- Backend functions and entities still go live from Base44 straight away, so
  they must keep working with the pages inside the builds people already have.
- `capacitor.config.ts` has no `server.url`, on purpose. Do not add one.

## One-time setup on the PC

The PC that builds ADHDone already has what this needs (Node, Android Studio
with its own JDK, Android SDK 36). Nothing new to install.

1. **Tell the pages which Base44 app they belong to.** In the project folder
   (next to `package.json`), make a text file named `.env.local` with these two
   lines:

   ```
   VITE_BASE44_APP_ID=6a2e01da2bef77611a127149
   VITE_BASE44_BACKEND_URL=https://base44.app
   ```

   This file stays on the PC (git ignores it). Without the first line the build
   prints "VITE_BASE44_APP_ID is not set" and the app cannot reach its data.
   Leave `VITE_BASE44_FUNCTIONS_VERSION` out of this file: it is only for
   Base44's preview.

2. **Put the signing key in place.** Make `android/key.properties` with the same
   four names ADHDone's file has:

   ```
   storeFile=C:/path/to/the/keystore.jks
   storePassword=...
   keyAlias=...
   keyPassword=...
   ```

   Write the path with forward slashes (`C:/...`). The file and the keystore stay
   on the PC: git ignores `key.properties`, `*.jks` and `*.keystore`. Never commit
   them.

## Every build

Run these in the project folder (PowerShell or Command Prompt):

1. Get the latest code onto the PC (for example `git pull`).
2. `npm install`
3. `npm run build`
4. `npx cap sync android`
5. Open the `android` folder in Android Studio and wait for the Gradle sync to finish.
6. For every upload after the first one, raise `versionCode` by one in
   `android/app/build.gradle` (Play refuses a number it has seen before). Change
   `versionName` there when you want a new version name.
7. Make the signed bundle the same way as for ADHDone: **Build > Generate Signed
   App Bundle**, as a release build.

Steps 3 and 4 must both run every time, in that order. Step 3 alone does not put
the new pages into the app.

`npx cap sync` prints "@capacitor/core version doesn't match @capacitor/android
version". ADHDone prints the same line. It is safe to ignore.

## Still a placeholder: replace before a store build

- **AdMob app id.** `android/app/src/main/res/values/strings.xml` holds Google's
  public SAMPLE app id in `admob_app_id` so the app can start (a missing id
  crashes the app when it opens). Replace it with FitAbility's own AdMob app id,
  the one with a `~` in it, from the app's page in the AdMob console. Until then
  real ads do not load.
- **App icon.** The launcher icon is Capacitor's default. Put FitAbility's icon
  in with Android Studio's Image Asset tool, or replace the files it would make:
  `android/app/src/main/res/mipmap-*/ic_launcher*.png`.
- **Splash screen.** The opening screen is Capacitor's default picture
  (`android/app/src/main/res/drawable*/splash.png`). Replace those files to use
  FitAbility's own.

## What is in `android/`

- `app/src/main/java/com/mediocreatbest/fitability/MainActivity.java`: the app's
  one screen. Keeps the page clear of the status bar and navigation bar, lets
  sound play without a tap, and opens links to other sites in the phone's
  browser.
- `MainApplication.java`: starts OneSignal (push notifications).
- `NotifyBridge.java`: what the pages call for notifications, for keeping the
  phone's own account key, and for opening links and the Play Store page.
- `app/src/main/res/xml/backup_rules.xml` and `data_extraction_rules.xml`:
  Android's backup carries `fitability_phone_account.xml` to a new phone and
  back after a reinstall. That file is what brings a person's progress back.
  Never add it to an exclude list.
- `app/proguard-rules.pro`: what the release build must not strip out
  (Capacitor plugins, OneSignal, this app's own classes).

App id: `com.mediocreatbest.fitability`. Version 1.0.0 (versionCode 1).
Android 7.0 and up (minSdk 24), target SDK 36.

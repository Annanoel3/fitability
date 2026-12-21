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

1. **No settings file is needed.** The pages already know which Base44 app
   they belong to (the app id is written in `src/lib/app-params.js`) and where
   Base44 is (`https://base44.app`, in `src/lib/phonePlatform.js`). If the
   build prints "VITE_BASE44_APP_ID is not set", that line is safe to ignore.
   Never set `VITE_BASE44_FUNCTIONS_VERSION` on the PC: it is only for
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
3. `npm run build:android`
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

`build:android` is `npm run build` plus one clean-up: it leaves the live-update
files (`public/updates/`) out of the app, where they would only take up space.

## Live updates (Android only)

The Android app can get new pages without a new app build, the same way as
Task Twin (the code is in `src/lib/liveUpdate.js`):

1. In the Base44 sandbox (or on the PC): `npm run publish-update`. It builds the
   pages, zips them, and writes `public/updates/bundle-<stamp>.zip` and
   `public/updates/latest.json`.
2. Publish in Base44. The two files are then at
   `https://fitability.base44.app/updates/`.
3. Each phone checks that address when the app opens, downloads the new pages
   in the background, and switches to them the next time the app is opened from
   scratch. Nobody is reloaded while using the app.

What a live update can and can't do:

- It can change anything in `src/` (pages, text, colors, tour, workouts logic).
- It can't change native parts (plugins, permissions, the icon, the opening
  screen, `capacitor.config.ts`, anything under `android/`). Those need a new
  app build from Play.
- When a native plugin is added or changed, raise `MIN_NATIVE` in
  `scripts/publish-update.mjs` to that build's `versionCode`, so older phone apps
  wait for the Play update instead of getting pages they can't run.
- A new app build from Play always wins over an older live update.
- If new pages fail to start within 10 seconds, the phone goes back to the pages
  that came with the app and never tries that update again.
- The iPhone app never uses live updates (Apple's review rule 2.5.2). iPhone
  changes go through App Store builds only.

The first app build with live updates is the first one that can receive them;
phones on older builds keep their pages until they get that build from Play.

## App icon and opening screen

- **App icon.** FitAbility's own icon (the green "Fit Ability" square), taken
  from the July 2026 app that is already on Play:
  `android/app/src/main/res/mipmap-*/ic_launcher*.png`, white background
  (`values/ic_launcher_background.xml`).
- **Opening screen.** The same icon in the middle of a white screen
  (`android/app/src/main/res/drawable*/splash.png`), so the stock Capacitor
  logo never shows.

## What is in `android/`

- `app/src/main/java/com/mediocreatbest/fitability/MainActivity.java`: the app's
  one screen. Keeps the page clear of the status bar and navigation bar, lets
  sound play without a tap, and opens links to other sites in the phone's
  browser.
- `MainApplication.java`: starts OneSignal (push notifications).
- `NotifyBridge.java`: what the pages call for notifications, for keeping the
  phone's own account key, for opening links and the Play Store page, and for
  the Google sign-in sheet (below).
- `app/src/main/res/xml/backup_rules.xml` and `data_extraction_rules.xml`:
  Android's backup carries `fitability_phone_account.xml` to a new phone and
  back after a reinstall. That file is what brings a person's progress back.
  Never add it to an exclude list.
- `app/proguard-rules.pro`: what the release build must not strip out
  (Capacitor plugins, OneSignal, this app's own classes).

## No-login accounts need one secret in Base44

A new phone starts with no sign-in screen only after a Base44 personal access
token is saved in this app's secrets under the name `BASE44_PERSONAL_TOKEN`
(Base44 > Workspace settings > API keys and tokens > Personal access tokens,
limited to FitAbility, full access). Until it is saved, the app shows the
ordinary sign-in screen and everything else works. The details are in
the comments at the top of `base44/functions/phoneAccount/entry.ts` and
`src/lib/phoneAccount.js`.

## Google sign-in in the app

Google does not allow sign-ins inside an app's built-in browser, and the pages
inside the app have no web address Google could send the person back to. So in
the app, "Continue with Google" works like this (the same way ADHDone does it):

1. The app opens the **website's** page `https://fitability.base44.app/app-sign-in`
   in a browser sheet on top of the app (`NotifyBridge.openSignIn`, a Custom Tab).
2. The person picks their Google account there.
3. That page locks the sign-in with a key only this phone's app holds, leaves it
   with the `signInHandoff` backend function, and sends the person back with a
   `fitability://signin` link. The link carries nothing about the sign-in.
4. The app closes the sheet, collects the locked sign-in, opens it and is signed in.

What this needs:

- **The page `/app-sign-in` must be published on the website.** After a change
  to `src/pages/AppSignIn.jsx` or `src/lib/browserSignIn.js`, press Publish in
  Base44, or the Google button in the app opens a page that cannot finish.
- An app build that has `NotifyBridge.openSignIn`. On a build without it the
  Google button is hidden and email sign-up still works.
- `android/app/build.gradle` names `androidx.browser:browser:1.8.0` (the same
  version ADHDone uses), and `AndroidManifest.xml` has the `fitability://signin`
  intent filter on `MainActivity` (which must stay `launchMode="singleTask"`)
  and the two `<queries>` entries for the browser sheet.

Try one Google sign-in on a real phone before a build goes to everyone: the
sheet opening over the app and closing again cannot be checked anywhere else.
The code is in `src/lib/browserSignIn.js`,
`src/components/auth/BrowserSignInGate.jsx`, `src/pages/AppSignIn.jsx` and
`base44/functions/signInHandoff/entry.ts`.

## Ads

`admob_app_id` in `android/app/src/main/res/values/strings.xml` is FitAbility's
own AdMob app id. The ad unit id is in `src/lib/admob.js`. In AdMob the app is
not linked to a store yet: link it to the Play listing once the app is live, to
lift AdMob's "limited ad serving".

## App id and Play listing

App id: **`com.fitability.app`** (`applicationId` in `android/app/build.gradle`,
`appId` in `capacitor.config.ts`, `APP_PACKAGE` in `src/lib/browserSignIn.js`,
`package_name` in `strings.xml`). Keep these four the same.

FitAbility has been on Google Play under `com.fitability.app` since July 2026
(closed testing). Play only takes updates with that app id, signed with the same
upload key as the July builds (certificate SHA-1
`D5:3D:9A:08:48:10:61:40:A5:E4:3C:73:70:C9:3D:06:DC:16:D7:02`, CN=FitAbility).
That key and its `key.properties` are on the PC in the July project
(`Documents\GitHub\fitability\android\`). Never make a new key: Play would
refuse the bundle.

The Java code's own package (`namespace`, the `com/mediocreatbest/fitability`
folder, the proguard rules) stays `com.mediocreatbest.fitability`. Android allows
the two to differ, and nothing outside the build sees it.

Version 1.1.1 (versionCode 11), the first build with live updates; it is already set in build.gradle, so skip step 6 for that upload. 1.1.0 (10) was submitted Dec 20, 2026. Play has seen versionCodes up to 3 from the July
builds.
Android 7.0 and up (minSdk 24), target SDK 36.

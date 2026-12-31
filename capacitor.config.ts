import type { CapacitorConfig } from '@capacitor/cli';

// THE ANDROID APP LOADS THE WEBSITE, WITH AN OFFLINE COPY (Dec 21 2026).
//
// Anna: every Android app works the way ADHDone's does ("we need to make all
// three of these android aabs work that way then. I don't like having
// different methods throughout apps"). So, like ADHDone and GenCare, the
// Android app opens fitability.base44.app (server.url below):
//   - a Publish in Base44 reaches every phone at its next open, with no new
//     app build and no live-update step;
//   - the app keeps a copy of its screens on the phone (public/sw.js,
//     src/lib/offlineCopy.js), so it still opens with no signal;
//   - the first open ever with no signal shows the app's own "No Internet
//     Connection" page (MainActivity), as ADHDone's and GenCare's do.
// Up to build 10 (Dec 20 2026) the pages were packed inside the Android app
// instead (served at https://localhost). The phone's own account still comes
// back after the switch: its key is kept in the phone's own storage too
// (NotifyBridge.keepPhoneAccount, src/lib/phoneAccount.js).
//
// LIVE UPDATES are not in the Android app any more: with the website loaded,
// a Publish already does that job. The updater is left out of the Android
// build (includePlugins below) and src/lib/liveUpdate.js does nothing unless
// the pages are inside the app.
//
// AN IPHONE APP, when there is one, packs the pages inside it instead, the
// way ADHDone's and GenCare's do (Apple turns down apps that load a website):
// its build sets FITABILITY_IOS_PAGES_INSIDE=1 for `npx cap sync ios`.
//
// No allowNavigation list: the app's own pages never send the whole screen to
// another site (Continue with Google opens a browser sheet,
// src/lib/browserSignIn.js), and a link to anywhere else opens in the phone's
// browser (MainActivity, NotifyBridge.openUrl).
const iosPagesInside = process.env.FITABILITY_IOS_PAGES_INSIDE === '1';

const config: CapacitorConfig = {
  appId: 'com.fitability.app',
  appName: 'FitAbility',
  webDir: 'dist',
  server: iosPagesInside ? {
    androidScheme: 'https',
    cleartext: false,
  } : {
    url: 'https://fitability.base44.app',
    androidScheme: 'https',
    cleartext: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 2000,
      backgroundColor: '#ffffff',
      showSpinner: false,
      androidSplashResourceName: 'splash',
    },
    StatusBar: {
      style: 'DEFAULT',
      backgroundColor: '#ffffff',
    },
    // Not in the Android build (includePlugins below); kept for pages-inside
    // builds only.
    CapacitorUpdater: {
      autoUpdate: false,
      statsUrl: '',
      appReadyTimeout: 10000,
      resetWhenUpdate: true,
      autoDeleteFailed: true,
      autoDeletePrevious: true,
      shakeMenu: false,
    },
  },
  android: {
    // Every plugin the Android app is built with: all of them except the
    // live-update one (@capgo/capacitor-updater). A plugin added for Android
    // later goes on this list.
    includePlugins: [
      '@capacitor-community/admob',
      '@capacitor-community/in-app-review',
      '@capacitor-community/text-to-speech',
      '@capacitor/app',
      '@capacitor/share',
      '@capacitor/splash-screen',
      '@capacitor/status-bar',
      'capacitor-voice-recorder',
    ],
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;

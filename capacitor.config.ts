import type { CapacitorConfig } from '@capacitor/cli';

// THE PAGES ARE INSIDE THE APP.
//
// `npm run build` builds the pages into dist/, and `npx cap sync android`
// copies them into the phone app. The app opens its own copy of the pages
// (served to its built-in browser at https://localhost). Base44 is only the
// backend: the data and the backend functions come over the internet,
// nothing else does.
//
// So there is NO `server.url` here, on purpose. Never add one: with it the
// app would be a window onto a website again.
//
// Page changes reach Android phones two ways: a new app build from Play, or a
// live update (`npm run publish-update`, then Publish in Base44; see
// src/lib/liveUpdate.js and ANDROID_BUILD.md). The updater below only ever
// downloads our own bundle from fitability.base44.app: autoUpdate is off, so it
// never asks Capgo's servers for anything, and statsUrl is empty, so it sends
// no reports anywhere. On iPhone the live-update code never runs.
//
// There is no allowNavigation list either: the app's own pages never send the
// whole screen to another site, and a link to anywhere else opens in the
// phone's browser (MainActivity, NotifyBridge.openUrl).
const config: CapacitorConfig = {
  appId: 'com.fitability.app',
  appName: 'FitAbility',
  webDir: 'dist',
  server: {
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
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;

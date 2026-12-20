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
// app would be a window onto a website again. Because the pages are inside
// the app, a change to a page reaches phones only with a new app build
// (ANDROID_BUILD.md has the steps).
//
// There is no allowNavigation list either: the app's own pages never send the
// whole screen to another site, and a link to anywhere else opens in the
// phone's browser (MainActivity, NotifyBridge.openUrl).
const config: CapacitorConfig = {
  appId: 'com.mediocreatbest.fitability',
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
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;

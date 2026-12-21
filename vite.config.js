import base44 from "@base44/vite-plugin"
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The version stamp of these pages (YYYYMMDDHHmmss, UTC). The phone app compares it with
// the newest live update (src/lib/liveUpdate.js). `npm run publish-update` sets
// FITABILITY_BUNDLE so the stamp inside the zip matches latest.json.
const bundleStamp = process.env.FITABILITY_BUNDLE || new Date().toISOString().replace(/\D/g, '').slice(0, 14)

// https://vite.dev/config/
export default defineConfig({
  logLevel: 'error', // Suppress warnings, only show errors
  define: {
    __FITABILITY_BUNDLE__: JSON.stringify(bundleStamp),
  },
  plugins: [
    base44({
      // Support for legacy code that imports the base44 SDK with @/integrations, @/entities, etc.
      // can be removed if the code has been updated to use the new SDK imports from @base44/sdk
      legacySDKImports: process.env.BASE44_LEGACY_SDK_IMPORTS === 'true',
      hmrNotifier: true,
      navigationNotifier: true,
      analyticsTracker: true,
      visualEditAgent: true
    }),
    react(),
  ]
});
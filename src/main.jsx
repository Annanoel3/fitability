import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'
import { applyPendingUpdate, startLiveUpdates } from '@/lib/liveUpdate'
import { startOfflineCopy } from '@/lib/offlineCopy'

// Android phone app: a page update downloaded on an earlier open is switched in first
// (see src/lib/liveUpdate.js). Everywhere else this returns at once.
applyPendingUpdate().finally(() => {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <App />
  )
  startLiveUpdates()
  // The Android app keeps a copy of its screens so it opens with no signal
  // (src/lib/offlineCopy.js, public/sw.js), the same as ADHDone and GenCare.
  // Nothing anywhere else.
  startOfflineCopy()
})

import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'
import { applyPendingUpdate, startLiveUpdates } from '@/lib/liveUpdate'

// Android phone app: a page update downloaded on an earlier open is switched in first
// (see src/lib/liveUpdate.js). Everywhere else this returns at once.
applyPendingUpdate().finally(() => {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <App />
  )
  startLiveUpdates()
})

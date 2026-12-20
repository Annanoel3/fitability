import { createClient } from '@base44/sdk';
import { appParams } from '@/lib/app-params';
import { BACKEND } from '@/lib/phonePlatform';

const { appId, serverUrl, token, functionsVersion, appBaseUrl } = appParams;

// The app always talks to Base44 at a full address (https://base44.app), the same way the
// owner's ADHDone app does. The phone app carries its own copy of the pages, served from
// inside the phone, so a relative address ("whatever site the page was opened on") would
// point at the phone itself and every request would fail. serverUrl comes from app-params:
// the build's VITE_BASE44_BACKEND_URL when it is one of Base44's own addresses, never from
// a link. Never set it to ''.
export const base44 = createClient({
  appId,
  token,
  functionsVersion,
  serverUrl: serverUrl || BACKEND,
  requiresAuth: false,
  appBaseUrl
});

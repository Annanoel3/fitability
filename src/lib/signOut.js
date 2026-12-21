import { base44 } from '@/api/base44Client';
import { appParams } from '@/lib/app-params';
import { pagesInsideApp, isNativeApp } from '@/lib/phonePlatform';
import { isPhoneAccount, leaveWithSignIn, markAccountSeen, beginOtherAccount } from '@/lib/phoneAccount';

// One way to sign out, used by every Log out button (through AuthContext.logout).
//
// On the website, Base44's own sign-out page is opened so its cookies are cleared too,
// and it sends the person back to /login.
// Inside the phone app the pages are not at a web address Base44 could send the person
// back to, so the sign-in saved on this phone is removed here and the app reloads at
// /login. Nothing is sent anywhere.
export async function signOut(user) {
  // The push-notification identity signs out too (see OneSignalInit).
  try { window.dispatchEvent(new Event('fitability-logout')); } catch { /* no listeners */ }
  try {
    const { queryClientInstance } = await import('@/lib/query-client');
    queryClientInstance.clear();
  } catch { /* nothing cached */ }

  // From here on this phone has had an account on it: the sign-in screen is shown next
  // time, never a new empty account.
  markAccountSeen();
  if (isPhoneAccount(user)) {
    if (user?.signin_added_at) {
      // A phone account that has a real sign-in: the phone's key has done its job, because
      // the sign-in gets back in from any phone.
      try { await leaveWithSignIn(); } catch { /* the key is dropped at the next open */ }
    } else {
      // No real sign-in yet: the key is the only way back in, so it is NEVER dropped here.
      // The log-in screen opens with a bar that opens this phone's progress again.
      try { if (await beginOtherAccount()) return; } catch { /* fall through to the plain sign-out */ }
    }
  }

  // The phone app signs out on the phone, the same as before Dec 21 2026, now that the
  // Android app loads the website (Base44's sign-out page would leave the app).
  const local = pagesInsideApp() || isNativeApp() || !appParams.appBaseUrl;
  if (local) {
    try {
      window.localStorage.removeItem('base44_access_token');
      window.localStorage.removeItem('token');
    } catch { /* storage is not available */ }
    window.location.replace('/login');
    return;
  }
  base44.auth.logout(`${window.location.origin}/login`);
}

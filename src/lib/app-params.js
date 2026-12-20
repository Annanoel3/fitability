const isNode = typeof window === 'undefined';
const windowObj = isNode ? { localStorage: new Map() } : window;
const storage = windowObj.localStorage;

// This app's id at Base44. Base44's own builds pass it in as VITE_BASE44_APP_ID. A build
// made anywhere else (the phone app is built on a PC) may not have that variable, so the
// id is also written here: without it the app cannot reach its data at all.
const FITABILITY_APP_ID = '6a2e01da2bef77611a127149';

const toSnakeCase = (str) => {
	return str.replace(/([A-Z])/g, '_$1').toLowerCase();
}

const getAppParamValue = (paramName, { defaultValue = undefined, removeFromUrl = false } = {}) => {
	if (isNode) {
		return defaultValue;
	}
	const storageKey = `base44_${toSnakeCase(paramName)}`;
	const urlParams = new URLSearchParams(window.location.search);
	const searchParam = urlParams.get(paramName);
	if (removeFromUrl) {
		urlParams.delete(paramName);
		const newUrl = `${window.location.pathname}${urlParams.toString() ? `?${urlParams.toString()}` : ""
			}${window.location.hash}`;
		window.history.replaceState({}, document.title, newUrl);
	}
	if (searchParam) {
		storage.setItem(storageKey, searchParam);
		return searchParam;
	}
	if (defaultValue) {
		storage.setItem(storageKey, defaultValue);
		return defaultValue;
	}
	const storedValue = storage.getItem(storageKey);
	if (storedValue) {
		return storedValue;
	}
	return null;
}

// Where Base44 is. Only the build's own setting is used, and only when it is one of
// Base44's own https addresses. It is never read from the page's address or from saved
// storage: a link must not be able to point the app, and the person's sign-in with it,
// at someone else's server.
const buildServerUrl = () => {
	try {
		if (!isNode) storage.removeItem('base44_server_url');
		const raw = import.meta.env.VITE_BASE44_BACKEND_URL;
		if (!raw) return null;
		const url = new URL(String(raw));
		const host = url.hostname.toLowerCase();
		const own = host === 'base44.app' || host.endsWith('.base44.app') || host === 'base44.com' || host.endsWith('.base44.com');
		return url.protocol === 'https:' && own ? url.origin : null;
	} catch {
		return null;
	}
}

const getAppParams = () => {
	if (getAppParamValue("clear_access_token") === 'true') {
		storage.removeItem('base44_access_token');
		storage.removeItem('token');
	}
	return {
		appId: getAppParamValue("app_id", { defaultValue: import.meta.env.VITE_BASE44_APP_ID || FITABILITY_APP_ID }),
		// src/api/base44Client.js falls back to https://base44.app when the build set none.
		serverUrl: buildServerUrl(),
		token: getAppParamValue("access_token", { removeFromUrl: true }),
		fromUrl: getAppParamValue("from_url", { defaultValue: window.location.href }),
		functionsVersion: getAppParamValue("functions_version", { defaultValue: import.meta.env.VITE_BASE44_FUNCTIONS_VERSION }),
		appBaseUrl: getAppParamValue("app_base_url", { defaultValue: import.meta.env.VITE_BASE44_APP_BASE_URL }),
	}
}


export const appParams = {
	...getAppParams()
}

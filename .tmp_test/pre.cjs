const store = { getItem() { return null; }, setItem() {}, removeItem() {} };
globalThis.window = { location: { search: "", href: "http://localhost/", origin: "http://localhost", pathname: "/", hash: "" }, localStorage: store, sessionStorage: store, addEventListener() {}, removeEventListener() {}, navigator: { userAgent: "node" }, matchMedia() { return { matches: false, addEventListener() {}, addListener() {} }; }, history: { replaceState() {} } };
window.self = window; window.top = window;
globalThis.localStorage = store; globalThis.sessionStorage = store;
globalThis.document = { addEventListener() {}, documentElement: { classList: { add() {}, remove() {} }, style: {} }, createElement() { return { style: {} }; }, cookie: "" };

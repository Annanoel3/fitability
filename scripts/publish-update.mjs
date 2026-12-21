// Makes a live update for the Android phone app (see src/lib/liveUpdate.js).
//
//   npm run publish-update
//
// It builds the pages with a fresh version stamp, zips them, and puts two files in
// public/updates/:  bundle-<stamp>.zip  and  latest.json  (older bundles are removed).
// Phones see the update once the app is published in Base44 (Publish), because
// public/ is served at https://fitability.base44.app/updates/.
//
// MIN_NATIVE: the lowest Android versionCode whose native parts these pages can run on.
// Raise it to the new versionCode whenever a native plugin is added or changed, so
// older phone apps wait for the Play update instead of getting pages they can't run.

import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { zipSync } from "fflate";

const MIN_NATIVE = 11; // build 11 (1.1.1) is the first with live updates

const root = process.cwd();
const updatesDir = join(root, "public", "updates");
const parked = join(root, ".updates-parked");
const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14);

// Keep old update files out of the new bundle (Vite copies public/ into dist/).
if (existsSync(parked)) rmSync(parked, { recursive: true, force: true });
if (existsSync(updatesDir)) renameSync(updatesDir, parked);

try {
  execSync("npx vite build", { stdio: "inherit", env: { ...process.env, FITABILITY_BUNDLE: stamp } });
} catch (e) {
  if (existsSync(parked)) renameSync(parked, updatesDir);
  throw e;
}

function walk(dir, out = {}) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out[relative(join(root, "dist"), full).split("\\").join("/")] = readFileSync(full);
  }
  return out;
}
const files = walk(join(root, "dist"));
if (!files["index.html"]) throw new Error("dist/index.html is missing");
const zip = Buffer.from(zipSync(files, { level: 9 }));
const sha256 = createHash("sha256").update(zip).digest("hex");

rmSync(parked, { recursive: true, force: true }); // the old bundle is replaced
mkdirSync(updatesDir, { recursive: true });
const file = `bundle-${stamp}.zip`;
writeFileSync(join(updatesDir, file), zip);
writeFileSync(join(updatesDir, "latest.json"), JSON.stringify({ version: stamp, file, sha256, minNative: MIN_NATIVE }, null, 2) + "\n");

console.log(`Live update ${stamp} ready: public/updates/${file} (${(zip.length / 1024 / 1024).toFixed(2)} MB). Publish in Base44 to send it to phones.`);

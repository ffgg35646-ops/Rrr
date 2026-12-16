import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync, cpSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { generateWindowsIcon } from "./icon-generator.mjs";

const root = path.resolve(import.meta.dirname, "..");
const appDir = path.join(root, "app");
const backupDir = path.join(root, ".desktop-app-build-backup");
const essentialFiles = ["page.tsx", "layout.tsx", "globals.css"];
const npm = process.platform === "win32" ? "npm.cmd" : "npm";

// Build a classic BMP-backed multi-size ICO. NSIS cannot read PNG-compressed
// ICO entries reliably, so generate the Windows icon from vector-like pixels
// before Electron Builder packages either the installer or portable EXE.
generateWindowsIcon(path.join(root, "desktop", "build", "icon.ico"));

if (!existsSync(appDir)) throw new Error("app directory is missing.");
if (existsSync(backupDir)) throw new Error("A previous desktop build backup exists; restore it before building.");

let moved = false;
let buildStatus = 1;
try {
  renameSync(appDir, backupDir);
  moved = true;
  mkdirSync(appDir, { recursive: true });
  for (const file of essentialFiles) {
    const source = path.join(backupDir, file);
    if (!existsSync(source)) throw new Error("Required desktop page file is missing: " + file);
    copyFileSync(source, path.join(appDir, file));
  }

  const result = spawnSync(npm, ["run", "build"], {
    cwd: root,
    env: { ...process.env, RRR_DESKTOP_BUILD: "1", NEXT_TELEMETRY_DISABLED: "1" },
    stdio: "inherit",
    shell: process.platform === "win32"
  });
  buildStatus = result.status === null ? 1 : result.status;
} finally {
  if (moved) {
    rmSync(appDir, { recursive: true, force: true });
    renameSync(backupDir, appDir);
  }
}

if (buildStatus !== 0) {
  throw new Error("Desktop static export failed. Original app routes have been restored.");
}

const exported = path.join(root, "out");
const entry = path.join(exported, "index.html");
if (!existsSync(entry)) throw new Error("Next.js did not produce out/index.html.");

const bundle = path.join(root, "desktop", "app-bundle");
rmSync(bundle, { recursive: true, force: true });
mkdirSync(path.dirname(bundle), { recursive: true });
cpSync(exported, bundle, { recursive: true });
if (!existsSync(path.join(bundle, "index.html"))) {
  throw new Error("The offline desktop bundle is incomplete.");
}
console.log("Offline desktop app prepared at desktop/app-bundle.");

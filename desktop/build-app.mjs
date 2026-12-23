import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync, cpSync, writeFileSync, readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { generateWindowsIcon } from "./icon-generator.mjs";

const root = path.resolve(import.meta.dirname, "..");
const appDir = path.join(root, "app");
const backupDir = path.join(root, ".desktop-app-build-backup");
const essentialFiles = ["page.tsx", "layout.tsx", "globals.css", "layout-fixes.css"];
const npm = process.platform === "win32" ? "npm.cmd" : "npm";

// Generate a conventional 32-bit BGRA DIB ICO before Electron Builder packages
// either the Windows installer or portable EXE.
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
const desktopPackage = JSON.parse(readFileSync(path.join(root, "desktop", "package.json"), "utf8"));
const buildInfo = {
  version: desktopPackage.version,
  releaseTag: process.env.GITHUB_RUN_NUMBER ? "desktop-build-" + process.env.GITHUB_RUN_NUMBER : "",
  commit: process.env.GITHUB_SHA || "",
  builtAt: new Date().toISOString()
};
writeFileSync(path.join(root, "desktop", "build-info.json"), JSON.stringify(buildInfo, null, 2) + String.fromCharCode(10), "utf8");
console.log("Offline desktop app prepared at desktop/app-bundle.");

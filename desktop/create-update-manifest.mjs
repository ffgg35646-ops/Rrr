import { createHash } from "node:crypto";
import { readFile, writeFile, stat } from "node:fs/promises";
import path from "node:path";

const desktopRoot = path.resolve(import.meta.dirname);
const packageJson = JSON.parse(await readFile(path.join(desktopRoot, "package.json"), "utf8"));
const outputDirectory = path.join(desktopRoot, "release-portable");
const assetName = "RRR-Windows-Portable-" + packageJson.version + ".exe";
const assetPath = path.join(outputDirectory, assetName);
const file = await readFile(assetPath);
const metadata = await stat(assetPath);
const manifest = {
  formatVersion: 1,
  channel: "stable",
  version: packageJson.version,
  assetName,
  size: metadata.size,
  sha256: createHash("sha256").update(file).digest("hex")
};

await writeFile(path.join(outputDirectory, "rrr-update.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
console.log("Created verified update manifest for " + assetName + " (" + metadata.size + " bytes).");

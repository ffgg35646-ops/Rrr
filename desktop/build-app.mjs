import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync, cpSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const root = path.resolve(import.meta.dirname, "..");
const appDir = path.join(root, "app");
const backupDir = path.join(root, ".desktop-app-build-backup");
const essentialFiles = ["page.tsx", "layout.tsx", "globals.css"];
const npm = process.platform === "win32" ? "npm.cmd" : "npm";

// Build a conventional 32-bit BMP-backed multi-size ICO.
// NSIS reads the DIB frames directly; avoid indexed-color and PNG-compressed frames.
function generateWindowsIcon() {
  const sizes = [16, 32, 48, 256];
  const frames = sizes.map((size) => {
    const pixels = new Uint8Array(size * size);
    const width = Math.max(1, Math.round(size / 22));
    const radius = Math.floor(width / 2);
    const plot = (x, y) => {
      for (let dy = -radius; dy <= radius; dy += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          const px = x + dx;
          const py = y + dy;
          if (px >= 0 && px < size && py >= 0 && py < size) pixels[py * size + px] = 1;
        }
      }
    };
    const line = (from, to) => {
      let x0 = Math.round(from[0] * size);
      let y0 = Math.round(from[1] * size);
      const x1 = Math.round(to[0] * size);
      const y1 = Math.round(to[1] * size);
      const dx = Math.abs(x1 - x0);
      const sx = x0 < x1 ? 1 : -1;
      const dy = -Math.abs(y1 - y0);
      const sy = y0 < y1 ? 1 : -1;
      let error = dx + dy;
      while (true) {
        plot(x0, y0);
        if (x0 === x1 && y0 === y1) break;
        const twice = 2 * error;
        if (twice >= dy) { error += dy; x0 += sx; }
        if (twice <= dx) { error += dx; y0 += sy; }
      }
    };

    const hexagon = [
      [0.5, 0.07], [0.88, 0.28], [0.88, 0.72],
      [0.5, 0.93], [0.12, 0.72], [0.12, 0.28]
    ];
    for (let i = 0; i < hexagon.length; i += 1) {
      line(hexagon[i], hexagon[(i + 1) % hexagon.length]);
    }
    const mark = [
      [0.70, 0.30], [0.44, 0.30], [0.32, 0.39], [0.32, 0.47],
      [0.40, 0.55], [0.60, 0.55], [0.68, 0.63], [0.68, 0.71],
      [0.60, 0.79], [0.30, 0.79]
    ];
    for (let i = 0; i < mark.length - 1; i += 1) line(mark[i], mark[i + 1]);

    const dotRadius = Math.max(1, Math.round(size / 30));
    for (const [cx, cy] of [[0.70, 0.30], [0.30, 0.79]]) {
      const centerX = Math.round(cx * size);
      const centerY = Math.round(cy * size);
      for (let y = -dotRadius; y <= dotRadius; y += 1) {
        for (let x = -dotRadius; x <= dotRadius; x += 1) {
          if (x * x + y * y <= dotRadius * dotRadius) plot(centerX + x, centerY + y);
        }
      }
    }

    // Fully opaque BGRA pixels, stored bottom-up as required by a DIB.
    const xor = Buffer.alloc(size * size * 4);
    const navy = [43, 26, 10, 255]; // B, G, R, A
    const gold = [109, 198, 231, 255];
    for (let y = 0; y < size; y += 1) {
      const sourceY = size - 1 - y;
      for (let x = 0; x < size; x += 1) {
        const color = pixels[sourceY * size + x] ? gold : navy;
        const offset = (y * size + x) * 4;
        xor[offset] = color[0];
        xor[offset + 1] = color[1];
        xor[offset + 2] = color[2];
        xor[offset + 3] = color[3];
      }
    }

    // The 1-bit transparency mask is also bottom-up and four-byte aligned.
    // A zero mask bit means opaque, matching the fully opaque icon pixels.
    const maskRowBytes = Math.ceil(size / 32) * 4;
    const andMask = Buffer.alloc(maskRowBytes * size);
    const dib = Buffer.alloc(40);
    dib.writeUInt32LE(40, 0);
    dib.writeInt32LE(size, 4);
    dib.writeInt32LE(size * 2, 8);
    dib.writeUInt16LE(1, 12);
    dib.writeUInt16LE(32, 14);
    dib.writeUInt32LE(0, 16); // BI_RGB
    dib.writeUInt32LE(xor.length, 20);
    dib.writeInt32LE(0, 24);
    dib.writeInt32LE(0, 28);
    dib.writeUInt32LE(0, 32);
    dib.writeUInt32LE(0, 36);
    return { size, data: Buffer.concat([dib, xor, andMask]) };
  });

  const directory = Buffer.alloc(6 + frames.length * 16);
  directory.writeUInt16LE(0, 0);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(frames.length, 4);
  let offset = directory.length;
  const entries = frames.map(({ size, data }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size === 256 ? 0 : size, 0);
    entry.writeUInt8(size === 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    return entry;
  });

  const output = Buffer.concat([directory, ...entries, ...frames.map((frame) => frame.data)]);
  if (output.readUInt16LE(0) !== 0 || output.readUInt16LE(2) !== 1 ||
      output.readUInt16LE(4) !== frames.length) {
    throw new Error("Generated Windows icon has an invalid ICO directory.");
  }
  for (let i = 0; i < frames.length; i += 1) {
    const entryOffset = 6 + i * 16;
    const imageSize = output.readUInt32LE(entryOffset + 8);
    const imageOffset = output.readUInt32LE(entryOffset + 12);
    if (imageOffset + imageSize > output.length ||
        output.readUInt32LE(imageOffset) !== 40 ||
        output.readUInt16LE(imageOffset + 14) !== 32) {
      throw new Error("Generated Windows icon contains an invalid 32-bit DIB frame.");
    }
  }

  const iconPath = path.join(root, "desktop", "build", "icon.ico");
  mkdirSync(path.dirname(iconPath), { recursive: true });
  writeFileSync(iconPath, output);
  console.log("Generated and validated a 32-bit BMP-backed Windows icon at desktop/build/icon.ico.");
}
generateWindowsIcon();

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

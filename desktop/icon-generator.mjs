import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

export function generateWindowsIcon(iconPath) {
  if (typeof iconPath !== "string" || !iconPath.trim()) {
    throw new TypeError("A destination path is required for the Windows icon.");
  }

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

    // NSIS requires a conventional 32-bit BGRA DIB inside the ICO container.
    // Rows are bottom-up; zero bits in the AND mask mean fully opaque.
    const xorRowBytes = size * 4;
    const xor = Buffer.alloc(xorRowBytes * size);
    const andRowBytes = Math.ceil(size / 32) * 4;
    const andMask = Buffer.alloc(andRowBytes * size);
    for (let y = 0; y < size; y += 1) {
      const row = size - 1 - y;
      for (let x = 0; x < size; x += 1) {
        const marked = pixels[y * size + x] === 1;
        const pixel = row * xorRowBytes + x * 4;
        // B, G, R, A: navy background and gold mark.
        xor[pixel] = marked ? 109 : 43;
        xor[pixel + 1] = marked ? 198 : 26;
        xor[pixel + 2] = marked ? 231 : 10;
        xor[pixel + 3] = 255;
      }
    }

    const imageSize = xor.length + andMask.length;
    const dib = Buffer.alloc(40);
    dib.writeUInt32LE(40, 0);
    dib.writeInt32LE(size, 4);
    dib.writeInt32LE(size * 2, 8);
    dib.writeUInt16LE(1, 12);
    dib.writeUInt16LE(32, 14);
    dib.writeUInt32LE(0, 16);
    dib.writeUInt32LE(imageSize, 20);
    dib.writeUInt32LE(0, 24);
    dib.writeUInt32LE(0, 28);
    dib.writeUInt32LE(0, 32);
    dib.writeUInt32LE(0, 36);
    return { size, data: Buffer.concat([dib, xor, andMask]), xorLength: xor.length, andMaskLength: andMask.length };
  });

  const directory = Buffer.alloc(6);
  directory.writeUInt16LE(0, 0);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(frames.length, 4);
  let offset = directory.length + frames.length * 16;
  const entries = frames.map(({ size, data }, index) => {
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

  const destination = path.resolve(iconPath);
  mkdirSync(path.dirname(destination), { recursive: true });
  writeFileSync(destination, Buffer.concat([directory, ...entries, ...frames.map((frame) => frame.data)]));
  return destination;
}

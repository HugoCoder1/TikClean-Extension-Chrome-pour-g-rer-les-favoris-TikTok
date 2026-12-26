import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const iconsDir = path.resolve(__dirname, "../public/icons");

/** Calcule le CRC32 standard requis par les chunks PNG. */
function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Génère une icône PNG RGBA anti-aliasée pour TikClean :
 * fond arrondi sombre (#121317) + icône signet/coche rose TikClean (#FE2C55) avec accent cyan (#25F4EE).
 */
function renderIconPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const radius = size * 0.24;

  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filtre PNG None

    for (let x = 0; x < size; x += 1) {
      const px = rowStart + 1 + x * 4;
      const nx = (x + 0.5) / size;
      const ny = (y + 0.5) / size;

      // Distance signée au rectangle arrondi du fond.
      const cx = Math.abs(x + 0.5 - size / 2) - (size / 2 - radius);
      const cy = Math.abs(y + 0.5 - size / 2) - (size / 2 - radius);
      const outsideDist =
        Math.hypot(Math.max(cx, 0), Math.max(cy, 0)) +
        Math.min(Math.max(cx, cy), 0) -
        radius;

      if (outsideDist > 0.7) {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
        continue;
      }

      const bgAlpha = Math.max(0, Math.min(1, 0.7 - outsideDist));

      // Fond dégradé sombre élégant.
      let r = Math.round(18 + ny * 12);
      let g = Math.round(19 + ny * 10);
      let b = Math.round(25 + ny * 14);

      // Silhouette de signet (bookmark) centrée.
      const inBookmarkX = nx >= 0.28 && nx <= 0.72;
      const notchY = 0.78 - Math.abs(nx - 0.5) * 0.72;
      const inBookmarkY = ny >= 0.20 && ny <= notchY;

      if (inBookmarkX && inBookmarkY) {
        // Bordure supérieure cyan subtile + corps rose TikClean (#FE2C55).
        if (nx < 0.34 && ny < 0.52) {
          r = 37;
          g = 244;
          b = 238;
        } else {
          r = 254;
          g = 44;
          b = 85;
        }
      }

      // Petite coche blanche au centre du signet (symbolise la multi-sélection).
      const d1 = Math.abs(ny - (0.48 + (nx - 0.44) * 1.0));
      const seg1 = nx >= 0.39 && nx <= 0.48 && d1 < 0.042;
      const d2 = Math.abs(ny - (0.52 - (nx - 0.48) * 1.15));
      const seg2 = nx >= 0.46 && nx <= 0.62 && d2 < 0.042;

      if (seg1 || seg2) {
        r = 255;
        g = 255;
        b = 255;
      }

      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = Math.round(bgAlpha * 255);
    }
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", Buffer.alloc(0))
  ]);
}

mkdirSync(iconsDir, { recursive: true });
for (const size of [16, 32, 48, 128]) {
  writeFileSync(path.join(iconsDir, `icon${size}.png`), renderIconPng(size));
}
console.log("[TikClean] Icônes PNG générées dans public/icons/");


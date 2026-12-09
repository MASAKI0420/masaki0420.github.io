import { PNG } from 'pngjs';

function clampByte(value: number): number {
  if (value < 0) return 0;
  if (value > 255) return 255;
  return Math.round(value);
}

function resizePngRgba(
  srcData: Buffer,
  srcWidth: number,
  srcHeight: number,
  dstWidth: number,
  dstHeight: number
): Buffer {
  const dst = Buffer.alloc(dstWidth * dstHeight * 4);
  const scaleX = srcWidth / dstWidth;
  const scaleY = srcHeight / dstHeight;

  for (let y = 0; y < dstHeight; y++) {
    const fy = (y + 0.5) * scaleY - 0.5;
    const y0 = Math.max(0, Math.min(srcHeight - 1, Math.floor(fy)));
    const y1 = Math.max(0, Math.min(srcHeight - 1, y0 + 1));
    const wy = Math.max(0, Math.min(1, fy - y0));

    for (let x = 0; x < dstWidth; x++) {
      const fx = (x + 0.5) * scaleX - 0.5;
      const x0 = Math.max(0, Math.min(srcWidth - 1, Math.floor(fx)));
      const x1 = Math.max(0, Math.min(srcWidth - 1, x0 + 1));
      const wx = Math.max(0, Math.min(1, fx - x0));

      const i00 = (y0 * srcWidth + x0) * 4;
      const i10 = (y0 * srcWidth + x1) * 4;
      const i01 = (y1 * srcWidth + x0) * 4;
      const i11 = (y1 * srcWidth + x1) * 4;

      const outIdx = (y * dstWidth + x) * 4;
      for (let c = 0; c < 4; c++) {
        const top = srcData[i00 + c] * (1 - wx) + srcData[i10 + c] * wx;
        const bottom = srcData[i01 + c] * (1 - wx) + srcData[i11 + c] * wx;
        dst[outIdx + c] = clampByte(top * (1 - wy) + bottom * wy);
      }
    }
  }

  return dst;
}

function encodeDibEntry(rgba: Buffer, width: number, height: number): Buffer {
  const headerSize = 40;
  const xorSize = width * height * 4;
  const andRowStride = Math.ceil(width / 32) * 4;
  const andSize = andRowStride * height;
  const buf = Buffer.alloc(headerSize + xorSize + andSize);

  buf.writeUInt32LE(headerSize, 0);
  buf.writeInt32LE(width, 4);
  buf.writeInt32LE(height * 2, 8);
  buf.writeUInt16LE(1, 12);
  buf.writeUInt16LE(32, 14);
  buf.writeUInt32LE(0, 16);
  buf.writeUInt32LE(xorSize + andSize, 20);

  let offset = headerSize;
  for (let y = height - 1; y >= 0; y--) {
    for (let x = 0; x < width; x++) {
      const srcIdx = (y * width + x) * 4;
      buf[offset++] = rgba[srcIdx + 2];
      buf[offset++] = rgba[srcIdx + 1];
      buf[offset++] = rgba[srcIdx];
      buf[offset++] = rgba[srcIdx + 3];
    }
  }

  for (let y = height - 1; y >= 0; y--) {
    const rowStart = headerSize + xorSize + (height - 1 - y) * andRowStride;
    for (let x = 0; x < width; x++) {
      const alpha = rgba[(y * width + x) * 4 + 3];
      if (alpha < 128) {
        const byteIdx = rowStart + Math.floor(x / 8);
        const bitPos = 7 - (x % 8);
        buf[byteIdx] |= 1 << bitPos;
      }
    }
  }

  return buf;
}

export function buildIcoFromPngBuffer(pngBuffer: Buffer): Buffer {
  const decoded = PNG.sync.read(pngBuffer);
  const sizes = [16, 32, 48, 64];
  const entries = sizes.map((size) => {
    const resized =
      decoded.width === size && decoded.height === size
        ? decoded.data
        : resizePngRgba(decoded.data, decoded.width, decoded.height, size, size);
    const dib = encodeDibEntry(resized, size, size);
    return { size, dib };
  });

  const headerSize = 6;
  const dirEntrySize = 16;
  const totalDirSize = headerSize + dirEntrySize * entries.length;
  const totalImageSize = entries.reduce((acc, item) => acc + item.dib.length, 0);
  const ico = Buffer.alloc(totalDirSize + totalImageSize);

  ico.writeUInt16LE(0, 0);
  ico.writeUInt16LE(1, 2);
  ico.writeUInt16LE(entries.length, 4);

  let imageOffset = totalDirSize;
  entries.forEach((entry, index) => {
    const dirOffset = headerSize + index * dirEntrySize;
    ico[dirOffset] = entry.size >= 256 ? 0 : entry.size;
    ico[dirOffset + 1] = entry.size >= 256 ? 0 : entry.size;
    ico[dirOffset + 2] = 0;
    ico[dirOffset + 3] = 0;
    ico.writeUInt16LE(1, dirOffset + 4);
    ico.writeUInt16LE(32, dirOffset + 6);
    ico.writeUInt32LE(entry.dib.length, dirOffset + 8);
    ico.writeUInt32LE(imageOffset, dirOffset + 12);

    entry.dib.copy(ico, imageOffset);
    imageOffset += entry.dib.length;
  });

  return ico;
}

/**
 * Extracts the largest valid PNG or 32bpp/24bpp BMP frame from an existing .ico file
 * and returns it as a PNG buffer. Returns null if parsing fails.
 */
export function extractPngFromIcoBuffer(icoBuffer: Buffer): Buffer | null {
  try {
    if (icoBuffer.length < 22) return null;
    const reserved = icoBuffer.readUInt16LE(0);
    const type = icoBuffer.readUInt16LE(2);
    const count = icoBuffer.readUInt16LE(4);
    if (reserved !== 0 || type !== 1 || count <= 0 || count > 32) return null;

    let bestPng: { area: number; buf: Buffer } | null = null;
    let bestBmp: { area: number; slice: Buffer; width: number; height: number } | null = null;

    for (let i = 0; i < count; i++) {
      const dirOff = 6 + i * 16;
      if (dirOff + 16 > icoBuffer.length) break;
      const w = icoBuffer[dirOff] === 0 ? 256 : icoBuffer[dirOff];
      const h = icoBuffer[dirOff + 1] === 0 ? 256 : icoBuffer[dirOff + 1];
      const size = icoBuffer.readUInt32LE(dirOff + 8);
      const offset = icoBuffer.readUInt32LE(dirOff + 12);
      if (offset + size > icoBuffer.length || size < 16) continue;

      const slice = icoBuffer.subarray(offset, offset + size);
      // PNG signature: 89 50 4E 47 0D 0A 1A 0A
      if (
        slice[0] === 0x89 &&
        slice[1] === 0x50 &&
        slice[2] === 0x4e &&
        slice[3] === 0x47
      ) {
        const area = w * h;
        if (!bestPng || area > bestPng.area) {
          bestPng = { area, buf: Buffer.from(slice) };
        }
      } else {
        const biSize = slice.readUInt32LE(0);
        if (biSize === 40) {
          const biBitCount = slice.readUInt16LE(14);
          const biCompression = slice.readUInt32LE(16);
          if (biCompression === 0 && (biBitCount === 32 || biBitCount === 24)) {
            const area = w * h;
            if (!bestBmp || area > bestBmp.area) {
              bestBmp = { area, slice, width: w, height: h };
            }
          }
        }
      }
    }

    if (bestPng) return bestPng.buf;

    if (bestBmp) {
      const { slice, width, height } = bestBmp;
      const biBitCount = slice.readUInt16LE(14);
      const bytesPerPixel = biBitCount / 8;
      const rowStride = Math.ceil((width * bytesPerPixel) / 4) * 4;
      const pixelOffset = 40;
      if (pixelOffset + rowStride * height > slice.length) return null;

      const png = new PNG({ width, height });
      for (let y = 0; y < height; y++) {
        const srcRow = height - 1 - y;
        for (let x = 0; x < width; x++) {
          const srcIdx = pixelOffset + srcRow * rowStride + x * bytesPerPixel;
          const dstIdx = (y * width + x) * 4;
          png.data[dstIdx] = slice[srcIdx + 2];
          png.data[dstIdx + 1] = slice[srcIdx + 1];
          png.data[dstIdx + 2] = slice[srcIdx];
          png.data[dstIdx + 3] = bytesPerPixel === 4 ? slice[srcIdx + 3] : 255;
        }
      }
      return PNG.sync.write(png);
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Creates a clean, deterministic 64x64 geometric app badge PNG when a target site
 * does not provide a usable PNG/ICO favicon.
 */
export function createFallbackIconPng(seedText = 'Web'): Buffer {
  const size = 64;
  const png = new PNG({ width: size, height: size });

  let hash = 0;
  for (let i = 0; i < seedText.length; i++) {
    hash = (hash * 31 + seedText.charCodeAt(i)) >>> 0;
  }

  const palettes: Array<[number, number, number]> = [
    [220, 38, 38],   // Vermilion
    [15, 23, 42],    // Deep Slate
    [37, 99, 235],   // Cobalt
    [5, 150, 105],   // Emerald
    [217, 119, 6],   // Amber
  ];
  const [r, g, b] = palettes[hash % palettes.length];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      // Rounded square mask (radius 14)
      const pad = 4;
      const rad = 14;
      const ix = Math.max(pad + rad, Math.min(size - 1 - pad - rad, x));
      const iy = Math.max(pad + rad, Math.min(size - 1 - pad - rad, y));
      const dx = x - ix;
      const dy = y - iy;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (x < pad || x >= size - pad || y < pad || y >= size - pad || dist > rad) {
        png.data[idx + 3] = 0;
        continue;
      }

      // Inner window frame glyph
      const inInnerFrame =
        x >= 16 && x <= 47 && y >= 18 && y <= 45 &&
        (x <= 18 || x >= 45 || y <= 23 || y >= 43);

      if (inInnerFrame) {
        png.data[idx] = 248;
        png.data[idx + 1] = 250;
        png.data[idx + 2] = 252;
        png.data[idx + 3] = 255;
      } else {
        png.data[idx] = r;
        png.data[idx + 1] = g;
        png.data[idx + 2] = b;
        png.data[idx + 3] = 255;
      }
    }
  }

  return PNG.sync.write(png);
}

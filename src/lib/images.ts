/** Minimal, dependency-free image inspection for uploaded assets.
 *  Reads just the header of PNG / JPEG / WebP to get type and dimensions. */

export interface ImageInfo {
  ext: "png" | "jpg" | "webp";
  mime: string;
  width: number;
  height: number;
}

export const MAX_ASSET_BYTES = 12 * 1024 * 1024; // 12 MB

export function inspectImage(buf: Buffer): ImageInfo | null {
  if (buf.length < 24) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A, IHDR width/height at bytes 16..24
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: "png", mime: "image/png", width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }

  // JPEG: FF D8 ... scan SOF markers
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let off = 2;
    while (off + 9 < buf.length) {
      if (buf[off] !== 0xff) {
        off++;
        continue;
      }
      const marker = buf[off + 1];
      // SOF0..SOF15 (except DHT=C4, DNL=C8, DAC=CC) carry dimensions
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        const height = buf.readUInt16BE(off + 5);
        const width = buf.readUInt16BE(off + 7);
        return { ext: "jpg", mime: "image/jpeg", width, height };
      }
      const len = buf.readUInt16BE(off + 2);
      if (len < 2) break;
      off += 2 + len;
    }
    return { ext: "jpg", mime: "image/jpeg", width: 0, height: 0 };
  }

  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) {
    const fmt = buf.toString("ascii", 12, 16);
    let width = 0;
    let height = 0;
    if (fmt === "VP8 ") {
      width = buf.readUInt16LE(26) & 0x3fff;
      height = buf.readUInt16LE(28) & 0x3fff;
    } else if (fmt === "VP8L") {
      const b = buf.readUInt32LE(21);
      width = (b & 0x3fff) + 1;
      height = ((b >> 14) & 0x3fff) + 1;
    } else if (fmt === "VP8X") {
      width = (buf[24] | (buf[25] << 8) | (buf[26] << 16)) + 1;
      height = (buf[27] | (buf[28] << 8) | (buf[29] << 16)) + 1;
    }
    return { ext: "webp", mime: "image/webp", width, height };
  }

  return null;
}

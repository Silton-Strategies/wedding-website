// Photos in Markdown pages, as ![words about the photo](/photos/name.jpg), are built with the page's
// own settings for loading. A phone fetches a photo only as the guest scrolls near it, so a page with
// many photos opens quickly, and the page keeps each photo's room from the start, so the words below
// don't jump down as photos arrive.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** A photo's width and height from the start of its file, or undefined for a file this can't read. */
export function photoSize(bytes) {
  const b = bytes;
  const u16 = (i) => (b[i] << 8) | b[i + 1];
  const u32 = (i) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
  const le16 = (i) => b[i] | (b[i + 1] << 8);
  const ascii = (i, n) => String.fromCharCode(...b.subarray(i, i + n));
  if (b.length >= 24 && ascii(1, 3) === 'PNG') return { width: u32(16), height: u32(20) };
  if (b.length >= 10 && ascii(0, 3) === 'GIF') return { width: le16(6), height: le16(8) };
  if (b.length >= 25 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    const kind = ascii(12, 4);
    if (b.length < 30 && kind !== 'VP8L') return undefined;
    if (kind === 'VP8 ') return { width: le16(26) & 0x3fff, height: le16(28) & 0x3fff };
    if (kind === 'VP8L') {
      const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (kind === 'VP8X') return { width: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), height: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
    return undefined;
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    // A JPEG names its size in the frame header, after any number of other blocks.
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return undefined;
      const marker = b[i + 1];
      if (marker === 0xff) { i++; continue; }
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: u16(i + 7), height: u16(i + 5) };
      i += 2 + u16(i + 2);
    }
  }
  return undefined;
}

/**
 * The Markdown step that marks each photo of content/photos in a page. A photo named in another case,
 * like /photos/Beach.jpg for beach.jpg, is found the way src/pages/photos/[name].ts finds it.
 */
export function pageImages(photosDir) {
  let names;
  const sizeOf = (src) => {
    const m = /^\/photos\/([^/?#]+)$/.exec(String(src ?? ''));
    if (!m) return undefined;
    let asked;
    try { asked = decodeURIComponent(m[1]); } catch { return undefined; }
    try { names ??= readdirSync(photosDir); } catch { names = []; }
    const same = names.filter((n) => n.toLowerCase() === asked.toLowerCase());
    const name = names.includes(asked) ? asked : same.length === 1 ? same[0] : undefined;
    if (!name) return undefined;
    try { return photoSize(readFileSync(join(photosDir, name))); } catch { return undefined; }
  };
  return {
    name: 'page-images',
    element: {
      filter: ['img'],
      visit(node, ctx) {
        const props = node.properties ?? {};
        if (props.loading == null) ctx.setProperty(node, 'loading', 'lazy');
        if (props.decoding == null) ctx.setProperty(node, 'decoding', 'async');
        const size = props.width == null && props.height == null ? sizeOf(props.src) : undefined;
        if (size?.width > 0 && size?.height > 0) {
          ctx.setProperty(node, 'width', size.width);
          ctx.setProperty(node, 'height', size.height);
        }
      },
    },
  };
}

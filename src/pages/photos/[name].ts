import type { APIRoute } from 'astro';
import { Buffer } from 'node:buffer';

/**
 * Photos from content/photos, shown in Markdown pages as ![words about the photo](/photos/name.jpg).
 * They are built into the Worker rather than served as plain files, so they sit behind the
 * sign-in like every page. Keep them small: see guides/08-photos.md.
 */
// Both cases are listed, because phones and cameras often save photos as .JPG.
const files = import.meta.glob<string>('../../../content/photos/*.{jpg,jpeg,png,webp,avif,gif,JPG,JPEG,PNG,WEBP,AVIF,GIF}', { eager: true, query: '?inline', import: 'default' });
const byName = new Map(Object.entries(files).map(([path, dataUrl]) => [path.split('/').pop()!.toLowerCase(), dataUrl]));

// Each photo is decoded once per running copy of the site, not on every view, to stay inside
// Cloudflare's time limit for one request.
const decoded = new Map<string, { type: string; bytes: Uint8Array; tag: string }>();
function photo(name: string) {
  if (decoded.has(name)) return decoded.get(name);
  const [, type, b64] = /^data:([^;]+);base64,(.*)$/s.exec(byName.get(name) ?? '') ?? [];
  if (!b64) return undefined;
  const bytes = new Uint8Array(Buffer.from(b64, 'base64'));
  const entry = { type, bytes, tag: `"${bytes.length.toString(36)}-${b64.slice(-12).replace(/[^A-Za-z0-9]/g, '')}"` };
  decoded.set(name, entry);
  return entry;
}

export const GET: APIRoute = ({ params, request }) => {
  const p = photo((params.name ?? '').toLowerCase());
  if (!p) return new Response('Not found', { status: 404 });
  // "private" keeps shared caches from storing a photo that sits behind the sign-in.
  const headers = { 'Content-Type': p.type, 'Content-Disposition': 'inline', 'Cache-Control': 'private, max-age=604800', ETag: p.tag };
  if (request.headers.get('If-None-Match') === p.tag) return new Response(null, { status: 304, headers });
  return new Response(p.bytes, { headers });
};

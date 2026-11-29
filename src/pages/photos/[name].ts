import type { APIRoute } from 'astro';
import { Buffer } from 'node:buffer';
import { photoFinder } from '../../lib/pages';

/**
 * Photos from content/photos, shown in Markdown pages as ![words about the photo](/photos/name.jpg).
 * They are built into the Worker rather than served as plain files, so they sit behind the
 * sign-in like every page. Keep them small: see guides/08-photos.md.
 */
// Both cases are listed, because phones and cameras often save photos as .JPG.
const files = import.meta.glob<string>('../../../content/photos/*.{jpg,jpeg,png,webp,avif,gif,JPG,JPEG,PNG,WEBP,AVIF,GIF}', { eager: true, query: '?inline', import: 'default' });
const byName = new Map(Object.entries(files).map(([path, dataUrl]) => [path.split('/').pop()!, dataUrl]));
const find = photoFinder([...byName.keys()]);

// Each photo is decoded once per running copy of the site, not on every view, to stay inside
// Cloudflare's time limit for one request.
const decoded = new Map<string, { type: string; bytes: Uint8Array }>();
function photo(asked: string) {
  const name = find(asked);
  if (!name) return undefined;
  if (decoded.has(name)) return decoded.get(name);
  const [, type, b64] = /^data:([^;]+);base64,(.*)$/s.exec(byName.get(name) ?? '') ?? [];
  if (!b64) return undefined;
  const bytes = new Uint8Array(Buffer.from(b64, 'base64'));
  const entry = { type, bytes };
  decoded.set(name, entry);
  return entry;
}

/**
 * Every signed-in visitor can open every photo here, whichever page shows it, so a photo meant for
 * only some households doesn't belong in content/photos. The middleware lets a signed-in browser keep
 * its own copy for an hour, and signing out clears it.
 */
export const GET: APIRoute = ({ params }) => {
  const p = photo(params.name ?? '');
  if (!p) return new Response('Not found', { status: 404 });
  return new Response(p.bytes, { headers: { 'Content-Type': p.type, 'Content-Disposition': 'inline' } });
};

// Guards for photos in Markdown pages. A phone fetches each one only as the guest scrolls near it, and the
// page keeps each photo's room from the start, so an "Our story" page with many photos opens quickly and
// its words don't jump as photos arrive. Each one fails if the problem comes back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { satteri } from '@astrojs/markdown-satteri';
import astroConfig from '../astro.config.mjs';
import { pageImages, photoSize } from '../scripts/page-images.mjs';

/** A Markdown renderer with the site's own steps, plus any given here. */
async function renderer(...more) {
  const processor = satteri();
  for (const i of astroConfig.integrations ?? []) await i.hooks['astro:config:setup']?.({ config: { markdown: { processor } } });
  processor.options.hastPlugins.push(...more);
  return processor.createRenderer({});
}
const imgOf = (code) => /<img\b[^>]*>/.exec(code)?.[0] ?? '';

test('a photo in a page loads as the guest scrolls to it, with its own width and height', async () => {
  // A made-up photo in a folder of its own, since a host may have deleted every photo of the sample's.
  const photos = mkdtempSync(join(tmpdir(), 'page-photos-'));
  try {
    // The start of a PNG, which is all a photo's size is read from: 600 wide and 400 high.
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 2, 88, 0, 0, 1, 144, 8, 2, 0, 0, 0]);
    writeFileSync(join(photos, 'garden.png'), png);
    const render = await renderer(pageImages(photos));
    for (const src of ['/photos/garden.png', '/photos/GARDEN.PNG']) {
      const img = imgOf((await render.render(`![A garden](${src})\n`, {})).code);
      assert.match(img, /loading="lazy"/, src);
      assert.match(img, /decoding="async"/, src);
      assert.match(img, /width="600"/, src);
      assert.match(img, /height="400"/, src);
    }
  } finally {
    rmSync(photos, { recursive: true, force: true });
  }
});

test('the site\'s own pages mark their photos, with the size of each one in content/photos', async () => {
  const render = await renderer();
  // A photo that isn't in content/photos still loads lazily, without a made-up size.
  const { code } = await render.render('![Elsewhere](/photos/not-there.jpg)\n', {});
  assert.match(code, /loading="lazy"/);
  assert.doesNotMatch(code, /width=/);
  // Each photo this copy has gets its own size, whatever the host named it.
  const folder = new URL('../content/photos/', import.meta.url);
  const sized = (existsSync(folder) ? readdirSync(folder) : []).map((name) => ({ name, size: photoSize(readFileSync(new URL(name, folder))) })).filter((p) => p.size);
  for (const { name, size } of sized) {
    const img = imgOf((await render.render(`![A photo](/photos/${encodeURIComponent(name)})\n`, {})).code);
    assert.match(img, new RegExp(`width="${size.width}"`), name);
    assert.match(img, new RegExp(`height="${size.height}"`), name);
  }
});

test('the photo sizes are read from each kind of file the site shows', () => {
  const bytes = (...parts) => Uint8Array.from(parts.flat());
  const be16 = (n) => [n >> 8, n & 255];
  const le16 = (n) => [n & 255, n >> 8];
  const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
  const gif = bytes(ascii('GIF89a'), le16(640), le16(480), [0, 0]);
  assert.deepEqual(photoSize(gif), { width: 640, height: 480 });
  // A JPEG with an extra block before its frame header.
  const jpeg = bytes([0xff, 0xd8], [0xff, 0xe0], be16(16), Array(14).fill(0), [0xff, 0xc2], be16(17), [8], be16(900), be16(1200), Array(12).fill(0));
  assert.deepEqual(photoSize(jpeg), { width: 1200, height: 900 });
  const webp = (kind, body) => bytes(ascii('RIFF'), [0, 0, 0, 0], ascii('WEBP'), ascii(kind), [0, 0, 0, 0], body);
  assert.deepEqual(photoSize(webp('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, ...le16(800), ...le16(600)])), { width: 800, height: 600 });
  const bits = (800 - 1) | ((600 - 1) << 14);
  assert.deepEqual(photoSize(webp('VP8L', [0x2f, bits & 255, (bits >> 8) & 255, (bits >> 16) & 255, (bits >>> 24) & 255, 0, 0, 0, 0])), { width: 800, height: 600 });
  assert.deepEqual(photoSize(webp('VP8X', [0, 0, 0, 0, 799 & 255, 799 >> 8, 0, 599 & 255, 599 >> 8, 0])), { width: 800, height: 600 });
  assert.equal(photoSize(bytes(ascii('not a photo at all, just words'))), undefined);
});

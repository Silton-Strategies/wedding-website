// Guards for reading an uploaded guest list file that isn't UTF-8: Excel set to English saves Windows-1252,
// which reads right, but Excel set to Hebrew, Greek, Polish or Turkish saves its own code page, which no file
// names. The preview must tell the host to check, so garbled names aren't imported without a word.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

register('./support/astro-hooks.mjs', import.meta.url);
const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema } = await import('../src/lib/db.ts');
const container = await experimental_AstroContainer.create();
const guestListPage = (await import('../src/pages/admin/guest-list.astro')).default;

const slugs = config.events.map((e) => e.slug);
const header = `household_id,person_id,first,last,${slugs.map((s) => s.replace(/-/g, '_')).join(',')}\n`;
const ys = slugs.map(() => 'Y').join(',');
const origin = 'https://x.test';
const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

async function preview(bytes) {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  const body = new FormData();
  body.set('action', 'preview');
  body.set('file', new File([bytes], 'guests.csv', { type: 'text/csv' }));
  const res = await container.renderToResponse(guestListPage, { request: new Request(`${origin}/admin/guest-list/`, { method: 'POST', body }), locals: { session: admin, returnTo: '/admin/guest-list/' } });
  return text(await res.text());
}

test('a sheet saved in another code page is previewed with a line asking the host to check the names', async () => {
  // "דנה,כהן" as Excel on a Hebrew Windows saves "CSV (Comma delimited)", in Windows-1255.
  const hebrew = Buffer.concat([Buffer.from(`${header}H1,H1-1,`, 'ascii'), Buffer.from([0xe3, 0xf0, 0xe4, 0x2c, 0xeb, 0xe4, 0xef]), Buffer.from(`,${ys}\n`, 'ascii')]);
  const page = await preview(hebrew);
  assert.match(page, /This file wasn’t saved as CSV UTF-8/);
  assert.match(page, /one row reads “H1,H1-1,ãðä,ëäï/, 'the host sees a row as it was read, to judge it');
  assert.match(page, /save the sheet again as CSV UTF-8/);
});

test('a UTF-8 sheet gets no such line', async () => {
  const page = await preview(Buffer.from(`${header}H1,H1-1,José,Núñez,${ys}\n`, 'utf8'));
  assert.doesNotMatch(page, /wasn’t saved as CSV UTF-8/);
  assert.match(page, /José Núñez/);
});

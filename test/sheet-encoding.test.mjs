// Guards for reading an uploaded guest list file that isn't UTF-8: Excel set to English saves Windows-1252,
// which reads right, but Excel set to Hebrew, Greek, Polish or Turkish saves its own code page, which no file
// names. The preview must tell the host to check, so garbled names aren't imported without a word.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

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

test('a sheet saved as UTF-16, as Excel’s Unicode Text is, reads with its columns and letters', async () => {
  const sheet = `${header}H1,H1-1,José,Núñez,${ys}\n`;
  const le = Buffer.from(sheet, 'utf16le');
  const be = Buffer.from(le).swap16();
  for (const bytes of [Buffer.concat([Buffer.from([0xff, 0xfe]), le]), le, Buffer.concat([Buffer.from([0xfe, 0xff]), be]), be, Buffer.from(sheet.replace(/,/g, '\t'), 'utf16le')]) {
    const page = await preview(bytes);
    assert.match(page, /José Núñez/);
    assert.doesNotMatch(page, /The sheet has no/);
    assert.doesNotMatch(page, /wasn’t saved as CSV UTF-8/);
  }
});

test('names whose accented letters a wrong encoding garbled stop the import', async () => {
  // Excel for Mac's Comma Separated Values writes "José Núñez" in Mac Roman.
  const macRoman = Buffer.concat([Buffer.from(`${header}H1,H1-1,Jos`, 'ascii'), Buffer.from([0x8e, 0x2c, 0x4e, 0x9c, 0x96]), Buffer.from(`ez,${ys}\n`, 'ascii')]);
  assert.match(await preview(macRoman), /Row 2 has a name whose accented letters came out garbled, like “JosŽ Nœ–ez”/);
  // A UTF-8 file with one stray byte is read as Western European text, which garbles every accented letter.
  const stray = Buffer.concat([Buffer.from(`${header}H1,H1-1,José,Lee,${ys}\nH2,H2-1,Ana,Pe`, 'utf8'), Buffer.from([0xf1]), Buffer.from(`a,${ys}\n`, 'ascii')]);
  assert.match(await preview(stray), /came out garbled, like “JosÃ© Lee”/);
  assert.doesNotMatch(await preview(Buffer.from(`${header}H1,H1-1,Šárka,Žižek,${ys}\nH2,H2-1,Ana,Smith–Jones,${ys}\n`, 'utf8')), /came out garbled/);
});

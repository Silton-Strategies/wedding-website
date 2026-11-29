// Guards for phone numbers through the guest list sheet and the links file. A downloaded sheet opened in
// Excel and saved again turns 442079460000 into 4.42079E+11 and drops the 0 from 02079460000, so the sheet
// marks such numbers as text, an import never saves digits it can't read, and a long list of changed
// details is counted in the preview where the host sees it before Apply. The links file feeds a mail merge,
// so its phone numbers carry no mark. Each fails if a phone number could change without the host seeing it.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db } = await import('../src/lib/db.ts');
const { importGuests, guestListSheet } = await import('../src/lib/admin.ts');
const { readSheet, toCsv } = await import('../src/lib/sheet.ts');
const container = await experimental_AstroContainer.create();
const guestListPage = (await import('../src/pages/admin/guest-list.astro')).default;

const slugs = config.events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const all = slugs.map(() => 'Y');
const origin = 'https://x.test';
const head = ['household_id', 'person_id', 'first', 'last', 'phone', ...slugs.map(col)].join(',');
const sheetOf = (phones) => [head, ...phones.map((ph, i) => [`H${i + 1}`, `H${i + 1}-1`, `Guest${i + 1}`, 'Tester', ph, ...all].join(','))].join('\n');
const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}
const phones = async () => Object.fromEntries((await db().prepare('SELECT id, phone FROM households ORDER BY id').all()).results.map((r) => [r.id, r.phone]));

/** The downloaded sheet as Excel saves it again: a long number in scientific notation, and leading zeros gone. */
const throughExcel = (csv) => csv.split('\r\n').map((line) => line
  .replace(/,'(\d{12,})(?=,)/g, (_, d) => `,${Number(d).toPrecision(6).replace('e+', 'E+')}`)
  .replace(/,'0+(\d+)(?=,)/g, ',$1')
  .replace(/,'(\d+)(?=,)/g, ',$1')).join('\r\n');

test('the guest list sheet marks a phone made only of digits as text, and imports it back unchanged', async () => {
  await site();
  await importGuests(sheetOf(['442079460000', '02079460000', '+1 555-0100', '555-0101']), origin);
  const download = await guestListSheet();
  assert.match(download, /,'442079460000,/);
  assert.match(download, /,'02079460000,/);
  const read = readSheet(download).rows.map((r) => r.cells.phone);
  assert.deepEqual(read, ['442079460000', '02079460000', '+1 555-0100', '555-0101']);
  const p = await importGuests(download, origin, { preview: true });
  assert.deepEqual(p.detailChanges, []);
});

test('a sheet Excel saved again keeps the saved phone numbers, and the preview says which it couldn’t read', async () => {
  await site();
  const saved = Array.from({ length: 30 }, (_, i) => `442079460${String(i).padStart(3, '0')}`);
  saved.push('02079460000');
  await importGuests(sheetOf(saved), origin);
  const before = await phones();
  const mangled = throughExcel(await guestListSheet());
  assert.match(mangled, /4\.42079E\+11/);
  const p = await importGuests(mangled, origin, { preview: true });
  assert.ok(p.problems.some((x) => /30 phone numbers read like 4\.47946E\+11/.test(x)), p.problems.join('\n'));
  assert.ok(!p.detailChanges.some((c) => c.changes.some((x) => x.startsWith('phone'))), 'no phone is shown as changing, since none changes');
  await importGuests(mangled, origin);
  assert.deepEqual(await phones(), before);
});

test('more than 12 households with changed details are counted in the preview, with every line in reach', async () => {
  await site();
  await importGuests(sheetOf(Array.from({ length: 14 }, (_, i) => `555-01${String(i).padStart(2, '0')}`)), origin);
  const body = new FormData();
  body.set('action', 'preview');
  body.set('csv', sheetOf(Array.from({ length: 14 }, (_, i) => `555-02${String(i).padStart(2, '0')}`)));
  const res = await container.renderToResponse(guestListPage, { request: new Request(`${origin}/admin/guest-list/`, { method: 'POST', body }), locals: { session: admin, returnTo: '/admin/guest-list/' } });
  const page = text(await res.text());
  assert.match(page, /Household details change for 14 households: 14 phone numbers/);
  for (let i = 0; i < 14; i++) assert.match(page, new RegExp(`phone from 555-01${String(i).padStart(2, '0')} to 555-02${String(i).padStart(2, '0')}`));
  assert.doesNotMatch(page, /and 2 more/);
});

test('the personal links file keeps phone numbers as typed, and still marks anything that could be a formula', () => {
  const csv = toCsv([['household', 'phone'], ['Pat', '+1 555-0100'], ['Jo', '=HYPERLINK("x")']], { plainPhones: [1] });
  assert.match(csv, /^Pat,\+1 555-0100\r$/m);
  assert.match(csv, /'=HYPERLINK/);
  // Without the option, as in every other download, a phone that starts with + is still kept from Excel's sums.
  assert.match(toCsv([['+1 555-0100']]), /^'\+1 555-0100/);
});

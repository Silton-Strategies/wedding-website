// Guards for what the Guest list page tells the host. On the test site on their own computer, links open only
// there, so the page and every links table say so before a real guest list goes in. A household id change says
// that people signed in stay signed in, Remove asks for the sheet to be changed too, a pasted sheet comes back
// in its box after an error, and the one-time links download looks like the main action. Runs the site's own
// page and code on the local stand-in for D1, and fails if any of these comes back.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const container = await experimental_AstroContainer.create();
const page = (await import('../src/pages/admin/guest-list.astro')).default;

const slugs = config.events.map((e) => e.slug);
const head = ['household_id', 'person_id', 'first', 'last', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const csv = (...rows) => [head, ...rows.map((r) => [...r, ...slugs.map(() => 'Y')].join(','))].join('\n');
const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
async function render(origin, fields) {
  const init = fields ? { method: 'POST', body: Object.entries(fields).reduce((f, [k, v]) => (f.append(k, v), f), new FormData()) } : {};
  const res = await container.renderToResponse(page, { request: new Request(`${origin}/admin/guest-list/`, init), locals: { session: admin, returnTo: '/admin/guest-list/' } });
  return res.text();
}
async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}
const sheet = csv(['H1', 'H1-1', 'Ann', 'Lee'], ['H2', 'H2-1', 'Bo', 'Park']);

test('on the test site on this computer, the page and the new links say the links open only here', async () => {
  for (const origin of ['http://localhost:4321', 'http://127.0.0.1:8787', 'http://[::1]:4321']) {
    await site();
    const plain = text(await render(origin));
    assert.match(plain, /This is the test site on your computer\. Personal links made here start with this computer’s address, so they open only on this computer/, origin);
    assert.match(plain, /Import your real guest list on your live site’s address instead/);
    const preview = await importGuests(sheet, origin, { preview: true });
    const applied = text(await render(origin, { action: 'apply', csv: sheet, plan: preview.plan, token: `t${origin.length}` }));
    assert.match(applied, /These links open only on this computer, because this is the test site\. Don’t send them to guests/, origin);
  }
});

test('on the live site, the page says nothing about a test site', async () => {
  await site();
  const origin = 'https://x.test';
  assert.doesNotMatch(text(await render(origin)), /test site on your computer/);
  const preview = await importGuests(sheet, origin, { preview: true });
  const applied = await render(origin, { action: 'apply', csv: sheet, plan: preview.plan, token: 'live' });
  assert.doesNotMatch(text(applied), /open only on this computer/);
  // The links show once, so their download is a solid button, not small print.
  assert.match(applied, /<a class="download-button" download="personal-links\.csv"/);
  assert.doesNotMatch(applied, /class="note" download="personal-links\.csv"/);
});

test('a household id change says that anyone signed in stays signed in', async () => {
  await site();
  const origin = 'https://x.test';
  const first = await importGuests(sheet, origin, { preview: true });
  await importGuests(sheet, origin, { expectPlan: first.plan });
  const renamed = csv(['H001', 'H1-1', 'Ann', 'Lee'], ['H2', 'H2-1', 'Bo', 'Park']);
  const plain = text(await render(origin, { action: 'preview', csv: renamed }));
  assert.match(plain, /Household H1 \(Ann Lee\) is now household H001/);
  assert.match(plain, /It keeps its personal link, reply and note\. Anyone already signed in with its link stays signed in\./);
  assert.doesNotMatch(plain, /sign back in/);
});

test('the Remove question asks the host to mark the household uninvited in their sheet too', async () => {
  await site();
  const origin = 'https://x.test';
  const first = await importGuests(sheet, origin, { preview: true });
  await importGuests(sheet, origin, { expectPlan: first.plan });
  assert.match(text(await render(origin, { action: 'remove-check', id: 'H1' })), /Also mark their rows uninvited in your sheet/);
});

test('a pasted sheet with a mistake comes back in the paste box, open, so a fix typed there isn’t lost', async () => {
  await site();
  const origin = 'https://x.test';
  const broken = 'household_id,person_id,first,last\nH1,H1-1,Ann,Lee';
  const html = await render(origin, { action: 'preview', box: '1', csv: broken });
  assert.match(text(html), /Fix the sheet before importing/);
  assert.match(html, /<details open[^>]*><summary>Or paste the sheet<\/summary>/);
  assert.match(html, /<textarea id="csv-text" name="csv" rows="6">household_id,person_id,first,last\r?\nH1,H1-1,Ann,Lee<\/textarea>/);
  // A preview that wasn't pasted, like the Check again form's, leaves the box empty.
  assert.match(await render(origin, { action: 'preview', csv: broken }), /<textarea id="csv-text" name="csv" rows="6"><\/textarea>/);
});

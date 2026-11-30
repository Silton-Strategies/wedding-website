// Guards for an Apply page sent again after Delete everything or an Erase: the host was told the guests are
// gone, so an old tab reloaded or a co-host pressing Apply on an older preview must not bring them back with
// their names, contact details and fresh links. Runs the site's own code on the local stand-in for D1, and
// fails if a resent Apply goes through again.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db } = await import('../src/lib/db.ts');
const { importGuests, deleteHousehold, deleteEverything } = await import('../src/lib/admin.ts');
const container = await experimental_AstroContainer.create();
const guestListPage = (await import('../src/pages/admin/guest-list.astro')).default;

const slugs = config.events.map((e) => e.slug);
const header = ['household_id', 'person_id', 'first', 'last', 'email', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const person = (hid, pid, first, last, email = '') => [hid, pid, first, last, email, ...slugs.map(() => 'Y')].join(',');
const sheet = (...rows) => [header, ...rows].join('\n');
const origin = 'https://x.test';
const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}
const households = async () => (await db().prepare('SELECT COUNT(*) AS n FROM households').first()).n;
async function render(fields) {
  const body = Object.entries(fields).reduce((f, [k, v]) => (f.append(k, v), f), new FormData());
  const res = await container.renderToResponse(guestListPage, { request: new Request(`${origin}/admin/guest-list/`, { method: 'POST', body }), locals: { session: admin, returnTo: '/admin/guest-list/' } });
  return text(await res.text());
}

const first = sheet(person('H1', 'H1-1', 'Ann', 'Lee', 'ann@example.com'), person('H2', 'H2-1', 'Cy', 'Park', 'cy@example.com'));

test('the first import’s Apply sent again after Delete everything is refused and the guest list stays empty', async () => {
  await site();
  const preview = await importGuests(first, origin, { preview: true });
  const done = await render({ action: 'apply', csv: first, plan: preview.plan, token: 'first-apply' });
  assert.match(done, /Save these personal links now/);
  await deleteEverything();
  assert.equal(await households(), 0);
  // The links page reloaded, which sends the same Apply form again.
  const again = await render({ action: 'apply', csv: first, plan: preview.plan, token: 'first-apply' });
  assert.doesNotMatch(again, /Save these personal links now/);
  assert.equal(await households(), 0, 'no guest comes back');
  assert.equal((await db().prepare("SELECT COUNT(*) AS n FROM settings WHERE value LIKE '%example.com%'").first()).n, 0);
});

test('an older preview of the first import, never applied, is refused after Delete everything', async () => {
  await site();
  // Two tabs previewed the same sheet. One applied it, then the guest list was deleted after the event.
  const tabA = await importGuests(first, origin, { preview: true });
  const tabB = await importGuests(first, origin, { preview: true });
  assert.equal(tabA.plan, tabB.plan);
  await importGuests(first, origin, { expectPlan: tabA.plan, token: 'tab-a' });
  await deleteEverything();
  const late = await importGuests(first, origin, { expectPlan: tabB.plan, token: 'tab-b' });
  assert.equal(late.refused, 'changed');
  assert.equal(await households(), 0);
});

test('an Apply sent again after a later Apply and an Erase doesn’t bring the erased household back', async () => {
  await site();
  await importGuests(first, origin);
  // A late household added with a one-row sheet, then an unrelated Apply.
  const late = sheet(person('H3', 'H3-1', 'Di', 'Moreau', 'di@example.com'));
  const lateView = await importGuests(late, origin, { preview: true });
  await importGuests(late, origin, { expectPlan: lateView.plan, token: 'late' });
  const other = sheet(person('H1', 'H1-1', 'Ann', 'Lee', 'ann.lee@example.com'));
  const otherView = await importGuests(other, origin, { preview: true });
  await importGuests(other, origin, { expectPlan: otherView.plan, token: 'other' });
  // That guest asks to be erased.
  await deleteHousehold('H3');
  const again = await importGuests(late, origin, { expectPlan: lateView.plan, token: 'late' });
  assert.ok(again.refused, 'the resent Apply is refused');
  assert.equal(await db().prepare("SELECT id FROM households WHERE id = 'H3'").first(), null);
});

test('a preview made before an Erase is refused, even when it was never applied', async () => {
  await site();
  await importGuests(first, origin);
  const late = sheet(person('H3', 'H3-1', 'Di', 'Moreau', 'di@example.com'));
  const tabA = await importGuests(late, origin, { preview: true });
  const tabB = await importGuests(late, origin, { preview: true });
  await importGuests(late, origin, { expectPlan: tabA.plan, token: 'tab-a' });
  await deleteHousehold('H3');
  const stale = await importGuests(late, origin, { expectPlan: tabB.plan, token: 'tab-b' });
  assert.equal(stale.refused, 'changed');
  assert.equal(await db().prepare("SELECT id FROM households WHERE id = 'H3'").first(), null);
});

test('a fresh preview after Delete everything still applies', async () => {
  await site();
  await importGuests(first, origin);
  await deleteEverything();
  const view = await importGuests(first, origin, { preview: true });
  const done = await importGuests(first, origin, { expectPlan: view.plan, token: 'after' });
  assert.equal(done.refused, undefined);
  assert.equal(await households(), 2);
});

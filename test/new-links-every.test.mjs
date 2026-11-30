// Guards for replacing personal links on the guest list page. "New links for every household" is the way back
// when the links file was seen by someone else, so it must reach households that already opened their links,
// and only once. Every new-link answer, single or bulk, must refuse a household whose link changed after the
// question was shown, so a link a co-host just made and sent keeps working. Runs the site's own page on the
// local stand-in for D1.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db } = await import('../src/lib/db.ts');
const { importGuests, newLink } = await import('../src/lib/admin.ts');
const container = await experimental_AstroContainer.create();
const guestListPage = (await import('../src/pages/admin/guest-list.astro')).default;

const slugs = config.events.map((e) => e.slug);
const head = ['household_id', 'person_id', 'first', 'last', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const sheet = (...rows) => [head, ...rows.map((r) => [...r, ...slugs.map(() => 'Y')].join(','))].join('\n');
const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const post = async (fields) => {
  const body = new FormData();
  for (const [k, v] of fields) body.append(k, v);
  const res = await container.renderToResponse(guestListPage, { request: new Request('https://x.test/admin/guest-list/', { method: 'POST', body }), locals: { session: admin, returnTo: '/admin/guest-list/' } });
  return res.text();
};
/** The hidden fields of the form that sends `action`, as the browser would send them. */
const formFor = (html, action) => {
  const form = html.split('<form').find((f) => f.includes(`name="action" value="${action}"`));
  assert.ok(form, `a form for ${action}`);
  return [...form.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1], m[2]]);
};
const hashes = async () => Object.fromEntries((await db().prepare('SELECT id, code_hash FROM households ORDER BY id').all()).results.map((h) => [h.id, h.code_hash]));

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  await importGuests(sheet(['H1', 'H1-1', 'Ann', 'Lee'], ['H2', 'H2-1', 'Bo', 'Ma'], ['H3', 'H3-1', 'Cy', 'Ng']), 'https://x.test');
  // H1 and H2 have opened their links, so the unopened-only button would skip them.
  await db().prepare("UPDATE households SET opened_at = datetime('now') WHERE id IN ('H1', 'H2')").run();
}

test('New links for every household replaces opened links too, shows them once, and a refresh changes nothing', async () => {
  await site();
  const asked = await post([['action', 'every-check']]);
  assert.match(text(asked), /Make new links for all 3 households\?/);
  assert.match(text(asked), /including links households already opened/);
  const fields = formFor(asked, 'every');
  assert.deepEqual(fields.filter(([k]) => k === 'household').map(([, v]) => v).sort(), ['H1', 'H2', 'H3']);
  assert.ok(fields.some(([k, v]) => k === 'token' && v));
  const before = await hashes();

  const made = await post(fields);
  assert.match(text(made), /3 new personal links/);
  assert.match(made, /download="personal-links\.csv"/);
  const after = await hashes();
  for (const id of ['H1', 'H2', 'H3']) assert.notEqual(after[id], before[id], `${id} has a new link, opened or not`);
  const opened = await db().prepare("SELECT COUNT(*) AS n FROM households WHERE opened_at IS NOT NULL").first();
  assert.equal(opened.n, 0, 'every household shows as not opened until its new link is opened');

  assert.match(text(await post(fields)), /These new links were made already, so nothing changed this time/);
  assert.deepEqual(await hashes(), after, 'the links just shown still work');
});

test('New links for every household leaves a household whose link changed after the question', async () => {
  await site();
  const fields = formFor(await post([['action', 'every-check']]), 'every');
  // A co-host makes H2 a new link and sends it before the first host confirms.
  const sent = await newLink('H2', 'https://x.test');
  assert.ok(sent);
  const coHost = (await hashes()).H2;
  const made = text(await post(fields));
  assert.match(made, /2 new personal links/);
  assert.match(made, /1 household changed since you asked/);
  assert.equal((await hashes()).H2, coHost, 'the link the co-host sent keeps working');
});

test('New links for households that haven’t opened theirs leaves a household whose link changed after the question', async () => {
  await site();
  const fields = formFor(await post([['action', 'unopened-check']]), 'unopened');
  assert.deepEqual(fields.filter(([k]) => k === 'household').map(([, v]) => v), ['H3']);
  const sent = await newLink('H3', 'https://x.test');
  assert.ok(sent);
  const coHost = (await hashes()).H3;
  const made = text(await post(fields));
  assert.match(made, /0 new personal links/);
  assert.match(made, /its link changed since you asked, so it keeps the link it has/);
  assert.equal((await hashes()).H3, coHost);
});

test('a single New link answered after a co-host already made one is refused, and their link keeps working', async () => {
  await site();
  const fields = formFor(await post([['action', 'link-check'], ['id', 'H1']]), 'link');
  assert.ok(fields.some(([k, v]) => k === 'mark' && v), 'the question carries what it was about');
  // The second host answered the same message first.
  const other = formFor(await post([['action', 'link-check'], ['id', 'H1']]), 'link');
  assert.match(await post(other), /id="single-link"/);
  const theirs = (await hashes()).H1;
  const late = text(await post(fields));
  assert.match(late, /That household changed since you asked, so no new link was made/);
  assert.doesNotMatch(late, /New personal link for/);
  assert.equal((await hashes()).H1, theirs);
});

test('the Guest list page offers New links for every household', async () => {
  await site();
  const page = text(await post([['action', 'nothing']]));
  assert.match(page, /Links file seen by someone else\?/);
  assert.match(page, /New links for every household/);
});

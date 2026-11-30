// Guards for erasing one person when a guest asks to have their details deleted: the people an import took off,
// and the guests they named, are listed on the guest list page, and Erase for one person deletes them, their
// answers and their named guests while the rest of the household stays. Runs the site's own page and code on
// the local stand-in for D1, and fails if a removed person or a guest's name is kept where the host can't see it.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db, loadHousehold } = await import('../src/lib/db.ts');
const { saveHouseholdReply } = await import('../src/lib/rsvp.ts');
const { importGuests, erasePerson, personMark } = await import('../src/lib/admin.ts');
const container = await experimental_AstroContainer.create();
const guestListPage = (await import('../src/pages/admin/guest-list.astro')).default;

const slugs = config.events.map((e) => e.slug);
const head = ['household_id', 'person_id', 'first', 'last', 'plus_ones_allowed', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const sheet = (...rows) => [head, ...rows.map((r) => [...r, ...slugs.map(() => 'Y')].join(','))].join('\n');
const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
const render = async (fields) => {
  const init = fields ? { method: 'POST', body: Object.entries(fields).reduce((f, [k, v]) => (f.append(k, v), f), new FormData()) } : {};
  return (await container.renderToResponse(guestListPage, { request: new Request('https://x.test/admin/guest-list/', init), locals: { session: admin, returnTo: '/admin/guest-list/' } })).text();
};
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const count = async (sql) => (await db().prepare(sql).first()).n;
const apply = async (csv) => {
  const p = await importGuests(csv, 'https://x.test', { preview: true });
  assert.deepEqual(p.blockers, []);
  await importGuests(csv, 'https://x.test', { expectPlan: p.plan });
};

/** Ann and Bo Lee are invited. Ann says yes to everything, names Gus Guest, and writes the household's note. */
async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  await apply(sheet(['H1', 'H1-1', 'Ann', 'Lee', 1], ['H1', 'H1-2', 'Bo', 'Lee', 0]));
  const h = await loadHousehold('H1');
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  f.set('by', 'H1-1');
  for (const s of slugs) { f.set(`a:H1-1:${s}`, 'yes'); f.set(`a:H1-2:${s}`, 'no'); }
  f.set('bring:H1-1:1', 'yes');
  f.set('plus:H1-1:1', 'Gus Guest');
  f.set('note', 'Ann will bring the cake');
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, []);
}

test('people an import took off, and their named guests, are listed and can be erased with their answers', async () => {
  await site();
  await apply(sheet(['H1', 'H1-2', 'Bo', 'Lee', 0]));
  const listed = text(await render());
  assert.match(listed, /People taken off the guest list \(2\)/);
  assert.match(listed, /Ann Lee \(Bo Lee\)/);
  assert.match(listed, /Gus Guest \(the guest Ann Lee named, Bo Lee\)/);

  assert.match(text(await render({ action: 'erase-person-check', person: 'H1-1' })), /Erase Ann Lee for good\? This deletes Ann Lee and every answer they gave, with the guest they named \(Gus Guest\)/);
  assert.equal(await count("SELECT COUNT(*) AS n FROM people WHERE id = 'H1-1'"), 1, 'the question changes nothing');
  const done = text(await render({ action: 'erase-person', person: 'H1-1', mark: await personMark('H1-1'), token: 'erase-h1-1' }));
  assert.match(done, /Erased Ann Lee for good, with the guest they named and every answer they gave/);
  assert.equal(await count("SELECT COUNT(*) AS n FROM people WHERE id IN ('H1-1', 'H1-1-g1')"), 0);
  assert.equal(await count("SELECT COUNT(*) AS n FROM replies WHERE person_id IN ('H1-1', 'H1-1-g1')"), 0);
  assert.equal(await count("SELECT COUNT(*) AS n FROM invitations WHERE person_id = 'H1-1'"), 0);
  assert.equal(await count("SELECT COUNT(*) AS n FROM households WHERE note IS NOT NULL"), 0, 'the note Ann wrote goes with her');
  assert.equal(await count("SELECT COUNT(*) AS n FROM replies WHERE person_id = 'H1-2'"), slugs.length, 'Bo’s answers stay');
  assert.doesNotMatch(text(await render()), /People taken off the guest list/);
});

test('one person still invited can be erased from the household’s Erase question, and its made name stops naming them', async () => {
  await site();
  const ask = text(await render({ action: 'erase-check', id: 'H1' }));
  assert.match(ask, /Or erase one person only/);
  assert.match(ask, /Gus Guest, the guest Ann Lee named/);
  const r = await erasePerson('H1-1');
  assert.ok('erased' in r && r.erased.noteCleared);
  const h = await db().prepare("SELECT name, needs_reconfirm FROM households WHERE id = 'H1'").first();
  assert.equal(h.name, 'Bo Lee');
  assert.equal(h.needs_reconfirm, 1);
  assert.equal(await count("SELECT COUNT(*) AS n FROM people WHERE household_id = 'H1'"), 1);
});

test('a named guest can be erased alone, and the last person named in a household is left to Erase for the household', async () => {
  await site();
  assert.ok('erased' in (await erasePerson('H1-1-g1')));
  assert.equal(await count("SELECT COUNT(*) AS n FROM people WHERE id = 'H1-1-g1'"), 0);
  assert.equal(await count("SELECT COUNT(*) AS n FROM replies WHERE person_id = 'H1-1-g1'"), 0);
  assert.equal(await count("SELECT COUNT(*) AS n FROM replies WHERE person_id = 'H1-1'"), slugs.length, 'Ann’s own answers stay');
  assert.ok('erased' in (await erasePerson('H1-2')));
  assert.deepEqual(await erasePerson('H1-1'), { refused: 'last' });
  assert.equal(await count("SELECT COUNT(*) AS n FROM people WHERE id = 'H1-1'"), 1);
});

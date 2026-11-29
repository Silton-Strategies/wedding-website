// Guards for where a household's reply stands on the Replies page and in households.csv: a household that
// replied but still has a question open, because a resize cleared some numbers or someone was added after it
// answered, reads Needs to finish, the same test its own page uses to ask it to finish. Each runs the site's own
// code on the local stand-in for D1, and fails if such a household reads as Coming or Partly again.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, loadHousehold } = await import('../src/lib/db.ts');
const { saveHouseholdReply, householdAnswered } = await import('../src/lib/rsvp.ts');
const { importGuests, summary, householdStatuses } = await import('../src/lib/admin.ts');
const { GET: exportCsv } = await import('../src/pages/admin/export/[kind].csv.ts');
const { readSheet } = await import('../src/lib/sheet.ts');
const container = await experimental_AstroContainer.create();
const repliesPage = (await import('../src/pages/admin/index.astro')).default;

const events = config.events;
const slugs = events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const all = slugs.map(() => 'Y');
const header = ['household_id', 'person_id', 'household_name', 'first', 'last', 'adult_or_child', 'family_size', 'children', ...slugs.map(col)].join(',');
const person = (hid, pid, first, last) => [hid, pid, '', first, last, 'adult', '', '', ...all].join(',');
const family = (hid, last, size, kids) => [hid, '', '', '', last, 'adult', size, kids, ...all].join(',');
const sheet = (...rows) => [header, ...rows].join('\n');
const origin = 'https://x.test';
const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}
async function apply(csv) {
  const preview = await importGuests(csv, origin, { preview: true });
  assert.deepEqual(preview.blockers, []);
  await importGuests(csv, origin, { expectPlan: preview.plan });
}
async function save(hid, fill) {
  const h = await loadHousehold(hid);
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  fill(f, h);
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, []);
}
const status = async (hid) => householdStatuses(await summary()).get(hid);
const answered = async (hid) => householdAnswered({ ...(await loadHousehold(hid)), events });
async function csvReply(hid) {
  // Read the way the site reads a sheet, since a household name like "Ann, Bo and Sam Marlow" is quoted.
  const { columns, rows } = readSheet(await (await exportCsv({ params: { kind: 'households' } })).text());
  return rows.find((r) => r.cells[columns[0]] === hid)?.cells.reply;
}

test('a counted family whose resize cleared some numbers reads Needs to finish, on the page and in the file', async () => {
  if (slugs.length < 2) return;
  await site();
  await apply(sheet(family('H104', 'Osei', 5, 2)));
  // Three adults are coming to the second event, which two adult places can't hold once the family is 4.
  await save('H104', (f) => slugs.forEach((s, i) => { f.set(`n:${s}:adults`, i === 1 ? '3' : '2'); f.set(`n:${s}:children`, i === 1 ? '0' : '2'); }));
  assert.equal(await status('H104'), 'Partly', 'two children stay home from the second event');
  await apply(sheet(family('H104', 'Osei', 4, 2)));
  assert.equal(await answered('H104'), false, 'the family’s own page asks it to finish');
  assert.equal(await status('H104'), 'Needs to finish');
  assert.equal(await csvReply('H104'), 'Needs to finish');
  const res = await container.renderToResponse(repliesPage, { request: new Request(`${origin}/admin/`), locals: { session: admin, returnTo: '/admin/' } });
  assert.match(text(await res.text()), /The Osei family [^<]*?Needs to finish/);
});

test('a household with someone added after it replied reads Needs to finish, not Partly', async () => {
  await site();
  await apply(sheet(person('M', 'M-1', 'Ann', 'Marlow'), person('M', 'M-2', 'Bo', 'Marlow')));
  await save('M', (f, h) => {
    f.set('by', 'M-1');
    for (const p of h.people) for (const s of slugs) f.set(`a:${p.id}:${s}`, p.id === 'M-1' ? 'yes' : 'no');
  });
  assert.equal(await status('M'), 'Partly');
  await apply(sheet(person('M', 'M-1', 'Ann', 'Marlow'), person('M', 'M-2', 'Bo', 'Marlow'), person('M', 'M-3', 'Sam', 'Marlow')));
  assert.equal(await answered('M'), false);
  assert.equal(await status('M'), 'Needs to finish');
  assert.equal(await csvReply('M'), 'Needs to finish');
  // Once they answer for Sam, it is where it was.
  await save('M', (f, h) => {
    f.set('by', 'M-1');
    for (const p of h.people) for (const s of slugs) f.set(`a:${p.id}:${s}`, p.id === 'M-1' ? 'yes' : 'no');
  });
  assert.equal(await status('M'), 'Partly');
});

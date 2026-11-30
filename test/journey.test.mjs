// Guards for what guests are told and what hosts count: accommodations a guest describes, guests
// someone brings with or without a name, the wording of a too-big headcount, the import preview's
// names, and layout rules that keep large text readable on a phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';
import { theEvent } from './support/event-words.mjs';

const { ensureSchema, db, loadHousehold, setSetting } = await import('../src/lib/db.ts');
const { saveHouseholdReply, saveOpenReply, replyLines, ACCESS_FLAG, accessDetail } = await import('../src/lib/rsvp.ts');
const { importGuests, summary } = await import('../src/lib/admin.ts');
const { GET: exportCsv } = await import('../src/pages/admin/export/[kind].csv.ts');

const slugs = config.events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const header = ['household_id', 'person_id', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', ...slugs.map(col)].join(',');
const row = (...cells) => cells.join(',');
const all = slugs.map(() => 'Y');
const [first, second] = slugs;

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}
async function household(id) {
  const h = await loadHousehold(id);
  return h;
}
/** A reply from Pat, who may bring `plusOnes` guests: yes to the first event, no to the rest. */
function patSays(h, extra = {}) {
  const f = new FormData();
  f.set('by', 'H1-1');
  f.set('rev', h.household.rev ?? '');
  slugs.forEach((s, i) => f.set(`a:H1-1:${s}`, i === 0 ? 'yes' : 'no'));
  for (const [k, v] of Object.entries(extra)) f.set(k, v);
  return f;
}
const csv = async (kind) => (await exportCsv({ params: { kind } })).text();
const countFor = (s, slug) => s.counts.find((c) => c.slug === slug);

test('a guest who ticks the accommodations box can say what they need, and the host sees it', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', 'Pat', 'Tester', 'adult', 0, ...all)].join('\n'), 'https://x.test');
  let h = await household('H1');
  assert.deepEqual(await saveHouseholdReply(h.household, h.people, h.invitations, patSays(h, { access: 'yes', access_detail: 'Nut allergy' })), { missing: [] });
  h = await household('H1');
  assert.equal(h.household.access_note, 'Nut allergy');
  assert.match(await csv(first), /Nut allergy/);
  assert.match(await csv('households'), /Nut allergy/);

  // A ticked box with nothing typed still tells the host to ask, and the box comes back empty.
  await saveHouseholdReply(h.household, h.people, h.invitations, patSays(h, { access: 'yes' }));
  h = await household('H1');
  assert.equal(h.household.access_note, ACCESS_FLAG);
  assert.equal(accessDetail(h.household.access_note), '');
  assert.equal(accessDetail('Dietary or accessibility need'), '');

  // Without JavaScript the words box shows on its own, so words typed without the tick still count.
  await saveHouseholdReply(h.household, h.people, h.invitations, patSays(h, { access_detail: 'Step-free seat' }));
  h = await household('H1');
  assert.equal(h.household.access_note, 'Step-free seat');
});

test('a shared-password reply keeps what the guest needs', async () => {
  await site();
  const f = new FormData();
  for (const [k, v] of Object.entries({ attending: 'yes', name: 'Robin Example', email: 'robin@example.com', adults: '2', access: 'yes', access_detail: 'Wheelchair space' })) f.set(k, v);
  assert.equal((await saveOpenReply(f)).created, true);
  const s = await summary();
  assert.equal(s.open[0].access_note, 'Wheelchair space');
  assert.match(await csv('open'), /Wheelchair space/);
});

test('a guest whose name isn’t known yet is still counted, only at the events the host says yes to', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', 'Pat', 'Tester', 'adult', 1, ...all)].join('\n'), 'https://x.test');
  const h = await household('H1');
  assert.deepEqual(await saveHouseholdReply(h.household, h.people, h.invitations, patSays(h, { 'bring:H1-1:1': 'yes', 'plus:H1-1:1': '' })), { missing: [] });
  const s = await summary();
  assert.equal(countFor(s, first).yesAdults, 2);
  for (const slug of slugs.slice(1)) assert.equal(countFor(s, slug).yesAdults, 0);
  // The guest gets a reply only for the events the host says yes to, and no "no" anywhere else.
  assert.deepEqual((await db().prepare("SELECT event, attending FROM replies WHERE person_id = 'H1-1-g1'").all()).results.map((r) => [r.event, r.attending]), [[first, 1]]);
  // The event list names the guest by who brings them.
  assert.match(await csv(first), /Pat’s guest \(name not given yet\)/);
  // The thank-you page says so too, to someone answering only for themselves.
  const again = await household('H1');
  const lines = replyLines(config.events, again.people, again.invitations, again.replies, false);
  assert.equal(lines[0].text, 'You and your guest are coming');
  // A site may have only one event.
  if (second) assert.equal(lines[1].text, 'You’re not coming');
});

test('saying no to a guest adds nobody, even with a name left in the box', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', 'Pat', 'Tester', 'adult', 1, ...all)].join('\n'), 'https://x.test');
  const h = await household('H1');
  await saveHouseholdReply(h.household, h.people, h.invitations, patSays(h, { 'bring:H1-1:1': 'no', 'plus:H1-1:1': 'Rowan Example' }));
  assert.equal(countFor(await summary(), first).yesAdults, 1);
  assert.equal(await db().prepare('SELECT COUNT(*) AS n FROM people WHERE plus_one_of IS NOT NULL').first('n'), 0);
});

test('the guest question needs an answer once the host is coming, and the guest limit holds', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', 'Pat', 'Tester', 'adult', 1, ...all)].join('\n'), 'https://x.test');
  const h = await household('H1');
  const r = await saveHouseholdReply(h.household, h.people, h.invitations, patSays(h));
  assert.deepEqual(r.missing, ['whether you’re bringing a guest']);
  // A name typed without the yes or no counts as a yes, and a guest beyond the limit is ignored.
  await saveHouseholdReply(h.household, h.people, h.invitations, patSays(h, { 'plus:H1-1:1': 'Rowan Example', 'bring:H1-1:2': 'yes', 'plus:H1-1:2': 'Extra Person' }));
  assert.equal(countFor(await summary(), first).yesAdults, 2);
  const names = (await db().prepare('SELECT first FROM people WHERE plus_one_of IS NOT NULL').all()).results.map((x) => x.first);
  assert.deepEqual(names, ['Rowan Example']);
});

test('a second guest is asked about only after a yes to the first', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', 'Pat', 'Tester', 'adult', 2, ...all)].join('\n'), 'https://x.test');
  const h = await household('H1');
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, patSays(h, { 'bring:H1-1:1': 'no' }))).missing, []);
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, patSays(h, { 'bring:H1-1:1': 'yes' }))).missing, ['whether you’re bringing another guest']);
});

test('a family listed by size that types too big a number is told the limit', async () => {
  await site();
  const head = ['household_id', 'person_id', 'first', 'last', 'adult_or_child', 'family_size', 'children', ...slugs.map(col)].join(',');
  await importGuests([head, row('F1', '', '', 'Okafor', '', 4, 2, ...all)].join('\n'), 'https://x.test');
  const h = await household('F1');
  const f = new FormData();
  slugs.forEach((s) => f.set(`n:${s}`, '2'));
  f.set(`n:${first}`, '9');
  const { title } = config.events.find((e) => e.slug === first);
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, [`a number from 0 to 4 for ${theEvent(title)}`]);
  f.set(`n:${first}`, '');
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, [`how many are coming to ${theEvent(title)}`]);
});

test('the shared-password form names every field its message lists', async () => {
  await site();
  const f = new FormData();
  for (const [k, v] of Object.entries({ attending: 'yes', name: 'Robin', email: 'robin@', adults: '0', children: '0' })) f.set(k, v);
  const r = await saveOpenReply(f);
  assert.ok(r.invalid.includes('email'));
  assert.ok(r.invalid.includes('adults'));
});

test('a household sees its saved reply after replies close', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', 'Pat', 'Tester', 'adult', 0, ...all), row('H1', 'H1-2', 'Sam', 'Tester', 'adult', 0, ...all)].join('\n'), 'https://x.test');
  let h = await household('H1');
  const f = new FormData();
  f.set('by', 'H1-1');
  for (const s of slugs) { f.set(`a:H1-1:${s}`, 'yes'); f.set(`a:H1-2:${s}`, s === first ? 'yes' : 'no'); }
  await saveHouseholdReply(h.household, h.people, h.invitations, f);
  await setSetting('rsvp_closed', '1');
  // A later change is refused, and what was saved is still there to show.
  h = await household('H1');
  const late = new FormData();
  late.set('by', 'H1-1');
  late.set('rev', h.household.rev);
  for (const s of slugs) { late.set(`a:H1-1:${s}`, 'no'); late.set(`a:H1-2:${s}`, 'no'); }
  assert.equal((await saveHouseholdReply(h.household, h.people, h.invitations, late)).stale, 'closed');
  h = await household('H1');
  const lines = replyLines(config.events, h.people, h.invitations, h.replies, false);
  assert.equal(lines[0].text, 'Pat and Sam');
  if (second) assert.equal(lines[1].text, 'Pat');
  // The page tells the household its change wasn't saved and shows this summary while replies are closed.
  const page = readFileSync(new URL('../src/pages/rsvp.astro', import.meta.url), 'utf8');
  assert.match(page, /if \(result\.stale === 'closed'\) closedOnSend\(posted\)/);
  assert.match(page, /Astro\.response\.status = 409/);
  assert.match(page, /your change wasn’t saved/);
  assert.match(page, /\{!open && session\.r !== 'admin' && \([\s\S]*?summaryLines\.map/);
});

test('the import preview names the people it takes off and the new households', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', 'Pat', 'Tester', 'adult', 0, ...all), row('H1', 'H1-2', 'Sam', 'Tester', 'adult', 0, ...all)].join('\n'), 'https://x.test');
  const r = await importGuests([header, row('H1', 'H1-1', 'Pat', 'Tester', 'adult', 0, ...all), row('H2', 'H2-1', 'Lee', 'Other', 'adult', 0, ...all)].join('\n'), 'https://x.test', { preview: true });
  assert.deepEqual(r.removedNames, ['Sam Tester (household H1)']);
  assert.deepEqual(r.addedNames, ['Lee Other']);
  assert.ok(r.problems.some((p) => p.includes('Sam Tester')));
});

test('large text on a phone is never cut off by the frame or the card', () => {
  const read = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
  const frame = read('components/Frame.astro');
  // Each corner size, which sets the frame's padding, stops growing at a px size.
  for (const size of ['sm', 'md', 'lg']) assert.match(frame, new RegExp(`\\.frame--${size} \\{ --corner: var\\(--frame-corner, min\\([\\d.]+rem, \\d+px\\)\\); \\}`));
  for (const p of ['components/Door.astro', 'pages/index.astro']) {
    const s = read(p);
    assert.doesNotMatch(s, /--frame-corner: [\d.]+rem;/, `${p} sets a corner that grows with text`);
    assert.doesNotMatch(s, /overflow-wrap: anywhere|hyphens: auto/, `${p} lets names break mid-word`);
  }
  // The headcount's plus and minus stop growing at a tap's size, so the row fits a phone at 200% text.
  const rsvp = read('pages/rsvp.astro');
  assert.match(rsvp, /\.counter__row \{ display: grid; grid-template-columns: min\(2\.75rem, 44px\) minmax\(2rem, 1fr\) min\(2\.75rem, 44px\);/);
  assert.match(rsvp, /\.counter__btn \{[^}]*width: min\(2\.75rem, 44px\); height: min\(2\.75rem, 44px\);/);
  // On a phone, an admin card's column names never take more than about half its width.
  assert.match(read('pages/admin/index.astro'), /grid-template-columns: minmax\(0, min\(8\.5rem, 45%\)\) minmax\(0, 1fr\)/);
  assert.doesNotMatch(read('components/EventCard.astro'), /overflow: hidden/);
  assert.doesNotMatch(read('components/SiteHeader.astro'), /text-overflow: ellipsis/);
});

// Guards for the admin pages' words and names: every table has a name a screen reader announces, the
// column for dietary and access needs is never called "accommodations", which many hosts and vendors read
// as lodging, and the erase and import messages say what really happened. Runs the site's own pages and
// code on the local stand-in for D1, and fails if any of these comes back.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db, loadHousehold } = await import('../src/lib/db.ts');
const { saveHouseholdReply } = await import('../src/lib/rsvp.ts');
const { importGuests, personMark } = await import('../src/lib/admin.ts');
const { GET: exportCsv } = await import('../src/pages/admin/export/[kind].csv.ts');
const container = await experimental_AstroContainer.create();
const guestListPage = (await import('../src/pages/admin/guest-list.astro')).default;
const repliesPage = (await import('../src/pages/admin/index.astro')).default;

const slugs = config.events.map((e) => e.slug);
const head = ['household_id', 'person_id', 'first', 'last', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const csv = [head, ...[['H1', 'H1-1', 'Ann', 'Lee'], ['H1', 'H1-2', 'Bo', 'Lee'], ['H2', 'H2-1', 'Cy', 'Park']].map((r) => [...r, ...slugs.map(() => 'Y')].join(','))].join('\n');
const origin = 'https://x.test';
const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
async function render(page, path, fields) {
  const init = fields ? { method: 'POST', body: Object.entries(fields).reduce((f, [k, v]) => (f.append(k, v), f), new FormData()) } : {};
  const res = await container.renderToResponse(page, { request: new Request(`${origin}${path}`, init), locals: { session: admin, returnTo: path } });
  return res.text();
}

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}

/** Each table's name: the text of the element its aria-labelledby points to, or its aria-label. */
function tableNames(html) {
  return [...html.matchAll(/<table\b[^>]*>/g)].map(([tag]) => {
    const label = /aria-label="([^"]+)"/.exec(tag)?.[1];
    if (label) return label;
    const id = /aria-labelledby="([^"]+)"/.exec(tag)?.[1];
    const named = id && new RegExp(`<([a-z0-9]+)\\b[^>]*\\bid="${id}"[^>]*>([\\s\\S]*?)</\\1>`).exec(html);
    return named ? text(named[2]).trim() : '';
  });
}

test('every table on the admin pages has a name, taken from the heading above it', async () => {
  await site();
  await db().prepare("INSERT INTO open_replies (id, name, email, attending, adults, created_at) VALUES ('o1', 'Riley Testperson', 'riley@example.com', 1, 1, '2026-05-01 14:00:00')").run();
  const preview = await importGuests(csv, origin, { preview: true });
  const applied = await render(guestListPage, '/admin/guest-list/', { action: 'apply', csv, plan: preview.plan, token: 'tok1' });
  const pages = {
    'import result': applied,
    'new links': await render(guestListPage, '/admin/guest-list/', { action: 'unopened' }),
    'guest list': await render(guestListPage, '/admin/guest-list/'),
    replies: await render(repliesPage, '/admin/'),
  };
  for (const [where, html] of Object.entries(pages)) {
    const names = tableNames(html);
    assert.ok(names.length, `${where} has a table`);
    for (const name of names) assert.ok(name, `every table on the ${where} page has a name: ${names.join(' | ')}`);
  }
  assert.deepEqual(tableNames(pages.replies), ['Households', 'Replies from the shared password']);
  assert.deepEqual(tableNames(pages['guest list']), ['Households (2)']);
});

test('dietary and access needs are called that on the Replies page and in every download, never accommodations', async () => {
  await site();
  await db().prepare("INSERT INTO open_replies (id, name, email, attending, adults, access_note, created_at) VALUES ('o1', 'Riley Testperson', 'riley@example.com', 1, 1, 'Dietary or accessibility need: a wheelchair space', '2026-05-01 14:00:00')").run();
  await importGuests(csv, origin);
  const replies = await render(repliesPage, '/admin/');
  assert.doesNotMatch(replies, /accommodation/i);
  assert.equal((replies.match(/>Dietary or access needs</g) ?? []).length, 2, 'both tables name the column');
  for (const kind of [slugs[0], 'open', 'households']) {
    const first = (await (await exportCsv({ params: { kind } })).text()).split('\r\n')[0];
    assert.doesNotMatch(first, /accommodation/i, `${kind}.csv`);
    assert.match(first, /dietary_or_access_needs/, `${kind}.csv`);
  }
});

test('erasing the person who sent a household’s last reply says the note it carried goes, and points to their shared-password replies', async () => {
  await site();
  await importGuests(csv, origin);
  const answer = async (by, note) => {
    const h = await loadHousehold('H1');
    const f = new FormData();
    f.set('rev', h.household.rev ?? '');
    f.set('by', by);
    for (const s of slugs) { f.set(`a:H1-1:${s}`, 'yes'); f.set(`a:H1-2:${s}`, 'yes'); }
    f.set('note', note);
    assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, []);
  };
  // Ann writes the note, then Bo changes an answer, and the form sends Ann's note again with Bo's reply.
  await answer('H1-1', 'Ann brings the cake');
  await answer('H1-2', 'Ann brings the cake');
  const ask = text(await render(guestListPage, '/admin/guest-list/', { action: 'erase-person-check', person: 'H1-2' }));
  assert.match(ask, /If they sent Ann and Bo Lee’s last reply, the note and dietary or access needs it carried go too, even if someone else in the household wrote them first/);
  assert.doesNotMatch(ask, /they wrote for/);
  assert.match(ask, /A reply they sent with the shared password isn’t part of the household, so Erase leaves it\. Look for their name on the Replies page and select Remove next to it\./);
  const done = text(await render(guestListPage, '/admin/guest-list/', { action: 'erase-person', person: 'H1-2', mark: await personMark('H1-2'), token: 'erase-h1-2' }));
  assert.match(done, /They sent the household’s last reply, so the note and dietary or access needs it carried were erased too, even if someone else in the household wrote them first\. Ann Lee is asked to finish its reply again\./);
  assert.doesNotMatch(done, /They wrote/);
});

test('an Apply sent again after its page was lost points to the one button that makes every unopened household a new link', async () => {
  await site();
  const preview = await importGuests(csv, origin, { preview: true });
  await render(guestListPage, '/admin/guest-list/', { action: 'apply', csv, plan: preview.plan, token: 'tok1' });
  const again = text(await render(guestListPage, '/admin/guest-list/', { action: 'apply', csv, plan: preview.plan, token: 'tok1' }));
  assert.match(again, /This import was already applied/);
  assert.match(again, /use New links for households that haven’t opened theirs, under Lost the links file\? below, to make new ones for all of those households at once/);
  assert.match(again, /New links for households that haven’t opened theirs/, 'the button it names is on the page');
});

test('the Replies page says a reply with another name on the same email counts on its own, as the counts do', async () => {
  await site();
  await db().prepare("INSERT INTO open_replies (id, name, email, attending, adults, created_at) VALUES ('o1', 'Pat Lee', 'lee@example.com', 1, 1, '2026-05-01 14:00:00')").run();
  await db().prepare("INSERT INTO open_replies (id, name, email, attending, adults, created_at) VALUES ('o2', 'Sam Lee', 'lee@example.com', 1, 1, '2026-05-01 15:00:00')").run();
  const page = text(await render(repliesPage, '/admin/'));
  assert.doesNotMatch(page, /even when it gives another name/);
  assert.match(page, /Another name on the same email, phone or browser, like Sam Lee after Pat Lee, is another guest, so both count/);
  assert.match(page, /but with another name or email, so both count/, 'the older reply says it still counts');
  assert.doesNotMatch(page, /replaced by the newer reply from Sam Lee/);
});

test('erasing a person named in a household name the host typed offers to make the name again without them', async () => {
  await site();
  const named = [head.replace('first', 'household_name,first'), ...[['H1', 'H1-1', 'Kim & Lee', 'Kim', 'Park'], ['H1', 'H1-2', '', 'Lee', 'Moreau']].map((r) => [...r, ...slugs.map(() => 'Y')].join(','))].join('\n');
  await importGuests(named, origin);
  const ask = text(await render(guestListPage, '/admin/guest-list/', { action: 'erase-person-check', person: 'H1-2' }));
  assert.match(ask, /The name you gave this household, Kim & Lee, holds their name/);
  assert.match(ask, /Change the household’s name from Kim & Lee to Kim Park, made from the people who stay/);
  const done = text(await render(guestListPage, '/admin/guest-list/', { action: 'erase-person', person: 'H1-2', rebuild_name: '1', mark: await personMark('H1-2'), token: 'erase-h1-2' }));
  assert.match(done, /The household’s name held theirs, so it’s now Kim Park/);
  assert.equal((await db().prepare("SELECT name FROM households WHERE id = 'H1'").first()).name, 'Kim Park');
});

test('a household name the host typed stays when the box is unchecked, and the page says it still holds the name', async () => {
  await site();
  const named = [head.replace('first', 'household_name,first'), ...[['H1', 'H1-1', 'Kim & Lee', 'Kim', 'Park'], ['H1', 'H1-2', '', 'Lee', 'Moreau']].map((r) => [...r, ...slugs.map(() => 'Y')].join(','))].join('\n');
  await importGuests(named, origin);
  const done = text(await render(guestListPage, '/admin/guest-list/', { action: 'erase-person', person: 'H1-2', mark: await personMark('H1-2'), token: 'erase-h1-2' }));
  assert.match(done, /The household’s name, Kim & Lee, still holds their name/);
  assert.equal((await db().prepare("SELECT name FROM households WHERE id = 'H1'").first()).name, 'Kim & Lee');
});

test('a typed household name that shares only a last name with someone who stays isn’t flagged', async () => {
  await site();
  const named = [head.replace('first', 'household_name,first'), ...[['H1', 'H1-1', 'The Park family', 'Kim', 'Park'], ['H1', 'H1-2', '', 'Lee', 'Park']].map((r) => [...r, ...slugs.map(() => 'Y')].join(','))].join('\n');
  await importGuests(named, origin);
  const ask = text(await render(guestListPage, '/admin/guest-list/', { action: 'erase-person-check', person: 'H1-2' }));
  assert.doesNotMatch(ask, /holds their name/);
});

test('uploading an Excel or Numbers workbook says to save it as CSV UTF-8, not that its encoding is wrong', async () => {
  await site();
  const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00, 0xe9, 0xff, 0x00, 0x80, 0x41, 0x42]);
  const body = new FormData();
  body.append('action', 'preview');
  body.append('file', new File([zip], 'guests.xlsx'));
  const res = await container.renderToResponse(guestListPage, { request: new Request(`${origin}/admin/guest-list/`, { method: 'POST', body }), locals: { session: admin, returnTo: '/admin/guest-list/' } });
  const page = text(await res.text());
  assert.match(page, /This is an Excel or Numbers workbook, not a CSV file, so nothing was read\. Save it as CSV UTF-8 first/);
  assert.doesNotMatch(page, /wasn’t saved as CSV UTF-8/);
});

test('the Replies page names the event’s time zone the way people say it, not by its id', async () => {
  await site();
  await importGuests(csv, origin);
  const page = text(await render(repliesPage, '/admin/'));
  const name = new Intl.DateTimeFormat('en-US', { timeZone: config.timeZone, timeZoneName: 'longGeneric' }).formatToParts(new Date()).find((x) => x.type === 'timeZoneName').value;
  assert.match(page, new RegExp(`Times are ${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.`));
  if (!name.startsWith('GMT')) assert.ok(!page.includes(`${config.timeZone} time`), page);
});

test('the Settings page doesn’t promise Cloudflare’s restorable copy ends when the database is deleted', async () => {
  const { readFileSync } = await import('node:fs');
  const page = readFileSync(new URL('../src/pages/admin/settings.astro', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /until you delete the database/);
  assert.match(page, /Cloudflare’s documents don’t say whether that copy goes at the same moment, so count on it lasting the 7 or 30 days/);
});

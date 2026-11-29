// Guards for guest data the admin pages could lose or hide: household ids changed by a spreadsheet, an event
// column cleared by mistake, an import that stopped partway, a guest list sheet that imports back as it was,
// invitations under a slug that is gone, the template's example rows, an empty for: on a page, photo names
// that differ only in case, a long sheet on the free plan, and the Settings page's last word after a sign-out
// or a delete. Each runs the site's own code on the local stand-in for D1, and fails if the problem comes back.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

register('./support/astro-hooks.mjs', import.meta.url);
const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db, loadHousehold } = await import('../src/lib/db.ts');
const { saveHouseholdReply } = await import('../src/lib/rsvp.ts');
const { importGuests, guestListSheet, orphanedEvents, sheetTemplate } = await import('../src/lib/admin.ts');
const { sha256 } = await import('../src/lib/auth.ts');
const { validateConfig, readPageFor } = await import('../src/lib/validate.ts');
const { pageVisible, photoFinder } = await import('../src/lib/pages.ts');
const { GET: exportCsv } = await import('../src/pages/admin/export/[kind].csv.ts');
const page = async (name) => (await import(`../src/pages/${name}.astro`)).default;
const container = await experimental_AstroContainer.create();

const slugs = config.events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const header = ['household_id', 'person_id', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', 'email', 'phone', ...slugs.map(col)].join(',');
const person = (hid, pid, first, last = 'Tester', { events = slugs.map(() => 'Y'), email = '', phone = '' } = {}) => [hid, pid, first, last, 'adult', 0, email, phone, ...events].join(',');
const sheet = (...rows) => [header, ...rows].join('\n');
const origin = 'https://x.test';
const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  return globalThis.testEnv.DB;
}
const count = async (sql, ...args) => (await db().prepare(sql).bind(...args).first()).n;
const opens = async (code) => (await db().prepare("SELECT id FROM households WHERE code_hash = ? AND status = 'invited'").bind(await sha256(`link:${code}`)).first())?.id ?? null;
/** Previews, then applies what the preview showed, the way the Guest list page does. */
async function apply(csv, opts = {}) {
  const preview = await importGuests(csv, origin, { preview: true });
  const done = preview.blockers.length ? null : await importGuests(csv, origin, { expectPlan: preview.plan, ...opts });
  return { preview, done };
}
async function reply(hid, by, extra = {}) {
  const h = await loadHousehold(hid);
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  f.set('by', by);
  for (const p of h.people.filter((x) => !x.plus_one_of)) for (const s of slugs) f.set(`a:${p.id}:${s}`, 'yes');
  for (const [k, v] of Object.entries(extra)) f.set(k, v);
  return saveHouseholdReply(h.household, h.people, h.invitations, f);
}
async function render(name, { method = 'GET', form, path = '/admin/' } = {}) {
  const init = { method, headers: {} };
  if (form) {
    init.body = form instanceof URLSearchParams ? form : new URLSearchParams(Object.entries(form));
    init.headers['content-type'] = 'application/x-www-form-urlencoded';
  }
  const res = await container.renderToResponse(await page(name), { request: new Request(`${origin}${path}`, init), locals: { session: admin, returnTo: path } });
  return { res, html: res.status >= 300 && res.status < 400 ? '' : await res.text() };
}

test('household ids changed by a spreadsheet, with the same person ids, keep every reply, note and link', async () => {
  await site();
  const pad = (i) => `0${String(i).padStart(2, '0')}`;
  const codes = {};
  const first = await apply(sheet(...Array.from({ length: 8 }, (_, i) => [person(pad(i + 1), `P${i + 1}-1`, `A${i + 1}`), person(pad(i + 1), `P${i + 1}-2`, `B${i + 1}`)]).flat()), { codeFor: (h) => (codes[h] = `code-${h}`) });
  assert.equal(first.done.links.length, 8);
  for (let i = 1; i <= 8; i++) await reply(pad(i), `P${i}-1`, { note: `note ${i}` });
  const replies = await count('SELECT COUNT(*) AS n FROM replies');
  // Excel drops the leading zeros: 001 becomes 1.
  const { preview, done } = await apply(sheet(...Array.from({ length: 8 }, (_, i) => [person(String(i + 1), `P${i + 1}-1`, `A${i + 1}`), person(String(i + 1), `P${i + 1}-2`, `B${i + 1}`)]).flat()));
  assert.deepEqual(preview.blockers, []);
  assert.equal(preview.householdRenames.length, 8);
  assert.deepEqual([preview.moves.length, preview.emptied.length, preview.restarted.length, preview.newLinks, preview.added], [0, 0, 0, 0, 0]);
  assert.equal(done.links.length, 0);
  assert.equal(await count('SELECT COUNT(*) AS n FROM replies'), replies);
  assert.equal(await count('SELECT COUNT(*) AS n FROM households'), 8, 'the old rows are gone, not left behind');
  for (let i = 1; i <= 8; i++) {
    assert.equal(await opens(codes[pad(i)]), String(i), 'the link that went out opens the household under its new id');
    assert.equal((await db().prepare('SELECT note FROM households WHERE id = ?').bind(String(i)).first()).note, `note ${i}`);
  }
  const { html } = await render('admin/guest-list', { method: 'POST', form: { action: 'preview', csv: sheet(person('9', 'P1-1', 'A1'), person('9', 'P1-2', 'B1')) }, path: '/admin/guest-list/' });
  assert.match(text(html), /Household 1 \(A1 and B1 Tester\) is now household 9, with all the same people\. It keeps its personal link, reply and note\./);
});

test('people moved in bulk to households they weren’t in stops the import, so their answers aren’t cleared', async () => {
  await site();
  await apply(sheet(...Array.from({ length: 6 }, (_, i) => [person(`H${i}`, `H${i}-1`, `A${i}`), person(`H${i}`, `H${i}-2`, `B${i}`)]).flat()));
  for (let i = 0; i < 6; i++) await reply(`H${i}`, `H${i}-1`);
  const replies = await count('SELECT COUNT(*) AS n FROM replies');
  // Each household's two people land in two different households, so none of them is one household renamed.
  const { preview, done } = await apply(sheet(...Array.from({ length: 6 }, (_, i) => [person(`X${i}`, `H${i}-1`, `A${i}`), person(`Y${i}`, `H${i}-2`, `B${i}`)]).flat()));
  assert.equal(done, null);
  assert.ok(preview.blockers.some((b) => /12 of the 12 people in this sheet who are already on the guest list would move to another household/.test(b)), preview.blockers.join('\n'));
  assert.equal(await count('SELECT COUNT(*) AS n FROM replies'), replies);
});

test('an event column that is there but empty for everyone stops the import, like a missing one', async () => {
  await site();
  const { preview, done } = await apply(sheet(person('H1', 'H1-1', 'Ann', 'Tester', { events: slugs.map((_, i) => (i === 0 ? '' : 'Y')) })));
  assert.equal(done, null);
  assert.ok(preview.blockers.some((b) => new RegExp(`The ${col(slugs[0])} column is empty for everyone`).test(b)), preview.blockers.join('\n'));
  // N for everyone is a real answer, so it goes through.
  assert.deepEqual((await apply(sheet(person('H1', 'H1-1', 'Ann', 'Tester', { events: slugs.map((_, i) => (i === 0 ? 'N' : 'Y')) })))).preview.blockers, []);
});

test('importing again after an import stopped partway still names the household someone left, and its note is cleared', async () => {
  const DB = await site();
  const filler = Array.from({ length: 200 }, (_, i) => [person(`F${i}`, `F${i}-1`, `X${i}`), person(`F${i}`, `F${i}-2`, `Y${i}`)]).flat();
  await apply(sheet(person('H1', 'H1-1', 'Ana'), person('H1', 'H1-2', 'Ben'), ...filler));
  await reply('H1', 'H1-1', { note: 'Ana’s note' });
  const csv = sheet(person('H1', 'H1-2', 'Ben'), person('H9', 'H1-1', 'Ana'), ...filler);
  const preview = await importGuests(csv, origin, { preview: true });
  assert.deepEqual(preview.lostPeople.map((h) => h.id), ['H1']);
  // The last part fails, after Ana's move was saved.
  DB.failBatchWith = /WHERE coming IS NOT NULL/;
  const stopped = await importGuests(csv, origin, { expectPlan: preview.plan });
  assert.match(stopped.problems[0], /stopped partway/);
  assert.equal((await db().prepare("SELECT household_id FROM people WHERE id = 'H1-1'").first()).household_id, 'H9');
  const h1 = await db().prepare("SELECT note, needs_reconfirm FROM households WHERE id = 'H1'").first();
  assert.deepEqual({ ...h1 }, { note: null, needs_reconfirm: 1 }, 'the note was cleared with the move, not after it');
  const again = await importGuests(csv, origin, { preview: true });
  assert.deepEqual(again.lostPeople.map((h) => [h.id, h.who]), [['H1', ['Ana Tester']]], 'the household Ana still holds a link to is named again');
  const finished = await importGuests(csv, origin, { expectPlan: again.plan, newLinksFor: ['H1'] });
  assert.equal(finished.links.filter((l) => l.id === 'H1').length, 1);
  assert.deepEqual((await importGuests(csv, origin, { preview: true })).lostPeople, [], 'once finished, it isn’t named again');
});

test('the guest list sheet download imports back with no changes, keeping every id', async () => {
  await site();
  const famHeader = `${header},family_size,children,household_name,status`;
  const rows = [
    `${person('H1', 'H1-1', 'Ann', 'Lee', { email: 'ann@example.com', phone: '+1 555-0101' })},,,,`,
    `${person('H1', 'H1-2', 'Bo', 'Lee', { events: slugs.map((_, i) => (i === 0 ? 'Y' : 'N')) })},,,,`,
    `${person('H1', 'H1-3', 'Cy', 'Lee')},,,,uninvited`,
    `H2,,,Okafor,adult,0,,,${slugs.map(() => 'Y').join(',')},4,2,The Okafor family,`,
  ];
  await apply([famHeader, ...rows].join('\n'));
  const res = await exportCsv({ params: { kind: 'guest-list' } });
  assert.match(res.headers.get('content-disposition'), /guest-list\.csv/);
  const csv = await res.text();
  assert.equal(csv, await guestListSheet());
  assert.match(csv, /H1-2/);
  const p = await importGuests(csv, origin, { preview: true });
  assert.deepEqual(p.blockers, []);
  assert.deepEqual([p.added, p.removed, p.moves.length, p.renames.length, p.eventChanges.length, p.newLinks, p.restarted.length, p.addedPeople.length, p.shrunk.length], [0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(p.invited.map((e) => e.now === e.after), slugs.map(() => true));
  const ann = await db().prepare("SELECT phone FROM households WHERE id = 'H1'").first();
  await importGuests(csv, origin, { expectPlan: p.plan });
  assert.deepEqual({ ...(await db().prepare("SELECT phone FROM households WHERE id = 'H1'").first()) }, { ...ann }, 'the phone comes back without the mark that keeps it as text');
});

test('invitations or replies under a slug that event.config.ts no longer has are named on the guest list page and at import', async () => {
  await site();
  await apply(sheet(person('H1', 'H1-1', 'Ann')));
  assert.equal(await orphanedEvents(), '');
  await db().prepare("INSERT INTO invitations (person_id, event) VALUES ('H1-1', 'old-party')").run();
  assert.match(await orphanedEvents(), /saved for old-party, which isn’t an event in event\.config\.ts any more/);
  assert.match(text((await render('admin/guest-list', { path: '/admin/guest-list/' })).html), /saved for old-party/);
  assert.ok((await importGuests(sheet(person('H1', 'H1-1', 'Ann')), origin, { preview: true })).problems.some((p) => /old-party/.test(p)));
});

test('the template’s example rows are pointed out in the preview', async () => {
  await site();
  const p = await importGuests(sheetTemplate(), origin, { preview: true });
  assert.ok(p.problems.some((x) => /Rows 2, 3, 4, 5 look like the template’s example rows/.test(x)), p.problems.join('\n'));
  assert.ok(!(await importGuests(sheet(person('H1', 'H1-1', 'Ann')), origin, { preview: true })).problems.some((x) => /example rows/.test(x)));
});

test('a long sheet warns that the free plan may stop Apply, and says what to do', async () => {
  await site();
  const long = sheet(...Array.from({ length: 41 }, (_, i) => person(`H${i}`, `H${i}-1`, `A${i}`)));
  const shown = text((await render('admin/guest-list', { method: 'POST', form: { action: 'preview', csv: long }, path: '/admin/guest-list/' })).html);
  assert.match(shown, /This sheet has 41 households\. On Cloudflare’s free plan, Apply may stop with Cloudflare’s “Error 1102” page\. If it does, come back to this page and import the same sheet again to finish, then use New links for the import that didn’t finish\. To avoid it, switch the account to Workers Paid before you apply\./);
  const short = sheet(...Array.from({ length: 40 }, (_, i) => person(`H${i}`, `H${i}-1`, `A${i}`)));
  assert.doesNotMatch(text((await render('admin/guest-list', { method: 'POST', form: { action: 'preview', csv: short }, path: '/admin/guest-list/' })).html), /Error 1102/);
});

test('an empty for: on a page stops the build, and the page shows to nobody but the hosts', () => {
  const themes = [config.theme];
  for (const head of ['for:', 'for: []']) {
    const problems = validateConfig(config, themes, [{ slug: 'party-info', for: readPageFor(head), keys: ['title', 'for'] }]);
    assert.ok(problems.some((p) => /party-info\.md: for: needs at least one event slug/.test(p)), `${head}\n${problems.join('\n')}`);
  }
  const p = { slug: 'party-info', meta: { title: 'Party', for: [] } };
  assert.equal(pageVisible(p, slugs), false);
  assert.equal(pageVisible(p, slugs, true), true);
  assert.equal(pageVisible({ slug: 'all', meta: { title: 'All' } }, []), true);
});

test('two photos whose names differ only in case each open by their own name', () => {
  const find = photoFinder(['Beach.jpg', 'beach.jpg', 'Cake.JPG']);
  assert.equal(find('Beach.jpg'), 'Beach.jpg');
  assert.equal(find('beach.jpg'), 'beach.jpg');
  assert.equal(find('BEACH.jpg'), undefined, 'a name that could be either opens neither');
  assert.equal(find('cake.jpg'), 'Cake.JPG');
});

test('Sign everyone out and Delete everything say they worked, and a wrong DELETE is marked at its field', async () => {
  await site();
  await apply(sheet(person('H1', 'H1-1', 'Ann')));
  const wrong = await render('admin/settings', { method: 'POST', form: { action: 'delete-everything', confirm: 'delete' }, path: '/admin/settings/' });
  assert.match(wrong.html, /<p class="field__error[^"]*" id="f-confirm-error"[^>]*>Nothing was deleted\. Type DELETE in capital letters to confirm\.<\/p>/);
  assert.match(wrong.html, /<input id="f-confirm"[^>]*aria-describedby="f-confirm-error"[^>]*aria-invalid="true"[^>]*autofocus/);
  assert.equal(await count('SELECT COUNT(*) AS n FROM households'), 1);
  const out = await render('admin/settings', { method: 'POST', form: { action: 'sign-out-everyone' }, path: '/admin/settings/' });
  assert.equal(out.res.status, 200);
  assert.match(text(out.html), /Everyone was signed out, you too\./);
  const gone = await render('admin/settings', { method: 'POST', form: { action: 'delete-everything', confirm: 'DELETE' }, path: '/admin/settings/' });
  assert.match(text(gone.html), /Everything was deleted: every guest, reply and private address\. Everyone was signed out, you too\./);
  assert.equal(await count('SELECT COUNT(*) AS n FROM households'), 0);
});

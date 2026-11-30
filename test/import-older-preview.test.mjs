// Guards for importing from two places at once and for one family listed twice. An Apply from a preview made
// before another tab's import added the same family must be refused with "The guest list changed since your
// preview", so the fresh preview can warn about the second copy, as guide 2 promises. Two new households in one
// sheet with one name, or one email and last name, get a warning but still import. A UTF-8 file with one stray
// byte names the row with that byte. Runs the site's own code on the local stand-in for D1.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const container = await experimental_AstroContainer.create();
const guestListPage = (await import('../src/pages/admin/guest-list.astro')).default;

const slugs = config.events.map((e) => e.slug);
const origin = 'https://x.test';
const head = ['household_id', 'person_id', 'household_name', 'first', 'last', 'email', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const row = (hid, pid, name, first, last, email = '') => [hid, pid, name, first, last, email, ...slugs.map(() => 'Y')].join(',');
const sheet = (...rows) => [head, ...rows].join('\n');
const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const post = async (body) => {
  const res = await container.renderToResponse(guestListPage, { request: new Request(`${origin}/admin/guest-list/`, { method: 'POST', body }), locals: { session: admin, returnTo: '/admin/guest-list/' } });
  return res.text();
};
const form = (fields) => {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  return body;
};
/** The Apply form's hidden fields, as the browser sends them from the preview. */
const applyFields = (html) => {
  const f = html.split('<form').find((x) => x.includes('name="action" value="apply"'));
  assert.ok(f, 'the preview offers Apply');
  const fields = Object.fromEntries([...f.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  fields.csv = f.match(/<textarea name="csv"[^>]*>([\s\S]*?)<\/textarea>/)[1].replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
  return fields;
};

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  await importGuests(sheet(row('H1', 'H1-1', '', 'Ann', 'Lee')), origin);
}

test('an Apply from a preview made before another tab added the same family is refused, and the new preview warns', async () => {
  await site();
  const park = (id) => sheet(row(id, `${id}-1`, 'The Park family', 'Min', 'Park', 'park@example.com'));
  // Co-host B previews a sheet that adds the family as Q050. Nothing matches yet, so it has no warning.
  const previewB = await post(form({ action: 'preview', csv: park('Q050') }));
  assert.doesNotMatch(text(previewB), /has the same name, is still invited/);
  // Co-host A adds the same family as Q001 in another tab.
  const a = await importGuests(park('Q001'), origin, { preview: true });
  await importGuests(park('Q001'), origin, { expectPlan: a.plan, token: 'a' });

  const applied = text(await post(form({ action: 'apply', ...applyFields(previewB) })));
  assert.match(applied, /The guest list changed since your preview\. Check again\./);
  assert.match(applied, /The Park family \(household Q050\) is new to the guest list, but household Q001 has the same name/);
  const parks = await db().prepare("SELECT id FROM households WHERE name = 'The Park family'").all();
  assert.deepEqual(parks.results.map((h) => h.id), ['Q001'], 'the family is on the list once');
});

test('an Apply from a preview still goes through when nothing changed since', async () => {
  await site();
  const preview = await post(form({ action: 'preview', csv: sheet(row('H1', 'H1-1', '', 'Ann', 'Lee'), row('H2', 'H2-1', '', 'Bo', 'Ma')) }));
  const applied = text(await post(form({ action: 'apply', ...applyFields(preview) })));
  assert.match(applied, /The sheet is applied/);
});

test('two new households in one sheet with the same name, or the same email and last name, are named but still import', async () => {
  await site();
  const csv = sheet(
    row('L001', 'L001-1', '', 'Jun', 'Lee', 'lee@example.com'),
    row('L002', 'L002-1', '', 'Jun', 'Lee', 'LEE@example.com'),
    row('K001', 'K001-1', 'The Kim family', 'Dae', 'Kim', 'kim@example.com'),
    row('H050', 'H050-1', 'The Kim family', 'Eun', 'Kim'),
    row('M001', 'M001-1', '', 'Sol', 'Moon', 'moon@example.com'),
    row('M002', 'M002-1', '', 'Ida', 'Moon', 'moon@example.com'),
    row('N001', 'N001-1', '', 'Ola', 'Nwosu', 'shared@example.com'),
    row('N002', 'N002-1', '', 'Kai', 'Berg', 'shared@example.com'),
  );
  const p = await importGuests(csv, origin, { preview: true });
  assert.deepEqual(p.blockers, []);
  const line = p.problems.find((x) => /may be one family listed twice/.test(x));
  assert.ok(line, p.problems.join('\n'));
  assert.match(line, /Households L001 \(Jun Lee\) and L002 \(Jun Lee\) have the same name and email\./);
  assert.match(line, /Households K001 \(The Kim family\) and H050 \(The Kim family\) have the same name\./);
  assert.match(line, /Households M001 \(Sol Moon\) and M002 \(Ida Moon\) have the same email and last name\./);
  assert.doesNotMatch(line, /N001/, 'one email shared by two families with other last names is fine');
  const done = await importGuests(csv, origin, { expectPlan: p.plan, token: 'twins' });
  assert.equal(done.refused, undefined);
  assert.equal(done.added, 8);
});

test('a CSV UTF-8 file with one stray byte names its row instead of blaming the whole file', async () => {
  await site();
  const good = Buffer.from(`${head}\n${row('H1', 'H1-1', '', 'José', 'Núñez')}\n`, 'utf8');
  // A curly apostrophe pasted in as Windows-1252, a single 0x92 byte, in the third row.
  const bad = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), good, Buffer.from('H2,H2-1,,Bo,O', 'utf8'), Buffer.from([0x92]), Buffer.from(`Ma,,${slugs.map(() => 'Y').join(',')}\n`, 'utf8')]);
  const body = new FormData();
  body.set('action', 'preview');
  body.set('file', new File([bad], 'guests.csv', { type: 'text/csv' }));
  const page = text(await post(body));
  assert.match(page, /This file is CSV UTF-8 except for one character that isn’t/);
  assert.match(page, /Row 3 reads “H2,H2-1,,Bo,O�Ma/);
  assert.doesNotMatch(page, /wasn’t saved as CSV UTF-8/);
  assert.doesNotMatch(page, /The sheet has no household_id/, 'the mark at the start of the file is not read as part of the header');
});

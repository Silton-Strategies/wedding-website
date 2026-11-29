// Guards for a guest list sheet that Excel saved as "CSV (Comma delimited)". That keeps only Western European
// letters and writes a question mark for each other one, so the file reads as plain text with nothing odd in
// it. Names that come back that way stop the import, instead of greeting guests as "??? ???".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { ensureSchema, db } = await import('../src/lib/db.ts');
const { importGuests, guestListSheet } = await import('../src/lib/admin.ts');
const { lettersLost } = await import('../src/lib/sheet.ts');

const slugs = config.events.map((e) => e.slug);
const head = ['household_id', 'person_id', 'household_name', 'first', 'last', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const row = (...cells) => [...cells, ...slugs.map(() => 'Y')].join(',');
const origin = 'https://x.test';
// What Excel writes for each letter outside Windows-1252.
const asAnsi = (text) => [...text].map((c) => (c.charCodeAt(0) < 0x100 ? c : '?')).join('');

test('names that come back with question marks for their letters stop the import', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  const csv = [head, row('H1', 'H1-1', 'משפחת כהן', 'דנה', 'כהן'), row('H2', 'H2-1', '', 'José', 'Łukasz')].join('\n');
  const first = await importGuests(csv, origin, { preview: true });
  await importGuests(csv, origin, { expectPlan: first.plan });
  const back = await importGuests(asAnsi(await guestListSheet()), origin, { preview: true });
  assert.equal(back.blockers.length, 1);
  // One person and one household name in Hebrew, and one person whose name and made household name are the same.
  assert.match(back.blockers[0], /^3 names come back with question marks where their letters were, like (“דנה כהן”, which this sheet has as “\?\?\? \?\?\?”|“José Łukasz”, which this sheet has as “José \?ukasz”)\./);
  assert.match(back.blockers[0], /CSV UTF-8/);
  assert.equal((await importGuests(asAnsi(await guestListSheet()), origin)).previewOnly, true);
  assert.equal((await db().prepare("SELECT name FROM households WHERE id = 'H1'").first()).name, 'משפחת כהן');
});

test('a real rename, or one with a question mark the host typed, is not taken for lost letters', () => {
  assert.ok(lettersLost('Zoë Łukasz', 'Zoë ?ukasz'));
  assert.ok(lettersLost('Zoë Łukasz', 'Zo? Lukasz'), 'a letter written plain beside one written as ? still counts');
  assert.ok(!lettersLost('Pat Lee', 'Pat Le?'), 'only letters outside plain English can be lost');
  assert.ok(!lettersLost('דנה כהן', 'Dana Cohen'));
  assert.ok(!lettersLost('דנה כהן', 'דנה כהן'));
  assert.ok(!lettersLost('Łukasz', 'Lukasz'), 'without a question mark it may be a spelling the host chose');
});

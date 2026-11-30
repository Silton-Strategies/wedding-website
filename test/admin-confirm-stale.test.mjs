// Guards for the guest list's Remove and Erase answers sent from an old page: a refresh, the Back button or a
// co-host's tab left open sends the answer again after the household it named is gone, and an import may have
// given its id to another family or brought it back with a new link. Erase can't be undone, so each answer
// must act only once, and only on the household or person the host was asked about. Also guards an old Apply
// page after Delete everything, which must not offer to bring every guest back with one more press. Runs the
// site's own page on the local stand-in for D1, and fails if an old answer changes whoever holds the id now.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db } = await import('../src/lib/db.ts');
const { importGuests, deleteEverything, deleteHousehold } = await import('../src/lib/admin.ts');
const container = await experimental_AstroContainer.create();
const guestListPage = (await import('../src/pages/admin/guest-list.astro')).default;

const slugs = config.events.map((e) => e.slug);
const head = ['household_id', 'person_id', 'first', 'last', 'email', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const sheet = (...rows) => [head, ...rows.map((r) => [...r, ...slugs.map(() => 'Y')].join(','))].join('\n');
const origin = 'https://x.test';
const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
const post = async (fields) => {
  const body = Object.entries(fields).reduce((f, [k, v]) => (f.append(k, v), f), new FormData());
  return (await container.renderToResponse(guestListPage, { request: new Request(`${origin}/admin/guest-list/`, { method: 'POST', body }), locals: { session: admin, returnTo: '/admin/guest-list/' } })).text();
};
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
/** The hidden fields of the form whose action is `action`, as the host's browser would send them. */
const answer = (html, action) => {
  const form = html.split('<form').find((f) => f.includes(`name="action" value="${action}"`));
  assert.ok(form, `the page asks with a ${action} form`);
  // An empty value is written as a bare value attribute, which a browser sends as an empty field.
  return Object.fromEntries([...form.matchAll(/<input type="hidden" name="([^"]+)" value(?:="([^"]*)")?/g)].map((m) => [m[1], m[2] ?? '']));
};
const apply = async (csv) => {
  const p = await importGuests(csv, origin, { preview: true });
  assert.deepEqual(p.blockers, []);
  return importGuests(csv, origin, { expectPlan: p.plan });
};
const household = (id) => db().prepare('SELECT name, status, code_hash FROM households WHERE id = ?').bind(id).first();

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  await apply(sheet(['W1', 'W1-1', 'Ann', 'Ng', 'ann@example.com'], ['W1', 'W1-2', 'Bo', 'Ng', ''], ['W2', 'W2-1', 'Cy', 'Park', 'cy@example.com']));
}

test('an Erase answer sent again after the id went to another family erases nobody', async () => {
  await site();
  const erase = answer(await post({ action: 'erase-check', id: 'W1' }), 'erase');
  assert.match(text(await post(erase)), /Erased Ann and Bo Ng for good/);
  // The host imports a different family under the freed id.
  await apply(sheet(['W1', 'W1-1', 'Xia', 'Qu', 'xia@example.com']));
  const again = text(await post(erase));
  assert.match(again, /This was done already, so nothing changed this time/);
  assert.equal((await household('W1'))?.name, 'Xia Qu', 'the new family stays');
});

test('a co-host’s Erase question left open is refused once the household it named is gone and the id reused', async () => {
  await site();
  // The co-host asked first and left the tab open. The host erased the household and reused its id.
  const stale = answer(await post({ action: 'erase-check', id: 'W1' }), 'erase');
  await deleteHousehold('W1');
  await apply(sheet(['W1', 'W1-1', 'Xia', 'Qu', 'xia@example.com']));
  const late = text(await post(stale));
  assert.match(late, /That household changed since you asked, so nothing was erased/);
  assert.equal((await household('W1'))?.name, 'Xia Qu');
});

test('a Remove answer sent again after the household came back with a new link leaves that link working', async () => {
  await site();
  const remove = answer(await post({ action: 'remove-check', id: 'W1' }), 'remove');
  assert.match(text(await post(remove)), /Removed\./);
  assert.equal((await household('W1')).status, 'uninvited');
  // Importing its rows again brings it back with a new link the host sends out.
  await apply(sheet(['W1', 'W1-1', 'Ann', 'Ng', 'ann@example.com'], ['W1', 'W1-2', 'Bo', 'Ng', '']));
  const back = await household('W1');
  assert.equal(back.status, 'invited');
  assert.ok(back.code_hash);
  assert.match(text(await post(remove)), /This was done already/);
  // A co-host's Remove question from before the household came back is refused too.
  const coHost = { ...remove, token: 'a-question-never-answered' };
  assert.match(text(await post(coHost)), /That household changed since you asked, so nothing was removed/);
  assert.deepEqual(await household('W1'), back, 'it stays invited, with the link that went out');
});

test('a Remove or Erase answer without what the question showed changes nothing', async () => {
  await site();
  assert.match(text(await post({ action: 'remove', id: 'W1' })), /changed since you asked/);
  assert.match(text(await post({ action: 'erase', id: 'W1' })), /changed since you asked/);
  assert.match(text(await post({ action: 'erase-person', person: 'W1-2' })), /changed since you asked/);
  assert.equal((await household('W1')).status, 'invited');
  assert.equal((await db().prepare("SELECT COUNT(*) AS n FROM people WHERE household_id = 'W1'").first()).n, 2);
});

test('an Erase for one person sent again after their person_id went to someone else erases nobody', async () => {
  await site();
  const erase = answer(await post({ action: 'erase-person-check', person: 'W1-2' }), 'erase-person');
  assert.match(text(await post(erase)), /Erased Bo Ng for good/);
  await apply(sheet(['W1', 'W1-1', 'Ann', 'Ng', 'ann@example.com'], ['W1', 'W1-2', 'Dee', 'Ng', '']));
  assert.match(text(await post(erase)), /This was done already/);
  assert.match(text(await post({ ...erase, token: 'another-tab' })), /That person changed since you asked, so nothing was erased/);
  assert.equal((await db().prepare("SELECT first FROM people WHERE id = 'W1-2'").first())?.first, 'Dee');
});

test('an Apply page from before Delete everything says so, and offers no Apply that would bring everyone back', async () => {
  await site();
  const csv = sheet(['W3', 'W3-1', 'Eli', 'Ruiz', 'eli@example.com']);
  // A co-host's tab holds a preview that was never applied. Then the guest list is deleted after the event.
  const fields = answer(await post({ action: 'preview', csv }), 'apply');
  await deleteEverything();
  const late = text(await post({ ...fields, csv }));
  assert.match(late, /Delete everything was used on the Settings page since this preview, so nothing was applied/);
  assert.doesNotMatch(late, /Check these changes, then select Apply/);
  assert.equal((await db().prepare('SELECT COUNT(*) AS n FROM households').first()).n, 0);
});

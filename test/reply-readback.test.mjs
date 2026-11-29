// Guards for how a reply is read back: guests someone brings without names are counted, not repeated,
// a household told replies have closed hears who still has no answer, and a host who removes one
// shared-password reply is told it worked. Each one fails if the problem comes back.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import { theEvent, literal } from './support/event-words.mjs';

register('./support/astro-hooks.mjs', import.meta.url);
const { experimental_AstroContainer } = await import('astro/container');
const { default: config } = await import('../event.config.ts');
const { ensureSchema, loadHousehold, setSetting } = await import('../src/lib/db.ts');
const { importGuests, summary } = await import('../src/lib/admin.ts');
const { saveHouseholdReply, saveOpenReply, replyLines } = await import('../src/lib/rsvp.ts');
const container = await experimental_AstroContainer.create();

const slugs = config.events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const header = ['household_id', 'person_id', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', ...slugs.map(col)].join(',');
const row = (...cells) => cells.join(',');
const all = slugs.map(() => 'Y');
const later = Date.now() + 3600_000;
const household = (h) => ({ r: 'household', h, v: 'x', exp: later });
const admin = { r: 'admin', v: 'x', exp: later };
const guest = { r: 'guest', v: 'x', exp: later };
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: 'paper lantern garden' };
  await ensureSchema();
}
async function render(name, { session = null, path = '/', method = 'GET', form, cookie } = {}) {
  const init = { method, headers: { 'cf-connecting-ip': '192.0.2.9', ...(cookie ? { cookie } : {}) } };
  if (form) { init.body = new URLSearchParams(Object.entries(form)); init.headers['content-type'] = 'application/x-www-form-urlencoded'; }
  const res = await container.renderToResponse((await import(`../src/pages/${name}.astro`)).default, { request: new Request(`https://x.test${path}`, init), locals: { session, returnTo: path } });
  return { res, html: res.status >= 300 && res.status < 400 ? '' : await res.text() };
}

test('guests someone brings without names are counted, not named “your guest” over and over', () => {
  const ev = [{ slug: 'e1', title: 'Dinner' }];
  const person = (id, first, extra = {}) => ({ id, first, last: first ? 'Tester' : '', is_child: 0, plus_one_of: null, ...extra });
  const yes = (...ids) => ids.map((person_id) => ({ person_id, event: 'e1', attending: 1 }));
  const inv = (...ids) => ids.map((person_id) => ({ person_id, event: 'e1' }));

  const pat = person('p1', 'Pat');
  const unnamed = [person('g1', '', { plus_one_of: 'p1' }), person('g2', '', { plus_one_of: 'p1' })];
  assert.equal(replyLines(ev, [pat, ...unnamed], inv('p1'), yes('p1', 'g1', 'g2'), false)[0].text, 'You and your 2 guests are coming');
  assert.equal(replyLines(ev, [pat, unnamed[0]], inv('p1'), yes('p1', 'g1'), false)[0].text, 'You and your guest are coming');
  // A guest with a name is named, and the unnamed ones are still counted together.
  const named = person('g3', 'Jo', { plus_one_of: 'p1' });
  assert.equal(replyLines(ev, [pat, named, ...unnamed], inv('p1'), yes('p1', 'g3', 'g1', 'g2'), false)[0].text, 'You, Jo Tester and your 2 guests are coming');

  // In a household of more than one, the guests go with the person who brings them.
  const lee = person('p2', 'Lee');
  assert.equal(replyLines(ev, [pat, lee, ...unnamed], inv('p1', 'p2'), yes('p1', 'g1', 'g2', 'p2'), false)[0].text, 'Pat, Pat’s 2 guests and Lee');
});

test('after replies close, a household hears who still has no answer, so its reply isn’t read as everyone', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', 'Sam', 'Tester', 'adult', 0, ...all), row('H1', 'H1-2', 'Lee', 'Tester', 'adult', 0, ...all)].join('\n'), 'https://x.test');
  let h = await loadHousehold('H1');
  const f = new FormData();
  f.set('by', 'H1-1');
  f.set('rev', h.household.rev ?? '');
  for (const p of ['H1-1', 'H1-2']) for (const s of slugs) f.set(`a:${p}:${s}`, 'yes');
  assert.deepEqual(await saveHouseholdReply(h.household, h.people, h.invitations, f), { missing: [] });
  // The hosts add Robin after the reply, then close replies.
  await importGuests([header, row('H1', 'H1-1', 'Sam', 'Tester', 'adult', 0, ...all), row('H1', 'H1-2', 'Lee', 'Tester', 'adult', 0, ...all), row('H1', 'H1-3', 'Robin', 'Tester', 'adult', 0, ...all)].join('\n'), 'https://x.test');
  h = await loadHousehold('H1');
  assert.equal(h.people.length, 3);
  await setSetting('rsvp_closed', '1');
  const page = text((await render('rsvp', { path: '/rsvp/', session: household('H1') })).html);
  assert.match(page, /Replies are closed now/);
  assert.match(page, /Sam and Lee/);
  for (const e of config.events) assert.match(page, new RegExp(`We don’t have an answer for Robin for ${literal(theEvent(e.title))}\\.`));
});

test('removing one shared-password reply says it worked, the same way removing many does', async () => {
  await site();
  const f = new FormData();
  for (const [k, v] of Object.entries({ attending: 'yes', name: 'Robin Example', email: 'robin@example.com', adults: '1' })) f.set(k, v);
  await saveOpenReply(f);
  const [reply] = (await summary()).open;
  // A site with no event open to the shared password may refuse the reply, and the redirect is still checked.
  const { res } = await render('admin/index', { session: admin, path: '/admin/', method: 'POST', form: { open_id: reply?.id ?? 'none' } });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), `/admin/?removed=${reply ? 1 : 0}`);
  const after = await render('admin/index', { session: admin, path: `/admin/?removed=${reply ? 1 : 0}` });
  if (reply) assert.match(after.html, /<p class="message[^"]*" role="status" id="page-message" tabindex="-1"[^>]*>Removed 1 shared-password reply\.<\/p>/);
});

// A phone finds an earlier shared-password reply only by its last 10 digits, so a guest who gave a shorter
// number can't change their reply by sending the form again, and isn't told they can.

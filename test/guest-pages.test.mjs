// Guards for what guests can read on the pages: notes the hosts leave in a page never reach a guest's
// browser, the RSVP form promises only what is true, a family listed by size is asked for adults and
// children apart, a reply that must be given again says so, and two people with one first name are
// told apart. Each one fails if the problem comes back.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { satteri } from '@astrojs/markdown-satteri';
import astroConfig from '../astro.config.mjs';
import { kitVariants, kitWorkspace, variantsDir } from './support/sample-shape.mjs';
import { theEvent } from './support/event-words.mjs';
import { atTime, noonOn } from './support/clock.mjs';
import { GUEST } from './support/passwords.mjs';

// Host notes like <!-- Hosts: ... --> must never reach a guest, even in the page's code, so every page of
// the engine and of both kits' samples is built with the site's own Markdown setup and checked.
test('a note to the hosts in a page never reaches the page a guest is sent', async () => {
  const processor = satteri();
  for (const i of astroConfig.integrations ?? []) await i.hooks['astro:config:setup']?.({ config: { markdown: { processor } } });
  const renderer = await processor.createRenderer({});
  const dirs = [fileURLToPath(new URL('../content/pages/', import.meta.url))];
  for (const kit of kitVariants) dirs.push(`${variantsDir}${kit}/content/pages/`);
  // A page with nothing but a note, so the check runs even on a site with no pages, or none with a note.
  const bodies = [['a page with only a note', '<!-- Hosts: a note of our own -->\n']];
  // GitHub drops the pages folder once its last page is deleted.
  for (const dir of dirs.filter((d) => existsSync(d))) {
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.md'))) bodies.push([`${dir}${f}`, readFileSync(dir + f, 'utf8').replace(/^---\r?\n[\s\S]*?\r?\n---/, '')]);
  }
  for (const [where, body] of bodies) {
    const { code } = await renderer.render(`${body}\n\nSee you there <!-- Hosts: not the Levins --> soon.\n`, {});
    assert.doesNotMatch(code, /<!--|Hosts:|Levins/, where);
    assert.match(code, /See you there\s+soon/, `${where} keeps the words around a note`);
  }
  // In the maintainers' workspace, the samples' own notes are among the pages checked. A host's copy may
  // have none left.
  if (kitWorkspace) assert.ok(bodies.slice(1).some(([, body]) => body.includes('<!--')), 'the sample pages hold host notes, so the check has something to catch');
  // A comment written to show guests an example stays readable inside a code block.
  const { code } = await renderer.render('```\n<!-- shown as an example -->\n```\n', {});
  assert.match(code, /&#x3C;!-- shown as an example|&lt;!-- shown as an example/);
});

// The pages themselves, rendered with Astro's own container as test/pages.test.mjs does.
const { experimental_AstroContainer } = await import('astro/container');
const { fakeD1 } = await import('./support/d1.mjs');
const { default: config } = await import('../event.config.ts');
// The reply form is gone once the events are over, and a host's own tests run on any day, so these run the
// day before the reply-by date, while it is open. The tests about later days pin their own.
const beforeReplyBy = noonOn(config.rsvpBy, -1) + 3 * 60_000;
Date.now = () => beforeReplyBy;
globalThis[Symbol.for('test.clock')] = () => Date.now();
const { site: siteConfig } = await import('../src/lib/config.ts');
const { ensureSchema, db, loadHousehold } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const { saveHouseholdReply, clean } = await import('../src/lib/rsvp.ts');
const { themes } = await import('../src/themes/index.ts');
const container = await experimental_AstroContainer.create();

const slugs = config.events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const header = ['household_id', 'person_id', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', 'family_size', 'children', ...slugs.map(col)].join(',');
const row = (...cells) => cells.join(',');
const all = slugs.map(() => 'Y');
const openEvent = config.events.find((e) => e.public && e.openRsvp);

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST };
  await ensureSchema();
}
async function render(name, { session = null, path = '/', method = 'GET', form, cookie } = {}) {
  const init = { method, headers: cookie ? { cookie } : {} };
  if (form) { init.body = new URLSearchParams(Object.entries(form)); init.headers['content-type'] = 'application/x-www-form-urlencoded'; }
  const res = await container.renderToResponse((await import(`../src/pages/${name}.astro`)).default, {
    request: new Request(`https://x.test${path}`, init), locals: { session, returnTo: path },
  });
  return { res, html: res.status >= 300 && res.status < 400 ? '' : await res.text() };
}
const flagFrom = (res) => /(__Host-saved=[^;]+)/.exec([...(Reflect.get(res, Symbol.for('astro.cookies'))?.headers() ?? [])].join('\n'))?.[1];
const guest = { r: 'guest', v: 'x', exp: Date.now() + 3600_000 };
const household = (h) => ({ r: 'household', h, v: 'x', exp: Date.now() + 3600_000 });
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
/** A household's whole reply: everyone says `say` to every event they're invited to. */
async function replyAll(id, say, extra = {}) {
  const h = await loadHousehold(id);
  const listed = h.people.filter((p) => !p.plus_one_of);
  const form = { by: listed[0].id, rev: h.household.rev ?? '', ...extra };
  for (const p of listed) for (const s of slugs) if (h.invitations.some((i) => i.person_id === p.id && i.event === s)) form[`a:${p.id}:${s}`] = say;
  return form;
}

test('the RSVP form says who sees the answers, and that needs are shared only to get things ready', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', 'Pat', 'Tester', 'adult', 0, '', '', ...all)].join('\n'), 'https://x.test');
  const pages = [(await render('rsvp', { path: '/rsvp/', session: household('H1') })).html];
  if (openEvent) pages.push((await render('rsvp', { path: '/rsvp/', session: guest })).html);
  for (const html of pages) {
    assert.match(html, /id="rsvp-form"|name="attending"/);
    assert.doesNotMatch(text(html), /go only to/);
    assert.match(text(html), /We share dietary and access needs only with the people who need them to get things ready/);
  }
});

test('a family listed by size says how many adults and how many children are coming', async () => {
  await site();
  await importGuests([header, row('F1', '', '', 'Okafor', '', 0, 4, 2, ...all)].join('\n'), 'https://x.test');
  const [{ slug, title }] = siteConfig.events;
  const { html } = await render('rsvp', { path: '/rsvp/', session: household('F1') });
  assert.match(html, new RegExp(`name="n:${slug}:adults"`));
  assert.match(html, new RegExp(`name="n:${slug}:children"`));
  assert.doesNotMatch(html, new RegExp(`name="n:${slug}"`));

  // One adult and both children: the children's places are the ones marked coming.
  let h = await loadHousehold('F1');
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  for (const s of slugs) { f.set(`n:${s}:adults`, '1'); f.set(`n:${s}:children`, '2'); }
  f.set(`n:${slug}:children`, '');
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, [`how many children are coming to ${theEvent(title)}`]);
  f.set(`n:${slug}:children`, '2');
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, []);
  h = await loadHousehold('F1');
  const coming = h.replies.filter((r) => r.event === slug && r.attending).map((r) => h.people.find((p) => p.id === r.person_id));
  assert.equal(coming.filter((p) => p.is_child).length, 2);
  assert.equal(coming.filter((p) => !p.is_child).length, 1);

  // A number left out is marked at its own box, with its own message.
  const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('F1'), form: { rev: h.household.rev ?? '', [`n:${slug}:adults`]: '1', [`n:${slug}:children`]: '' } });
  assert.match(sent.html, new RegExp(`<a href="#n-${slug}-children"[^>]*>how many children are coming`));
  assert.match(sent.html, new RegExp(`id="n-${slug}-children"[^>]*aria-invalid="true"|aria-invalid="true"[^>]*id="n-${slug}-children"`));
  assert.match(sent.html, new RegExp(`id="n-${slug}-children-error"`));
});

test('a household asked to look over its reply again sees “Finish your reply”, and a save clears it', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', 'Pat', 'Tester', 'adult', 0, '', '', ...all)].join('\n'), 'https://x.test');
  const form = await replyAll('H1', 'yes');
  assert.equal((await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form })).res.status, 303);
  assert.match(text((await render('index', { session: household('H1') })).html), /Thank you for your reply/);

  // An import cleared the household's need and note, so it is asked again.
  await db().prepare('UPDATE households SET needs_reconfirm = 1 WHERE id = ?').bind('H1').run();
  const home = text((await render('index', { session: household('H1') })).html);
  assert.match(home, /Finish your reply/);
  assert.match(home, /look over your reply once more/);
  assert.doesNotMatch(home, /Thank you for your reply/);
  assert.match(text((await render('rsvp', { path: '/rsvp/', session: household('H1') })).html), /Please look over your reply and send it again/);

  const again = await replyAll('H1', 'yes', { access: 'yes', access_detail: 'A nut allergy' });
  assert.equal((await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: again })).res.status, 303);
  assert.equal(await db().prepare('SELECT needs_reconfirm FROM households WHERE id = ?').bind('H1').first('needs_reconfirm'), null);
  assert.match(text((await render('index', { session: household('H1') })).html), /Thank you for your reply/);
});

test('two people with the same first name are told apart by their full names', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', 'Sam', 'Lee', 'adult', 0, '', '', ...all), row('H1', 'H1-2', 'Sam', 'Park', 'adult', 0, '', '', ...all)].join('\n'), 'https://x.test');
  const form = await replyAll('H1', 'yes', { by: 'H1-2' });
  const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form });
  assert.equal(sent.res.status, 303);
  // The one who answered is kept by id, so the home page and the RSVP page name the right Sam.
  assert.equal(await db().prepare('SELECT changed_by_id FROM households WHERE id = ?').bind('H1').first('changed_by_id'), 'H1-2');
  const thanks = text((await render('rsvp', { path: '/rsvp/?saved=1', session: household('H1'), cookie: flagFrom(sent.res) })).html);
  assert.match(thanks, /Sam Lee and Sam Park/);
  const home = text((await render('index', { session: household('H1') })).html);
  assert.match(home, /Welcome, Sam Lee and Sam Park/);
  assert.match(home, /last changed by Sam Park/);
  const page = (await render('rsvp', { path: '/rsvp/', session: household('H1') })).html;
  assert.match(text(page), /Who is answering\? .*Sam Lee .*Sam Park/);
  assert.match(text(page), /last changed by Sam Park\./);
  // Nobody is chosen for the next change, which may come from the other Sam.
  assert.doesNotMatch(page, /value="H1-\d" checked/);
});

test('the thank-you repeats the need and the note, so a household can see we have them', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', 'Pat', 'Tester', 'adult', 0, '', '', ...all)].join('\n'), 'https://x.test');
  const form = await replyAll('H1', 'yes', { access: 'yes', access_detail: 'Lee has a nut allergy', note: 'See you soon' });
  const sent = await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form });
  const thanks = text((await render('rsvp', { path: '/rsvp/?saved=1', session: household('H1'), cookie: flagFrom(sent.res) })).html);
  assert.match(thanks, /Thank you/);
  assert.match(thanks, /Lee has a nut allergy/);
  assert.match(thanks, /See you soon/);
});

test('a guest’s named plus-one is kept after a No, so a later Yes still has the name', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', 'Pat', 'Tester', 'adult', 1, '', '', ...all)].join('\n'), 'https://x.test');
  await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: await replyAll('H1', 'yes', { 'bring:H1-1:1': 'yes', 'plus:H1-1:1': 'Robin Lane' }) });
  await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: await replyAll('H1', 'no') });
  const h = await loadHousehold('H1');
  assert.equal(h.replies.filter((r) => r.attending).length, 0, 'the No was saved');
  assert.match((await render('rsvp', { path: '/rsvp/', session: household('H1') })).html, /value="Robin Lane"/);
});

test('a wrong or missing answer gets its own message at its question, and the list links to it', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', 'Pat', 'Tester', 'adult', 0, '', '', ...all), row('H1', 'H1-2', 'Sam', 'Tester', 'adult', 0, '', '', ...all)].join('\n'), 'https://x.test');
  const h = await loadHousehold('H1');
  const { html } = await render('rsvp', { path: '/rsvp/', method: 'POST', session: household('H1'), form: { rev: h.household.rev ?? '' } });
  assert.match(html, /<a href="#f-by"[^>]*>who is answering<\/a>/);
  assert.match(html, /<fieldset[^>]*id="f-by"[^>]*aria-describedby="f-by-error"/);
  assert.match(html, /id="f-by-error"[^>]*>Choose who is answering\./);
});

test('after replies close, the RSVP page says so in its heading, and an error page isn’t headed “You’re invited”', async () => {
  await site();
  const { setSetting } = await import('../src/lib/db.ts');
  await setSetting('rsvp_closed', '1');
  const closed = await render('rsvp', { path: '/rsvp/', session: guest });
  assert.match(closed.html, /<h1[^>]*>Replies are closed<\/h1>/);
  const late = text((await render('rsvp', { path: '/rsvp/', method: 'POST', session: guest, form: { attending: 'yes', name: 'Robin' } })).html);
  assert.match(late, /your reply wasn’t saved/);
  const broken = await render('500', { path: '/' });
  assert.doesNotMatch(broken.html, /<h1[^>]*>[^<]*invited/i);
  assert.match(broken.html, /<h1[^>]*>Something went wrong<\/h1>/);
});

test('a note is cut by what a guest typed, so a line break counts once', () => {
  assert.equal(clean('ab\r\ncd', 5), 'ab\ncd');
  assert.equal(clean('a\r\n'.repeat(400), 1000).length, 799);
});

test('the reply-by date on the home page may break onto two lines on a small screen', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', 'Pat', 'Tester', 'adult', 0, '', '', ...all)].join('\n'), 'https://x.test');
  const { html } = await atTime(noonOn(config.rsvpBy, -1), () => render('index', { session: household('H1') }));
  assert.match(text(html), /Please reply by/);
  assert.doesNotMatch(html, /class="nowrap/);
});

// Hosts keep publishing changes after the reply-by date and after the event, so each wording is
// checked on days pinned around the host's own date, never on today's.
test('a household that hasn’t replied is asked to reply by the date, after it is still welcome to, and is no longer asked once the events are over', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', 'Pat', 'Tester', 'adult', 0, '', '', ...all)].join('\n'), 'https://x.test');
  const last = [...config.events.map((e) => e.date)].sort().pop();
  const dayIn = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: config.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
  // A day after the reply-by date where the event is, and no later than the last event. There is none when both fall on one day.
  const late = [1, 2, 3].map((d) => noonOn(config.rsvpBy, d)).find((t) => dayIn(t) > config.rsvpBy && dayIn(t) <= last);
  const page = async (name, day) => text((await atTime(day, () => render(name, { path: name === 'rsvp' ? '/rsvp/' : '/', session: household('H1') }))).html);
  for (const name of ['index', 'rsvp']) {
    assert.match(await page(name, noonOn(config.rsvpBy, -1)), /Please reply by/, `${name} the day before the reply-by date`);
    if (late) {
      const after = await page(name, late);
      assert.doesNotMatch(after, /Please reply by/, `${name} on ${new Date(late).toISOString()}`);
      assert.match(after, /We’d still love to hear from you\./, `${name} on ${new Date(late).toISOString()}`);
    }
    const over = await page(name, noonOn(last, 30));
    assert.doesNotMatch(over, /Please reply by|We’d still love to hear from you|Send reply|Change your reply/, `${name} after the events`);
    assert.match(over, /Replies are closed now that the events? (is|are) over\./, `${name} after the events`);
  }
});

// A host may pick any look, art-deco included, so only the kit's untouched sample is held to this.
test('the bat mitzvah kit’s own look is its own, not the art-deco look of a real family’s site', { skip: config.sample !== true && 'only the kit\'s own sample' }, () => {
  assert.notEqual(config.theme, 'art-deco');
  assert.ok(themes[config.theme], `the config's theme "${config.theme}" is one of the built-in looks`);
  assert.notEqual(themes[config.theme].ornament, 'deco');
});

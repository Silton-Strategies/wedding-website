// The read-only preview built by scripts/build-preview.mjs is published for anyone to read. These fail if it
// could ever be made from a real event's site or guest list, or if a saved page could still send a form,
// run a script or link somewhere that doesn't exist in the preview.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadScript, withoutScript } from './support/sample-shape.mjs';

const { makeStatic, normalizeBase, previewBanner, previewRefusals, readCsv, rewriteLink, stillActive, PREVIEW_CSP } = await loadScript('build-preview.mjs');
const skip = withoutScript('build-preview.mjs');

const root = fileURLToPath(new URL('..', import.meta.url));

// A made-up sample of the kind both kits ship, so these hold whatever the host's own files say.
const sampleConfig = { sample: true, siteName: 'Sample Celebration', placeLine: 'Quillmere', events: [{ slug: 'party', title: 'Party', place: 'The Quillmere Boathouse' }] };
const samplePage = '---\nsample: true  # The kit\'s sample page.\ntitle: Travel\n---\n\nStay nearby.\n';
const demoGuests = 'household_id,person_id,first,last,email,phone,demo_link\nD01,D01-1,Lane,Example,lane@example.com,,A family\nD02,D02-1,Quinn,Testcase,,555-0142,\n';
const sample = () => ({ config: structuredClone(sampleConfig), pages: { 'content/pages/travel.md': samplePage }, demoGuests });

test('the untouched sample may be published as a preview', { skip }, async () => {
  assert.deepEqual(await previewRefusals(sample()), []);
});

test('a config without "sample: true" is refused', { skip }, async () => {
  const s = sample();
  delete s.config.sample;
  const why = await previewRefusals(s);
  assert.equal(why.length, 1);
  assert.match(why[0], /event\.config\.ts/);
});

test('a page of the hosts\' own, without the sample line, is refused by name', { skip }, async () => {
  const s = sample();
  s.pages['content/pages/our-story.md'] = '---\ntitle: Our story\n---\n\nWe met at a real place.\n';
  const why = await previewRefusals(s);
  assert.equal(why.length, 1);
  assert.match(why[0], /content\/pages\/our-story\.md/);
});

test('a config that kept "sample: true" but lost every made-up place is refused', { skip }, async () => {
  const s = sample();
  s.config.placeLine = 'Springfield';
  s.config.events[0].place = 'The Grand Hall';
  const why = await previewRefusals(s);
  assert.equal(why.length, 1);
  assert.match(why[0], /made-up places/);
});

test('a demo guest list with an address or number that could be real is refused', { skip }, async () => {
  // Put together here, so the privacy check that reads this file doesn't take them for a real guest's.
  const at = (name, domain) => [name, domain].join('@');
  const rows = [`D03,D03-1,Pat,Doe,${at('pat', 'mail.com')},,`, `D03,D03-1,Pat,Doe,,${['299', '555', '1234'].join('-')},`, `D03,D03-1,Pat,Doe,"${at('pat', 'company.co')}, x",,`];
  for (const row of rows) {
    const why = await previewRefusals({ ...sample(), demoGuests: demoGuests + row });
    assert.equal(why.length, 1, row);
    assert.match(why[0], /src\/demo\/guests\.csv/);
  }
  assert.equal((await previewRefusals({ ...sample(), demoGuests: '' })).length, 1);
});

test('the script stops before building anything when the site is not the sample', { skip }, () => {
  const site = mkdtempSync(join(tmpdir(), 'static-preview-'));
  try {
    for (const f of ['scripts/build-preview.mjs', 'scripts/sample-check.mjs', 'src/lib/validate.ts']) cpSync(join(root, f), join(site, f));
    mkdirSync(join(site, 'content/pages'), { recursive: true });
    mkdirSync(join(site, 'src/demo'), { recursive: true });
    writeFileSync(join(site, 'event.config.ts'), `export default ${JSON.stringify({ ...sampleConfig, sample: undefined })};\n`);
    writeFileSync(join(site, 'content/pages/travel.md'), samplePage);
    writeFileSync(join(site, 'src/demo/guests.csv'), demoGuests);
    const out = join(site, 'preview-out');
    const r = spawnSync(process.execPath, [join(site, 'scripts/build-preview.mjs'), out], { cwd: site, encoding: 'utf8' });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /Nothing was built/);
    assert.match(r.stderr, /event\.config\.ts/);
    assert.equal(existsSync(out), false);
  } finally {
    rmSync(site, { recursive: true, force: true });
  }
});

test('the demo guest list reader keeps a quoted comma inside its cell', { skip }, () => {
  assert.deepEqual(readCsv('a,b\r\n"x, y",2\n\n'), [{ a: 'x, y', b: '2' }]);
});

test('the base path always has a slash at each end, and a path that climbs out is refused', { skip }, () => {
  assert.equal(normalizeBase('brit-mitzvah-website'), '/brit-mitzvah-website/');
  assert.equal(normalizeBase('/wedding-website/'), '/wedding-website/');
  assert.equal(normalizeBase(), '/');
  assert.throws(() => normalizeBase('/../elsewhere/'));
});

const origin = 'http://localhost:8999';
const savedPages = { '/': 'home/', '/rsvp/': 'rsvp/', '/faq/': 'faq/', '/admin/': 'admin/' };
const opts = (extra = {}) => ({ base: '/kit/', origin, lookup: (p) => savedPages[p], files: new Set(['/calendar/party.ics']), assets: new Set(), ...extra });

test('links lead to the saved pages under the base path, or to the nearest saved page above them', { skip }, () => {
  const o = opts();
  assert.equal(rewriteLink('/faq/', o), '/kit/faq/');
  assert.equal(rewriteLink('/faq', o), '/kit/faq/');
  assert.equal(rewriteLink('/rsvp/?saved=1#form', o), '/kit/rsvp/#form');
  assert.equal(rewriteLink(`${origin}/`, o), '/kit/home/');
  assert.equal(rewriteLink('/admin/settings/', o), '/kit/admin/');
  assert.equal(rewriteLink('/not-saved/', o), '/kit/home/');
  assert.equal(rewriteLink('#main', o), '#main');
  assert.equal(rewriteLink('mailto:hosts@example.com', o), 'mailto:hosts@example.com');
  assert.equal(rewriteLink('https://maps.example.com/x', o), 'https://maps.example.com/x');
});

test('downloads and calendar files that were not saved lead nowhere, and styles and photos are collected', { skip }, () => {
  const o = opts({ lookup: (p) => ({ '/faq/': 'faq/' })[p] });
  assert.equal(rewriteLink('/admin/export/households.csv', o), undefined);
  assert.equal(rewriteLink('/calendar/shabbat.ics', o), undefined);
  assert.equal(rewriteLink('/calendar/party.ics', o), '/kit/calendar/party.ics');
  assert.equal(rewriteLink('/somewhere/', o), undefined);
  assert.equal(rewriteLink('javascript:alert(1)', o), undefined);
  assert.equal(rewriteLink('/_astro/site.css', o), '/kit/_astro/site.css');
  assert.equal(rewriteLink('/photos/placeholder.png', o), '/kit/photos/placeholder.png');
  assert.deepEqual([...o.assets].sort(), ['/_astro/site.css', '/photos/placeholder.png']);
});

const page = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/_astro/site.css"><style>.a > .b { background: url(/_astro/bg.png) }</style><meta http-equiv="refresh" content="0;url=/x"></head>
<body class="door-page"><aside class="demo" aria-label="About this demo" data-astro-cid-1><p>Guest password: <code>welcome</code></p></aside>
<form method="post" action="/sign-in/"><input type="hidden" name="to" value="/"><input id="p" name="password" type="password" value="typed" autofocus><button class="btn btn--solid" type="submit">Enter</button></form>
<form method="post" action="/rsvp/" enctype="multipart/form-data" onsubmit="send()"><input type="file" name="f"><textarea name="t"></textarea><select name="s"><option>1</option></select><button type="submit" formaction="/elsewhere/">Send</button><button type="button" onclick="fetch('/x')">More</button></form>
<a href="/admin/export/households.csv" onclick="x()">Download</a><img src="/photos/placeholder.png" srcset="/photos/placeholder.png 1x, /photos/big.png 2x">
<script>fetch('/admin/api/summary', { method: 'POST' })</script><script type="module" src="/_astro/page.js"></script></body></html>`;

test('a saved page runs no script, sends no form and keeps the door\'s Enter button as a link home', { skip }, () => {
  const o = opts({ entries: { '/sign-in/': 'home/' }, banner: previewBanner() });
  const html = makeStatic(page, o);
  assert.deepEqual(stillActive(html), []);
  assert.doesNotMatch(html, /<script|fetch\(|onsubmit|onclick|formaction|method=|action=|enctype=|autofocus|refresh/i);
  assert.doesNotMatch(html, /About this demo|welcome|value="typed"/);
  assert.match(html, /<a class="btn btn--solid" href="\/kit\/home\/">Enter<\/a>/);
  assert.match(html, /<button type="submit" disabled>Send<\/button>/);
  assert.equal((html.match(/ disabled/g) ?? []).length, 7);
  assert.match(html, /<a aria-disabled="true" title="[^"]+">Download<\/a>/);
  assert.match(html, /href="\/kit\/_astro\/site\.css"/);
  assert.match(html, /\.a > \.b \{ background: url\(\/kit\/_astro\/bg\.png\) \}/);
  assert.match(html, /srcset="\/kit\/photos\/placeholder\.png 1x, \/kit\/photos\/big\.png 2x"/);
  assert.ok(html.includes(`<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP}">`));
  assert.match(PREVIEW_CSP, /script-src 'none'/);
  assert.match(PREVIEW_CSP, /form-action 'none'/);
  assert.match(PREVIEW_CSP, /connect-src 'none'/);
  assert.ok(html.includes('<body class="door-page"><aside class="kit-preview"'));
  for (const a of ['/_astro/site.css', '/_astro/bg.png', '/photos/placeholder.png', '/photos/big.png']) assert.ok(o.assets.has(a), a);
  assert.equal(o.assets.has('/_astro/page.js'), false);
});

test('the last check finds anything on a page that could still act', { skip }, () => {
  assert.deepEqual(stillActive('<form action="/x"><input name="a" disabled></form>'), ['a form with an address']);
  assert.deepEqual(stillActive('<p>Sign on=here</p><button disabled>Go</button>'), []);
  assert.deepEqual(stillActive('<input name="a">'), ['an enabled input']);
  assert.deepEqual(stillActive('<a href="#" onclick="x()">x</a>'), ['an event handler']);
  assert.deepEqual(stillActive('<script>1</script>'), ['a script']);
});

test('every page says it is a preview with made-up guests and that nothing is saved or sent, and admin pages say they are the hosts\' view', { skip }, () => {
  const guest = previewBanner({ links: [{ label: 'The door', href: '/kit/' }] });
  const admin = previewBanner({ admin: true });
  for (const b of [guest, admin]) {
    assert.match(b, /preview with made-up guests/);
    assert.match(b, /Nothing typed here is saved or sent/);
  }
  assert.match(admin, /what the hosts see/);
  assert.doesNotMatch(guest, /what the hosts see/);
  assert.match(guest, /<a href="\/kit\/">The door<\/a>/);
});

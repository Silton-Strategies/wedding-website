// A link from one page to another that was renamed or deleted, like [gifts](/gifts/) once gifts.md is
// gone, shows guests the page-not-found page. This fails if the check lets one through, or stops a link to
// one of the site's own addresses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { copySite, cleanEnv } from './support/site-copy.mjs';
import config from '../event.config.ts';

test('a link to a page that isn\'t there stops the check, and the site\'s own addresses pass', () => {
  const dir = copySite(join(mkdtempSync(join(tmpdir(), 'page-links-')), 'site'));
  const check = () => spawnSync(process.execPath, [join(dir, 'scripts/check-config.mjs')], { cwd: dir, encoding: 'utf8', env: cleanEnv() });
  try {
    rmSync(join(dir, 'content/pages'), { recursive: true, force: true });
    mkdirSync(join(dir, 'content/pages'), { recursive: true });
    // The guide button would lead to a page these tests delete.
    const own = { ...config };
    delete own.guide;
    writeFileSync(join(dir, 'event.config.ts'), `export default ${JSON.stringify(own)};\n`);
    const fine = '---\ntitle: Travel\n---\n\n[Reply](/rsvp/), [the calendar](/calendar/party.ics), [the map](/photos/map.png), [up](/#top), [FAQ](/faq/#parking), <a href="/travel">here</a> and [the web](https://example.com/gifts/).\n';
    writeFileSync(join(dir, 'content/pages/travel.md'), fine);
    writeFileSync(join(dir, 'content/pages/faq.md'), '---\ntitle: FAQ\n---\n\nSee [travel](/travel/).\n');
    const ok = check();
    assert.doesNotMatch(ok.stdout + ok.stderr, /leads to a page that isn't there/, ok.stdout + ok.stderr);
    writeFileSync(join(dir, 'content/pages/faq.md'), '---\ntitle: FAQ\n---\n\nSee [the registry](/gifts/) and <a href="/our-story/">our story</a>.\n<!-- Hosts: an old link in a note, like [this](/old/), never reaches guests. -->\n\n[map]: /directions\n');
    const r = check();
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const out = r.stdout + r.stderr;
    assert.match(out, /content\/pages\/faq\.md: the link to \/gifts\/ leads to a page that isn't there, because content\/pages has no gifts\.md\. The pages are: \/faq\/, \/travel\/\. Change the link to one of them, or remove it/);
    assert.match(out, /the link to \/our-story\/ leads to a page/);
    assert.match(out, /the link to \/directions leads to a page/);
    assert.doesNotMatch(out, /\/old\//);
  } finally {
    rmSync(join(dir, '..'), { recursive: true, force: true });
  }
});

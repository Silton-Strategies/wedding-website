// Page settings and wrangler.jsonc as hosts type them on GitHub's website or in Windows Notepad. These fail
// if a colon in a title passes the check and then breaks the build with a raw error, if a list of events
// written without brackets gets no hint, or if Notepad's invisible first character reads as a typing mistake.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';
import { parseJsonc, unquotedColonProblems, validateConfig } from '../src/lib/validate.ts';
import { copySite, cleanEnv } from './support/site-copy.mjs';

const events = [{ slug: 'luncheon', title: 'Lunch', place: 'Hall', date: '2030-05-04', time: '12:00' }, { slug: 'sunday-bowling', title: 'Bowling', place: 'Lanes', date: '2030-05-05', time: '10:00' }];
const config = { kind: 'other', siteName: 'S', hosts: 'H', contact: 'C', placeLine: 'P', hero: { name: 'N' }, timeZone: 'America/New_York', rsvpBy: '2030-04-01', theme: 't', rsvp: {}, events };

test('a colon followed by a space in a page setting is caught, and the quoted form it suggests reads as the same words', () => {
  for (const [line, key, words] of [
    ["title: Theo's Q&A: the basics", 'title', "Theo's Q&A: the basics"],
    ['menu: FAQ:', 'menu', 'FAQ:'],
    ['label: He said "yes": the story  # a note', 'label', 'He said "yes": the story'],
  ]) {
    const [problem] = unquotedColonProblems('faq', `${line}\norder: 2`);
    assert.ok(problem, line);
    assert.match(problem, /^content\/pages\/faq\.md: the \w+: setting has a colon followed by a space/);
    assert.match(problem, /Wrap the words in quotes/);
    // The suggestion is what a host types, so it must read back as the same words.
    const suggested = /like (.*)\.$/.exec(problem)[1];
    assert.deepEqual(parse(suggested), { [key]: words }, suggested);
  }
  // Times, web addresses, quoted words, lists and blocks are fine as they are.
  const fine = ['title: Brunch at 11:30', 'livestream: https://stream.example.com/a', 'title: "Q&A: the basics"', "title: 'Q&A: the basics'", 'for: [luncheon]', 'title: >', '  Q&A: the basics', 'for:', '  - luncheon', 'title: Q # Hosts: a note'];
  assert.deepEqual(unquotedColonProblems('faq', fine.join('\n')), []);
});

test('npm run check stops on a page whose title has an unquoted colon, before the build would', async () => {
  const copy = copySite(mkdtempSync(join(tmpdir(), 'page-settings-quotes-')));
  try {
    mkdirSync(join(copy, 'content/pages'), { recursive: true });
    writeFileSync(join(copy, 'content/pages/zz-questions.md'), "---\ntitle: Theo's Q&A: the basics\n---\n\nAsk us anything.\n");
    const child = spawn(process.execPath, [join(copy, 'scripts/check-config.mjs')], { cwd: copy, env: cleanEnv() });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    const code = await new Promise((done) => child.on('close', done));
    assert.equal(code, 1, out);
    assert.ok(out.includes(`content/pages/zz-questions.md: the title: setting has a colon followed by a space in its words (Theo's Q&A: the basics), which the page's settings can't read. Wrap the words in quotes, like title: "Theo's Q&A: the basics".`), out);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

test('a for: list written without brackets says to add them', () => {
  const problems = validateConfig(config, ['t'], [{ slug: 'games', for: 'luncheon, sunday-bowling' }]);
  assert.ok(problems.includes('content/pages/games.md: for: lists more than one event without brackets, so it\'s read as one name. Put the list in square brackets, like for: [luncheon, sunday-bowling].'), problems.join('\n'));
  assert.deepEqual(validateConfig(config, ['t'], [{ slug: 'games', for: 'luncheon' }]), []);
});

test('wrangler.jsonc saved with a byte order mark reads as Wrangler reads it', () => {
  assert.deepEqual(parseJsonc('﻿{\n  // the site\n  "name": "spring-celebration",\n}\n'), { name: 'spring-celebration' });
});

test('an apostrophe inside single-quoted page settings is named, and the double-quoted form it suggests reads as the same words', async () => {
  const { pageSettingProblems } = await import('../src/lib/validate.ts');
  for (const [line, key, words] of [
    ["title: 'Rae's travel tips'", 'title', "Rae's travel tips"],
    ["menu: 'Kids' corner'", 'menu', "Kids' corner"],
    ["label: 'Sam's \"big\" day'", 'label', 'Sam’s "big" day'],
  ]) {
    const problems = pageSettingProblems('travel', `${line}\norder: 2`);
    assert.equal(problems.length, 1, `${line}\n${problems.join('\n')}`);
    assert.match(problems[0], /^content\/pages\/travel\.md: the \w+: setting has an apostrophe inside words that start and end with a single quote/);
    const suggested = /like (.*), or type a curly apostrophe/.exec(problems[0])[1];
    assert.deepEqual(parse(suggested), { [key]: words }, suggested);
  }
  for (const fine of ["title: 'Rae''s travel tips'", "title: \"Rae's travel tips\"", "title: Rae's travel tips", "title: 'Travel' # a note", "for: ['party', 'brunch']"]) assert.deepEqual(pageSettingProblems('travel', fine), [], fine);
});

test('npm run check names an apostrophe in a page\'s settings once, without the vaguer "can\'t be read" line too', async () => {
  const copy = copySite(mkdtempSync(join(tmpdir(), 'page-settings-quotes-')));
  try {
    mkdirSync(join(copy, 'content/pages'), { recursive: true });
    writeFileSync(join(copy, 'content/pages/zz-travel.md'), "---\ntitle: 'Rae's travel tips'\n---\n\nHow to get here.\n");
    const child = spawn(process.execPath, [join(copy, 'scripts/check-config.mjs')], { cwd: copy, env: cleanEnv() });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    const code = await new Promise((done) => child.on('close', done));
    assert.equal(code, 1, out);
    assert.match(out, /content\/pages\/zz-travel\.md: the title: setting has an apostrophe inside words/);
    assert.doesNotMatch(out, /zz-travel\.md, near line \d+: the settings at the top of the page can't be read/);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

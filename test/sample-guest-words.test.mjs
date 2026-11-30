// The kits' sample pages may go live with only the names changed, because their explanations read as
// general facts. These check that a guest new to the occasion is told what its words mean on a page they
// can see, that customs which vary are written as customs, and that the wedding kit gives couples a guide
// to their ceremony to start from. They read the samples kept in the maintainers' workspace, so a host's
// own pages never fail them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { KIT_ONLY, kitVariants, kitWorkspace, variantsDir } from './support/sample-shape.mjs';
import { pageSettings, readPageFor } from '../src/lib/validate.ts';

const skip = !kitWorkspace && 'only in the kit\'s own workspace';
const engineDir = fileURLToPath(new URL('../', import.meta.url));
const strip = (text) => text.replace(/^﻿?(?:\s*\n)?---[ \t]*\r?\n[\s\S]*?\r?\n---/, '').replace(/<!--[\s\S]*?-->/g, ' ');
const notes = (text) => [...text.matchAll(/<!--([\s\S]*?)-->/g)].map((m) => m[1]).join(' ');

/** Each sample the workspace holds: the engine's own copy of the mitzvah sample, and each kit's. */
async function samples() {
  const out = [];
  for (const dir of [engineDir, ...kitVariants.map((k) => `${variantsDir}${k}/`)]) {
    if (!existsSync(`${dir}content/pages`)) continue;
    const { default: config } = await import(pathToFileURL(`${dir}event.config.ts`).href);
    const pages = Object.fromEntries(readdirSync(`${dir}content/pages`).filter((f) => f.endsWith('.md')).map((f) => {
      const raw = readFileSync(`${dir}content/pages/${f}`, 'utf8');
      const head = pageSettings(raw) ?? '';
      const f4 = readPageFor(head);
      return [f.replace(/\.md$/, ''), { raw, text: strip(raw), for: f4 === undefined ? undefined : [f4].flat() }];
    }));
    out.push({ dir, config, pages, source: readFileSync(`${dir}event.config.ts`, 'utf8') });
  }
  return out;
}

/**
 * Every place a guest reads words from, with the events whose households see it: the site's name and
 * welcome line reach every signed-in guest, an event's title and note reach the households invited to it,
 * and a page reaches everyone unless its for: line keeps it to some events.
 */
function places({ config, pages }) {
  return [
    { where: 'event.config.ts (site name and welcome line)', for: undefined, text: [config.siteName, ...Object.values(config.hero)].join(' ') },
    ...config.events.map((e) => ({ where: `event.config.ts (event ${e.slug})`, for: [e.slug], text: [e.title, e.label, e.note].join(' ') })),
    ...Object.entries(pages).map(([slug, p]) => ({ where: `content/pages/${slug}.md`, for: p.for, text: p.text })),
  ];
}

// Whoever can see `used` can always see `explained`: a page for everyone, or one kept to every event `used` is.
const covers = (explained, used) => explained.for === undefined || (used.for !== undefined && used.for.every((s) => explained.for.includes(s)));

const TERMS = {
  'brit-mitzvah': [
    { word: /\bba[rt] mitzvah\b/i, means: /mitzvah marks the time when a Jewish young person/i },
    { word: /\bShabbat\b/, means: /Shabbat, the Jewish day of rest/ },
    { word: /\bmitzvah project\b/i, means: /mitzvah project, a service project/i },
    { word: /\bchallah\b/i, means: /challah, a braided bread/i },
    { word: /\bhora\b/i, means: /hora:?\*{0,2} a joyful circle dance/i },
    { word: /\bkiddush\b/i, means: /kiddush, the blessing over wine/i },
    { word: /\baliyah\b/i, means: /aliyah, the honor of saying a blessing/i },
    { word: /\btzedakah\b/i, means: /Tzedakah \(giving to charity\)/i },
    { word: /\bTorah\b/, means: /Torah(?:,| is) the scroll that holds the first five books/ },
    { word: /\bcocktail attire\b/i, means: /cocktail attire, which means/i },
    { word: /\bShabbat shalom\b/i, means: /Shabbat shalom" is the Shabbat greeting/i },
  ],
  wedding: [
    { word: /\bwedding party\b/i, means: /wedding party(?:, the|\n\nThese are the) friends and family/i },
    { word: /\bgarden formal\b/i, means: /garden formal, which means/i },
    { word: /\brehearsal dinner\b/i, means: /rehearsal dinner\b[\s\S]*\bdinner the night before\b/i },
  ],
};

test('every word a sample guest page leaves unexplained is explained on a page every one of its readers sees', { skip }, async () => {
  const all = await samples();
  assert.ok(all.length >= 3, 'the engine and both kits');
  for (const sample of all) {
    const terms = TERMS[sample.config.kind];
    assert.ok(terms, `${sample.dir} has terms for its kind`);
    const seen = places(sample);
    for (const { word, means } of terms) {
      const uses = seen.filter((p) => word.test(p.text));
      for (const used of uses) {
        const told = seen.filter((p) => means.test(p.text) && covers(p, used));
        assert.ok(told.length, `${sample.dir}: ${used.where} uses ${word}, but no page that all its readers see explains it`);
      }
    }
  }
});

test('the mitzvah sample tells hosts that party guests never see the guide, and writes varying customs as customs', { skip }, async () => {
  for (const { dir, config, pages } of (await samples()).filter((s) => s.config.kind === 'brit-mitzvah')) {
    // The party's own page is the one page a household invited only to the party reads about its customs.
    const guide = pages[config.guide.page];
    const party = pages.evening;
    assert.ok(party.for && !party.for.some((s) => guide.for?.includes(s)), `${dir}: the guide never reaches the party's page`);
    assert.match(notes(party.raw), /never see the guide/, `${dir}evening.md`);
    const expect = pages['what-to-expect'];
    assert.doesNotMatch(expect.text, /Guests who aren't Jewish don't wear one/, `${dir} tallit custom`);
    assert.match(expect.text, /In many congregations only Jewish adults wear one/, `${dir} tallit custom`);
    assert.match(notes(expect.raw), /If there's no Torah reading[\s\S]*tutor, cantor or community leader/, `${dir} a family without a rabbi or a Torah reading`);
    assert.match(notes(expect.raw), /for women too/, `${dir} head coverings for women`);
  }
});

test('the wedding sample gives couples a guide to their ceremony, ready to feature on the home page', { skip }, async () => {
  const weddings = (await samples()).filter((s) => s.config.kind === 'wedding');
  assert.ok(weddings.length, 'the wedding kit');
  for (const { dir, config, pages, source } of weddings) {
    const page = pages['ceremony-guide'];
    assert.ok(page, `${dir}content/pages/ceremony-guide.md`);
    assert.match(page.raw, /^sample: true/m);
    assert.deepEqual(page.for, ['ceremony']);
    assert.ok(config.events.some((e) => e.slug === 'ceremony'));
    const said = notes(page.raw);
    // What a guest from another family's tradition most needs: each custom named, explained the first time,
    // what to wear, whether cultural dress is welcome, and any colors to avoid.
    for (const need of [/chuppah/, /baraat/, /tea ceremony|paebaek/, /in a few words the first time/, /cultural dress/, /colors to avoid/, /keep the length the same/]) {
      assert.match(said, need, `${dir}ceremony-guide.md host notes`);
    }
    assert.match(page.text, /Traditional and cultural dress is warmly welcome/);
    // A written-out guide block a couple can switch to.
    assert.match(source, /^\s*\/\/\s*page: 'ceremony-guide',/m);
    for (const slug of ['schedule', 'faq']) assert.match(notes(pages[slug].raw), /garden formal/i, `${dir}${slug}.md tells hosts to explain the dress code`);
  }
});

test('guide 6 names the High Holy Days and Passover, and its Shabbat notes are for any event whose guests keep it', { skip: KIT_ONLY }, () => {
  const guide = readFileSync(new URL('../guides/06-rsvp-and-events.md', import.meta.url), 'utf8');
  const festivals = /Major festival days keep many guests with their own families[^\n]*/.exec(guide)?.[0] ?? '';
  for (const day of ['Rosh Hashanah', 'Yom Kippur', 'Passover']) assert.match(festivals, new RegExp(day));
  assert.match(guide, /If your event is Jewish, or some of your guests keep Shabbat:/);
});

test('in the wedding sample, nothing a reception-only household reads talks about the ceremony', { skip }, async () => {
  for (const sample of (await samples()).filter((s) => s.config.kind === 'wedding')) {
    const reception = { for: ['reception'] };
    for (const place of places(sample).filter((p) => covers(p, reception))) {
      assert.doesNotMatch(place.text, /ceremony/i, `${sample.dir}: ${place.where}`);
    }
  }
});

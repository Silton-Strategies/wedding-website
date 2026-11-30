// A name in another script can sit under the main name on the home page, marked with its language so a
// screen reader reads it in the right voice, and a Hebrew name set the older way still shows as before.
// The config checks catch a name with no language tag, a made-up direction, and a misspelled part.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import { GUEST } from './support/passwords.mjs';

const { experimental_AstroContainer } = await import('astro/container');
const { default: config } = await import('../event.config.ts');
const { ensureSchema } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const { site } = await import('../src/lib/config.ts');
const { validateConfig, configWarnings } = await import('../src/lib/validate.ts');
const container = await experimental_AstroContainer.create();

const slugs = config.events.map((e) => e.slug);
const header = ['household_id', 'person_id', 'household_name', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', 'family_size', 'children', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const household = { r: 'household', h: 'H1', v: 'x', exp: Date.now() + 3600_000 };
const withHero = (change) => ({ ...config, hero: { ...config.hero, ...change } });
const themes = [config.theme];

async function home() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST };
  await ensureSchema();
  await importGuests([header, ['H1', 'H1-1', '', 'Pat', 'Tester', 'adult', 0, '', '', ...slugs.map(() => 'Y')].join(',')].join('\n'), 'https://x.test');
  const page = (await import('../src/pages/index.astro')).default;
  const res = await container.renderToResponse(page, { request: new Request('https://x.test/', { headers: { 'cf-connecting-ip': '192.0.2.9' } }), locals: { session: household, returnTo: '/' } });
  return res.text();
}

// The host's own hero is put back after each test, so these run the same for any config.
async function withSiteHero(change, run) {
  const before = { ...site.hero };
  try {
    delete site.hero.hebrewName;
    delete site.hero.otherName;
    Object.assign(site.hero, change);
    await run();
  } finally {
    for (const k of Object.keys(site.hero)) delete site.hero[k];
    Object.assign(site.hero, before);
  }
}

test('a name in another script shows under the name, with its language and direction', async () => {
  await withSiteHero({ otherName: { text: 'سلمى', lang: 'ar', dir: 'rtl' } }, async () => {
    assert.match(await home(), /<span class="other-name[^"]*" lang="ar" dir="rtl"[^>]*>سلمى<\/span>/);
  });
  await withSiteHero({ otherName: { text: '하늘', lang: 'ko' } }, async () => {
    // With no dir, the browser works out the direction from the letters.
    assert.match(await home(), /<span class="other-name[^"]*" lang="ko" dir="auto"[^>]*>하늘<\/span>/);
  });
});

test('hebrewName works as before, and can sit beside a name in another script', async () => {
  await withSiteHero({ hebrewName: 'אביגיל רות', otherName: { text: '하늘', lang: 'ko' } }, async () => {
    const html = await home();
    assert.match(html, /<span class="hebrew[^"]*" lang="he" dir="rtl"[^>]*>אביגיל רות<\/span>/);
    assert.match(html, /lang="ko"[^>]*>하늘</);
    assert.ok(html.indexOf('אביגיל רות') < html.indexOf('하늘'), 'the Hebrew name comes first');
  });
  await withSiteHero({}, async () => {
    assert.doesNotMatch(await home(), /other-name|lang="he"/);
  });
});

test('a Yiddish name given as otherName takes the Hebrew font', async () => {
  await withSiteHero({ otherName: { text: 'שׂרה', lang: 'yi', dir: 'rtl' } }, async () => {
    assert.match(await home(), /<span class="hebrew[^"]*" lang="yi" dir="rtl"/);
  });
});

test('the config checks catch an otherName that would be read wrong or do nothing', () => {
  assert.deepEqual(validateConfig(withHero({ otherName: { text: '하늘', lang: 'ko' } }), themes), validateConfig(withHero({ otherName: undefined }), themes));
  assert.deepEqual(validateConfig(withHero({ otherName: { text: 'سلمى', lang: 'ar', dir: 'rtl' } }), themes), validateConfig(withHero({ otherName: undefined }), themes));
  const said = (otherName) => validateConfig(withHero({ otherName }), themes).join('\n');
  assert.match(said({ text: '하늘' }), /hero\.otherName needs lang/);
  // A language's name typed where its tag goes is named as one, with the tag to use.
  assert.match(said({ text: '하늘', lang: 'korean' }), /hero\.otherName's lang \('korean'\) isn't a language tag\. Use the short tag for the language, like 'ko' for Korean\./);
  assert.match(said({ text: 'ലക്ഷ്മി', lang: 'Malayalam' }), /like 'ml' for Malayalam\./);
  assert.match(said({ text: '하늘', lang: 'k o' }), /hero\.otherName's lang \('k o'\) isn't a language tag/);
  assert.match(said({ text: '', lang: 'ko' }), /hero\.otherName should look like/);
  assert.match(said('하늘'), /hero\.otherName should look like/);
  assert.match(said({ text: 'سلمى', lang: 'ar', dir: 'right' }), /dir should be 'rtl'/);
  const warned = configWarnings(withHero({ otherName: { text: 'سلمى', lang: 'ar', direction: 'rtl' } })).join('\n');
  assert.match(warned, /"direction" in hero\.otherName isn't a setting the site reads/);
  assert.match(configWarnings({ ...config, otherName: { text: '하늘', lang: 'ko' } }).join('\n'), /"otherName" isn't a setting.*It goes inside hero/);
});

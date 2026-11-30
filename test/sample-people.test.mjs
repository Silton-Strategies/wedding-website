// A host may delete every `sample: true` line and change the sample's town without reading the pages through.
// These fail if pages that still tell guests about the sample's child, or to ask the sample's parents or
// couple, could then go live, or if a real family that shares a name with the sample were stopped by it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { kitVariants, kitWorkspace, variantsDir } from './support/sample-shape.mjs';
import { configText, describeLeftovers, findSampleLeftovers, visibleText, SAMPLE_FLAG } from '../scripts/sample-check.mjs';

const words = (found) => found.map((f) => f.word);
const theo = { siteName: 'Theo’s Bar Mitzvah', hosts: 'Sam and Lee', contact: 'Sam or Lee', hero: { name: 'Theo Adler' }, placeLine: 'Ashby' };
const priya = { siteName: 'Priya & Sam', hosts: 'Priya and Sam', contact: 'Priya or Sam', hero: { name: 'Priya Shah & Sam Ortiz' }, placeLine: 'Ashby' };

test('a bar mitzvah page that still names the sample\'s child or parents stops the deploy on its own', () => {
  const texts = {
    'event.config.ts': configText(theo),
    'content/pages/what-to-expect.md': visibleText('Avery chants from the Torah, and Avery and her family may be lifted up on chairs.'),
    'content/pages/faq.md': visibleText('Questions? Reach out to Dana or Chris.'),
  };
  const found = findSampleLeftovers(texts);
  assert.ok(words(found).includes('Avery'), words(found).join(', '));
  assert.ok(words(found).includes('Dana or Chris'), words(found).join(', '));
  // "Dana" and "Chris" are inside "Dana or Chris" on the same page, so they aren't listed a second time.
  assert.ok(!words(found).includes('Dana') && !words(found).includes('Chris'), words(found).join(', '));
  const said = describeLeftovers(found);
  assert.match(said, /"Avery" in content\/pages\/what-to-expect\.md\. It names one of the sample's made-up people/);
  assert.match(said, /KEEP_SAMPLE_WORDS="Avery"/);
  // Kept on purpose, it passes.
  assert.deepEqual(words(findSampleLeftovers(texts, { keep: ['Avery', 'Dana or Chris'] })), []);
});

test('a wedding FAQ that still names the sample\'s couple stops the deploy on its own', () => {
  const found = findSampleLeftovers({ 'event.config.ts': configText(priya), 'content/pages/faq.md': visibleText('If you have a question, please ask Jamie or Morgan.') });
  assert.deepEqual(words(found), ['Jamie or Morgan']);
  assert.ok(found[0].stranger);
});

test('a real family named Dana, Jamie or Avery still passes', () => {
  const dana = { 'event.config.ts': configText({ ...theo, hosts: 'Dana and Lee', contact: 'Dana or Lee' }), 'content/pages/faq.md': visibleText('Questions? Reach out to Dana or Lee. Dana will greet you at the door.') };
  assert.deepEqual(findSampleLeftovers(dana), []);
  const jamie = { 'event.config.ts': configText({ ...priya, siteName: 'Jamie & Sam', hosts: 'Jamie and Sam' }), 'content/pages/faq.md': visibleText('Ask Jamie or Sam.') };
  assert.deepEqual(findSampleLeftovers(jamie), []);
  const avery = { 'event.config.ts': configText({ ...theo, siteName: 'Avery’s Bar Mitzvah', hero: { name: 'Avery Adler' } }), 'content/pages/about.md': visibleText('Avery chants from the Torah.') };
  assert.deepEqual(findSampleLeftovers(avery), []);
});

// In the maintainers' workspace, each kit's own sample pages, with every `sample: true` line deleted and the
// town renamed, the way a host's assistant might leave them.
test('each kit\'s sample pages still name the sample\'s people once the sample lines and town are gone', { skip: !kitWorkspace && 'only in the kit\'s own workspace' }, async () => {
  const people = { 'brit-mitzvah': ['Avery', 'Dana or Chris'], wedding: ['Jamie or Morgan'] };
  for (const kit of kitVariants) {
    const { default: config } = await import(pathToFileURL(`${variantsDir}${kit}/event.config.ts`).href);
    const own = kit === 'wedding' ? priya : theo;
    const renamed = JSON.parse(JSON.stringify(config).replaceAll('Quillmere', 'Ashby'));
    const texts = { 'event.config.ts': configText({ ...renamed, ...own, sample: undefined }) };
    const dir = `${variantsDir}${kit}/content/pages/`;
    for (const f of readdirSync(dir)) {
      const page = readFileSync(dir + f, 'utf8').replace(/^sample[ \t]*:.*\n/m, '').replaceAll('Quillmere', 'Ashby');
      texts[`content/pages/${f}`] = visibleText(page);
    }
    const found = findSampleLeftovers(texts);
    assert.ok(!words(found).includes(SAMPLE_FLAG), kit);
    for (const name of people[kit] ?? []) assert.ok(found.some((f) => f.word === name && f.stranger), `${kit} ${name}: ${words(found).join(', ')}`);
  }
});

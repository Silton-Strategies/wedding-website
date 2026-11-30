// What the kit's own docs must tell a family at the moments that cost them most: when they update an
// older copy, when they first import a guest list, and when the site won't open on the event day. A family
// who follows docs without these points loses the security fixes in a broken build, meets Cloudflare's
// error 1102 on their first import, or has guests on their way with no start time or venue. A host's own
// copy may rewrite or delete these docs, so these run only in the kit itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { kitCopy, kitVariants, kitWorkspace, variantsDir } from './support/sample-shape.mjs';

const skip = !kitCopy && 'this copy is a host\'s own, and these check the kit\'s own docs';
const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const flat = (text) => text.replace(/\s+/g, ' ');
const between = (text, from, to) => {
  const start = text.indexOf(from);
  assert.ok(start >= 0, `found ${from}`);
  const end = to ? text.indexOf(to, start + from.length) : text.length;
  return text.slice(start, end < 0 ? text.length : end);
};

/** Every kit's README: each kit replaces the engine's README with its own when the workspace has one. */
const readmes = () => {
  const found = [['README.md', read('README.md')]];
  if (kitWorkspace) {
    for (const kit of kitVariants) {
      const path = `${variantsDir}${kit}/README.md`;
      if (existsSync(path)) found.push([`variants/${kit}/README.md`, readFileSync(path, 'utf8')]);
    }
  }
  return found;
};

test('a family on 1.0.0 is told to take the update prompt from the kit\'s release, with the lockfile and tests', { skip }, () => {
  const entry = flat(between(read('CHANGELOG.md'), '## 1.0.1', '## 1.0.0'));
  assert.match(entry, /If your copy says 1\.0\.0, paste the update prompt from the kit, not from your copy\./);
  assert.match(entry, /`package-lock\.json`, the `test` folder/);
  for (const [name, text] of readmes()) {
    const help = flat(between(text, '## Getting help', '## For helpers'));
    assert.match(help, /Copy that prompt from the kit's own GitHub page, as it is in the kit's newest release, not from your copy\./, name);
    assert.match(help, /`package-lock\.json` and the `test` folder/, name);
  }
  const prompt = flat(between(read('START-HERE.md'), "**Getting the kit's later improvements:**", '```text'));
  assert.match(prompt, /copy the prompt below from the kit's own START-HERE\.md, as it is in the kit's newest release/);
});

test('the first import, the test household in step 11, comes after the switch to Workers Paid', { skip }, () => {
  const start = read('START-HERE.md');
  const step11 = between(start, '## Step 11.', '## Step 12.');
  const paid = step11.indexOf('switch your Cloudflare account to Workers Paid');
  const importing = step11.indexOf('select **Import**');
  assert.ok(paid >= 0 && importing > paid, 'step 11 says to switch to Workers Paid before its import');
  for (const [name, text] of readmes()) {
    const need = flat(between(text, '## What you need', '## The quickest path'));
    assert.match(need, /Workers Paid plan, about 5 dollars a month/, `${name}, What you need`);
    assert.doesNotMatch(need, /A free Cloudflare account/, `${name}, What you need`);
    const cost = flat(between(text, '## What it costs', '## Privacy, in short'));
    assert.match(cost, /^## What it costs - \*\*Cloudflare costs about 5 dollars a month, from your first guest list import until after the event\.\*\*/, `${name}, What it costs`);
    assert.match(cost, /\(START-HERE\.md#step-11-test-it-with-yourself-as-a-guest\)/, `${name}, What it costs`);
  }
});

test('hosts are told to put each event\'s day, time and place in the message, and where to look in an outage', { skip }, () => {
  const step13 = flat(between(read('START-HERE.md'), '## Step 13.', '## You did it'));
  assert.match(step13, /Put the date, the start time and the place of each event the household is invited to in the message itself/);
  assert.match(step13, /Cloudflare's status page, cloudflarestatus\.com/);
  assert.match(step13, /Include the date, start time and place of each event/);
  const guide = flat(read('guides/01-setup.md'));
  const outage = between(guide, '**Guests see "Something went wrong on our side', '- **A red X');
  assert.match(outage, /Cloudflare's status page, cloudflarestatus\.com/);
  assert.match(outage, /should hold the date, the start time and the place of each event too/);
});

test('the 1.0.0 entry describes 1.0.0: four themes, and none of the deploy checks that came later', { skip }, () => {
  const entry = flat(between(read('CHANGELOG.md'), '## 1.0.0'));
  assert.match(entry, /four themes/);
  assert.doesNotMatch(entry, /five themes/);
  assert.match(entry, /1\.0\.0 doesn't check whether the repository is public or a fork/);
});

test('an update keeps a font the owner installed', { skip }, () => {
  const agents = flat(between(read('AGENTS.md'), '**Updating from the kit.**'));
  assert.match(agents, /note each package in their `dependencies` that the kit's release doesn't have and each `@import` line of theirs in `global\.css`/);
  assert.match(agents, /run `npm install` for those packages/);
});

test('the bug and question forms ask for the copy\'s version', { skip }, () => {
  for (const name of ['bug_report.md', 'question.md']) {
    const path = `.github/ISSUE_TEMPLATE/${name}`;
    assert.match(read(path), /Your copy's version: \(the "version" in your copy's package\.json\)/, path);
  }
});

test('no doc gives a number set aside for examples as one the privacy check catches', { skip }, () => {
  for (const name of ['AGENTS.md', 'CONTRIBUTING.md', 'SECURITY.md', 'guides/07-pages.md', 'guides/09-privacy-and-after.md']) {
    assert.doesNotMatch(flat(read(name)), /like `?(?:00 44 )?020 7946 0\d{3}`?/, name);
  }
});

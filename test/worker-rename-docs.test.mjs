// Renaming the Worker after personal links went out changes their address and turns the old Worker away
// from the database, and the database keeps its old name in the dashboard. A host who follows the rename
// steps without these points deletes the old Worker and leaves every sent link dead. These fail if the
// guide stops saying any of them, or if START-HERE stops pointing there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KIT_ONLY } from './support/sample-shape.mjs';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8').replace(/\s+/g, ' ');

test('the rename steps warn about sent links, the old Worker and the database\'s own name', { skip: KIT_ONLY }, () => {
  const guide = read('guides/01-setup.md');
  const steps = guide.slice(guide.indexOf('If you renamed your Worker on purpose'), guide.indexOf('Guests see "Something went wrong'));
  assert.ok(steps.includes("UPDATE settings SET value = 'your-new-name'"), 'the rename steps are where this test looks');
  assert.match(steps, /Links you already sent stop working\.[^]*find the old address and replace it with the new one/);
  assert.match(steps, /The old Worker stops serving guests once the `UPDATE` runs\.[^]*run the `UPDATE` only once the new Worker is published/);
  assert.match(steps, /The database keeps its old name\.[^]*`database_name`[^]*look for the old name there/);
  const startHere = read('START-HERE.md');
  const step4 = startHere.slice(startHere.indexOf('## Step 4.'), startHere.indexOf('## Step 5.'));
  assert.match(step4, /each one stops working until you send it again \(\[guide 1\]\(guides\/01-setup\.md#if-something-goes-wrong\)/);
});

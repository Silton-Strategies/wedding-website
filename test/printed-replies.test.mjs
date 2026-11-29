// Guards the printed Replies page, which hosts hand to a caterer or check off at the door. In print the
// table cells may break anywhere, so a long email fits its column, but that also let a narrow Reply column
// split "Coming" into "Comin" and "g". Only a browser measures layout, so this checks the rule that keeps a
// reply's words whole. It fails if the problem comes back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../src/pages/admin/index.astro', import.meta.url), 'utf8');

test('a printed reply like "Coming" breaks only between words, in both Replies tables', () => {
  const print = /@media print \{([\s\S]*?)\n  \}/.exec(page)?.[1] ?? '';
  // Cells break anywhere by default, which is what lets a column shrink below its longest word.
  assert.match(print, /\.table-wrap th, \.table-wrap td \{ overflow-wrap: anywhere;/);
  // The Reply rule names an attribute as well as the class, so it outweighs that default.
  assert.match(print, /\.table-wrap td\[data-label='Reply'\] \{ overflow-wrap: break-word; \}/);
  // Both tables label their reply cells the same way, so the one rule covers them.
  assert.equal(page.match(/<td role="cell" data-label="Reply">/g)?.length, 2);
});

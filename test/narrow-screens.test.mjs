// Guards for pages read on a phone zoomed in or with large text, and printed: the personal-link button
// fits the frame, titles and headings shrink to the screen before a word breaks, and printed phone numbers
// and emails stay whole. Only a browser measures layout, so these check the rules that make it fit.
// Each one fails if the problem comes back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');
const narrowRules = (css, width) => new RegExp(`@media \\(max-width: ${width}\\) \\{([\\s\\S]*?)\\n  \\}`).exec(css)?.[1] ?? '';

// At a 360px phone zoomed to 200 percent, a page is 180px wide. The spaced capitals of "OPEN YOUR
// INVITATION" were wider than that, so the first page every household sees scrolled sideways.
test('the door’s button closes up on a narrow screen, so the personal-link page fits a phone at 200 percent zoom', () => {
  const door = narrowRules(source('components/Door.astro'), '30rem');
  const rule = /\.door-inner :global\(\.btn\) \{([^}]*)\}/.exec(door)?.[1] ?? '';
  assert.match(rule, /padding-inline: \.6em/);
  assert.match(rule, /letter-spacing: \.02em/);
  // The personal-link page is a door, so it gets the same rule.
  assert.match(source('pages/invitation/[code].astro'), /<Door\b/);
  assert.match(source('pages/invitation/[code].astro'), /<Button type="submit">/);
});

test('titles and headings shrink to the screen’s width before a word breaks, and never below the text around them', () => {
  const css = source('styles/global.css');
  assert.match(css, /\.title \{ font-size: max\(1em, min\(var\(--title-size\), 11vw\)\);/);
  assert.match(css, /\.heading \{ font-size: max\(1em, min\(var\(--heading-size\), 9vw\)\);/);
  assert.match(css, /\.name, \.title, \.heading \{[^}]*overflow-wrap: anywhere;[^}]*hyphens: auto;/);
});

test('printed Replies keep each phone number on one line and break an email only when it can’t fit', () => {
  const page = source('pages/admin/index.astro');
  const print = /@media print \{([\s\S]*?)\n  \}/.exec(page)?.[1] ?? '';
  assert.match(print, /\.table-wrap td\[data-label='Phone'\], \.table-wrap \.phone \{ white-space: nowrap; \}/);
  assert.match(print, /\.table-wrap td\[data-label='Email'\], \.table-wrap td\[data-label='Contact'\] \{ overflow-wrap: break-word; \}/);
  // The shared-password table puts email and phone in one cell, so the phone has its own span to hold together.
  assert.match(page, /data-label="Contact">\{o\.email\}\{o\.email && o\.phone \? ', ' : ''\}\{o\.phone && <span class="phone">\{o\.phone\}<\/span>\}/);
});

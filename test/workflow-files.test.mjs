// GitHub refuses a workflow or issue form it can't parse, and then shows "Invalid workflow file"
// with no checks at all, in the kit's repos and in every family's copy. The other checks read these
// files as text, so this one parses each the way GitHub does, with duplicate keys counted as errors.
// The yaml package comes in with Astro, so nothing extra is installed for it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseDocument } from 'yaml';
import { KIT_ONLY } from './support/sample-shape.mjs';

const strict = (text) => parseDocument(text, { uniqueKeys: true, prettyErrors: false }).errors.map((e) => e.message);

test('every workflow and issue template under .github parses with no duplicate keys', { skip: KIT_ONLY }, () => {
  const files = [];
  // START-HERE lets a host delete the issue forms, so a copy without them has nothing there to parse.
  for (const dir of ['.github/workflows', '.github/ISSUE_TEMPLATE']) {
    if (existsSync(dir)) for (const name of readdirSync(dir)) files.push(join(dir, name));
  }
  assert.ok(files.some((f) => f.endsWith('check.yml')), 'the check workflow is there');
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    // An issue template written in Markdown keeps its settings in a block between two --- lines.
    const yaml = file.endsWith('.md') ? (/^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '') : text;
    assert.deepEqual(strict(yaml), [], `${file} doesn't parse`);
  }
});

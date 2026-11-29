// Runs scripts/check-private.mjs on phone numbers written the way hosts outside the US write them at home,
// starting with 0, and on everyday page text that only looks like a number. These fail if a UK, Israeli,
// Australian, French or German number can go live on a page, or if a date, a time, a price or a ZIP code
// starts stopping deploys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/check-private.mjs', import.meta.url));

/** Runs the check, without Git, on a site whose one page holds these lines. */
function run(lines) {
  const dir = mkdtempSync(join(tmpdir(), 'phones-abroad-'));
  try {
    mkdirSync(join(dir, 'content/pages'), { recursive: true });
    writeFileSync(join(dir, 'event.config.ts'), 'export default {};\n');
    writeFileSync(join(dir, 'content/pages/travel.md'), `---\ntitle: Travel\n---\n\n${lines.join('\n')}\n`);
    const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Each number is put together from its parts, so this file itself holds no number for the check to find.
const join3 = (a, b, c, mark = ' ') => [a, b, c].join(mark);

test('a number written at home, starting with 0, is caught in the common ways each country writes it', () => {
  for (const number of [
    `07700 ${'912345'}`, // the UK, a mobile
    join3('020', '7123', '4567'), // the UK, London
    join3('0161', '123', '4567'), // the UK, Manchester
    join3('054', '123', '4567', '-'), // Israel, a mobile
    join3('054', '123', '4567', '–'), // the same, with dashes a word processor typed
    join3('02', '123', '4567', '-'), // Israel, Jerusalem
    `054-${'1234567'}`, // Israel, written in two parts
    join3('0412', '345', '678'), // Australia, a mobile
    `(02) ${'9876'} ${'5432'}`, // Australia, Sydney, with the area code in brackets
    `06 ${'12'} ${'34'} ${'56'} ${'78'}`, // France, a mobile
    `01.${'23'}.${'45'}.${'67'}.${'89'}`, // France, written with dots
    `030 ${'12345678'}`, // Germany, Berlin
    join3('090', '1234', '5678', '-'), // Japan, a mobile
  ]) {
    const r = run([`Call Savta on ${number}.`]);
    assert.equal(r.code, 1, `${number}\n${r.out}`);
    assert.match(r.out, /content\/pages\/travel\.md, line 5, has what looks like a phone number/);
  }
});

test('the made-up numbers the kit uses abroad pass, as 555-01xx does at home', () => {
  const r = run([`Call ${join3('054', '555', '0123', '-')}, ${join3('0415', '550', '123')}, ${join3('020', '7946', '0123')} or 06 15 55 01 23.`]);
  assert.equal(r.code, 0, r.out);
});

test('dates, times, prices, ZIP codes and years in page text are not taken for a phone number', () => {
  const r = run([
    'Boston, MA 02134, or 02134-1234 with the extra digits.',
    'Saturday 01.05.2027 10.00, or 01.05.27 10.00, or 05/15/2027, or 15.05.2027.',
    'Doors at 09:30, dinner at 18:00. Talks at 09.30 – 11.00 and 08.00 09.30 10.00 12.30.',
    'Tickets are €0,99, 0.50 or $1,250.00. Version 0.12.345, ISBN 0-306-40615-2, address 10.0.0.1.',
    'The years 2027 and 2028, 2027-05-15 09:30, 0000-01-01 00:00:00, and 12 May 2027 at 10:30.',
    'Tables 07 and 08, rooms 101 to 120, pages 01 02.',
    `Zoom meeting ID: ${join3('054', '123', '4567')}`,
  ]);
  assert.equal(r.code, 0, r.out);
});

// Runs scripts/check-private.mjs on the numbers it lets pass as made up, and on the ones that only look
// made up. These fail if a real number abroad that happens to end in 555 01xx can go live, if a number
// dialed from abroad with 00 or 011 slips past, or if a phone number passes because the word "code" or "ID"
// stands before it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/check-private.mjs', import.meta.url));

/** Runs the check, without Git, on a site whose one page holds this line. */
function check(line) {
  const dir = mkdtempSync(join(tmpdir(), 'phone-examples-'));
  try {
    mkdirSync(join(dir, 'content/pages'), { recursive: true });
    writeFileSync(join(dir, 'event.config.ts'), 'export default {};\n');
    writeFileSync(join(dir, 'content/pages/info.md'), `---\ntitle: Info\n---\n\n${line}\n`);
    const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const caught = (line) => {
  const r = check(line);
  assert.equal(r.code, 1, `${line}\n${r.out}`);
  assert.match(r.out, /content\/pages\/info\.md, line 5, has what looks like a phone number/);
};
const passes = (line) => {
  const r = check(line);
  assert.equal(r.code, 0, `${line}\n${r.out}`);
};

// Each number is put together from its parts, so this file itself holds no number for the check to find.
const parts = (mark, ...p) => p.join(mark);

test('555-0100 to 555-0199 pass in the ways a North American number is written', () => {
  for (const number of [
    parts('-', '612', '555', '0123'),
    `(612) ${parts('-', '555', '0123')}`,
    `+1 ${parts(' ', '612', '555', '0123')}`,
    `+1 ${parts('-', '555', '0123')}`,
    `1-${parts('-', '612', '555', '0199')}`,
    `011 1 ${parts(' ', '612', '555', '0123')}`,
  ]) passes(`Call ${number}.`);
});

test('a number abroad that ends in 555 01xx is caught, because only North America sets those aside', () => {
  for (const number of [
    parts('-', '054', '555', '0123'), // Israel, a mobile
    parts(' ', '0415', '550', '123'), // Australia, a mobile
    `(02) ${parts(' ', '9555', '0123')}`, // Australia, Sydney
    parts(' ', '06', '15', '55', '01', '23'), // France
    parts(' ', '030', '5550123'), // Germany
    `+972 ${parts('-', '52', '555', '0123')}`,
    `+65 ${parts(' ', '9555', '0123')}`,
    `+44 ${parts(' ', '20', '555', '0123')}`,
  ]) caught(`Call Savta on ${number}.`);
});

test('a number dialed from abroad with 00 or 011 is caught, and London\'s examples still pass that way', () => {
  for (const number of [
    `00 44 20 ${parts(' ', '7123', '4567')}`,
    `0044 20 ${parts(' ', '7123', '4567')}`,
    `011 972 54 ${parts(' ', '123', '4567')}`,
    `00972 2 ${parts(' ', '555', '0123')}`,
    `011-44-20-${parts('-', '7123', '4567')}`,
  ]) caught(`Call Savta on ${number}.`);
  for (const number of [`00 44 20 ${parts(' ', '7946', '0123')}`, `011 44 20 ${parts(' ', '7946', '0123')}`]) passes(`Call ${number}.`);
});

test('times, dates, prices and room numbers with 00 in them are not taken for a number dialed from abroad', () => {
  passes('Doors at 19:00, last call 00:30. On 2027-05-01 00 00 the hall opens. Tables 007 and 008, room 0012.');
  passes('Tickets are €1.000,00 or 10 000 000 points. Run 00 12 34 starts at noon.');
});

test('after a word like code or ID alone, a number passes only with its digits written together', () => {
  const phoneShaped = parts('-', '212', '734', '2291');
  caught(`Gate code: ${phoneShaped} (Dana's cell)`);
  caught(`Door code ${parts(' ', '212', '734', '2291')}`);
  caught(`ID: ${parts(' ', '912', '345', '6789')}`);
  passes(`Gate code: ${parts('', '212', '734', '2291')}`);
  passes(`Webinar ID: ${parts('', '912', '345', '6789')}`);
  // A label that names what the number is still lets it pass however it is written.
  for (const label of ['Zoom meeting ID:', 'Confirmation number:', 'Passcode', 'Booking code:', 'Reservation number']) passes(`${label} ${parts(' ', '912', '345', '6789')}`);
});

test('the message says how to write a number after a word like code or ID', () => {
  const r = check(`Gate code: ${parts('-', '212', '734', '2291')}`);
  assert.match(r.out, /After a word like code or ID alone, write the digits together with no spaces or marks between them\./);
  assert.doesNotMatch(r.out, /734/);
});

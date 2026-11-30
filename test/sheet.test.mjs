// Unit tests for the guest list sheet helpers. Run with: node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readSheet, parseCsv, toCsv, householdName, planImport, markLatest, normPhone } from '../src/lib/sheet.ts';

const plan = (csv, existing = []) => planImport(readSheet(csv).rows, existing);
const ids = (h) => h.people.map((p) => `${p.id}:${p.first}`);

test('a byte order mark does not end up in the first column name', () => {
  assert.deepEqual(parseCsv('﻿household_id,first\nH1,Ann\n'), [{ household_id: 'H1', first: 'Ann' }]);
});

test('CRLF line endings read the same as LF', () => {
  assert.deepEqual(parseCsv('a,b\r\n1,2\r\n3,4\r\n'), [{ a: '1', b: '2' }, { a: '3', b: '4' }]);
});

test('quoted cells keep commas, line breaks and doubled quotes', () => {
  const rows = parseCsv('first,notes\nAnn,"one, two"\nBo,"line one\nline two"\nCy,"say ""hi"""\n');
  assert.deepEqual(rows.map((r) => r.notes), ['one, two', 'line one\nline two', 'say "hi"']);
});

test('a quote inside an unquoted cell stays as typed', () => {
  assert.equal(parseCsv('first,last\nAnn "Annie",Lee\n')[0].first, 'Ann "Annie"');
});

test('blank rows are skipped and row numbers still match the spreadsheet', () => {
  const { rows } = readSheet('first\n\nAnn\n,\nBo\n"two\nlines"\nCy\n');
  // A name is one line, so the line break in its quoted cell becomes a space.
  assert.deepEqual(rows.map((r) => [r.row, r.cells.first]), [[3, 'Ann'], [5, 'Bo'], [6, 'two lines'], [7, 'Cy']]);
});

test('blank header cells are dropped instead of reported', () => {
  const { columns, rows } = readSheet('first,,last,\nAnn,x,Lee,y\n');
  assert.deepEqual(columns, ['first', 'last']);
  assert.deepEqual(rows[0].cells, { first: 'Ann', last: 'Lee' });
});

test('a header with semicolons and no commas is read as a semicolon list', () => {
  assert.deepEqual(parseCsv('first;last;notes\nAnn;Lee;"a; b, c"\n'), [{ first: 'Ann', last: 'Lee', notes: 'a; b, c' }]);
  // A comma header keeps semicolons as ordinary text.
  assert.equal(parseCsv('first,notes\nAnn,a;b\n')[0].notes, 'a;b');
});

test('toCsv keeps formulas from running and quotes what needs it', () => {
  const out = toCsv([['=SUM(A1)', ' +1', '-2', '@x', '\tx', 'plain', 'a,b', 'say "hi"', 5, null]]);
  assert.equal(out, `'=SUM(A1),' +1,'-2,'@x,"'\tx",plain,"a,b","say ""hi""",5,\r\n`);
  // Numbers are written as numbers, even negative ones.
  assert.equal(toCsv([[-3]]), '-3\r\n');
});

test('toCsv quotes a semicolon or a tab, so a spreadsheet that splits on them never sees a formula after one', () => {
  const out = toCsv([['name', 'note'], ['Pat', 'see you;=HYPERLINK("https://x.invalid")'], ['Kim', 'a\tb;@SUM(1)']]);
  const lines = out.split('\r\n');
  assert.equal(lines[1], 'Pat,"see you;=HYPERLINK(""https://x.invalid"")"');
  assert.equal(lines[2], 'Kim,"a\tb;@SUM(1)"');
  // Read the way Excel reads a semicolon list, the note stays one cell. The file still imports as it was.
  assert.equal(readSheet(`name;note\n${lines[1].replace(',', ';')}`).rows[0].cells.note, 'see you;=HYPERLINK("https://x.invalid")');
  assert.equal(readSheet(out).rows[1].cells.note, 'a\tb;@SUM(1)');
});

test('householdName for one, two and more people, and a family listed by size', () => {
  assert.equal(householdName([{ first: 'Ann', last: 'Lee' }], false), 'Ann Lee');
  assert.equal(householdName([{ first: 'Ann', last: 'Lee' }, { first: 'Bo', last: 'Lee' }], false), 'Ann and Bo Lee');
  assert.equal(householdName([{ first: 'Ann', last: 'Lee' }, { first: 'Bo', last: 'Park' }], false), 'Ann Lee and Bo Park');
  assert.equal(householdName([{ first: 'Ann', last: 'Lee' }, { first: 'Bo', last: 'Lee' }, { first: 'Cy', last: 'Lee' }], false), 'Ann, Bo and Cy Lee');
  assert.equal(householdName([{ first: '', last: 'Okafor' }], true), 'The Okafor family');
});

test('a blank person_id is numbered for a new household', () => {
  const { households } = plan('household_id,first,last\nH1,Ann,Lee\nH1,Bo,Lee\n');
  assert.deepEqual(ids(households[0]), ['H1-1:Ann', 'H1-2:Bo']);
});

test('re-sorting a sheet with blank ids keeps each person their own id', () => {
  const existing = [
    { id: 'H1-1', household_id: 'H1', first: 'Ann', last: 'Lee', plus_one_of: null, status: 'invited' },
    { id: 'H1-2', household_id: 'H1', first: 'Bo', last: 'Lee', plus_one_of: null, status: 'invited' },
  ];
  const { households } = plan('household_id,first,last\nH1, bo ,LEE\nH1,Cy,Lee\nH1,Ann,Lee\n', existing);
  // Bo and Ann keep their ids. Cy is new and gets a number nobody uses.
  assert.deepEqual(ids(households[0]), ['H1-2:bo', 'H1-3:Cy', 'H1-1:Ann']);
  assert.deepEqual(households[0].dropped, []);
});

test('a new blank id never takes a number a typed id uses later in the sheet', () => {
  const { households } = plan('household_id,person_id,first\nH1,,Ann\nH1,H1-1,Bo\n');
  assert.deepEqual(ids(households[0]), ['H1-2:Ann', 'H1-1:Bo']);
});

test('a person_id on two rows for the same person skips the copy, and for two people stops the import', () => {
  const copy = plan('household_id,person_id,first\nH1,P1,Ann\n\nH1,P1,Ann\nH1,P2,Cy\n');
  assert.deepEqual(ids(copy.households[0]), ['P1:Ann', 'P2:Cy']);
  assert.deepEqual(copy.blockers, []);
  assert.equal(copy.problems.length, 1);
  assert.match(copy.problems[0], /Rows 2 and 4 both list Ann with the person_id P1, so row 4 was skipped as a copy/);
  // A row copied for a new baby whose person_id wasn't changed would otherwise take over Ann's answers.
  const two = plan('household_id,person_id,first\nH1,P1,Cy\nH1,P1,Ann\n', [{ id: 'P1', household_id: 'H1', first: 'Ann', last: '', plus_one_of: null, status: 'invited' }]);
  assert.equal(two.blockers.length, 1);
  assert.match(two.blockers[0], /Rows 2 and 3 both use the person_id P1, for Cy in household H1 and for Ann in household H1/);
});

test('people no longer in the sheet are dropped, including headcount places above a smaller family_size', () => {
  const existing = [1, 2, 3, 4].map((n) => ({ id: `H3-${n}`, household_id: 'H3', first: `Guest ${n}`, last: '', plus_one_of: null, status: 'invited' }));
  existing.push({ id: 'H3-1-g1', household_id: 'H3', first: 'Plus', last: '', plus_one_of: 'H3-1', status: 'invited' });
  const { households } = plan('household_id,family_size,children\nH3,2,1\n', existing);
  assert.equal(households[0].headcount, 2);
  assert.deepEqual(households[0].people.map((p) => [p.id, p.isChild]), [['H3-1', false], ['H3-2', true]]);
  assert.deepEqual(households[0].dropped.map((p) => p.id), ['H3-3', 'H3-4']);
});

test('a row missing a household or name is reported with its spreadsheet row', () => {
  const { problems } = plan('household_id,first,last\n\n,,Lee\n');
  assert.match(problems[0], /^Row 3 needs a household_id/);
});

test('a guest row under a merged household_id cell stops the import and says to fill the id down', () => {
  const { blockers, households } = plan('household_id,person_id,first,last\nG1,G1-1,Ann,Lee\n,G1-2,Bo,Lee\n,G1-3,Cy,Lee\nG2,G2-1,,Ng\n');
  assert.match(blockers[0], /^Rows 3 and 4 have guests but no household_id/);
  assert.match(blockers[0], /merged across the family’s rows/);
  assert.match(blockers[0], /Fill the household_id down/);
  assert.match(blockers[1], /^Row 5 has the person_id G2-1 but no first name/);
  assert.equal(households.length, 1);
});

test('two people with the same name in one household are asked to be told apart', () => {
  const { problems } = plan('household_id,person_id,first,last\nH1,H1-1,Alex,Stone\nH1,H1-2,Alex,Stone\n');
  const line = problems.find((p) => /both list Alex Stone/.test(p));
  assert.ok(line, problems.join('\n'));
  assert.match(line, /make their names different, like Jr\. on one of them, a middle initial or a nickname/);
  assert.doesNotMatch(line, /nothing needs to change/);
});

test('a household is uninvited only when every person in it is', () => {
  const { households } = plan('household_id,first,status\nH1,Ann,uninvited\nH1,Bo,invited\nH2,Cy,Uninvited\n');
  assert.deepEqual(households.map((h) => h.status), ['invited', 'uninvited']);
});

test('phones are compared by their digits alone', () => {
  assert.equal(normPhone('(555) 010-0100'), '5550100100');
});

test('a newer shared-password reply with the same email or phone counts in place of the older one, and names itself on it', () => {
  // Newest first, the way the admin page reads them.
  const rows = [
    { name: 'Pat and Sam Lee', email: 'PAT@example.com', phone: null },
    { name: 'Pat Lee', email: 'pat@example.com', phone: '555-555-0101' },
    { name: 'Pat', email: null, phone: '(555) 555-0101' },
    { name: 'Cy', email: null, phone: '555-555-0100' },
    { name: 'Dee', email: 'dee@example.com', phone: null },
  ];
  const out = markLatest(rows);
  assert.deepEqual(out.map((r) => r.latest), [1, 0, 0, 1, 1]);
  // Even a reply reached only through the older one's phone points at the reply that counts now.
  assert.deepEqual(out.map((r) => r.replacedBy?.name ?? null), [null, 'Pat and Sam Lee', 'Pat and Sam Lee', null, null]);
});

test('cells pasted from a spreadsheet are read as tab-separated columns', () => {
  const { columns, rows } = readSheet('household_id\tfirst\tlast\nH1\tAnn\tLee, Jr.\n');
  assert.deepEqual(columns, ['household_id', 'first', 'last']);
  assert.deepEqual(rows[0].cells, { household_id: 'H1', first: 'Ann', last: 'Lee, Jr.' });
});

test('a family row whose numbered places belong to someone in another household stops the import', () => {
  // Bo was listed in X1 as X1-2, then moved to X2 under the same id.
  const existing = [
    { id: 'X1-1', household_id: 'X1', first: 'Ann', last: 'Lee', plus_one_of: null, status: 'invited' },
    { id: 'X1-2', household_id: 'X2', first: 'Bo', last: 'Lee', plus_one_of: null, status: 'invited' },
  ];
  const r = plan('household_id,first,last,family_size\nX1,,Lee,3\n', existing);
  assert.equal(r.blockers.length, 1);
  assert.match(r.blockers[0], /X1-2 is already Bo Lee in household X2/);
  assert.equal(r.households.length, 0);
});

test('a person_id that looks like a named guest’s id stops the import', () => {
  const r = plan('household_id,person_id,first\nH2,H2-1,Ann\nH2,H2-1-g1,Bo\n');
  assert.equal(r.blockers.length, 1);
  assert.match(r.blockers[0], /Row 3 uses the person_id H2-1-g1/);
});

test('two people with the same name and no person_id in one household stop the import', () => {
  const r = plan('household_id,person_id,first,last,adult_or_child\nH1,,John,Smith,adult\nH1,,john,smith,child\nH2,,John,Smith,adult\n');
  assert.equal(r.blockers.length, 1);
  assert.match(r.blockers[0], /Rows 2 and 3 both list John Smith in household H1/);
  // With their own ids they import, and the same name in another household is fine.
  assert.deepEqual(plan('household_id,person_id,first,last\nH1,H1-1,John,Smith\nH1,H1-2,John,Smith\n').blockers, []);
});

test('a family_size above 20 is reported, not cut quietly', () => {
  const r = plan('household_id,last,family_size\nH9,Okafor,30\n');
  assert.equal(r.households[0].people.length, 20);
  assert.equal(r.households[0].headcount, 20);
  assert.match(r.problems.join(' '), /family_size of 30.*at most 20/);
});

test('a person_id moved to another household under the same name is a move', () => {
  const existing = [{ id: 'H001-1', household_id: 'H001', first: 'Sam', last: 'Rivera', plus_one_of: null, status: 'invited' }];
  const r = plan('household_id,person_id,first,last\nH002,H001-1,Sam,Rivera\n', existing);
  assert.deepEqual(r.blockers, []);
  assert.deepEqual(r.moves, [{ id: 'H001-1', name: 'Sam Rivera', from: 'H001', to: 'H002' }]);
});

test('a person_id given to someone else in another household stops the import', () => {
  const existing = [{ id: 'H001-1', household_id: 'H001', first: 'Sam', last: 'Rivera', plus_one_of: null, status: 'invited' }];
  const r = plan('household_id,person_id,first,last\nH002,H001-1,Pat,Lee\n', existing);
  assert.equal(r.blockers.length, 1);
  assert.match(r.blockers[0], /Row 2/);
});

test('a new name on the same person_id in the same household is a rename that keeps answers', () => {
  const existing = [{ id: 'H001-1', household_id: 'H001', first: 'Sam', last: 'Rivera', plus_one_of: null, status: 'invited' }];
  const r = plan('household_id,person_id,first,last\nH001,H001-1,Samantha,Rivera\n', existing);
  assert.deepEqual(r.renames, [{ id: 'H001-1', from: 'Sam Rivera', to: 'Samantha Rivera' }]);
});

test('a person_id that belongs to a named guest stops the import', () => {
  const existing = [{ id: 'H001-1-g1', household_id: 'H001', first: 'Jo', last: 'Park', plus_one_of: 'H001-1', status: 'invited' }];
  assert.equal(plan('household_id,person_id,first,last\nH001,H001-1-g1,Jo,Park\n', existing).blockers.length, 1);
});

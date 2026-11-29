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
  assert.deepEqual(rows.map((r) => [r.row, r.cells.first]), [[3, 'Ann'], [5, 'Bo'], [6, 'two\nlines'], [7, 'Cy']]);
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
  assert.equal(out, `'=SUM(A1),' +1,'-2,'@x,'\tx,plain,"a,b","say ""hi""",5,\r\n`);
  // Numbers are written as numbers, even negative ones.
  assert.equal(toCsv([[-3]]), '-3\r\n');
});

test('householdName for one, two and more people, and a family listed by size', () => {
  assert.equal(householdName([{ first: 'Ann', last: 'Lee' }], false), 'Ann Lee');
  assert.equal(householdName([{ first: 'Ann', last: 'Lee' }, { first: 'Bo', last: 'Lee' }], false), 'Ann and Bo Lee');
  assert.equal(householdName([{ first: 'Ann', last: 'Lee' }, { first: 'Bo', last: 'Park' }], false), 'Ann Lee and Bo Park');
  assert.equal(householdName([{ first: 'Ann', last: 'Lee' }, { first: 'Bo', last: 'Lee' }, { first: 'Cy', last: 'Lee' }], false), 'The Lee family');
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

test('a duplicate person_id is reported by row and the second row is skipped', () => {
  const { households, problems } = plan('household_id,person_id,first\nH1,P1,Ann\n\nH1,P1,Bo\nH1,P2,Cy\n');
  assert.deepEqual(ids(households[0]), ['P1:Ann', 'P2:Cy']);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /Rows 2 and 4 both use the person_id P1, so row 4 was skipped/);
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
  const { problems } = plan('household_id,first\n\n,Ann\n');
  assert.match(problems[0], /^Row 3 needs a household_id/);
});

test('a household is uninvited only when every person in it is', () => {
  const { households } = plan('household_id,first,status\nH1,Ann,uninvited\nH1,Bo,invited\nH2,Cy,Uninvited\n');
  assert.deepEqual(households.map((h) => h.status), ['invited', 'uninvited']);
});

test('phones are compared by their digits alone', () => {
  assert.equal(normPhone('(555) 010-0100'), '5550100100');
});

test('a shared-password reply replaces an older one only when the name and contact both match', () => {
  const rows = [
    { name: 'ann  lee', email: 'ANN@x.com', phone: null },
    { name: 'Bo Park', email: 'ann@x.com', phone: null },
    { name: 'Ann Lee', email: 'ann@x.com', phone: null },
    { name: 'Cy', email: null, phone: '555-0100' },
    { name: 'cy', email: null, phone: '(555) 0100' },
  ];
  assert.deepEqual(markLatest(rows).map((r) => r.latest), [1, 1, 0, 1, 0]);
});

// Runs scripts/check-private.mjs in throwaway Git copies. These fail if a guest list or a guest's contact
// details could sit in the repository unnoticed, if a matched address or number were printed in a build
// log, or if a site with no photos folder could no longer build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/check-private.mjs', import.meta.url));

/** Makes a Git copy holding these files, tracks them all, and runs the check there. */
function run(files, { git = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'check-private-'));
  try {
    for (const [f, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      writeFileSync(join(dir, f), text);
    }
    if (git) {
      execFileSync('git', ['init', '-q', dir]);
      // -f, as GitHub's Upload files button does: it ignores .gitignore.
      execFileSync('git', ['-C', dir, 'add', '-f', '.']);
    }
    const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const site = { 'event.config.ts': 'export default {};\n', 'content/pages/faq.md': 'Write to us at hosts@example.com or call 555-0123.\n' };

test('a site with only example contacts passes, even with no photos folder', () => {
  const r = run(site);
  assert.equal(r.code, 0, r.out);
});

test('a spreadsheet anywhere in the repository stops the build, except the made-up demo guests', () => {
  for (const f of ['guests.csv', 'lists/My Guest List.xlsx', 'old.numbers', 'rsvp.tsv', 'a.ods', 'b.xls']) {
    const r = run({ ...site, [f]: 'name\nA\n' });
    assert.equal(r.code, 1, f);
    assert.match(r.out, /looks like a spreadsheet/);
  }
  assert.equal(run({ ...site, 'src/demo/guests.csv': 'name,email\nA,a@example.com\n' }).code, 0);
});

test('an email or phone in any tracked file stops the build, and the log names only the file and line', () => {
  // Put together here, so this file itself holds no address or number for the check to find.
  const contact = `Ask pat.real${'@'}mailbox.invalid or call (311) ${'456'}-7890`;
  const r = run({ ...site, 'notes/todo.txt': `first line\n${contact}\n` });
  assert.equal(r.code, 1);
  assert.match(r.out, /notes\/todo\.txt, line 2, has an email address/);
  assert.match(r.out, /notes\/todo\.txt, line 2, has what looks like a phone number/);
  assert.doesNotMatch(r.out, /pat\.real|456-7890/);
});

test('an international phone number written with + is caught, and the example numbers pass', () => {
  const r = run({ ...site, 'notes/abroad.txt': `Call +44 ${'7700'} 900123 or +1 555-0123\n` });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /notes\/abroad\.txt, line 1, has what looks like a phone number/);
  assert.equal(run({ ...site, 'notes/ok.txt': 'Call +1 555-0123, or +1 (555) 010-0199. Version 1.2.3+20270101.\n' }).code, 0);
});

test('without Git, the site\'s own folders are still checked', () => {
  const r = run({ ...site, 'content/guests.csv': 'name\nA\n' }, { git: false });
  assert.equal(r.code, 1);
  assert.match(r.out, /content\/guests\.csv looks like a spreadsheet/);
});

test('only example.com, example.org and example.net themselves pass the email rule, not a longer name that starts the same', () => {
  const at = '@';
  for (const fine of [`sam${at}example.com.`, `sam${at}example.org, or`, `(sam${at}example.net)`]) assert.equal(run({ 'notes.md': `Write to ${fine}\n` }).code, 0, fine);
  for (const real of [`sam${at}example.com.au`, `sam${at}example.co.uk`, `sam${at}example-family.com`]) assert.equal(run({ 'notes.md': `Write to ${real}\n` }).code, 1, real);
});

test('a phone number written with two marks between its parts is caught, and the examples still pass', () => {
  // Built from parts, so this file holds no real-looking number for the check to find. No phone has the 299
  // area code, so the US ones can't ring anyone.
  for (const real of [`+44 (0)20 ${'71'}23 ${'45'}67`, `+1 (299) 734-${'22'}91`, `299 - 734 - ${'22'}91`]) assert.equal(run({ 'notes.md': `Call ${real}\n` }).code, 1, real);
  for (const fine of ['+44 (0)20 7946 0018', '+1 (612) 555-0123', '612 - 555 - 0123', 'Pages 200 - 300']) assert.equal(run({ 'notes.md': `Call ${fine}\n` }).code, 0, fine);
});

test('every kind of spreadsheet the privacy check stops is ignored by Git too, so it isn\'t committed by mistake', () => {
  const ignored = readFileSync(fileURLToPath(new URL('../.gitignore', import.meta.url)), 'utf8').split(/\r?\n/);
  for (const ending of ['csv', 'tsv', 'xlsx', 'xlsm', 'xls', 'ods', 'numbers']) assert.ok(ignored.includes(`*.${ending}`), ending);
});

test('a phone number written with slashes, or in wide or Arabic digits, is caught, and a date written with slashes passes', () => {
  // Built from parts, so this file holds no real-looking number for the check to find.
  const wide = (s) => s.replace(/\d/g, (d) => String.fromCodePoint(0xff10 + Number(d)));
  const arabic = (s) => s.replace(/\d/g, (d) => String.fromCodePoint(0x0660 + Number(d)));
  const us = `(311) ${'456'}-7890`;
  for (const real of [`030/${'1234'}567`, `299/734/${'22'}91`, `+49 30/${'1234'}567`, wide(us), arabic(`054-${'734'}-2291`), `ｔｅｌ ${wide(`020 ${'71'}23 ${'45'}67`)}`]) {
    const r = run({ ...site, 'notes.md': `Call ${real}\n` });
    assert.equal(r.code, 1, real);
    assert.match(r.out, /notes\.md, line 1, has what looks like a phone number/);
  }
  for (const fine of ['The party is on 01/05/2027 10.00.', 'Doors open 05/01/27 10.00, until 2027/05/01.', 'Open 24/7, rooms 1/2 off', wide('+1 555-0123')]) assert.equal(run({ ...site, 'notes.md': `${fine}\n` }).code, 0, fine);
});

test('a drawing in public/ with words written in it stops the check, and a drawing of shapes alone passes', () => {
  const words = '<svg xmlns="http://www.w3.org/2000/svg"><text x="1" y="9">Avery and Sam</text></svg>\n';
  const shapes = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h9v9z"/></svg>\n';
  const r = run({ ...site, 'public/monogram.svg': words });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /public\/monogram\.svg has words written in it as text, and anyone can open the files in public\/ without signing in/);
  assert.equal(run({ ...site, 'public/ornament.svg': shapes }).code, 0);
  // A drawing the build added to its public files from elsewhere, like an SVG a page imports, is read there.
  const built = run({ ...site, 'dist/client/_astro/crest.svg': words.replace('<text', '<svg:tspan').replace('</text>', '</svg:tspan>'), '.gitignore': 'dist/\n' });
  assert.equal(built.code, 1, built.out);
  assert.match(built.out, /dist\/client\/_astro\/crest\.svg has words written in it/);
  // A drawing from public/ that the build copied is named once, by its own file.
  const both = run({ ...site, 'public/monogram.svg': words, 'dist/client/monogram.svg': words, '.gitignore': 'dist/\n' });
  assert.equal(both.out.match(/has words written in it/g)?.length, 1, both.out);
});

test('a host note on a page that is never closed stops the check without printing the note, and closed ones pass', () => {
  const page = (body) => ({ ...site, 'content/pages/travel.md': `---\ntitle: Travel\n---\n\n${body}\n` });
  for (const body of ['Take the train.\n\n<!-- Hosts: the spare key is under the mat', 'Take the train. <!-- Hosts: ask Pat --> And then <!-- the bus ->']) {
    const r = run(page(body));
    assert.equal(r.code, 1, body);
    assert.match(r.out, /content\/pages\/travel\.md, line \d+, starts a note for the hosts with <!-- but never ends it with -->/);
    assert.doesNotMatch(r.out, /spare key|the bus/);
  }
  assert.match(run(page('One.\n\n<!-- Hosts: never closed')).out, /travel\.md, line 7,/);
  for (const body of ['<!-- Hosts:\nchange `this` first\n-->\nText.', 'Write `<!--` to start a note.', '```\n<!-- shown as code\n```', '<!---> and <!--> are empty notes.']) assert.equal(run(page(body)).code, 0, body);
});

test('a spreadsheet already committed is named with the history it leaves behind', () => {
  const dir = mkdtempSync(join(tmpdir(), 'check-private-'));
  try {
    writeFileSync(join(dir, 'event.config.ts'), 'export default {};\n');
    writeFileSync(join(dir, 'guests.csv'), 'name\nA\n');
    writeFileSync(join(dir, 'draft.csv'), 'name\nA\n');
    execFileSync('git', ['init', '-q', dir]);
    execFileSync('git', ['-C', dir, 'add', '-f', 'event.config.ts', 'guests.csv']);
    execFileSync('git', ['-C', dir, '-c', 'user.name=Host', '-c', 'user.email=host@example.com', 'commit', '-q', '-m', 'Add files']);
    execFileSync('git', ['-C', dir, 'add', '-f', 'draft.csv']);
    const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
    const out = r.stdout + r.stderr;
    assert.equal(r.status, 1, out);
    assert.match(out, /guests\.csv looks like a spreadsheet[^\n]*Deleting it doesn't take it out of the repository's history[^\n]*guides\/02-guest-list\.md/);
    // A file added to Git but not yet committed leaves no history behind.
    assert.match(out, /draft\.csv looks like a spreadsheet/);
    assert.doesNotMatch(out.split('\n').find((l) => l.includes('draft.csv')), /history/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// A save-the-date exported from a design app often keeps its title, the app's notes on the file and the photo
// it was made from, GPS and all. Strangers can open anything in public/ without signing in.
test('a drawing in public/ with a title, notes from its app or a photo inside stops the check, and the kit\'s own drawings pass', () => {
  const svg = (inside, attrs = '') => `<svg xmlns="http://www.w3.org/2000/svg"${attrs}><path d="M0 0h9v9z"/>${inside}</svg>\n`;
  const cases = {
    'has words written in it as text': [svg('<title>Avery and Sam, May 15</title>'), svg('<desc>Our save the date</desc>'), svg('<foreignObject width="9" height="9"><p>Avery and Sam</p></foreignObject>')],
    'has a picture or a file saved inside it': [svg('<image href="data:image/jpeg;base64,/9j/4AAQ" width="9" height="9"/>'), svg('<image href="photo.jpg" width="9" height="9"/>'), svg('', ' style="background:url(data:image/png;base64,iVBOR)"'), svg('<filter id="f"><feImage href="photo.jpg"/></filter>')],
    'holds notes that your drawing app saved in it': [svg('<metadata><rdf:RDF><dc:creator>Sam</dc:creator></rdf:RDF></metadata>'), svg('<sodipodi:namedview id="v"/>', ' xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" sodipodi:docname="avery-and-sam.svg"'), svg('<!-- Made for Avery and Sam -->')],
  };
  for (const [why, drawings] of Object.entries(cases)) {
    for (const drawing of drawings) {
      const r = run({ ...site, 'public/save-the-date.svg': drawing });
      assert.equal(r.code, 1, drawing);
      assert.ok(r.out.includes(`public/save-the-date.svg ${why}`), `${drawing}\n${r.out}`);
      // The drawing's words are never printed into a build log.
      assert.doesNotMatch(r.out, /Avery and Sam|avery-and-sam|creator>Sam/);
    }
  }
  // The same in a drawing the build added from elsewhere.
  const built = run({ ...site, 'dist/client/_astro/crest.svg': cases['has words written in it as text'][0], '.gitignore': 'dist/\n' });
  assert.match(built.out, /dist\/client\/_astro\/crest\.svg has words written in it/);
  // Links inside a drawing to its own parts, and SVG's own named settings, draw no words.
  assert.equal(run({ ...site, 'public/ornament.svg': svg('<defs><path id="p" d="M0 0h1"/></defs><use xlink:href="#p" href="#p" xml:space="preserve"/>', ' xmlns:xlink="http://www.w3.org/1999/xlink"') }).code, 0);
  const own = {};
  for (const dir of ['public', 'src']) walkSvgs(join(root, dir), (f, text) => (own[f] = text));
  assert.ok(Object.keys(own).length > 0);
  const r = run({ ...site, ...own });
  assert.equal(r.code, 0, r.out);
});

const root = fileURLToPath(new URL('..', import.meta.url));
function walkSvgs(dir, fn) {
  if (!existsSync(dir)) return;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walkSvgs(p, fn);
    else if (/\.svg$/i.test(e.name)) fn(`public/${relative(root, p).split(sep).join('/')}`, readFileSync(p, 'utf8'));
  }
}

test('"confirmation" alone before a phone number doesn\'t let it through, and with its noun it does', () => {
  // Put together here, so this file itself holds no number for the check to find.
  const number = `404 ${'872'} 3311`;
  for (const line of [`Call Dana for confirmation: ${number}`, `Text us for confirmation ${number.replaceAll(' ', '-')}`]) assert.equal(run({ ...site, 'content/pages/faq.md': `${line}\n` }).code, 1, line);
  for (const line of [`Confirmation number: ${number}`, `Confirmation no. ${number}`, `Confirmation code ${number}`, `Confirmation #${number}`, `Confirmation ${number.replaceAll(' ', '')}`]) assert.equal(run({ ...site, 'content/pages/faq.md': `${line}\n` }).code, 0, line);
});

test('a copy of the site\'s database in the repository stops the check, whatever it is named', () => {
  const dump = 'PRAGMA defer_foreign_keys=TRUE;\nCREATE TABLE households (id TEXT PRIMARY KEY, name TEXT);\nINSERT INTO "households" VALUES(\'H1\',\'The Lakeside family\');\n';
  for (const f of ['backup.sql', 'export/guests.sqlite', 'site.sqlite3', 'd1.db', 'notes/backup.txt']) {
    const r = run({ ...site, [f]: dump });
    assert.equal(r.code, 1, f);
    assert.ok(r.out.includes(`${f} is a copy of a database, like one made with wrangler d1 export`), `${f}\n${r.out}`);
    assert.doesNotMatch(r.out, /Lakeside family/);
  }
  // The site's own code names tables and adds rows, indented inside its queries, and passes.
  assert.equal(run({ ...site, 'src/lib/db.ts': 'const schema = `\n  CREATE TABLE households (id TEXT);\n  INSERT INTO households VALUES (?);\n`;\n' }).code, 0);
});

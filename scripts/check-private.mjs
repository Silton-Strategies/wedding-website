// Runs after the build and before any deploy, and in GitHub's check. Plain files skip the sign-in check,
// so anyone on the internet could read them, and anything in the repository stays in its history for good.
// This stops when something private would go out either way.
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join, sep } from 'node:path';
import { DATABASE, DOCUMENT, MAIL, SPREADSHEET } from './private-files.mjs';

const problems = [];
const walk = (dir, fn) => {
  // A folder GitHub dropped because it was empty, like content/photos with its last photo deleted.
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    let isDir;
    try {
      isDir = statSync(p).isDirectory();
    } catch {
      // A shortcut whose file is gone holds nothing to read.
      continue;
    }
    if (isDir) walk(p, fn);
    else fn(p, name);
  }
};

// 1. Only fonts, styles, scripts and drawn ornaments may be plain files. A photo, PDF or page
// dropped into public/ belongs in content/ instead, where it sits behind the sign-in.
// A drawing with words in it, like a monogram or a drawn invitation, can show names, a date or a place to
// strangers, so its words must be drawn as shapes or the drawing kept behind the sign-in. Words hide in more
// than the drawn text: a title or description, HTML inside the drawing, a note between <!-- and -->, and what
// a drawing app saves about the file, like its name, who made it and the names of its layers. A drawing exported from an app like
// Canva or Illustrator can also carry the photo it was made from, with that photo's location and date, which
// the photo check in step 4 never sees.
const svgWords = /<(?:[\w-]+:)?(?:text|tspan|textPath|title|desc|foreignObject)[\s>/]/i;
const svgPicture = /<(?:[\w-]+:)?(?:image|feImage)[\s>/]|(?<![\w-])data:/i;
// An element or a setting named with a prefix, like inkscape:label or sodipodi:docname, belongs to a drawing
// app. SVG's own prefixes for links, language and the names themselves draw nothing that holds words, apart
// from a link's title and label, which hold whatever was typed. An instruction to an app between <? and ?>,
// other than the <?xml ...?> line that starts many drawings, is a note from the app too.
const svgAppNotes = /<(?:[\w-]+:)?metadata[\s>/]|<!--|<!ENTITY|<\?(?!xml[\s?])|<(?!svg:)[\w-]+:[\w-]+[\s>/]|\s(?!(?:xmlns|xlink|xml):)[\w-]+:[\w-]+\s*=|\sxlink:(?:title|label)\s*=\s*(?:"[^"]*\p{L}|'[^']*\p{L})/iu;
// Drawing apps name each part after its layer, as id="..." or data-name="...", and Figma and Illustrator use
// the names the designer typed, like a couple's names or the street of the venue. A name an app makes up
// itself, like clip0_1_2, Layer_1 or linearGradient12, is built from the words below and digits, so only a
// part named with another word of three letters or more counts.
const APP_PART_WORDS = new Set([
  'svg', 'defs', 'symbol', 'use', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'image', 'clippath',
  'mask', 'pattern', 'marker', 'lineargradient', 'radialgradient', 'stop', 'filter', 'view', 'switch', 'style', 'metadata', 'title', 'desc',
  'feblend', 'fecolormatrix', 'fecomponenttransfer', 'fecomposite', 'feconvolvematrix', 'fediffuselighting', 'fedisplacementmap',
  'fedropshadow', 'feflood', 'fefunca', 'fefuncb', 'fefuncg', 'fefuncr', 'fegaussianblur', 'feimage', 'femerge', 'femergenode',
  'femorphology', 'feoffset', 'fespecularlighting', 'fetile', 'feturbulence',
  'layer', 'layers', 'group', 'clip', 'paint', 'linear', 'radial', 'gradient', 'grad', 'shape', 'shapes', 'fill', 'stroke', 'shadow',
  'blur', 'glow', 'frame', 'vector', 'background', 'foreground', 'artboard', 'object', 'rectangle', 'union', 'subtract', 'intersect',
  'exclude', 'compound', 'outline', 'outlines', 'copy', 'base', 'namedview', 'icon', 'svgrepo', 'bgcarrier', 'tracercarrier', 'iconcarrier',
  'matrix', 'offset', 'flood', 'merge', 'turbulence', 'noise', 'effect', 'img', 'ebene', 'calque', 'capa', 'livello', 'laag',
  // The class names Illustrator and CorelDRAW make up, like cls-1, fil0, str0 and fnt0.
  'cls', 'fil', 'str', 'fnt',
]);
const namedPart = (value) => (value.match(/\p{L}+/gu) ?? []).some((w) => w.length >= 3 && !APP_PART_WORDS.has(w.toLowerCase()));
// A value is read up to its own closing quote mark, so a name like "Avery's invite" counts whole. Every
// data- setting, a class and the class and id names a drawing's styles use can each carry a layer's name.
const svgPartNames = (text) => [...text.matchAll(/\s(?:id|class|data-[\w.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].some((m) => namedPart(m[1] ?? m[2]))
  || [...text.matchAll(/<(?:[\w-]+:)?style[\s>][\s\S]*?(?:<\/(?:[\w-]+:)?style>|$)/gi)].some((m) => [...m[0].replace(/<!\[CDATA\[|\]\]>/g, ' ').replace(/^<[^>]*>/, '').matchAll(/([^{}]*)\{/g)].some((rule) => [...rule[1].matchAll(/[.#](-?[A-Za-z_][\w-]*)/g)].some((n) => namedPart(n[1]))));
// A label for screen readers is words anyone can read in the file too.
const svgLabel = /\saria-label\s*=\s*(?:"[^"]*\p{L}|'[^']*\p{L})/iu;
// A comment in the drawing's own styles, where apps write notes like a layer's name.
const svgStyleNote = (text) => [...text.matchAll(/<(?:[\w-]+:)?style[\s>][\s\S]*?(?:<\/(?:[\w-]+:)?style>|$)/gi)].some((m) => /\/\*[\s\S]*?\p{L}/u.test(m[0]))
  || [...text.matchAll(/\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].some((m) => /\/\*[\s\S]*?\p{L}/u.test(m[1] ?? m[2]));
const openToAll = 'anyone can open the files in public/ without signing in';
const forGuests = 'If it\'s a picture for guests, move it to content/photos/.';
/** What a drawing in public/ holds that strangers could read, one message each, or none. */
const drawingProblems = (p, text) => [
  (svgWords.test(text) || svgLabel.test(text)) && `${p} has words written in it as text, and ${openToAll}, so strangers could read them. ${forGuests} If it's an ornament whose words aren't private, turn the words into shapes in your drawing app (often called Convert to outlines or Object to path), and leave out any title or description.`,
  svgPicture.test(text) && `${p} has a picture or a file saved inside it, and ${openToAll}. A photo carries hidden details, like where and when it was taken. ${forGuests} If it's an ornament, export it again from your drawing app as shapes alone, with no photo or picture in it.`,
  (svgAppNotes.test(text) || svgPartNames(text) || svgStyleNote(text)) && `${p} holds notes that your drawing app saved in it, like the file's name, who made it, comments or the names of its layers, and ${openToAll}, so strangers could read them. ${forGuests} If it's an ornament, save it again as a plain SVG (in Inkscape, Save As and pick Plain SVG or Optimized SVG, or in Illustrator, Export As and pick SVG with Minify on), or run it through an SVG optimizer like SVGOMG.`,
].filter(Boolean);
walk('dist/client', (found, name) => {
  // Every message names the file the same way on Windows, macOS and Linux.
  const p = found.split(sep).join('/');
  if (/^(_headers|\.assetsignore)$/.test(name)) return;
  if (!/\.(woff2?|css|js|svg)$/i.test(name)) problems.push(`${p} would be public without a sign-in. Move it to content/photos/.`);
  if (!/\.svg$/i.test(name)) return;
  const drawing = readFileSync(found, 'utf8');
  // A drawing can carry a script, which would run on the site.
  if (/<script|on\w+\s*=|javascript:/i.test(drawing)) problems.push(`${p} has a script inside. Remove it.`);
  // A drawing copied from public/ is named once, by its own file there (step 3).
  if (!existsSync(join('public', ...p.split('/').slice(2)))) problems.push(...drawingProblems(p, drawing));
});

// The files in the repository. GitHub's Upload files button ignores .gitignore, so a guest list
// dropped in that way is in Git even though .gitignore lists it. A new file that isn't added to Git yet is
// built and can be deployed all the same, so every file .gitignore doesn't leave out is checked too.
// The folders the site is built from are read straight from the disk as well, whatever Git says, because a
// setting on the host's own computer, like a global ignore list, can hide a page from Git that the build
// still publishes. Paths are written with forward slashes, as Git writes them, so the rules below read the
// same on Windows.
const BUILT = ['content', 'src', 'public'];
let listed = [];
let gitListed = true;
try {
  listed = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean);
} catch {
  // Without Git, as in a downloaded copy or on a computer where Git isn't installed, the site's own folders
  // below are all there is to check, and the result says so, so nobody takes it for the whole check.
  gitListed = false;
}
const inGit = new Set(listed);
// Only a file a commit is about to hold, or already holds, is in the repository. A new file Git hasn't been
// told about is only in this folder so far.
let tracked = new Set();
try {
  tracked = new Set(execFileSync('git', ['ls-files', '-z', '--cached'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean));
} catch {
  // Without Git, nothing is in a repository yet.
}
// Files a computer adds by itself, like a Mac's folder settings, which hold no words anyone typed.
const systemFile = /(^|\/)(\.DS_Store|\._[^/]*|Thumbs\.db|desktop\.ini)$/i;
const onDisk = [];
for (const dir of BUILT) walk(dir, (p) => onDisk.push(p.split(sep).join('/')));
if (existsSync('event.config.ts')) onDisk.push('event.config.ts');
const files = [...new Set([...listed, ...onDisk])].filter((f) => !systemFile.test(f));
/** How a host gets a file out: from the repository, or, for one Git leaves out, from the folders the site is built from. */
const takeOut = (f) => (tracked.has(f) ? 'Delete it from the repository.' : inGit.has(f) ? 'Delete it, or move it out of this folder, so it never goes into the repository.' : `Move it out of the ${f.split('/')[0]}/ folder, which the site is built from.`);

// 2. A guest list belongs in the admin page's import, never in the repository. The made-up demo guests in
// src/demo/guests.csv are the one exception. A document, a slide deck, a saved email or contact card, a zip
// file or another archive, like a .tar.gz, can hold a guest list too, as one saved as a PDF or in Word, and
// the check below can't read inside most of them. The site never shows one to guests, so nothing is lost by
// stopping. A file in public/ is stopped above once it is built, as a file anyone could open.
const databaseCopy = (f) => `is a copy of a database, like one made with wrangler d1 export, which holds your guests' names, their replies and the key that signs their personal links. ${takeOut(f)} Keep a copy like this as safe as the site's passwords, outside the repository (guides/09-privacy-and-after.md).${history(f)}`;
// Files stopped here aren't read again below, so each gets one message.
const stopped = new Set();
const stop = (f, why) => {
  stopped.add(f);
  problems.push(`${f} ${why}`);
};
/**
 * Whether a commit holds the file. Deleting a committed file leaves it in the repository's history, and in any
 * pull request that added it, where anyone who can read the repository can still open it.
 */
const committed = (f) => {
  try {
    return execFileSync('git', ['--literal-pathspecs', 'log', '--all', '-1', '--format=%h', '--', f], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() !== '';
  } catch {
    return false;
  }
};
const history = (f) => (committed(f) ? ` Deleting it doesn't take it out of the repository's history, where anyone who can read the repository can still open it. See "A spreadsheet or document went into the repository" in guides/02-guest-list.md for what to do next.` : '');
for (const f of files) {
  if (SPREADSHEET.test(f) && f !== 'src/demo/guests.csv') stop(f, `looks like a spreadsheet, and the repository should never hold one. ${takeOut(f).replace(/\.$/, '')}, then import your guest list on the site's admin page instead (guides/02-guest-list.md).${history(f)}`);
  else if (DOCUMENT.test(f) && !f.startsWith('public/')) stop(f, `is a document or a zip file, which the privacy check can't read inside and the site never shows to guests. ${takeOut(f)} If it holds your guest list, import the list on the site's admin page instead (guides/02-guest-list.md). If guests should read it, put its words on a page in content/pages (guides/07-pages.md).${history(f)}`);
  else if (MAIL.test(f) && !f.startsWith('public/')) stop(f, `is a saved email or contact card, which holds people's addresses and phone numbers and which the site never shows to guests. ${takeOut(f)}${history(f)}`);
  else if (DATABASE.test(f) && !f.startsWith('public/')) stop(f, databaseCopy(f));
}
// A database copied out as text, saved under another name like backup.txt, writes each row as a line of its
// own that starts with INSERT INTO and ends with its values, with no ? for a value still to come, which the
// site's own code never does. A copy of the rows alone, as wrangler d1 export --no-schema makes, has no
// CREATE TABLE. The key that signs the personal links is enough by itself, however it was copied out: a
// row of an export, or what wrangler d1 execute prints for the settings table, as a table drawn with lines,
// as JSON on one line or many, or copied as key: value. Any of them puts the key's name within a few lines
// of the key itself, a run of 40 or more letters, digits, - and _, which no name in the site's code is.
const dumpRow = /^[ \t]*INSERT[ \t]+(?:OR[ \t]+\w+[ \t]+)?INTO\b[^\n?]*\bVALUES[ \t]*\([^\n?]*\)[ \t]*;?[ \t]*\r?$/im;
const keyName = /(?<![A-Za-z0-9_])signing_key(?![A-Za-z0-9_])/gi;
const keyNextTo = (text) => [...text.matchAll(keyName)].some((m) => {
  const near = text.slice(m.index + m[0].length).split('\n').slice(0, 4).join('\n');
  return /(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{40,}={0,2}(?![A-Za-z0-9_-])/.test(near) || /^["'`]?[ \t]*[,|\t│┃:=][ \t]*["'`]?[A-Za-z0-9_+/=-]{16,}/.test(near);
});
// The key is 32 random bytes, written as 43 letters, digits, - and _. Copied out alone, as a query for the
// settings table's value prints it or as a file holding nothing else, it has no name next to it, so it counts
// when a file holds nothing but it, or when it sits under a column or key named value.
const KEY_VALUE = /(?<![A-Za-z0-9_+/=-])[A-Za-z0-9_-]{43}(?![A-Za-z0-9_+/=-])/;
const valueName = /(?<![A-Za-z0-9_])value(?![A-Za-z0-9_])/gi;
const keyValueAlone = (text) => new RegExp(`^["'\`]?${KEY_VALUE.source}["'\`]?$`).test(text.trim())
  || [...text.matchAll(valueName)].some((m) => KEY_VALUE.test(text.slice(m.index + m[0].length).split('\n').slice(0, 4).join('\n')));
const sqlDump = (text) => /^INSERT INTO\b/im.test(text) || dumpRow.test(text) || keyNextTo(text) || keyValueAlone(text);

// 3. Plain files and the code should never hold a guest's email or phone number. The made-up demo guests
// and the docs use example.com addresses and phone numbers set aside for examples: 555-0100 to 555-0199,
// alone or after a North American area code, with or without the +1 or 1 in front, and the 555 area code,
// which no real phone has. Those are set aside only in North America. Elsewhere a number that ends in
// 555 01xx can ring a real home, so it is caught, and so is any other number with 555 in the middle. A
// number of zeros only is a placeholder. Phone numbers are caught in four styles, with marks between the
// digits. A mark is a space, a dot, a hyphen, a slash, as in Germany's 030/xxxxxxx, or a dash or space a phone
// or word processor typed in its place. Digits typed in another script, like the wide ０３０ a Japanese or
// Chinese keyboard types or the Arabic ٠٥٤, are read as 0 to 9 first, so they are caught the same way.
// - The US style, like (555) 010-0100, (555)010-0100, 555 - 010 - 0100, 555/010/0100, 5550100100, or 555 010 01 00 with
//   the last four digits in pairs, as many Europeans write a number. A US number has an
//   area code and an exchange that start with 2 to 9, which keeps ids and times written as ten digits from
//   being taken for one.
// - The international style that starts with +, like +44 (0)20 7946 0000, with up to two marks between digits.
// - The same number dialed with 00 or 011 in place of the +, as it is from Europe or North America, like
//   00 44 20 7946 0000 or 011 44 20 7946 0000.
// - The way most other countries write a number at home, starting with 0, with 9 to 12 digits in two to five
//   groups, like 020 7946 0123 in the UK, 05x-xxx-xxxx in Israel, 04xx xxx xxx or (02) xxxx xxxx in
//   Australia, 06 xx xx xx xx in France, or 030 xxxxxxx in Germany, also with the 0 written apart, like
//   0 20 7946 0123, when a group of three digits or more follows the area code. A US ZIP code with its four extra digits,
//   like 02134-1234, and a date with a time, like 01.05.2027 10.00, 01/05/27 10.00 or 2027-05-01 09 00, look
//   the same, so they pass. So do times and dates alone, which have too few digits.
// A phone extension written right after the last digits, like x12, ext12, ext.12 or #12, or a word joined on
// with an underscore, like _home, doesn't hide the number.
// Numbers written as digits alone, like 07700900123, look too much like an id or a date to tell apart, so
// they are not caught. Neither is a number written at home without a 0 first, as in India or Brazil.
// London's 020 7946 0000 to 0999 is set aside for examples too, as 555-01xx is.
// An address whose mailbox is noreply or no-reply, like a service's own sender, reaches no one, so it passes.
// So does git, as in git@github.com, which is the start of a code host's address for copying a repository.
// So does an address at example.com, example.org or example.net themselves, set aside for examples. A longer
// name that starts the same, like example.com.au, is a real domain and is caught.
// Only the file and line are printed, because build logs can be read by more people than the repository.
// An address may use letters from any language, like one at münchen.de, and a country's own ending, written in
// its own letters or as the xn-- form a browser turns it into. Its mailbox may be in quote marks, as some mail
// apps copy it, and a space typed after the @ doesn't hide it.
const email = /(?:"[^"\s@]+"|[\p{L}\p{N}._%+-]+)@[ \u00a0]?(?!example\.(?:com|org|net)(?![\w-]|\.\w))[\p{L}\p{N}.-]+\.(?:\p{L}{2,}|xn--[a-z0-9-]+)/giu;
const noReply = /^"?(?:no-?reply|git)"?@/i;
const phone = /(?<![\w./])\(?[2-9]\d{2}\)?[ .\/\-\u00a0\u2010-\u2015\u202f]{0,3}[2-9]\d{2}[ .\/\-\u00a0\u2010-\u2015\u202f]{0,3}(?:\d{4}|\d{2}[ .\-\u00a0\u2010-\u2015\u202f]{1,3}\d{2})(?!(?![xX]\d|[eE][xX][tT]\.?\s?\d|_)\w|\/\d)|(?<![\w+])\+\d(?:[ ().\/\-\u00a0\u2010-\u2015\u202f]{0,2}\d){7,14}(?!\d)/g;
// After the 00 or 011 come a country code, which never starts with 0, and the rest of the number.
const dialedAbroad = /(?<![\w.+\-\u2010-\u2015/])(?:00|011)[ .\/\-\u00a0\u2010-\u2015\u202f]{0,2}[1-9](?:[ ().\/\-\u00a0\u2010-\u2015\u202f]{0,2}\d){7,14}(?!\d|[.,/\-\u2010-\u2015]\d)/g;
// The first group is the 0 and up to four digits, maybe in brackets. Nothing that continues the number, like
// another digit after a dot, may follow, so the end of a longer run of digits is never taken alone.
const homePhone = /(?<![\w.+\-\u2010-\u2015/])(?:\(0\d{1,4}\)|0\d{1,4}|0[ .\-\u00a0]\d{1,4}(?=[ .\/\-\u00a0\u2010-\u2015\u202f]{1,3}\d{3}))(?:[ .\/\-\u00a0\u2010-\u2015\u202f]{1,3}\d{2,8}){1,4}(?!(?![xX]\d|[eE][xX][tT]\.?\s?\d|_)\w|[.,/\-\u2010-\u2015]\d)/g;
const zipPlusFour = /^0\d{4}[-\u2010-\u2015]\d{4}$/;
// A day, a month and a year in either order, like 01.05.2027, 01/05/2027 or 0000-01-01, or a date with a short
// year and then a time, like 01.05.27 10.00. A French number written with dots alone has no space in it, so it
// is caught.
const dateInside = /(?:^|\D)(?:\d{1,2}([.\/\-\u2010-\u2015])\d{1,2}\1\d{2}[ \u00a0]+\d{1,2}\.\d{2}|\d{1,2}[ .\/\-\u2010-\u2015]\d{1,2}[ .\/\-\u2010-\u2015](?:19|20)\d{2}|\d{4}[.\/\-\u2010-\u2015]\d{1,2}[.\/\-\u2010-\u2015]\d{1,2})(?!\d)/;
const homeNumber = (m) => {
  const digits = m.replace(/\D/g, '').length;
  return digits >= 9 && digits <= 12 && !zipPlusFour.test(m) && !dateInside.test(m);
};
const example = (m) => {
  const digits = m.replace(/\D/g, '');
  // A number dialed from abroad, after a + or the 00 or 011 that stands for it, is North American only when its
  // country code is 1.
  const abroad = m.startsWith('+') ? digits : /^0(?:0|11)/.test(m) ? digits.replace(/^0(?:0|11)/, '') : undefined;
  const home = abroad === undefined ? digits : abroad.startsWith('1') ? abroad.slice(1) : '';
  return /^(?:[2-9]\d{2})?55501\d\d$/.test(home) || /^555\d{7}$/.test(home) || /^(44)?0?2079460\d{3}$/.test(abroad ?? digits);
};
// A meeting ID, a booking's confirmation number or a door code can have as many digits as a phone number.
// Written just after what it is, like "Zoom meeting ID: 912 345 6789" or "Booking code: 912 345 6789", it is
// one of those and no guest's number. A word like code, ID or confirmation alone says less, as in "Gate code: 212-xxx-xxxx
// (Dana's cell)", so a number after it passes only when its digits are written together, the way a code is
// typed and a phone number rarely is. An area code is part of a phone number, so it doesn't count.
const LABEL_END = String.raw`\s*(?:#|no\.?|number)?\s*(?:is\s+)?[:#]?\s*$`;
const namedLabel = new RegExp(String.raw`(?:\bmeeting\s+(?:id|number)|\bpasscode|\bconfirmation\s*(?:#|number\b|no\b\.?|code\b)|\b(?:booking|reservation)\s+(?:code|id|number|no\.?|reference))${LABEL_END}`, 'i');
const bareLabel = new RegExp(String.raw`(?:(?<!\barea\s)\bcode|\bid|\bconfirmation)${LABEL_END}`, 'i');
const labeled = (before, m) => namedLabel.test(before) || (bareLabel.test(before) && /^\d+$/.test(m));
/**
 * A line as the check reads it. Wide letters and digits, like ０３０ or ＠, and the wide marks typed with
 * them become plain ones, and digits in another script, like the Arabic ٠٥٤, become 0 to 9. Unicode puts each
 * script's ten digits in a row from 0 to 9, so a digit's value is how far it is from the start of its row.
 */
// A math minus sign, the long mark ー a Japanese keyboard types, or a middle dot between digits is one more
// mark a phone number can be written with, and so is a tab. A mailto: link may write the @ as %40, and a
// page may write any letter as an HTML code like &#64; or &#x40;, so they are read as what they stand for. A link
// may write the dot as %2E too.
const entity = (code) => (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '');
const plainLine = (line) => line.replace(/&#x([0-9a-f]{1,6});?/gi, (_, h) => entity(parseInt(h, 16))).replace(/&#(\d{1,7});?/g, (_, d) => entity(Number(d))).replace(/&commat;/gi, '@')
  .normalize('NFKC').replace(/[\u2212\u30fc]/g, '-').replace(/\t/g, ' ').replace(/[\u00b7\u2027\u2219\u22c5\u30fb]/g, '.').replace(/%40/gi, '@').replace(/%2e/gi, '.').replace(/(?![0-9])\p{Nd}/gu, (d) => {
  const at = d.codePointAt(0);
  let start = at;
  while (/\p{Nd}/u.test(String.fromCodePoint(start - 1))) start--;
  return String((at - start) % 10);
});
const phoneMatches = (line) => [...line.matchAll(phone), ...line.matchAll(dialedAbroad), ...[...line.matchAll(homePhone)].filter((m) => homeNumber(m[0]))];
// Pictures and fonts, which hold no typed words. Outside public/, whose built copy step 1 checks, a file's first
// bytes must show that it really is one, so a guest list saved as guests.png is still stopped.
const binary = /\.(png|jpe?g|gif|webp|avif|ico|heic|woff2?|ttf|otf|eot)$/i;
const pictureOrFont = (b) => {
  const at = (i, n) => b.subarray(i, i + n).toString('latin1');
  return at(0, 8) === '\x89PNG\r\n\x1a\n' || (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) || /^GIF8[79]a$/.test(at(0, 6))
    || (at(0, 4) === 'RIFF' && at(8, 4) === 'WEBP') || at(4, 4) === 'ftyp' || (at(0, 2) === '\0\0' && (b[2] === 1 || b[2] === 2) && b[3] === 0)
    || ['wOFF', 'wOF2', 'OTTO', 'true', 'ttcf', '\0\x01\0\0'].includes(at(0, 4)) || at(34, 2) === 'LP';
};

/**
 * The words in a file, or undefined when it isn't text the check can read. Excel's "Unicode Text" and some
 * Windows apps save text as UTF-16, two bytes to a letter, where every English letter comes with a zero byte.
 * Such a file is read as UTF-16 when it starts with the mark that says so, or when its zero bytes all fall on
 * one side of each pair, as they do for English letters and digits.
 */
function readText(b) {
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) b = b.subarray(3);
  if (!b.includes(0)) return b.toString('utf8');
  const le = (x) => x.toString('utf16le');
  const be = (x) => Buffer.from(x).swap16().toString('utf16le');
  // A UTF-32 file starts with FF FE 00 00, which the check can't read.
  if (b[0] === 0xff && b[1] === 0xfe && !(b[2] === 0 && b[3] === 0) && b.length % 2 === 0) return le(b.subarray(2));
  if (b[0] === 0xfe && b[1] === 0xff && b.length % 2 === 0) return be(b.subarray(2));
  if (b.length % 2) return undefined;
  let even = 0;
  let odd = 0;
  for (let i = 0; i < b.length; i++) if (b[i] === 0) i % 2 ? odd++ : even++;
  // A real UTF-16 text has a zero byte for at least every tenth letter, its spaces and digits among them.
  const enough = b.length / 20;
  const text = odd >= enough && even === 0 ? le(b) : even >= enough && odd === 0 ? be(b) : undefined;
  // Read as letters, a picture or a database still holds control characters a typed text never has.
  if (text === undefined || /[\u0000-\u0008\u000e-\u001f]/.test(text)) return undefined;
  return text;
}

for (const f of files) {
  if (stopped.has(f) || f === 'package-lock.json' || !existsSync(f) || statSync(f).isDirectory()) continue;
  const bytes = readFileSync(f);
  if (binary.test(f)) {
    if (!f.startsWith('public/') && !pictureOrFont(bytes)) problems.push(`${f} is named like a picture or a font, but it isn't one inside, so it may be another kind of file saved under a new name, like a guest list. ${takeOut(f)} If it holds your guest list, import the list on the site's admin page instead (guides/02-guest-list.md). If it's a picture, open it and save it again as a PNG, JPEG, WebP, AVIF or GIF file.${history(f)}`);
    continue;
  }
  const text = readText(bytes);
  if (text === undefined) {
    // In public/, a file that isn't a font, a style, a script or a drawing is stopped once it is built.
    if (!f.startsWith('public/')) problems.push(`${f} isn't plain text, a picture or a font, so the privacy check can't read it to see whether a guest's details are inside. ${takeOut(f)} If it holds your guest list, import the list on the site's admin page instead (guides/02-guest-list.md). If it's a picture, save it as a PNG, JPEG, WebP, AVIF or GIF file.`);
    continue;
  }
  if (sqlDump(text)) {
    problems.push(`${f} ${databaseCopy(f)}`);
    continue;
  }
  if (f.startsWith('public/') && /\.svg$/i.test(f)) problems.push(...drawingProblems(f, text));
  text.split(/\r?\n/).map(plainLine).forEach((line, i) => {
    // A host's own email or phone number in event.config.ts, like in contact, is for guests to reach them, and
    // that is what admin Settings is for. A made-up example.com address there would reach nobody.
    const ownDetails = f === 'event.config.ts' ? ' If it\'s yours, for guests to reach you, type it in admin Settings, under "How guests can reach you", where signed-in guests see it on the Help and contact page, and keep contact to your names.' : '';
    if ((line.match(email) ?? []).some((m) => !noReply.test(m))) problems.push(`${f}, line ${i + 1}, has an email address. ${ownDetails ? `Remove it.${ownDetails}` : 'Remove it, or use one at example.com.'}`);
    if (phoneMatches(line).some((m) => !example(m[0]) && /[1-9]/.test(m[0]) && !labeled(line.slice(0, m.index), m[0]))) problems.push(`${f}, line ${i + 1}, has what looks like a phone number. If it's a guest's, remove it. If it's a place guests may call, like a hotel, link to the place's own website instead, where guests find its number. If it's another kind of number, like a meeting ID or a confirmation number, write what it is just before it, like Meeting ID: or Confirmation number, and the check lets it pass. After a word like code or ID alone, write the digits together with no spaces or marks between them.${ownDetails}`);
  });
}

// 4. Photos are built into the Worker, and every copy of the Worker carries all of them, so heavy photos
// slow its start and the pages guests wait for.
// Every signed-in guest can download them as they are, so a photo must not carry what a phone or camera
// hides in it, like where the photo was taken.
// Copies made from version 1.0.0 may still hold that version's sample photo, which carries content credentials
// from the tool that drew it. Told apart by its contents, so the hosts aren't led to think their own photo leaked.
const OLD_SAMPLE_PHOTOS = ['c22bb0146270cfe8524c3a98cbb4123b989780801a96f19ca30a61716c29c428'];
let photoBytes = 0;
// One photo over this is fine for the total but heavier than it needs to be (guides/08-photos.md, step 2).
const PHOTO_SIZE = 200 * 1024;
const heavy = [];
walk('content/photos', (p, name) => {
  if (/README/i.test(name)) return;
  photoBytes += statSync(p).size;
  if (statSync(p).size > PHOTO_SIZE) heavy.push(`${p.split(sep).join('/')} (${Math.round(statSync(p).size / 1024)} KB)`);
  const bytes = readFileSync(p);
  if (OLD_SAMPLE_PHOTOS.includes(createHash('sha256').update(bytes).digest('hex'))) {
    problems.push(`${p.split(sep).join('/')} is the kit's own sample photo from version 1.0.0, not one of yours. It carries details saved by the tool that drew it, nothing from your phone or camera, and no guest should see it anyway. Delete it, and take out any line on your pages that shows it.`);
    return;
  }
  const hidden = photoMetadata(bytes);
  if (hidden.length) problems.push(`${p.split(sep).join('/')} holds hidden details from the phone, camera or editing app (${hidden.join(', ')}), which can include where and when the photo was taken. Every signed-in guest can download the photo and read them. Save it again without them, for example with Squoosh at squoosh.app, or ask your AI assistant to "remove all metadata (EXIF, XMP) from the photos in content/photos" (guides/08-photos.md, step 2).`);
});
if (photoBytes > 1.5 * 1024 * 1024) problems.push(`The photos in content/photos add up to ${(photoBytes / 1048576).toFixed(1)} MB. Keep them under 1.5 MB in total (see guides/08-photos.md).`);

// 5. A note for the hosts between <!-- and --> is dropped when a page is built (astro.config.mjs). A note whose
// --> was deleted is shown to guests as text instead, so it stops here. The note's words aren't printed.
for (const f of files) {
  if (!/^content\/pages\/[^/]+\.md$/i.test(f) || !existsSync(f) || statSync(f).isDirectory()) continue;
  const at = openNote(readFileSync(f, 'utf8'));
  if (at !== undefined) problems.push(`${f}, line ${at}, starts a note for the hosts with <!-- but never ends it with -->, so guests would see the note as text on the page. Type --> where the note ends (guides/07-pages.md).`);
}

/**
 * The line of a note that starts with <!-- and has no --> after it, or undefined when every note ends. Code is
 * shown on the page as typed, so a <!-- inside backticks or a fenced code block is left alone, as are the
 * settings at the top. A note's own words are skipped whole, backticks and all, as Markdown reads them.
 */
function openNote(text) {
  const lines = text.split(/\r?\n/);
  const settings = /^﻿?(?:\s*\n)?---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  const skipTo = settings ? settings[0].split('\n').length - 1 : 0;
  let fence;
  const kept = lines.map((line, i) => {
    if (i < skipTo) return '';
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length && !line.trim().slice(mark.length).trim()) fence = undefined;
      return '';
    }
    if (mark) { fence = mark; return ''; }
    return line;
  });
  const body = kept.join('\n');
  for (let i = 0; i < body.length;) {
    if (body.startsWith('<!--', i)) {
      // <!--> and <!---> are notes with nothing in them.
      if (body.startsWith('<!-->', i) || body.startsWith('<!--->', i)) { i += 5; continue; }
      const end = body.indexOf('-->', i + 4);
      if (end === -1) return body.slice(0, i).split('\n').length;
      i = end + 3;
    } else if (body[i] === '`') {
      const run = /^`+/.exec(body.slice(i))[0];
      const close = new RegExp(`(?<!\`)${run}(?!\`)`, 'g');
      close.lastIndex = i + run.length;
      const found = close.exec(body);
      i = found ? found.index + run.length : i + run.length;
    } else i++;
  }
  return undefined;
}

/**
 * The kinds of hidden details a JPEG, PNG, WebP, AVIF or GIF file carries besides the picture: EXIF (which
 * holds the GPS location and the camera), XMP and IPTC (descriptions, names and places), PNG text notes, JPEG
 * and GIF comments and content credentials (C2PA, which tie a file to the app and session that made it). A
 * color profile is part of how the picture looks, so it stays.
 */
function photoMetadata(b) {
  const found = new Set();
  const ascii = (at, n) => String.fromCharCode(...b.subarray(at, at + n));
  const has = (text, from = 0, to = b.length) => b.subarray(from, to).indexOf(Buffer.from(text, 'latin1')) !== -1;
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 4 <= b.length && b[i] === 0xff;) {
      const m = b[i + 1];
      // Markers that stand alone, with no length after them, and padding between markers.
      if (m === 0xff) { i++; continue; }
      if (m === 0x01 || (m >= 0xd0 && m <= 0xd8)) { i += 2; continue; }
      // The picture itself starts here, and no details come after it in a well-formed file.
      if (m === 0xda || m === 0xd9) break;
      const len = (b[i + 2] << 8) | b[i + 3];
      if (m === 0xe1 && ascii(i + 4, 6) === 'Exif\0\0') found.add('EXIF');
      if (m === 0xe1 && ascii(i + 4, 20) === 'http://ns.adobe.com/') found.add('XMP');
      if (m === 0xed) found.add('IPTC');
      if (m === 0xeb) found.add('content credentials');
      // A comment, where some apps write free text, like a name or a caption.
      if (m === 0xfe) found.add('comments');
      i += 2 + len;
    }
  } else if (ascii(0, 8) === '\x89PNG\r\n\x1a\n') {
    for (let i = 8; i + 8 <= b.length;) {
      const len = b.readUInt32BE(i);
      const type = ascii(i + 4, 4);
      if (type === 'eXIf') found.add('EXIF');
      if (['tEXt', 'zTXt', 'iTXt'].includes(type)) found.add(ascii(i + 8, 17) === 'XML:com.adobe.xmp' ? 'XMP' : 'text notes');
      if (type === 'caBX') found.add('content credentials');
      if (type === 'IEND') break;
      i += 12 + len;
    }
  } else if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    for (let i = 12; i + 8 <= b.length;) {
      const type = ascii(i, 4);
      if (type === 'EXIF') found.add('EXIF');
      if (type === 'XMP ') found.add('XMP');
      i += 8 + b.readUInt32LE(i + 4) + (b.readUInt32LE(i + 4) % 2);
    }
  } else if (ascii(4, 4) === 'ftyp') {
    // AVIF lists each detail as an item in its first part, by type: Exif, or XMP as an RDF document.
    const head = Math.min(b.length, 65536);
    if (has('infe', 0, head) && has('Exif', 0, head)) found.add('EXIF');
    if (has('application/rdf+xml', 0, head)) found.add('XMP');
  } else if (ascii(0, 3) === 'GIF') {
    if (has('XMP DataXMP')) found.add('XMP');
    if (gifHasComment(b)) found.add('comments');
  }
  return [...found];
}

/**
 * Whether a GIF holds a comment block, where some apps write free text. The picture's own bytes can hold the
 * same two bytes that start a comment, so the file is read block by block instead of searched.
 */
function gifHasComment(b) {
  // A color table follows the header when its flag is set, with 2 to 256 colors of 3 bytes each.
  const table = (flags) => (flags & 0x80 ? 3 * 2 ** ((flags & 0x07) + 1) : 0);
  // Data comes in pieces, each led by its length, until a piece of length 0.
  const skipPieces = (i) => {
    while (i < b.length && b[i] !== 0) i += b[i] + 1;
    return i + 1;
  };
  let i = 13 + table(b[10]);
  while (i < b.length) {
    if (b[i] === 0x21) {
      if (b[i + 1] === 0xfe) return true;
      i = skipPieces(i + 2);
    } else if (b[i] === 0x2c) {
      i += 10 + table(b[i + 9]);
      i = skipPieces(i + 1);
    } else return false;
  }
  return false;
}

// The build's last step, so this note in the build folder is how a deploy knows the build finished and
// passed this check (scripts/check-config.mjs, --from-wrangler). Without it, a build command that goes on to
// the tests after a failed build, like `npm run build; npm test`, would leave a build that can still go live.
// It sits outside dist/client and dist/server, so it is never published, and `astro build` empties the folder,
// so a note from an earlier build never counts for a newer one.
const BUILD_PASSED = join('dist', '.build-passed');
if (problems.length) {
  rmSync(BUILD_PASSED, { force: true });
  console.error(`Stopped before going live:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
if (existsSync('dist')) writeFileSync(BUILD_PASSED, 'The build finished and passed the privacy check.\n');
if (heavy.length) console.warn(`Warning: ${heavy.length === 1 ? 'This photo is' : 'These photos are'} over 200 KB: ${heavy.join(', ')}. Shrink each one to about 150 KB, 1600 pixels across at most, so pages load quickly for guests on phones (guides/08-photos.md, step 2). This doesn't stop the deploy.`);
if (!gitListed) console.warn(`Warning: Git couldn't list this folder's files, because Git isn't installed here or this folder isn't a Git repository. So only ${BUILT.map((d) => `${d}/`).join(', ')} and event.config.ts were checked, not the other files a commit would publish to GitHub. Install Git (git-scm.com), or open the folder your repository was cloned into, and run the check again before you commit.`);
console.log(`Private check passed${gitListed ? '' : ' for the folders above only'}: no stray files, spreadsheets, documents, contact details or oversized photos.`);

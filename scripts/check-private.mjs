// Runs after the build and before any deploy, and in GitHub's check. Plain files skip the sign-in check,
// so anyone on the internet could read them, and anything in the repository stays in its history for good.
// This stops when something private would go out either way.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, sep } from 'node:path';

const problems = [];
const walk = (dir, fn) => {
  // A folder GitHub dropped because it was empty, like content/photos with its last photo deleted.
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, fn);
    else fn(p, name);
  }
};

// 1. Only fonts, styles, scripts and drawn ornaments may be plain files. A photo, PDF or page
// dropped into public/ belongs in content/ instead, where it sits behind the sign-in.
walk('dist/client', (p, name) => {
  if (/^(_headers|\.assetsignore)$/.test(name)) return;
  if (!/\.(woff2?|css|js|svg)$/i.test(name)) problems.push(`${p} would be public without a sign-in. Move it to content/photos/.`);
  // A drawing can carry a script, which would run on the site.
  if (/\.svg$/i.test(name) && /<script|on\w+\s*=|javascript:/i.test(readFileSync(p, 'utf8'))) problems.push(`${p} has a script inside. Remove it.`);
});

// The files in the repository. GitHub's Upload files button ignores .gitignore, so a guest list
// dropped in that way is in Git even though .gitignore lists it. A new file that isn't added to Git yet is
// built and can be deployed all the same, so every file .gitignore doesn't leave out is checked too. Without
// Git, as in a downloaded copy, the site's own folders are checked instead.
let files;
try {
  files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean);
} catch {
  files = [];
  // Written with forward slashes, as Git writes them, so the rules below read the same on Windows.
  for (const dir of ['content', 'src', 'public']) walk(dir, (p) => files.push(p.split(sep).join('/')));
  if (existsSync('event.config.ts')) files.push('event.config.ts');
}

// 2. A guest list belongs in the admin page's import, never in the repository. The made-up demo guests in
// src/demo/guests.csv are the one exception. A document, a zip file or another archive, like a .tar.gz, can
// hold a guest list too, as one saved as a PDF or in Word, and the check below can't read inside it. The site
// never shows one to guests, so nothing is lost by stopping. A file in public/ is stopped above once it is
// built, as a file anyone could open.
for (const f of files) {
  if (/\.(csv|tsv|xlsx?|xlsm|numbers|ods)$/i.test(f) && f !== 'src/demo/guests.csv') problems.push(`${f} looks like a spreadsheet, and the repository should never hold one. Delete it from the repository, then import your guest list on the site's admin page instead (guides/02-guest-list.md).`);
  else if (/\.(pdf|docx?|pages|odt|rtf|zip|7z|rar|gz|tgz|tar|bz2|xz)$/i.test(f) && !f.startsWith('public/')) problems.push(`${f} is a document or a zip file, which the privacy check can't read inside and the site never shows to guests. Delete it from the repository. If it holds your guest list, import the list on the site's admin page instead (guides/02-guest-list.md). If guests should read it, put its words on a page in content/pages (guides/07-pages.md).`);
}

// 3. Plain files and the code should never hold a guest's email or phone number. The made-up demo guests
// and the docs use example.com addresses and phone numbers set aside for examples: 555-0100 to 555-0199,
// in any area code, and the 555 area code, which no real phone has. Any other number with 555 in the
// middle may be a real one, so it is caught. A number of zeros only is a placeholder. Phone numbers are
// caught in the US style, like (555) 010-0100, (555)010-0100, 555 - 010 - 0100 or 5550100100, and in the
// international style that starts with +, like +44 (0)20 7946 0000, with up to two marks between digits. A
// mark is a space, a dot, a hyphen, or a dash or space a phone or word processor typed in its place.
// London's 020 7946 0000 to 0999 is set aside for examples too, as 555-01xx is. A US number has an area
// code and an exchange that start with 2 to 9, which keeps ids and times written as ten digits from being
// taken for one. Other numbers written as digits alone, like
// 07700900123, look too much like an id or a date to tell apart, so they are not caught.
// An address whose mailbox is noreply or no-reply, like a service's own sender, reaches no one, so it passes.
// So does an address at example.com, example.org or example.net themselves, set aside for examples. A longer
// name that starts the same, like example.com.au, is a real domain and is caught.
// Only the file and line are printed, because build logs can be read by more people than the repository.
const email = /[A-Z0-9._%+-]+@(?!example\.(?:com|org|net)(?![\w-]|\.\w))[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const noReply = /^no-?reply@/i;
const phone = /(?<![\w.])\(?[2-9]\d{2}\)?[ .\-\u00a0\u2010-\u2015\u202f]{0,3}[2-9]\d{2}[ .\-\u00a0\u2010-\u2015\u202f]{0,3}\d{4}(?!\w)|(?<![\w+])\+\d(?:[ ().\-\u00a0\u2010-\u2015\u202f]{0,2}\d){7,14}(?!\d)/g;
const example = (m) => {
  const d = m.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  return /^1?(\d{3})?55501\d\d$/.test(d) || /^555\d{7}$/.test(d) || /^(44)?0?2079460\d{3}$/.test(d);
};
// A meeting ID, a booking's confirmation number or a door code can have as many digits as a phone number.
// Written just after what it is, like "Zoom meeting ID: 912 345 6789", it is one of those and no guest's
// number. An area code is part of a phone number, so it doesn't count.
const labeled = (before) => /(?:\bmeeting\s+(?:id|number)|(?<!\barea\s)\bcode|\bpasscode|\bid|\bconfirmation(?:\s+(?:number|no\.?|code))?)\s*(?:#|no\.?|number)?\s*(?:is\s+)?[:#]?\s*$/i.test(before);
const binary = /\.(png|jpe?g|gif|webp|avif|ico|heic|woff2?|ttf|otf|pdf|docx?|pages|odt|zip|7z|rar|gz|tgz|tar|bz2|xz)$/i;
for (const f of files) {
  if (binary.test(f) || f === 'package-lock.json' || !existsSync(f) || statSync(f).isDirectory()) continue;
  const text = readFileSync(f, 'utf8');
  if (text.includes('\0')) continue;
  text.split(/\r?\n/).forEach((line, i) => {
    if ((line.match(email) ?? []).some((m) => !noReply.test(m))) problems.push(`${f}, line ${i + 1}, has an email address. Remove it, or use one at example.com.`);
    if ([...line.matchAll(phone)].some((m) => !example(m[0]) && /[1-9]/.test(m[0]) && !labeled(line.slice(0, m.index)))) problems.push(`${f}, line ${i + 1}, has what looks like a phone number. If it's a guest's, remove it. If it's a place guests may call, like a hotel, link to the place's own website instead, where guests find its number. If it's another kind of number, like a meeting ID or a confirmation number, write what it is just before it, like Meeting ID: or Confirmation number, and the check lets it pass.`);
  });
}

// 4. Photos are built into the Worker, and every copy of the Worker carries all of them, so heavy photos
// slow its start and the pages guests wait for.
// Every signed-in guest can download them as they are, so a photo must not carry what a phone or camera
// hides in it, like where the photo was taken.
let photoBytes = 0;
walk('content/photos', (p, name) => {
  if (/README/i.test(name)) return;
  photoBytes += statSync(p).size;
  const hidden = photoMetadata(readFileSync(p));
  if (hidden.length) problems.push(`${p.split(sep).join('/')} holds hidden details from the phone, camera or editing app (${hidden.join(', ')}), which can include where and when the photo was taken. Every signed-in guest can download the photo and read them. Save it again without them, for example with Squoosh at squoosh.app, or ask your AI assistant to "remove all metadata (EXIF, XMP) from the photos in content/photos" (guides/08-photos.md, step 2).`);
});
if (photoBytes > 1.5 * 1024 * 1024) problems.push(`The photos in content/photos add up to ${(photoBytes / 1048576).toFixed(1)} MB. Keep them under 1.5 MB in total (see guides/08-photos.md).`);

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

if (problems.length) {
  console.error(`Stopped before going live:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('Private check passed: no stray files, spreadsheets, documents, contact details or oversized photos.');

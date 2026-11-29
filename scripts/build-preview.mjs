// Builds a read-only copy of the kit's sample site, with its made-up guests, as plain HTML files for
// GitHub Pages. Anyone can then see what guests and hosts see without a server, a sign-in or a database.
//
//   node scripts/build-preview.mjs <out-folder> [--base /brit-mitzvah-website/] [--allow-uncommitted]
//
// Without --base, the pages are built for the repository's own GitHub Pages address, /<repository name>/,
// taken from GITHUB_REPOSITORY or else from the origin remote. Pass --base / for a site at the root.
//
// It runs the sample on this computer in demo mode, signs in as a guest, as one demo household and as the
// admin, and saves each page with its styles, fonts and photos. Every form is switched off and every script
// is removed, so nothing typed on a saved page can be sent anywhere. It refuses to run on a site that is no
// longer the kit's untouched sample, because the saved pages are meant to be published for anyone to read.
//
// The site is built and run in a throwaway copy of this folder, so this folder's own build, local database
// and .dev.vars passwords are never read or changed. PORT picks the local port, otherwise a free one is used.
//
// The copy takes the folder as it is, so the script refuses to run while Git shows a change that isn't
// committed, and writes the commit it was built from into the preview. publish-preview.mjs names that
// commit on the gh-pages branch. --allow-uncommitted builds anyway, for a look on this computer only, and
// publish-preview.mjs then turns the preview down.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

// ---------------------------------------------------------------------------------------------------------
// The guard: only the untouched sample may be published this way.

/** Addresses that can never reach anyone, which is all the demo guest list may hold. */
const SAFE_EMAIL = /@(?:[a-z0-9-]+\.)*(?:example\.(?:com|org|net)|[a-z0-9-]+\.(?:example|invalid|test|localhost))$/i;
/** The phone numbers set aside for made-up use in North America. */
const SAFE_PHONE = /^(?:\+?1[ .-]?)?(?:\(?\d{3}\)?[ .-]?)?555[ .-]?01\d\d$/;

/** A small CSV reader for the demo guest list, which may quote a cell that holds a comma. */
export function readCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head = [], ...body] = rows.filter((r) => r.some((x) => x.trim()));
  const names = head.map((h) => h.replace(/^﻿/, '').trim());
  return body.map((r) => Object.fromEntries(names.map((n, i) => [n, (r[i] ?? '').trim()])));
}

/**
 * Every reason the site in this folder must not be published as a preview, or an empty list. `texts` maps
 * each file to its text: event.config.ts as configText gives it, and each page in content/pages. The demo
 * guest list must hold only made-up addresses and phone numbers, so a real guest pasted into it never goes
 * out on a public page.
 */
export async function previewRefusals({ config, pages, demoGuests }) {
  const { configText, findSampleLeftovers, SAMPLE_FLAG, SAMPLE_WORDS } = await import('./sample-check.mjs');
  const why = [];
  if (config?.sample !== true) why.push('event.config.ts doesn\'t have the line "sample: true", so it holds a real event. A preview is only for the kit\'s own sample.');
  const texts = { 'event.config.ts': configText(config ?? {}), ...pages };
  const found = findSampleLeftovers(texts);
  const flagged = new Set(found.find((f) => f.word === SAMPLE_FLAG)?.where ?? []);
  const own = Object.keys(pages).filter((f) => !flagged.has(f));
  if (own.length) why.push(`These pages don't have the line "sample: true", so they may hold a real event's words: ${own.join(', ')}.`);
  if (!found.some((f) => SAMPLE_WORDS.includes(f.word))) why.push('The sample\'s made-up places are gone from the site, so it holds a real event.');
  const rows = readCsv(demoGuests ?? '');
  if (!rows.length) why.push('src/demo/guests.csv has no made-up guests to show.');
  const emails = rows.map((r) => r.email).filter((e) => e && !SAFE_EMAIL.test(e));
  const phones = rows.map((r) => r.phone).filter((p) => p && !SAFE_PHONE.test(p));
  if (emails.length || phones.length) why.push(`src/demo/guests.csv holds ${emails.length + phones.length} email address${emails.length + phones.length === 1 ? '' : 'es'} or phone number${emails.length + phones.length === 1 ? '' : 's'} that could belong to a real person. The demo guests use only example.com addresses and 555-01xx numbers.`);
  return why;
}

// ---------------------------------------------------------------------------------------------------------
// Which commit the preview shows.

/**
 * The file in the preview folder that names the commit it was built from. publish-preview.mjs reads it and
 * leaves it off the gh-pages branch, whose commit message names the commit instead.
 */
export const PREVIEW_SOURCE = '.preview-source.json';

/**
 * The commit `dir` is at, or null outside a Git repository or before its first commit, and the paths Git
 * shows as changed or new there, outside the folder named by `exclude`. Ignored files, like .dev.vars and
 * the preview itself, don't count, since the copy for the build leaves them out or never shows them.
 */
export function sourceState(dir, { exclude } = {}) {
  const git = (args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  // Git's own words, when it refused for a reason other than there being no repository or no commit yet.
  const said = (r) => (r.error ? `Git didn't run (${r.error.code ?? r.error.message}).` : /not a git repository/i.test(r.stderr ?? '') ? undefined : (r.stderr ?? '').trim().split('\n')[0] || undefined);
  const head = git(['rev-parse', '--verify', '-q', 'HEAD^{commit}']);
  const commit = head.status === 0 && /^[0-9a-f]{40,64}$/.test(head.stdout.trim()) ? head.stdout.trim() : null;
  if (!commit) return { commit: null, changes: [], git: said(head) };
  const status = git(['status', '--porcelain', '-z', '--untracked-files=all', '--', '.', ...(exclude ? [`:(exclude)${exclude}`] : [])]);
  if (status.status !== 0) return { commit: null, changes: [], git: said(status) ?? 'Git couldn\'t list the changes.' };
  // Each entry is two status letters, a space and a path. A renamed file is followed by its old path.
  const parts = status.stdout.split('\0').filter(Boolean);
  const changes = [];
  for (let i = 0; i < parts.length; i++) {
    changes.push(parts[i].slice(3));
    if (/^[RC]/.test(parts[i])) i++;
  }
  return { commit, changes };
}

/** Why a preview can't be made from this state, or an empty list. */
export function sourceRefusals({ commit, changes, git }) {
  if (!commit && git) return [`Git couldn't say which commit this folder is at, so the preview couldn't name the commit it shows. Git said: ${git}`];
  if (!commit) return ['This folder isn\'t a Git repository with a commit in it, so the preview couldn\'t say which commit it shows.'];
  if (!changes.length) return [];
  const shown = changes.slice(0, 5).join(', ') + (changes.length > 5 ? ` and ${changes.length - 5} more` : '');
  return [`Git shows changes that aren't committed, and the preview would show them under the name of commit ${commit.slice(0, 12)}: ${shown}. Commit them, or put them aside with git stash -u, then run this again.`];
}

// ---------------------------------------------------------------------------------------------------------
// Turning a live page into a safe, static one.

/** The base path the preview is served under, like /brit-mitzvah-website/, always with both slashes. */
export function normalizeBase(base = '/') {
  const parts = String(base).split('/').filter(Boolean);
  if (parts.some((p) => p === '..' || p === '.' || !/^[\w.~-]+$/.test(p))) throw new Error(`--base should be a plain path like /brit-mitzvah-website/, not ${JSON.stringify(base)}.`);
  return `/${parts.map((p) => `${p}/`).join('')}`;
}

/** A page's address with one trailing slash, the way the site's own links write it. */
const pagePath = (p) => (/\.[a-z0-9]+$/i.test(p) ? p : `${p.replace(/\/+$/, '')}/`);
/** Files kept as they are, like styles, fonts, the icon, photos and calendar files. */
export const isAsset = (path) => /^\/(_astro|photos|fonts)\//.test(path) || /\.(css|js|mjs|woff2?|ttf|otf|svg|png|jpe?g|gif|webp|avif|ico|ics)$/i.test(path);

/**
 * Where a link on a saved page points. `lookup(path)` gives the saved page's folder for an address of the
 * site, or undefined. Links to the site's own pages that weren't saved point to the nearest saved page above
 * them, and undefined comes back when there is none, so the caller makes the link do nothing.
 */
export function rewriteLink(href, { base, origin, lookup, assets, files }) {
  const raw = String(href).trim();
  if (!raw || raw.startsWith('#') || /^(mailto|tel|data):/i.test(raw)) return raw;
  let url;
  try {
    url = new URL(raw, `${origin}/`);
  } catch {
    return undefined;
  }
  if (url.origin !== origin) return /^https?:$/.test(url.protocol) ? raw : undefined;
  const path = decodeURIComponent(url.pathname);
  if (isAsset(path)) {
    // A calendar file is saved like a page, only for the events someone could see.
    if (/\.ics$/i.test(path)) return files?.has(path) ? base + path.slice(1) : undefined;
    assets?.add(path);
    return base + path.slice(1) + url.hash;
  }
  if (/\.[a-z0-9]+$/i.test(path)) return undefined;
  for (let p = pagePath(path); ; p = pagePath(p.slice(0, p.slice(0, -1).lastIndexOf('/') + 1) || '/')) {
    const out = lookup(p);
    if (out !== undefined) return base + out + url.hash;
    if (p === '/') return undefined;
  }
}

const ATTR = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
const TAG = /<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/g;
const unescape = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const escapeAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const readAttrs = (s) => [...s.matchAll(ATTR)].map((m) => [m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? null]).map(([k, v]) => [k, v === null ? null : unescape(v)]);
const writeTag = (name, attrs, selfClose = '') => `<${name}${attrs.map(([k, v]) => (v === null ? ` ${k}` : ` ${k}="${escapeAttr(v)}"`)).join('')}${selfClose}>`;
const setAttr = (attrs, key, value) => [...attrs.filter(([k]) => k !== key), [key, value]];

/** Root-relative url(...) and @import addresses in CSS, pointed at the base path. */
export function rewriteCss(css, { base, assets }) {
  const fix = (u) => {
    if (!u.startsWith('/') || u.startsWith('//')) return u;
    assets?.add(u.split(/[?#]/)[0]);
    return base + u.slice(1);
  };
  return css
    .replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (_, q, u) => `url(${q}${fix(u.trim())}${q})`)
    .replace(/@import\s+(['"])([^'"]+)\1/g, (_, q, u) => `@import ${q}${fix(u)}${q}`);
}

/** The words every saved page opens with. `links` names the saved places worth a look. */
export function previewBanner({ admin = false, links = [] } = {}) {
  const nav = links.filter((l) => l.href).map((l) => `<a href="${escapeAttr(l.href)}">${l.label}</a>`).join(' · ');
  return [
    '<aside class="kit-preview" aria-label="About this preview">',
    '<p><b>This is a preview with made-up guests.</b> Nothing typed here is saved or sent.</p>',
    admin ? '<p>This page shows what the hosts see on their admin pages, which only they can open on a real site.</p>' : '',
    nav ? `<p>Look around: ${nav}</p>` : '',
    '</aside>',
  ].join('');
}

// The banner keeps its own colors on every theme, like the demo's banner, so it reads the same everywhere.
const BANNER_STYLE = '<style>.kit-preview{--focus:#2B2200;background:#FFF4C2;color:#2B2200;border:2px solid #8A6D00;border-radius:6px;padding:.75rem 1rem;font:400 .95rem/1.5 system-ui,sans-serif;display:grid;gap:.25rem;max-width:46rem;margin:.75rem auto;width:calc(100% - 2rem);box-sizing:border-box;overflow-wrap:anywhere}.kit-preview p{margin:0}.kit-preview a{color:inherit}[aria-disabled=true]{cursor:not-allowed}</style>';
// No script may run and no form may be sent from a saved page, even one a browser extension changes.
export const PREVIEW_CSP = "default-src 'self'; script-src 'none'; connect-src 'none'; form-action 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'";

/**
 * Makes one saved page safe and static. Scripts and the demo's own banner are removed, links are pointed
 * at the saved pages, and every form is switched off. A form named in `entries`, keyed by the address it
 * was sent to, like the door's /sign-in/, keeps its look and becomes a link to the saved page that its
 * button would have opened. Every file the page needs is added to `assets`.
 */
export function makeStatic(html, { base = '/', origin, lookup, files, assets = new Set(), entries = {}, banner = '' }) {
  const link = (href) => rewriteLink(href, { base, origin, lookup, assets, files });
  let out = html
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<(noscript|iframe|object|embed|template)\b[\s\S]*?<\/\1\s*>/gi, '')
    // The demo's own banner gives passwords and links that do nothing here, so the preview's banner replaces it.
    .replace(/<aside\b[^>]*aria-label="About this demo"[^>]*>[\s\S]*?<\/aside\s*>/gi, '');
  // Style blocks are rewritten on their own, so a > inside CSS is never read as the end of a tag.
  const styles = [];
  out = out.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style\s*>)/gi, (_, open, css, close) => {
    styles.push(open + rewriteCss(css, { base, assets }) + close);
    return `\u0000style${styles.length - 1}\u0000`;
  });
  let form = null;
  let buttonToLink = false;
  out = out.replace(TAG, (whole, closing, name, attrText = '', selfClose) => {
    if (closing) {
      const tag = closing.toLowerCase();
      if (tag === 'form') form = null;
      if (tag === 'button' && buttonToLink) { buttonToLink = false; return '</a>'; }
      return whole;
    }
    const tag = name.toLowerCase();
    let attrs = readAttrs(attrText).filter(([k]) => !k.startsWith('on') && k !== 'autofocus' && !/^form(action|method|enctype|target|novalidate)$/.test(k));
    const get = (k) => attrs.find(([a]) => a === k)?.[1];
    if (tag === 'base' || (tag === 'meta' && /refresh|content-security-policy/i.test(get('http-equiv') ?? ''))) return '';
    if (tag === 'link' && /\b(preconnect|dns-prefetch|prefetch|prerender|modulepreload|manifest)\b/i.test(get('rel') ?? '')) return '';
    for (const k of ['href', 'src', 'poster', 'action']) {
      if (get(k) === undefined || (k === 'action' && tag === 'form')) continue;
      const to = link(get(k));
      attrs = to === undefined ? attrs.filter(([a]) => a !== k) : setAttr(attrs, k, to);
      if (to === undefined && tag === 'a') attrs = setAttr(setAttr(attrs, 'aria-disabled', 'true'), 'title', 'This doesn’t open in the preview');
    }
    if (get('srcset') !== undefined) {
      const set = get('srcset').split(',').map((s) => s.trim()).map((s) => { const [u, ...w] = s.split(/\s+/); const to = link(u); return to ? [to, ...w].join(' ') : ''; }).filter(Boolean);
      attrs = set.length ? setAttr(attrs, 'srcset', set.join(', ')) : attrs.filter(([a]) => a !== 'srcset');
    }
    if (get('style') !== undefined) attrs = setAttr(attrs, 'style', rewriteCss(get('style'), { base, assets }));
    if (tag === 'form') {
      const action = get('action');
      const target = action ? new URL(action, `${origin}/`).pathname : '';
      form = { entry: entries[pagePath(target)] };
      return writeTag('form', [...attrs.filter(([k]) => !['action', 'method', 'enctype', 'target'].includes(k)), ['data-preview', 'off']], selfClose ? '/' : '');
    }
    if (tag === 'button' && form && form.entry !== undefined && (get('type') ?? 'submit') === 'submit') {
      buttonToLink = true;
      return writeTag('a', [...attrs.filter(([k]) => !['type', 'name', 'value', 'disabled'].includes(k)), ['href', base + form.entry]]);
    }
    if (['input', 'button', 'select', 'textarea', 'fieldset'].includes(tag)) attrs = setAttr(attrs, 'disabled', null);
    if (tag === 'input' && get('type') === 'password') attrs = attrs.filter(([k]) => k !== 'value');
    return writeTag(name, attrs, selfClose ? '/' : '');
  });
  out = out.replace(/\u0000style(\d+)\u0000/g, (_, i) => styles[Number(i)]);
  const head = `<meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP}">${BANNER_STYLE}`;
  // After the charset line, which a browser looks for first.
  if (/<meta charset[^>]*>/i.test(out)) out = out.replace(/<meta charset[^>]*>/i, (m) => m + head);
  else out = /<head\b[^>]*>/i.test(out) ? out.replace(/<head\b[^>]*>/i, (h) => h + head) : head + out;
  // A page's own skip link stays the first thing on it, so a keyboard user's first Tab still jumps past
  // everything to the page, and checkers still know it as a skip link. The banner comes right after it.
  if (banner) out = /<body\b[^>]*>/i.test(out) ? out.replace(/(<body\b[^>]*>)((?:\s*<a\b[^>]*\shref="#[^"]*"[^>]*>[\s\S]*?<\/a\s*>)*)/i, (_, b, skips) => b + skips + banner) : banner + out;
  return out;
}

/** Whether a saved page could still send or run anything. Used as a last check on every file written. */
export function stillActive(html) {
  const problems = [];
  if (/<script\b/i.test(html)) problems.push('a script');
  if (/<form\b[^>]*\saction=/i.test(html)) problems.push('a form with an address');
  const tags = [...html.replace(/<style\b[\s\S]*?<\/style\s*>/gi, '').matchAll(TAG)].filter((m) => m[2]);
  if (tags.some((m) => readAttrs(m[3] ?? '').some(([k]) => k.startsWith('on')))) problems.push('an event handler');
  const enabled = tags.find((m) => /^(input|button|select|textarea)$/i.test(m[2]) && !readAttrs(m[3] ?? '').some(([k]) => k === 'disabled'));
  if (enabled) problems.push(`an enabled ${enabled[2].toLowerCase()}`);
  return problems;
}

// ---------------------------------------------------------------------------------------------------------
// Running the sample site and visiting it.

/** Processes this run started, stopped by PID on the way out, whatever happens. */
const children = new Set();
function stopAll() {
  for (const child of children) {
    if (child.exitCode !== null || child.signalCode !== null) continue;
    try {
      // Wrangler starts its own helper (workerd), so the whole group this run made is stopped.
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      else process.kill(-child.pid, 'SIGKILL');
    } catch {
      // Already gone.
    }
  }
  children.clear();
}

function run(cmd, args, opts) {
  // Its own process group, so stopAll reaches the helpers it starts too.
  const child = spawn(cmd, args, { ...opts, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
  children.add(child);
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const done = new Promise((res) => child.once('close', (code) => { children.delete(child); res(code); }));
  return { child, done, log: () => log };
}

const freePort = () => new Promise((res, rej) => {
  const s = createServer();
  s.once('error', rej);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
});

class Visitor {
  constructor(origin) { this.origin = origin; this.cookies = new Map(); }
  async go(path, form) {
    const headers = { Origin: this.origin };
    if (this.cookies.size) headers.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    const init = { headers, redirect: 'manual', signal: AbortSignal.timeout(30_000) };
    if (form) Object.assign(init, { method: 'POST', body: new URLSearchParams(form) });
    const res = await fetch(this.origin + path, init);
    for (const line of res.headers.getSetCookie?.() ?? []) {
      const [pair] = line.split(';');
      const at = pair.indexOf('=');
      const value = pair.slice(at + 1).trim();
      if (at < 1) continue;
      if (!value || /max-age=0/i.test(line)) this.cookies.delete(pair.slice(0, at).trim());
      else this.cookies.set(pair.slice(0, at).trim(), value);
    }
    return { status: res.status, location: res.headers.get('location') ?? '', type: res.headers.get('content-type') ?? '', body: Buffer.from(await res.arrayBuffer()) };
  }
}

const isDoor = (html) => /name="password"/.test(html);

/** Reads the demo's published passwords from the site's own code, so this never falls out of step with it. */
function demoPasswords(dir) {
  const m = /DEMO_PASSWORDS\s*=\s*\{\s*guest:\s*'([^']+)',\s*admin:\s*'([^']+)'/.exec(readFileSync(join(dir, 'src/lib/env.ts'), 'utf8'));
  if (!m) throw new Error('src/lib/env.ts no longer lists DEMO_PASSWORDS the way this script reads them.');
  return { guest: m[1], admin: m[2] };
}

/**
 * The path GitHub Pages serves a repository's site under, from its owner/name (GITHUB_REPOSITORY) or else
 * the address of its origin remote, or undefined when neither names a repository. A project site is served
 * at /<name>/, so links written for / would all break there. A repository named <owner>.github.io is the
 * owner's own site, served at /.
 */
export function pagesBase({ repository, remote } = {}) {
  const from = repository?.trim() || remote?.trim();
  if (!from) return undefined;
  const name = from.split(/[\\/:]+/).filter(Boolean).at(-1)?.replace(/\.git$/i, '');
  if (!name || !/^[\w.-]+$/.test(name) || /^\.+$/.test(name)) return undefined;
  return /\.github\.io$/i.test(name) ? '/' : `/${name}/`;
}

function originRemote() {
  const r = spawnSync('git', ['remote', 'get-url', 'origin'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  return r.status === 0 ? r.stdout.trim() : undefined;
}

function readArgs(argv) {
  const args = [...argv];
  const allowUncommitted = args.includes('--allow-uncommitted');
  if (allowUncommitted) args.splice(args.indexOf('--allow-uncommitted'), 1);
  let base;
  const at = args.indexOf('--base');
  if (at !== -1) {
    if (!args[at + 1]) throw new Error('--base needs a path after it, like --base /brit-mitzvah-website/.');
    base = args[at + 1];
    args.splice(at, 2);
  }
  const eq = args.findIndex((a) => a.startsWith('--base='));
  if (eq !== -1) base = args.splice(eq, 1)[0].slice(7);
  if (args.length !== 1 || args[0].startsWith('-')) throw new Error('Usage: node scripts/build-preview.mjs <out-folder> [--base /brit-mitzvah-website/] [--allow-uncommitted]');
  return { out: resolve(args[0]), base: base === undefined ? undefined : normalizeBase(base), allowUncommitted };
}

/** The --base given, or else the repository's own GitHub Pages path. */
function baseOrDefault(base) {
  if (base !== undefined) return base;
  const found = pagesBase({ repository: process.env.GITHUB_REPOSITORY, remote: originRemote() });
  if (found === undefined) throw new Error('Nothing was built. This folder has no GitHub repository to take the preview\'s address from, so add the path GitHub Pages serves it under, like npm run preview:pages -- --base /brit-mitzvah-website/ (or --base / for a site at the root).');
  console.log(`Building for the address ${found}, from the repository's name. Add --base to use another one.`);
  return normalizeBase(found);
}

async function main() {
  const args = readArgs(process.argv.slice(2));
  const { out } = args;

  // 1. The guard, before anything is built.
  const config = (await import(pathToFileURL(join(root, 'event.config.ts')).href)).default;
  const pagesDir = join(root, 'content/pages');
  const pageFiles = existsSync(pagesDir) ? readdirSync(pagesDir).filter((f) => f.endsWith('.md')).sort() : [];
  const pages = Object.fromEntries(pageFiles.map((f) => [`content/pages/${f}`, readFileSync(join(pagesDir, f), 'utf8')]));
  const demoGuests = readFileSync(join(root, 'src/demo/guests.csv'), 'utf8');
  const refusals = await previewRefusals({ config, pages, demoGuests });
  if (refusals.length) {
    console.error(`Nothing was built. The preview is published for anyone to read, so it is made only from the kit's untouched sample:\n${refusals.map((r) => `  - ${r}`).join('\n')}`);
    process.exit(1);
  }
  const base = baseOrDefault(args.base);
  // The out folder is emptied first, so it must be a folder this script made, or a new or empty one.
  const rel = relative(out, root);
  if (out === root || (rel && !rel.startsWith('..') && !rel.startsWith(sep))) throw new Error('The out folder must not be the site\'s own folder or one around it.');
  if (existsSync(out) && readdirSync(out).length && !existsSync(join(out, '.nojekyll'))) throw new Error(`${out} already holds files this script didn't write. Pick a new or empty folder.`);
  const outInside = relative(root, out);
  const source = sourceState(root, { exclude: outInside && !outInside.startsWith('..') && !isAbsolute(outInside) ? outInside.split(sep).join('/') : undefined });
  const dirty = sourceRefusals(source);
  if (dirty.length && !args.allowUncommitted) throw new Error(`Nothing was built. ${dirty.join(' ')}\nTo build anyway, only to look at on this computer, add --allow-uncommitted. A preview built that way can't be published.`);
  if (dirty.length) console.log(`Building anyway, as --allow-uncommitted asks. ${dirty.join(' ')} This preview can't be published.`);

  const slugs = pageFiles.map((f) => f.replace(/\.md$/, ''));
  for (const own of ['home', 'household']) if (slugs.includes(own)) throw new Error(`content/pages/${own}.md has the name the preview uses for its own pages.`);
  const household = readCsv(demoGuests).find((r) => r.demo_link)?.household_id;
  if (!household) throw new Error('src/demo/guests.csv names no household with a demo_link, so there is no personal link to show.');
  const code = `demo-${household.toLowerCase()}`;

  const work = mkdtempSync(join(tmpdir(), 'build-preview-'));
  const cleanup = () => { stopAll(); rmSync(work, { recursive: true, force: true }); };
  const stop = (signal) => { cleanup(); process.exit(signal === 'SIGINT' ? 130 : 143); };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  process.once('exit', stopAll);
  let started = false;
  try {
    // 2. A copy of the site without this folder's build, database or passwords.
    const skip = /^(node_modules|dist|\.astro|\.wrangler|\.git|\.dev\.vars.*|\.env.*|dev\.vars.*)$/;
    const outRel = relative(root, out).split(sep)[0];
    cpSync(root, work, { recursive: true, filter: (src) => { const first = relative(root, src).split(sep)[0]; return !skip.test(first) && !(outRel && !outRel.startsWith('..') && first === outRel); } });
    symlinkSync(join(root, 'node_modules'), join(work, 'node_modules'), 'junction');
    // Wrangler and its helper keep their own temporary files, which go with the copy at the end.
    const scratch = join(work, '.tmp');
    mkdirSync(scratch);
    const env = { ...process.env, ASTRO_TELEMETRY_DISABLED: '1', WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1', TMPDIR: scratch, TMP: scratch, TEMP: scratch };
    // The build's own checks run only when it isn't started as npm run build, and this run wants them.
    delete env.npm_lifecycle_event;
    for (const k of Object.keys(env)) if (/^(WORKERS_CI|CLOUDFLARE_|WRANGLER_(?!SEND_METRICS))/.test(k)) delete env[k];

    console.log('Building the sample site…');
    const build = run(process.execPath, [join(root, 'node_modules/astro/bin/astro.mjs'), 'build'], { cwd: work, env });
    if (await build.done !== 0) throw new Error(`The site didn't build:\n${build.log().slice(-3000)}`);

    const port = Number(process.env.PORT) || await freePort();
    const inspector = await freePort();
    const origin = `http://localhost:${port}`;
    console.log(`Running it in demo mode at ${origin}…`);
    const server = run(process.execPath, [join(root, 'node_modules/wrangler/bin/wrangler.js'), 'dev', '--port', String(port), '--ip', '127.0.0.1', '--inspector-port', String(inspector), '--var', 'DEMO_MODE:true', '--show-interactive-dev-session=false'], { cwd: work, env });
    const stranger = new Visitor(origin);
    let door;
    for (let i = 0; i < 120 && !door; i++) {
      if (server.child.exitCode !== null) break;
      await new Promise((r) => setTimeout(r, 1000));
      try {
        const r = await stranger.go('/');
        if (r.status === 200) door = r;
      } catch {
        // Not listening yet.
      }
    }
    if (!door) throw new Error(`The site didn't start:\n${server.log().slice(-3000)}`);
    if (!door.body.toString().includes('About this demo')) throw new Error('The site started, but not in demo mode, so nothing was saved.');

    // 3. Signing in as each kind of visitor.
    const pw = demoPasswords(work);
    const guest = new Visitor(origin);
    const g = await guest.go('/sign-in/', { password: pw.guest, to: '/' });
    if (g.status !== 302 || !guest.cookies.size) throw new Error(`The demo guest password didn't sign in (${g.status}).`);
    const family = new Visitor(origin);
    const step = await stranger.go(`/invitation/${code}/`);
    const opened = await family.go('/invitation/open/', { code });
    if (step.status !== 200 || opened.status !== 302 || !family.cookies.size) throw new Error(`The demo household's personal link didn't open (${step.status}, ${opened.status}).`);
    const admin = new Visitor(origin);
    const a = await admin.go('/admin/sign-in/', { password: pw.admin, to: '/admin/' });
    if (a.status !== 302 || !admin.cookies.size) throw new Error(`The demo admin password didn't sign in (${a.status}).`);
    const visitors = { stranger, guest, household: family, admin };

    // 4. Every page, saved under the folder each kind of visitor's links lead to.
    const saved = [];
    const take = async (who, path, folder, { missing = false } = {}) => {
      const r = await visitors[who].go(path);
      const html = r.body.toString();
      if (missing ? r.status !== 404 : r.status !== 200) return false;
      if (who !== 'stranger' && isDoor(html)) throw new Error(`${path} showed the sign-in door to the signed-in ${who}.`);
      saved.push({ who, path, folder, html });
      return true;
    };
    await take('stranger', '/', '');
    await take('stranger', '/lost-link/', 'lost-link/');
    saved.push({ who: 'stranger', path: `/invitation/${code}/`, folder: `invitation/${code}/`, html: step.body.toString() });
    for (const [who, home, reply] of [['guest', 'home/', 'rsvp/'], ['household', 'household/', 'household/rsvp/']]) {
      if (!await take(who, '/', home)) throw new Error(`The home page didn't open for the demo ${who}.`);
      await take(who, '/rsvp/', reply);
    }
    // The content pages, and any page their links lead to. A page only some households see is saved as the household.
    const queue = [...slugs.map((s) => `/${s}/`)];
    const linked = (html) => [...html.matchAll(/\shref="(\/[^"#?]*)/g)].map((m) => m[1]);
    const calendars = new Set();
    for (let i = 0; i < saved.length; i++) for (const p of linked(saved[i].html)) (/\.ics$/.test(p) ? calendars.add(p) : queue.push(p));
    const seen = new Set(saved.map((s) => s.path));
    while (queue.length) {
      const p = pagePath(queue.shift());
      if (seen.has(p) || isAsset(p) || /^\/(admin|sign-in|sign-out|invitation|photos|calendar)\b/.test(p) || /\.[a-z0-9]+\/$/i.test(p)) continue;
      seen.add(p);
      const folder = p.slice(1);
      if (await take('guest', p, folder) || await take('household', p, folder)) {
        for (const q of linked(saved.at(-1).html)) (/\.ics$/.test(q) ? calendars.add(q) : queue.push(q));
      }
    }
    for (const [path, folder] of [['/admin/', 'admin/'], ['/admin/guest-list/', 'admin/guest-list/'], ['/admin/settings/', 'admin/settings/']]) {
      if (!await take('admin', path, folder)) throw new Error(`${path} didn't open for the demo admin.`);
    }
    if (!await take('guest', '/preview-page-that-is-not-here/', '404.html', { missing: true })) throw new Error('The site\'s page-not-found page didn\'t show.');

    // Calendar files are saved for the household, which is invited to the most events.
    const files = new Map();
    for (const c of calendars) {
      const r = await family.go(c);
      if (r.status === 200 && /text\/calendar/.test(r.type)) files.set(c, r.body);
    }

    // 5. The static pages. Links lead to the page the same kind of visitor would see.
    const order = { stranger: ['stranger', 'guest', 'household', 'admin'], guest: ['guest', 'household', 'stranger', 'admin'], household: ['household', 'guest', 'stranger', 'admin'], admin: ['admin', 'guest', 'household', 'stranger'] };
    const lookupFor = (who) => (path) => {
      for (const w of order[who]) {
        const hit = saved.find((s) => s.who === w && s.path === path && s.folder !== '404.html');
        if (hit) return hit.folder;
      }
      return undefined;
    };
    const guestHome = 'home/';
    const familyHome = 'household/';
    const tour = [
      { label: 'The door', href: base },
      { label: 'Guest pages', href: base + guestHome },
      { label: 'A household’s invitation', href: `${base}invitation/${code}/` },
      { label: 'Hosts’ pages', href: `${base}admin/` },
    ];
    const entries = { '/sign-in/': guestHome, '/invitation/open/': familyHome, '/sign-out/': '', '/admin/sign-in/': 'admin/' };
    const assets = new Set(['/favicon.svg']);
    started = true;
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    const written = [];
    const write = (file, data) => {
      const at = join(out, file);
      mkdirSync(dirname(at), { recursive: true });
      writeFileSync(at, data);
      written.push(file);
    };
    for (const s of saved) {
      const html = makeStatic(s.html, { base, origin, lookup: lookupFor(s.who), files, assets, entries, banner: previewBanner({ admin: s.who === 'admin', links: tour }) });
      const active = stillActive(html);
      if (active.length) throw new Error(`${s.path} still had ${active.join(', ')} after it was switched off.`);
      write(s.folder.endsWith('.html') ? s.folder : `${s.folder}index.html`, html);
    }
    // A calendar file names the computer it was made on, which means nothing on the preview's address.
    for (const [path, body] of files) write(path.slice(1), body.toString().replace(/\blocalhost\b/g, 'preview.invalid'));
    // Styles can name fonts and images of their own, so each new file is read for more.
    const fetched = new Set();
    for (let more = true; more;) {
      more = false;
      for (const path of [...assets]) {
        if (fetched.has(path)) continue;
        fetched.add(path);
        more = true;
        const r = await family.go(path);
        if (r.status !== 200) {
          // The icon is optional. Any other file a page names must be there, or the page would look broken.
          if (path === '/favicon.svg') continue;
          throw new Error(`${path} didn't load (${r.status}).`);
        }
        write(path.slice(1), /\.css$/i.test(path) ? rewriteCss(r.body.toString(), { base, assets }) : r.body);
      }
    }
    write('.nojekyll', '');
    write(PREVIEW_SOURCE, `${JSON.stringify({ commit: source.commit, uncommitted: dirty.length > 0 })}\n`);

    // 6. A last look for anyone's address that isn't made up.
    for (const file of written.filter((f) => /\.(html|ics|css)$/.test(f))) {
      const raw = readFileSync(join(out, file), 'utf8');
      // A download link written as a data: address, like the sheet template's, hides its @ and : as %40 and %3A.
      const text = raw + [...raw.matchAll(/\bdata:[^"'\s<>]*/gi)].map((m) => { try { return `\n${decodeURIComponent(m[0])}`; } catch { return ''; } }).join('');
      const real = [...text.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)].map((m) => m[0]).filter((e) => !SAFE_EMAIL.test(e) && !/\.(png|jpe?g|svg|webp|avif|gif|woff2?)$/i.test(e));
      if (real.length) throw new Error(`${file} holds an address that may not be made up (${real.length} found), so the preview was not finished.`);
      if (text.includes(`localhost:${port}`)) throw new Error(`${file} still links to the site on this computer, so the preview was not finished.`);
    }

    console.log(`\nWrote the preview to ${out}, for the address ${base}:`);
    for (const f of written.sort()) console.log(`  ${f}`);
    console.log('\nEvery form and button is switched off and every script is removed. Publish the folder as it is, .nojekyll included:');
    console.log(`  node scripts/publish-preview.mjs ${relative(process.cwd(), out) || '.'}`);
  } catch (err) {
    // A half-made preview must not be published by mistake.
    if (started) rmSync(out, { recursive: true, force: true });
    throw err;
  } finally {
    cleanup();
    process.off('exit', stopAll);
  }
}

// Node runs a script from its real place on disk, so in a folder reached through a link (like macOS's /var,
// which is /private/var) this file's own address differs from the path it was started with. Both are
// compared as real paths, or the script would quietly do nothing when run from such a folder.
const startedHere = () => {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
};
if (startedHere()) {
  main().catch((err) => {
    stopAll();
    console.error(err?.message ?? err);
    process.exit(1);
  });
}

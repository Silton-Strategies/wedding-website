/**
 * Stops the build when event.config.ts or a page's settings has a mistake, such as a misspelled
 * theme, a date that doesn't exist or a page for an event that isn't there. Without this, the
 * site would build and then show an error page to every guest. It also checks that wrangler.jsonc
 * gives this site its own database, so two sites in one Cloudflare account never share guests, and
 * holds no password or livestream setting under "vars". It stops any build on Cloudflare Pages, Netlify
 * or Vercel, which would publish the site's private files for anyone to read.
 *
 * Before a deploy, from your computer or from Cloudflare's GitHub deploys, it also stops when the
 * repository is public or GitHub can't say, and when the sample's made-up names and places are still
 * in the site, and when wrangler.jsonc lists a custom domain, a route over a whole domain, or gives a staging
 * Worker routes. From your
 * computer it stops unless this folder is on main with every change committed, and matches GitHub's main. It also stops
 * when the site publishes from a live branch on Cloudflare, and on a first deploy, when the Cloudflare account already has a
 * database or Worker of the site's name, which would belong to another site. On Cloudflare's GitHub
 * deploys it stops any build that isn't on the live branch, a live branch that holds something main
 * doesn't, any build whose Worker name differs from wrangler.jsonc, and any build of a commit that is no
 * longer its branch's newest. Either way, Wrangler publishes only a build that finished and that the tests
 * passed on. The kit's demo deploys only with CLOUDFLARE_ACCOUNT_ID set, so it can't land in an account with a
 * real event.
 *
 * Each stop that a host may need to pass on purpose has its own variable, named in its message:
 * REPO_PRIVATE_CONFIRMED, DEPLOY_OUTSIDE_MAIN, DEPLOY_FROM_COMPUTER, EXISTING_NAME_CONFIRMED, KEEP_SAMPLE_WORDS,
 * ALLOW_UNKNOWN_BRANCH and ALLOW_LIVE_NOT_ON_MAIN (guides/01-setup.md).
 *
 *   node scripts/check-config.mjs                    checks event.config.ts, the pages and wrangler.jsonc
 *   node scripts/check-config.mjs --deploy           also runs the checks a deploy needs
 *   node scripts/check-config.mjs --config <file>    checks another Wrangler config, like the demo's
 *   node scripts/check-config.mjs --from-wrangler    what Wrangler runs before it publishes a build
 *   node scripts/check-config.mjs --summary          only whether the site is ready to publish, as npm run check ends
 *   node scripts/check-config.mjs --test-without-sample-check   only for the kit's own tests, which check the sample
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve, basename } from 'node:path';
import { tmpdir } from 'node:os';

// Astro, which builds the site, refuses Node 22 before 22.23.4, and Node reads the site's .ts files by itself
// in version 23 only from 23.6 on. An older one stops with Astro's own message or with
// ERR_UNKNOWN_FILE_EXTENSION, neither of which says what to do, so this is checked first. It matches the
// engines line in package.json, which test/node-engines.test.mjs holds to what the installed packages need.
const [major, minor, patch] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && (minor < 23 || (minor === 23 && patch < 4))) || (major === 23 && minor < 6)) {
  console.error(`This site needs Node.js 22.23.4 or newer${major === 23 ? ' (in version 23, 23.6 or newer)' : ''}, and this terminal has Node.js ${process.versions.node}. Install Node.js 24, or the newest LTS version, from nodejs.org, then close this terminal, open a new one in the same folder and try again (START-HERE.md, step 8B).`);
  process.exit(1);
}
const { validateConfig, configWarnings, privateAddressLeft, privateAddressMessage, privatePlaceLeft, privatePlaceMessage, privateNoteLeft, privateNoteMessage, holdsStreetAddress, parseJsonc, readPageFor, readPageKeys, readPageTitle, pageSettings, pageSettingProblems, unquotedColonProblems, pageApostropheProblems, RESERVED_PAGES } = await import('../src/lib/validate.ts');
const { configText, describeLeftovers, findSampleLeftovers, holdsSample, ownContent, samplePage, visibleText, SAMPLE_FLAG, SAMPLE_PHOTO } = await import('./sample-check.mjs');
const { uncommittedFiles, approvalFile } = await import('./site-name.mjs');
const { deployWaivers } = await import('./waivers.mjs');

/** The one branch Cloudflare's GitHub deploys publish. Every other branch, main included, is a draft. */
const LIVE_BRANCH = 'live';
/** The branch an optional staging Worker, named <name>-staging, publishes (guides/01-setup.md). */
const STAGING_BRANCH = 'staging';
/** The word demo as one part of a name, so a name like pandemonium-party isn't taken for the demo. */
const DEMO_WORD = /(^|-)demo(-|$)/i;
/** The ending of an optional staging Worker's name, and of its database's (guides/01-setup.md). */
const STAGING_SUFFIX = /-staging$/;
/** A Cloudflare account id, as the dashboard shows it on the account's home page. */
const ACCOUNT_ID = /^[0-9a-f]{32}$/i;
/** A D1 database id, as Cloudflare shows it when the database is made. */
const DATABASE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Why the name check couldn't run when Wrangler can reach several accounts and the config names none of them. */
const MANY_ACCOUNTS = 'this computer is signed in to more than one Cloudflare account, and wrangler.jsonc doesn\'t say which one this site uses';

/** How many of main's latest commits the live branch may match, which also caps how much a shallow copy fetches. */
const MAIN_COMMITS = 200;
/** How old a fetch made by GitHub Desktop may be and still stand in for one this check couldn't make. */
const RECENT_FETCH_MS = 10 * 60 * 1000;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);

// `astro build` writes this into the Wrangler config it makes (scripts/site-name.mjs), so a bare
// `npx wrangler deploy` after a build still gets every deploy check. `npm run deploy` and Cloudflare's
// GitHub deploys have run them already by the time Wrangler starts, and Wrangler's local test server
// (`npm run preview`) and its type generator publish nothing.
const fromWrangler = args.includes('--from-wrangler');
if (fromWrangler) {
  if (['dev', 'types'].includes(process.env.WRANGLER_COMMAND ?? '')) process.exit(0);
  // An option given to Wrangler on its own command line, like `npm run deploy -- --domain ...`, never reaches
  // wrangler.jsonc, where the checks below read the site's name, addresses and variables. Run with no one to
  // answer, Wrangler then moves an address from any other Worker and replaces a DNS record there without
  // asking, or publishes over another Worker, or hands the site a password as plain text.
  const { wranglerRefusedFlags, ADDRESS_FLAGS } = await import('./wrangler-flags.mjs');
  const flags = wranglerRefusedFlags();
  const list = (items) => items.join(', ').replace(/, (?=[^,]*$)/, ' and ');
  if (flags === undefined) console.warn(`Warning: the command Wrangler was started with couldn't be read on this computer, so nothing checked it for --domain, --route, --routes, --name, --var, --env or --keep-vars. Never add those to a deploy. The first three would move a web address to this Worker from any other Worker that has it, and replace a DNS record already there, without asking. The others would publish over another Worker, or get around the checks on wrangler.jsonc, like the one that keeps passwords out of plain sight. A new web address is added in the Cloudflare dashboard instead (guides/01-setup.md, "Optional: your own web address").`);
  else if (flags.length) {
    const addresses = flags.filter((f) => ADDRESS_FLAGS.includes(f));
    const settings = flags.filter((f) => !ADDRESS_FLAGS.includes(f));
    const why = [];
    if (addresses.length) why.push(`${list(addresses)} would move a web address to this Worker from any other Worker that has it, and replace a DNS record already there, without asking. A web address that already reaches your site keeps working, and a new one is added in the Cloudflare dashboard, which asks before it changes anything (guides/01-setup.md, "Optional: your own web address").`);
    if (settings.length) why.push(`${list(settings)} would get around the checks on wrangler.jsonc. --name publishes over whichever Worker has that name, --var puts a value like a password where the dashboard shows it as plain text, --env picks settings these checks never read, and --keep-vars keeps plain variables typed in the dashboard. The site's name belongs in wrangler.jsonc, and passwords go in as Secrets (START-HERE.md, step 9).`);
    console.error(`Nothing was published, because Wrangler was started with ${list(flags)}. Deploy again without ${flags.length === 1 ? 'it' : 'them'}, with npm run deploy and nothing after it. ${why.join(' ')}`);
    endBuild();
  }
  // Only `npm test` leaves the note that the tests passed on this build (scripts/record-tests.mjs).
  // Cloudflare's usual build command for Astro is `npm run build` alone, and an assistant on a computer
  // often runs `npm run build && npx wrangler deploy`, so either would otherwise publish untested code.
  const { TESTS_PASSED, BUILD_PASSED } = await import('./record-tests.mjs');
  const note = join(root, 'dist', TESTS_PASSED);
  const builtFromArg = args.includes('--built-from') ? (args[args.indexOf('--built-from') + 1] ?? '') : '';
  const built = builtFromArg.split('-')[0];
  const ran = existsSync(note) ? readFileSync(note, 'utf8').trim().split('-')[0] : undefined;
  const ci = process.env.WORKERS_CI === '1';
  if (ran === undefined || (built && ran !== built)) {
    console.error(ci
      ? 'Nothing was published, because the kit\'s tests didn\'t run on this build, so a change that breaks the site could go live. In the Cloudflare dashboard, open Workers & Pages, then your Worker, then Settings, Build, and set the Build command to npm run build && npm test. Then build again (START-HERE.md, step 8A-2).'
      : 'Nothing was published, because the kit\'s tests didn\'t run on this build, so a change that breaks the site could go live. Run npm run deploy instead, which builds the site, runs the tests and then publishes (START-HERE.md, step 8B).');
    endBuild();
  }
  // The tests can pass on a build that stopped partway, as when the privacy check found a guest's phone number
  // in a public file and the tests ran after it anyway. Only a build that reached its last check leaves this note.
  if (!existsSync(join(root, 'dist', BUILD_PASSED))) {
    console.error(ci
      ? 'Nothing was published, because this build didn\'t finish. One of its checks stopped it, like the privacy check, and its message is further up in this build log, after "Stopped before going live". Fix what it says. In the Cloudflare dashboard, open Workers & Pages, then your Worker, then Settings, Build, and check that the Build command is npm run build && npm test, with && between them, so the tests run only after a build that finished. Then build again (START-HERE.md, step 8A-2).'
      : 'Nothing was published, because the last build didn\'t finish. One of its checks stopped it, like the privacy check, and its message starts with "Stopped before going live". Fix what it says, then run npm run deploy, which builds the site, runs the tests and publishes only when every step passes (START-HERE.md, step 8B).');
    endBuild();
  }
  if (ci) {
    // Cloudflare may run two builds of the same branch at once, as when two merges into live land minutes
    // apart, and the older one can finish last and put the older site back. So only the build of the
    // branch's newest commit publishes, and this check sits just before the upload, after the slow tests.
    const moved = branchMovedOn();
    if (moved?.tip) {
      console.error(`Nothing was published from this build, because a newer publish is on its way. The ${moved.branch} branch has moved on to commit ${moved.tip.slice(0, 7)} since this build of ${moved.building.slice(0, 7)} started, and Cloudflare builds that newer commit too. Publishing this older one now could replace it. Nothing needs fixing: under your Worker's Deployments, check that the build of ${moved.tip.slice(0, 7)} finishes.`);
      endBuild();
    }
    if (moved?.unread) console.warn(loudly(`GitHub's ${moved.branch} branch couldn't be read from Cloudflare's copy of the repository, so nothing checked that this build is of its newest commit. The build goes on. If two merges into ${moved.branch} landed minutes apart, check under your Worker's Deployments that the newest one is the one live. If this shows on every build, Cloudflare's copy can't reach GitHub by itself, so this check can't run for your site, and that look at Deployments stands in for it.`));
  }
  // `npm run deploy` checked that every change was committed before it built, but a file can still change
  // while the build runs, as when an assistant goes on editing while a long deploy runs in the background.
  // The build marks itself -dirty then (scripts/site-name.mjs), and that build may hold what main doesn't.
  if (!ci && process.env.npm_lifecycle_event === 'deploy' && builtFromArg.endsWith('-dirty') && process.env.DEPLOY_OUTSIDE_MAIN !== '1') {
    console.error('Nothing was published, because a file changed while the site was being built, so the build may hold something that isn\'t committed on main. Commit the change to main, or undo it, then run npm run deploy again, and leave the files alone until it finishes.');
    endBuild();
  }
  // `npm run deploy` checked the folder's commit before the build, but the build and tests take minutes, and a
  // commit, a pull or a switch to another branch in that time, as when an assistant goes on working while a deploy
  // runs in the background, would put up a commit that nothing checked is on main and on GitHub.
  if (!ci && process.env.npm_lifecycle_event === 'deploy' && built) {
    let head;
    let approved;
    try {
      head = git('rev-parse', 'HEAD');
      approved = readFileSync(approvalFile(), 'utf8').trim();
    } catch {
      // Read as not approved below.
    }
    if (!approved) {
      console.error('Nothing was published, because nothing shows that the checks before the build approved this commit. Run npm run deploy again, which checks the folder, builds and tests it, and then publishes.');
      endBuild();
    }
    if (approved !== built || head !== approved) {
      console.error(`Nothing was published, because this folder moved to another commit while the site was being built and tested. The checks before the build approved ${approved.slice(0, 7)}, the build is of ${built.slice(0, 7)}, and the folder now holds ${(head ?? 'none').slice(0, 7)}. That happens when a commit is made or pulled, or another branch is switched to, while a deploy runs. Run npm run deploy again, and leave the folder alone until it finishes.`);
      endBuild();
    }
  }
  // Cloudflare's GitHub deploys and `npm run deploy` ran every other check before the build.
  if (ci || process.env.npm_lifecycle_event === 'deploy') process.exit(0);
  args.push('--deploy');
}
// Cloudflare Pages, Netlify and Vercel publish the whole build folder as plain files. Every page, the event's
// details and the photos are built into the Worker's own files in dist/server, which only a Worker keeps
// private, so a host like these would hand them to anyone, with no password and no deploy check.
const staticHost = [['CF_PAGES', '1', 'Cloudflare Pages'], ['NETLIFY', 'true', 'Netlify'], ['VERCEL', '1', 'Vercel']].find(([k, v]) => process.env[k] === v)?.[2];
if (staticHost) {
  const how = staticHost === 'Cloudflare Pages'
    ? 'Use Workers, never Pages. In the Cloudflare dashboard, open Workers & Pages, delete this Pages project, then connect your repository as a Worker, as START-HERE.md, step 8A-2 says.'
    : `Delete the site on ${staticHost}, then publish it as a Cloudflare Worker, as START-HERE.md, step 8A-2 says.`;
  console.error(`Nothing was built, because this build runs on ${staticHost}. It would publish the site's private files as plain files, with every page, the event's details and the photos, so anyone could open them without a password. This site runs only as a Cloudflare Worker, which keeps those files private. ${how}`);
  process.exit(1);
}
const at = args.indexOf('--config');
if (at !== -1 && !args[at + 1]) {
  console.error('--config needs the path of a Wrangler config file after it.');
  process.exit(1);
}
// `npm run check` runs this again after the tests with --summary, so the line saying the site isn't ready
// yet comes last, after thousands of lines of test results, where it is seen.
const summary = args.includes('--summary');
// The commit a build was made from, added by the build to the step Wrangler runs (scripts/site-name.mjs).
const builtFrom = args.includes('--built-from') ? args[args.indexOf('--built-from') + 1] : undefined;
const configPath = at === -1 ? join(root, 'wrangler.jsonc') : resolve(args[at + 1]);
const file = at === -1 ? 'wrangler.jsonc' : basename(configPath);

const config = await loadEventConfig();
// The site knows a theme only by its line in the list in src/themes/index.ts, which names the theme's file. A
// file there with no line, as when an update copies the kit's index.ts over a host's own, builds fine and
// would break every page, and a line whose file is gone stops the build with an error hard to follow.
const themeFiles = readdirSync(join(root, 'src/themes')).filter((f) => f.endsWith('.ts') && f !== 'index.ts').map((f) => f.replace(/\.ts$/, ''));
const themeList = (() => {
  let text = '';
  try {
    text = readFileSync(join(root, 'src/themes/index.ts'), 'utf8');
  } catch {
    return undefined;
  }
  const files = Object.fromEntries([...text.matchAll(/^\s*import\s+(\w+)\s+from\s+['"]\.\/([\w.-]+?)(?:\.ts)?['"]/gm)].map((m) => [m[1], m[2]]));
  const record = /export\s+const\s+themes\b[^=]*=\s*\{([\s\S]*?)\n\}/.exec(text)?.[1] ?? '';
  const list = [...record.matchAll(/^\s*(?:['"]([\w-]+)['"]|([\w$]+))\s*:\s*(\w+)\s*,?/gm)].map((m) => ({ name: m[1] ?? m[2], file: files[m[3]] }));
  // A list written another way than the kit's is left to the build, and the files stand in for it.
  return list.length && list.every((t) => t.file) ? list : undefined;
})();
const themes = themeList ? themeList.filter((t) => t.file && themeFiles.includes(t.file)).map((t) => t.name) : themeFiles;
const themeListProblems = [];
const themeListWarnings = [];
if (themeList) {
  for (const t of themeList.filter((x) => x.file && !themeFiles.includes(x.file))) themeListProblems.push(`src/themes/index.ts lists the theme "${t.name}", but src/themes/${t.file}.ts isn't there, so the site can't be built. Put the file back, or take its import line and its line in the list out of src/themes/index.ts.`);
  const listed = new Set(themeList.map((x) => x.file));
  for (const f of themeFiles.filter((x) => !listed.has(x))) {
    const said = `src/themes/${f}.ts is there but not in the list in src/themes/index.ts, so the site doesn't know it. To use it, add an import line for it and a line for it in the list, the way the other themes are added (the note at the top of src/themes/index.ts).`;
    if (config?.theme === f) themeListProblems.push(`event.config.ts picks the theme "${f}", but ${said}`);
    else themeListWarnings.push(said);
  }
}

const pageText = {};
const pagesDir = join(root, 'content/pages');
// GitHub drops a folder once its last file is gone, as when a site keeps only its home page and RSVP.
const pages = (existsSync(pagesDir) ? readdirSync(pagesDir) : []).filter((f) => f.endsWith('.md')).map((f) => {
  const text = readFileSync(join(root, 'content/pages', f), 'utf8');
  pageText[`content/pages/${f}`] = text;
  const head = pageSettings(text) ?? '';
  return { slug: f.replace(/\.md$/, ''), for: readPageFor(head), keys: readPageKeys(head), title: readPageTitle(head) };
});

// The site shows only the files right inside content/pages whose names end in .md, in lowercase
// (src/lib/pages.ts). A page saved as our-story.md.txt, as Notepad does, or as things.MD, x.markdown, or with no
// ending, as GitHub's website allows, would pass every check and never appear. A name that starts with a dot,
// like a Mac's .DS_Store, belongs to the computer, not to the site.
const notPages = [];
for (const f of existsSync(pagesDir) ? readdirSync(pagesDir) : []) {
  if (f.startsWith('.') || f.endsWith('.md')) continue;
  let folder = false;
  try {
    folder = statSync(join(pagesDir, f)).isDirectory();
  } catch {
    // A file that can't be looked at is still named as one.
  }
  const stem = f.replace(/\.(txt|text|rtf)$/i, '').replace(/\.(md|markdown|mdown|mkd)$/i, '');
  notPages.push(folder
    ? `content/pages/${f} is a folder, and the site shows only the pages right inside content/pages, so nothing in it appears. Move its pages up into content/pages (guides/07-pages.md).`
    : `content/pages/${f} doesn't appear on the site, because only files whose names end in .md, in lowercase, are pages. If it's a page, rename it to ${stem || 'its-name'}.md. If it isn't, move it out of content/pages (guides/07-pages.md).`);
}

const problems = validateConfig(config, themes, pages);
// A theme whose file is there but not in the list is named by its own message, in place of "there is no theme".
if (themeListProblems.length) {
  const explained = themeListProblems.some((p) => p.includes(`the theme "${config?.theme}"`));
  for (let i = problems.length - 1; i >= 0; i--) if (explained && /there is no theme called/.test(problems[i])) problems.splice(i, 1);
  problems.push(...themeListProblems);
}
for (const [f, text] of Object.entries(pageText)) problems.push(...pageSettingProblems(basename(f, '.md'), pageSettings(text) ?? ''));
problems.push(...await settingsMistakes());
// The site's code loads the demo's files even on a real site, so without them the build stops with a
// bundler error that names no folder a host would recognize.
const demoFiles = ['src/demo/seed.ts', 'src/demo/guests.csv'].filter((f) => !existsSync(join(root, f)));
if (demoFiles.length) problems.push(`${demoFiles.join(' and ')} ${demoFiles.length === 1 ? 'is' : 'are'} missing. The site's code needs the src/demo folder to build, even though a real site never shows the demo. Put the folder back as the kit has it, at the same version as the rest of your copy (README.md, "What's in the folders").`);
const warnings = [...configWarnings(config, pages), ...notPages, ...themeListWarnings];
/** Warnings that a safety check couldn't run on a Cloudflare build, printed last, in a box (loudly). */
const loud = [];

// A link to a page that was renamed or deleted, like [gifts](/gifts/) once gifts.md is gone, shows guests
// the page-not-found page. The site's own addresses, like /rsvp/, and the files in public/ are fine.
const ownPaths = new Set([...pages.map((p) => p.slug), ...RESERVED_PAGES, ...(existsSync(join(root, 'public')) ? readdirSync(join(root, 'public')) : [])]);
/** The pages another page links to, so a page left off the menu can still be found. */
const linkedPages = new Set();
for (const [f, text] of Object.entries(pageText)) {
  const body = visibleText(text.replace(/^\uFEFF?(?:\s*\n)?---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, ''));
  const links = [...body.matchAll(/\]\(\s*<?(\/[^\s)>]*)/g), ...body.matchAll(/href\s*=\s*["'](\/[^"']*)/g), ...body.matchAll(/^[ \t]*\[[^\]]+\]:[ \t]*<?(\/\S*?)>?(?:[ \t]|$)/gm)].map((m) => m[1]);
  for (const link of new Set(links)) {
    if (link.startsWith('//')) continue;
    let first = link.replace(/[?#].*$/, '').split('/')[1] ?? '';
    try {
      first = decodeURIComponent(first);
    } catch {
      // Kept as written.
    }
    if (first && `content/pages/${first}.md` !== f) linkedPages.add(first);
    if (!first || ownPaths.has(first)) continue;
    problems.push(`${f}: the link to ${link} leads to a page that isn't there, because content/pages has no ${first}.md. ${pages.length ? `The pages are: ${pages.map((p) => `/${p.slug}/`).join(', ')}. ` : ''}Change the link to one of them, or remove it (guides/07-pages.md).`);
  }
}

// A page with no menu: line is built, but the menu has no link to it. One that no other page links to, and that
// isn't the home page's guide button, can't be found by any guest.
for (const p of pages) {
  if (p.keys.includes('menu') || linkedPages.has(p.slug) || config?.guide?.page === p.slug) continue;
  warnings.push(`content/pages/${p.slug}.md has no menu: line, so the menu has no link to it, and no other page links to it, so guests can't find it. Add a line like menu: ${p.title && p.title.length <= 20 ? p.title : 'Travel'} at its top, or link to /${p.slug}/ from another page (guides/07-pages.md).`);
}

// A photo line pointing at a missing file, or at a kind of file the site doesn't serve, like a phone's .heic,
// shows guests a broken picture. These are the endings src/pages/photos/[name].ts serves, each written all
// in lowercase or all in capitals.
const PHOTO_ENDING = /\.(jpg|jpeg|png|webp|avif|gif|JPG|JPEG|PNG|WEBP|AVIF|GIF)$/;
const photoFiles = existsSync(join(root, 'content/photos')) ? readdirSync(join(root, 'content/photos')) : [];
const served = photoFiles.filter((f) => PHOTO_ENDING.test(f));
for (const [f, text] of Object.entries(pageText)) {
  for (const [, raw] of visibleText(text).matchAll(/(?<![\w/.-])\/photos\/([^\s)"'<>?#]+)/g)) {
    let asked = raw;
    try {
      asked = decodeURIComponent(raw);
    } catch {
      // Kept as written.
    }
    // The same match the site makes: the exact name, or the one photo whose name differs only in case.
    const lower = asked.toLowerCase();
    if (served.includes(asked) || served.filter((p) => p.toLowerCase() === lower).length === 1) continue;
    const there = photoFiles.find((p) => p.toLowerCase() === lower);
    if (there) problems.push(`${f}: the photo /photos/${asked} can't be shown, because the site shows only photos ending in .jpg, .jpeg, .png, .webp, .avif or .gif, written all in lowercase or all in capitals. Save it again as a .jpg, like ${there.replace(/\.[^.]*$/, '')}.jpg, and change the photo line to match (guides/08-photos.md).`);
    else problems.push(`${f}: the photo line points to /photos/${asked}, but content/photos has no photo with that name. ${served.length ? `The photos there are: ${served.join(', ')}. ` : ''}Check the spelling, including the ending, or add the photo (guides/08-photos.md).`);
  }
}

// On a Mac, Finder hides files whose names start with a dot and TextEdit saves rich text unless told not to,
// so a .dev.vars made there may be rich text, or quietly end in .txt. Either way `npm run dev` finds no
// passwords and every sign-in fails, with nothing saying why.
if (process.env.WORKERS_CI !== '1') {
  const devVars = join(root, '.dev.vars');
  const makeIt = 'Make it again as plain text: in the terminal, in this folder, run cp .dev.vars.example .dev.vars, then change the two passwords in it, or ask your assistant to make it (START-HERE.md, step 8B). If .dev.vars.example is gone, make .dev.vars with two lines of your own: GUEST_PASSWORD="..." and ADMIN_PASSWORD="...".';
  const bytes = existsSync(devVars) ? readFileSync(devVars) : undefined;
  if (bytes && /^\s*\{\\rtf/.test(bytes.subarray(0, 200).toString('utf8'))) warnings.push(`.dev.vars is saved as rich text, so npm run dev can't read the passwords in it. ${makeIt}`);
  // Windows Notepad's "Unicode" is UTF-16, which starts with one of these two marks and puts a zero byte
  // beside each letter. Wrangler refuses such a file, and npm run dev hides why.
  else if (bytes && ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff) || bytes.includes(0))) warnings.push(`.dev.vars is saved as Unicode (UTF-16), so npm run dev can't read the passwords in it. ${makeIt} In Notepad, Save As with the Encoding set to UTF-8 does it too.`);
  else if (!bytes) {
    // A space typed after the name, as a Save dialog lets happen, makes a file that looks right in a list.
    const spaced = readdirSync(root).find((n) => n !== '.dev.vars' && n.trim() === '.dev.vars');
    const near = spaced ?? ['.dev.vars.txt', '.dev.vars.rtf', 'dev.vars', 'dev.vars.txt'].find((n) => existsSync(join(root, n)));
    if (spaced) warnings.push(`There is a file named "${spaced}", with a space in its name, but npm run dev reads its passwords only from a file named exactly .dev.vars. Rename it to .dev.vars with no spaces, or ${makeIt[0].toLowerCase()}${makeIt.slice(1)}`);
    else if (near) warnings.push(`There is a file named ${near}, but npm run dev reads its passwords only from a file named exactly .dev.vars. ${makeIt}`);
  }
}

// .dev.vars.example is in the repository and goes to GitHub with every commit, while the copy named .dev.vars is
// never uploaded. A password typed into the example instead of the copy would be committed for anyone who can
// read the code, and in a public fork of the template for everyone. Only the kit's own sample values belong there.
{
  const SAMPLE_VALUES = {
    GUEST_PASSWORD: 'pick-a-guest-password',
    ADMIN_PASSWORD: 'pick-a-long-admin-password',
    LIVESTREAM_LINK: 'https://example.com/your-stream',
    LIVESTREAM_NOTE: 'Meeting ID 000 000 0000',
  };
  let text = '';
  try {
    text = readFileSync(join(root, '.dev.vars.example'), 'utf8');
  } catch {
    // A copy may delete the example, which the site never reads.
  }
  const own = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || !(m[1] in SAMPLE_VALUES)) continue;
    const value = m[2].replace(/^(["'])(.*)\1$/, '$2').trim();
    if (value && value !== SAMPLE_VALUES[m[1]] && !own.includes(m[1])) own.push(m[1]);
  }
  if (own.length) {
    const one = own.length === 1;
    problems.push(`.dev.vars.example holds ${one ? 'a value' : 'values'} of your own for ${own.join(' and ')}. That file is in your code on GitHub, so ${one ? 'it isn\'t' : 'they aren\'t'} secret there. Copy .dev.vars.example to a file named .dev.vars, which is never uploaded, and put your own ${one ? 'value' : 'values'} in that copy. Then put the kit's sample ${one ? 'value' : 'values'} back in .dev.vars.example: ${own.map((k) => `${k}="${SAMPLE_VALUES[k]}"`).join(' and ')}. If you committed ${one ? 'it' : 'them'} already, ask your assistant to take ${one ? 'it' : 'them'} out of your Git history too (START-HERE.md, step 8B).${own.some((k) => /PASSWORD/.test(k)) ? ' Pick new passwords as well, since the old ones may have been seen.' : ''}`);
  }
}

// Read the way Wrangler reads it, so a line someone commented out doesn't count as set.
let wrangler = {};
let read = true;
try {
  wrangler = parseJsonc(readFileSync(configPath, 'utf8')) ?? {};
} catch (err) {
  read = false;
  let curly = false;
  try {
    curly = /[“”]/.test(readFileSync(configPath, 'utf8'));
  } catch {
    // A file that can't be opened at all has no quote marks to look at.
  }
  // A missing file is no typing mistake. Wrangler also reads a wrangler.json or wrangler.toml, so an assistant
  // may have renamed it to one of those, and these checks read only this name.
  const renamed = ['wrangler.json', 'wrangler.toml'].filter((f) => existsSync(join(dirname(configPath), f)));
  const back = `Put it back as the kit has it, then type your site's own "name", "database_name" and "database_id" in it (START-HERE.md, step 4).`;
  const how = renamed.includes('wrangler.json') ? `There is a wrangler.json next to where it should be. Rename it back to ${file}.` : renamed.length ? `There is a wrangler.toml next to where it should be, which is written another way. ${back} Copy those three from the .toml, then delete the .toml.` : back;
  if (err?.code === 'ENOENT') problems.push(`${file} is missing. It tells Cloudflare the site's name and which database holds its guest list. ${how}`);
  else problems.push(`${file}: couldn't be read (${err.message}). ${curly ? 'It has curly quote marks (“ or ”), which an editor like TextEdit, Word or Notes, or an iPhone or iPad keyboard with Smart Punctuation on, types in place of straight ones. Type straight quotes (") instead.' : 'Check for a missing quote, comma or bracket.'}`);
}
const name = typeof wrangler.name === 'string' ? wrangler.name : undefined;
// Cloudflare takes only names like these, because the name becomes part of a web address. Anything else
// would fail later, in the dashboard or in Wrangler, with a less helpful message.
if (read && !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(name ?? '')) problems.push(`${file}: "name" (${name ?? 'missing'}) can use only lowercase letters, numbers and hyphens, up to 63 characters, and can't start or end with a hyphen. For example spring-celebration or garden-party-2027 (START-HERE.md, step 4).`);
const database = (Array.isArray(wrangler.d1_databases) ? wrangler.d1_databases : []).find((d) => d?.binding === 'DB') ?? {};
const dbName = database.database_name;
const dbId = database.database_id;
const demoMode = wrangler.vars?.DEMO_MODE;
const demo = demoMode === 'true';
// The site compares DEMO_MODE with the text "true", so an unquoted true would quietly run as a real site.
if (demoMode !== undefined && demoMode !== 'true' && demoMode !== 'false') problems.push(`${file}: DEMO_MODE should be "false", in quotes, for your event (only the kit's demo uses "true"), not ${JSON.stringify(demoMode)}.`);
// Wrangler publishes into the account named here, and refuses one that isn't an account's ID only after the build.
if (wrangler.account_id !== undefined && !ACCOUNT_ID.test(String(wrangler.account_id))) problems.push(`${file}: "account_id" isn't a Cloudflare Account ID, which is 32 letters and numbers. Run npx wrangler whoami to see each account's ID, and paste the one this site belongs in, or delete the line if this computer is signed in to only one account.`);
if (dbName && dbName !== name) problems.push(`${file}: "database_name" (${dbName}) should match "name" (${name}), so this site keeps its own guest list.`);
// The site reads its passwords and livestream link from what Cloudflare hands the Worker, where a plain variable
// works the same as a Secret, so one written under "vars" goes live and no other check says a word. But that
// file is in the repository, and Cloudflare shows a plain variable as text in the dashboard and in every build log.
const SECRETS = ['GUEST_PASSWORD', 'ADMIN_PASSWORD', 'LIVESTREAM_LINK', 'LIVESTREAM_NOTE'];
const varLists = [['', wrangler.vars], ...Object.entries(wrangler.env && typeof wrangler.env === 'object' ? wrangler.env : {}).map(([k, v]) => [` under "env", "${k}"`, v?.vars])];
for (const [where, vars] of varLists) {
  const found = Object.keys(vars && typeof vars === 'object' ? vars : {}).filter((k) => SECRETS.includes(k.toUpperCase()));
  if (!found.length) continue;
  const one = found.length === 1;
  const names = found.join(' and ').replace(/ and (?=.* and )/g, ', ');
  const passwords = found.some((k) => /PASSWORD/i.test(k));
  problems.push(`${file}: "vars"${where} holds ${names}. Everything in ${file} is in your code on GitHub, and Cloudflare shows a value under "vars" as plain text in the dashboard and in every build log, so ${one ? 'it isn\'t' : 'they aren\'t'} secret there. Delete ${one ? 'that line' : 'those lines'} from ${file}, and ask your assistant to take ${one ? 'it' : 'them'} out of your Git history too, since older commits still hold ${one ? 'it' : 'them'}. Then add ${one ? 'it' : 'each one'} as a Secret: in the Cloudflare dashboard, open Workers & Pages, then your Worker, then Settings, Variables and Secrets (START-HERE.md, step 9).${passwords ? ' Pick a new password while you\'re there, since the old one may have been seen.' : ''}`);
}

// Cloudflare's GitHub deploys set WORKERS_CI, and `npm run deploy` passes --deploy.
const ci = process.env.WORKERS_CI === '1';
const deploying = args.includes('--deploy') || ci;
// A variable set under Cloudflare's Build variables stays set for every later build, and a forgotten one
// keeps its check off without anyone noticing, so each one that is on is named before anything else. From a
// computer each one is typed for one deploy, so it isn't repeated there.
const WAIVERS = deployWaivers(LIVE_BRANCH);
// Typed in Command Prompt as set KEEP_SAMPLE_WORDS="Quillmere", or pasted with its quote marks into Cloudflare's
// Build variables, the value keeps its quote marks, and a word with them never matches the sample's.
const QUOTES = /^["'“”‘’]+|["'“”‘’]+$/g;
const keepWords = (process.env.KEEP_SAMPLE_WORDS ?? '').split(',').map((w) => w.trim().replace(QUOTES, '').trim()).filter(Boolean);
const waiving = Object.keys(WAIVERS).filter((k) => (k === 'KEEP_SAMPLE_WORDS' ? keepWords.length > 0 : process.env[k] === '1'));
// These only pass checks a deploy from a computer makes, so on Cloudflare they turn nothing off.
const COMPUTER_ONLY = ['DEPLOY_OUTSIDE_MAIN', 'DEPLOY_FROM_COMPUTER', 'EXISTING_NAME_CONFIRMED'];
const onCloudflare = waiving.filter((k) => !COMPUTER_ONLY.includes(k));
if (ci && !summary && onCloudflare.length) {
  console.warn(`Warning: ${onCloudflare.length === 1 ? 'This variable is set, and it turns' : 'These variables are set, and each one turns'} a check off for every build while it stays set: ${onCloudflare.map((k) => `${k} (${WAIVERS[k]})`).join(', ')}. Delete each one under your Worker's Settings, Build, Variables and secrets once the build it was set for is done (guides/01-setup.md).`);
}
for (const k of waiving.filter((w) => ci && !summary && COMPUTER_ONLY.includes(w))) {
  console.warn(`Warning: The variable ${k} is set, but it does nothing on Cloudflare. It only matters for a deploy from a computer with npm run deploy. You can delete it under your Worker's Settings, Build, Variables and secrets (guides/01-setup.md).`);
}
/** The variables the stops below offer as a way past, so a deploy that stops on several can name one command for all. */
const offered = new Set();
if (deploying) {
  if (!demo && name === 'my-event-site') problems.push(`${file}: change "name" and "database_name" from my-event-site to your own site name before deploying.`);
  // The demo publishes its passwords and links, so a demo and a real site must never be mistaken for each other.
  if (demo && !DEMO_WORD.test(name ?? '')) problems.push(`${file}: set DEMO_MODE to "false". DEMO_MODE "true" turns a site into the kit's demo, with published passwords and made-up guests. Only the kit's own demo uses it, and its "name" includes the word demo.`);
  if (!demo && DEMO_WORD.test(name ?? '')) problems.push(`${file}: "name" (${name}) includes the word demo, but DEMO_MODE is "false". For your event, pick a name without "demo". Only the kit's own demo uses that word, with DEMO_MODE "true".`);
  if (dbId !== undefined && !DATABASE_ID.test(String(dbId))) problems.push(`${file}: "database_id" (${dbId || 'empty'}) isn’t a real database id. Paste the id Cloudflare showed when you made the database${ci ? ', which the D1 page of the Cloudflare dashboard shows too' : ', or remove the line to let Wrangler make one'}.`);
  // Wrangler publishes into whichever account it is signed in to, and the demo must never land in an account
  // that holds a real event (CONTRIBUTING.md). The id is read from the environment, so none is ever committed.
  if (demo && !ACCOUNT_ID.test(process.env.CLOUDFLARE_ACCOUNT_ID ?? '')) problems.push(`A demo deploy needs CLOUDFLARE_ACCOUNT_ID set to the 32-character id of the demo's own Cloudflare account, the one with no real event site in it, so Wrangler can't publish the demo into another account it's signed in to. Set it in this terminal before deploying, and never write it into a file in the repository.`);
}

// A home address left in event.config.ts next to privateAddress: true is never shown, so a build and a check
// only warn while the hosts work on their copy. Publishing is the step that says the copy is ready, and the
// address is then in the repository for good, so a deploy stops on it.
// A street address typed as such an event's place or note, or spelled by a map link in the note, is shown to
// its guests and committed the same way.
if (deploying && !demo && Array.isArray(config?.events)) {
  const said = [...config.events.filter(privatePlaceLeft).map(privatePlaceMessage), ...config.events.filter(privateNoteLeft).map(privateNoteMessage), ...config.events.filter(privateAddressLeft).map(privateAddressMessage)];
  for (const message of said) {
    const at = warnings.indexOf(message);
    if (at !== -1) warnings.splice(at, 1);
    problems.push(message);
  }
}
// The address of an event with privateAddress: true can also be left in a comment, like an address line
// turned off with //. A comment never shows on the site, but it is in the repository like the rest of the file.
if (!demo && Array.isArray(config?.events) && config.events.some((e) => e?.privateAddress === true)) {
  let source = '';
  try {
    source = readFileSync(join(root, 'event.config.ts'), 'utf8');
  } catch {
    // The file was read above, so this only misses on a file that changed since.
  }
  for (const { line, text } of configComments(source)) {
    // A setting turned off with // is the address itself, so a deploy stops on it as on one left in the event.
    const addressLine = /\baddress\s*:\s*\[?\s*["'`][^"'`]*[\p{L}\p{N}]/u.test(text);
    if (!addressLine && !holdsStreetAddress(text)) continue;
    const message = `event.config.ts, line ${line}, has what looks like a street address in a comment. An event in this file has privateAddress: true, and a comment never shows on the site, but it is in your code on GitHub, so a home's address there isn't private. Delete it, and type the address in admin Settings instead (guides/06-rsvp-and-events.md).${addressLine ? '' : ' If it isn\'t anyone\'s home address, you can leave it.'}`;
    if (addressLine && deploying) problems.push(message);
    else warnings.push(message);
  }
}
// A year typed wrong, like 2025 for 2027, passes every other check, and the site would tell guests their replies
// are closed. Publishing after the event is real too, as when a host fixes a page, so this only warns.
if (deploying && !demo && Array.isArray(config?.events)) {
  const days = config.events.map((e) => e?.date).filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  let today;
  try {
    today = new Intl.DateTimeFormat('en-CA', { timeZone: config.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(Date.now());
  } catch {
    // A time zone that isn't one is already a problem above.
  }
  const last = days.at(-1);
  if (today && last && last < today) warnings.push(`Every event in event.config.ts is on a day that has already passed (the last one is on ${last}), so guests would see an event that is over. If a year is mistyped, like 2025 for 2027, fix each event's date and rsvpBy. If the event really is over, nothing needs changing, and the deploy goes on.`);
}

// The demo prints its passwords on the door, so a demo built from a copy that holds the hosts' own event would
// show that event to anyone who found its address. The site refuses at run time too (src/demo/seed.ts), and
// this stops the build before anything is published. The kit's own previews build the untouched sample.
if (demo && config && !holdsSample(config)) problems.push(`${file}: DEMO_MODE is "true", but event.config.ts holds your own event: the line "sample: true" is gone, or the names, events, dates or places differ from the kit's sample. Demo mode prints its passwords on the door for anyone, so it runs only on the kit's untouched sample. Set DEMO_MODE to "false" in ${file} for your own site.`);
// Every page and photo shows next to those passwords too, so a page or photo of the hosts' own stops it as well.
if (demo) {
  const photosDir = join(root, 'content/photos');
  const own = ownContent({
    pages: Object.fromEntries(Object.entries(pageText).map(([f, text]) => [f, samplePage(text)])),
    photos: existsSync(photosDir) ? readdirSync(photosDir) : [],
  });
  if (own.length) problems.push(`${file}: DEMO_MODE is "true", but content/ holds your own pages or photos: ${own.join(', ')}. Each page there without the line "sample: true", and each photo but the sample's ${SAMPLE_PHOTO}, would show next to the demo's published passwords, so demo mode runs only on the kit's untouched sample. Set DEMO_MODE to "false" in ${file} for your own site.`);
}

// The demo shows the sample and lives in the kit's own public repository on purpose.
const notReady = [];
// The kit's own tests check this folder, which holds the sample on purpose. They turn the sample check off with
// this argument, which a Build variable can't add, where a variable would turn it off for every later build.
if (!demo && !args.includes('--test-without-sample-check')) {
  const texts = { 'event.config.ts': configText(config) };
  for (const [f, text] of Object.entries(pageText)) texts[f] = visibleText(text);
  const photosDir = join(root, 'content/photos');
  const photos = existsSync(photosDir) ? readdirSync(photosDir) : [];
  const found = findSampleLeftovers(texts, { photos, keep: keepWords });
  if (deploying && found.length) {
    // The message's example is written the way a Mac or Linux terminal takes it, so where the variable is set
    // another way, as on Windows or in Cloudflare's dashboard, that way is shown too.
    const said = describeLeftovers(found);
    const example = [...said.matchAll(/KEEP_SAMPLE_WORDS="([^"]+)"/g)].at(-1)?.[1];
    let how = '';
    if (example && ci) how = ` On Cloudflare, add it under your Worker's Settings, Build, Variables and secrets, with the name KEEP_SAMPLE_WORDS and the value ${example}, with no quote marks.`;
    else if (example && !/[&|<>^%"]/.test(example)) how = ` To keep ${example.includes(',') ? 'them' : 'it'} for one deploy, run it as ${runWith(['KEEP_SAMPLE_WORDS', example])}.`;
    problems.push(`${said}${how}`);
  }
  // A plain check passes a copy that still holds the sample, so it says what a deploy would stop on, and
  // an assistant asked whether the checks passed doesn't report the site as ready.
  if (!deploying) {
    if (name === 'my-event-site') notReady.push(`the name my-event-site in ${file}`);
    const flags = found.find((f) => f.word === SAMPLE_FLAG)?.where.length ?? 0;
    if (flags) notReady.push(`${flags} "${SAMPLE_FLAG}" line${flags === 1 ? '' : 's'}`);
    const words = found.filter((f) => f.word !== SAMPLE_FLAG).length;
    if (words) notReady.push(`${words} of the sample's made-up names, places, sentences, links or files`);
  }
}
// A deploy also stops on these, so a pull request into live, which runs no deploy check, says so before the merge.
if (!deploying && read) {
  if (!demo && DEMO_WORD.test(name ?? '')) notReady.push(`the word demo in the name ${name} in ${file}, which only the kit's own demo uses`);
  if (demo && !DEMO_WORD.test(name ?? '')) notReady.push(`DEMO_MODE "true" in ${file}, which only the kit's own demo uses`);
  if (dbId !== undefined && !DATABASE_ID.test(String(dbId))) notReady.push(`a "database_id" in ${file} that isn't a real database id`);
}

// `npm run deploy` publishes whatever is in this folder, so only main, with every change committed,
// goes live from a computer. Cloudflare's GitHub deploys check their own branch below.
// DEPLOY_OUTSIDE_MAIN passes the branch and uncommitted changes at once, so each one it passed is still
// printed, and the hosts see what they waived. A folder behind or ahead of GitHub's main has no way past,
// on any branch, because pulling or pushing fixes it and a deploy without that would put an older site back
// or skip GitHub.
// Cloudflare installs the packages afresh from package-lock.json for every build, but `npm run deploy` builds with
// whatever is in node_modules. After a pull that brings in a package update, like a security fix merged on
// GitHub, the old packages would still be the ones published, and every check would pass.
if (deploying && !ci) {
  const off = packagesOffLock();
  if (off) problems.push(`Nothing was published, because the packages installed in this folder don't match package-lock.json, so the site would be built with ${off.missing ? `${off.name} missing` : `${off.name} ${off.installed}, where package-lock.json asks for ${off.wanted}`}${off.more ? `, and ${off.more} other${off.more === 1 ? '' : 's'} that differ` : ''}. That happens after a pull or a merge brings in an update to the packages, like a security fix. Run npm ci, then deploy again.`);
}

/**
 * The first package installed in node_modules at another version than package-lock.json names, or missing,
 * with how many more differ, or undefined when they all match. A package for another system, like a Windows
 * build of a tool on a Mac, is optional and never installed, so it doesn't count when it's missing.
 */
function packagesOffLock() {
  let lock;
  try {
    lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
  } catch {
    // With no lockfile to read, there is nothing to compare, and npm ci itself stops on that.
    return undefined;
  }
  const off = [];
  for (const [path, entry] of Object.entries(lock?.packages ?? {})) {
    if (!path.startsWith('node_modules/') || entry?.link || entry?.inBundle || typeof entry?.version !== 'string') continue;
    let installed;
    try {
      installed = JSON.parse(readFileSync(join(root, path, 'package.json'), 'utf8')).version;
    } catch {
      if (entry.optional || entry.devOptional || entry.peer) continue;
    }
    if (installed !== entry.version) off.push({ name: path.replace(/^.*node_modules\//, ''), installed, wanted: entry.version, missing: installed === undefined });
  }
  return off.length ? { ...off[0], more: off.length - 1 } : undefined;
}

let gitCopy = true;
/** Why the terminal's Git can't be used, when it can't. */
let gitProblem;
const INSTALL_GIT = 'Git isn\'t installed for the terminal, so this folder can\'t be compared with your copy on GitHub. GitHub Desktop keeps its own Git, which the terminal can\'t use. Install Git from git-scm.com, then close this terminal, open a new one in the same folder and deploy again (START-HERE.md, step 8B).';
/** The commit `npm run deploy`'s first check found in this folder, which it approves when nothing stops it. */
let checkedHead;
if (deploying && !ci) {
  const waived = process.env.DEPLOY_OUTSIDE_MAIN === '1';
  const pass = () => `If you really mean to publish from here, run it as ${wayPast('DEPLOY_OUTSIDE_MAIN')} (guides/01-setup.md).`;
  const stop = (text, short) => (waived ? warnings.push(`${short}. Going on because DEPLOY_OUTSIDE_MAIN is 1.`) : problems.push(`${text} ${pass()}`));
  let branch;
  let changed = [];
  let head;
  try {
    branch = git('rev-parse', '--abbrev-ref', 'HEAD');
    changed = uncommittedFiles();
    head = git('rev-parse', 'HEAD');
    checkedHead = head;
  } catch (err) {
    const refused = gitRefused(err);
    gitProblem = err?.code === 'ENOENT' ? INSTALL_GIT : (refused ?? gitCantRun());
    if (waived) warnings.push(`${refused ? 'Git won\'t open this folder' : gitProblem ? 'Git can\'t run in this terminal' : 'This folder isn\'t a Git copy'}, so its branch and changes weren't checked. Going on because DEPLOY_OUTSIDE_MAIN is 1.`);
    else {
      gitCopy = false;
      // No way past is offered: a folder like this can't say what main holds, and nothing changed in it,
      // like the database id Wrangler writes, can be saved back to GitHub.
      problems.push(gitProblem ?? `This folder isn't a Git copy of your site, like one from GitHub's Download ZIP, so there is no way to tell whether it holds what main holds, and nothing changed here can be saved back to GitHub. Get your copy with GitHub Desktop or git clone, not Download ZIP, then deploy from that folder (START-HERE.md, step 8B).`);
    }
  }
  const onMain = branch === 'main';
  // The staging branch publishes only through Cloudflare's staging Worker and never goes into main, so it
  // isn't told to merge into main.
  if (branch === STAGING_BRANCH) stop(`This folder is on the ${STAGING_BRANCH} branch. That branch publishes only through Cloudflare's staging Worker, and it is never merged into main or ${LIVE_BRANCH} (guides/01-setup.md, "Optional: a staging site to look at changes first"). To publish your site from this computer, switch to main (\`git switch main\`, or the Current branch menu in GitHub Desktop) and deploy again.`, `This folder is on the ${STAGING_BRANCH} branch, not main`);
  else if (branch !== undefined && !onMain) stop(`This folder is on the branch "${branch}", not main. A deploy publishes whatever is in this folder, so only main goes live. Merge your change into main, then switch to main (\`git switch main\`, or the Current branch menu in GitHub Desktop) and deploy again.`, `This folder is on the branch "${branch}", not main`);
  // A bare `npx wrangler deploy` publishes the last build, which may have been made on another branch or
  // before changes were undone, so the folder passing these checks says nothing about what goes live.
  // npm run deploy always builds fresh, so it is the way past, and no variable is.
  if (builtFrom && head) {
    const [commit, dirty] = builtFrom.split('-');
    if (commit !== head) problems.push(`The last build was made from another commit (${commit.slice(0, 7)}) than this folder holds now (${head.slice(0, 7)}), like a build made on another branch, so a deploy now would publish that build. Run npm run deploy instead, which builds again from this folder first.`);
    else if (dirty) problems.push('The last build was made while some files had changes that weren\'t committed, so it may hold something that isn\'t on main. Run npm run deploy instead, which builds again from this folder first.');
  }
  if (changed.length) stop(`These files have changes that aren't committed yet: ${changed.slice(0, 5).join(', ')}${changed.length > 5 ? ` and ${changed.length - 5} more` : ''}. A deploy would publish them before they are saved on main. Commit them to main, or undo them, then deploy again.`, `${changed.length} file${changed.length === 1 ? ' has' : 's have'} changes that aren't committed`);
  // A fix merged on GitHub's website isn't in this folder until it's pulled, and a deploy without it would
  // put the older version back online. A commit made here and never pushed would go live without being on
  // GitHub. Both hold on any branch and with uncommitted changes too, which is where DEPLOY_OUTSIDE_MAIN lets
  // a deploy go on, so this is compared whenever the folder has a commit, and no variable passes it.
  if (head) {
    const behind = compareWithGitHub();
    if (behind === undefined) stop('GitHub couldn\'t be reached to see what its main holds, so there is no way to tell whether a change merged on GitHub\'s website is missing from this folder. Check the internet connection, then select Fetch origin in GitHub Desktop, or run git pull and check that it finishes without an error, and deploy again.', 'GitHub couldn\'t be reached, so this folder wasn\'t compared with GitHub\'s main');
    else {
      if (behind.fetchedAgo !== undefined) warnings.push(`GitHub couldn't be reached from this terminal, so this folder was compared with GitHub's main as it was fetched ${behind.fetchedAgo} minute${behind.fetchedAgo === 1 ? '' : 's'} ago, as GitHub Desktop does by itself.`);
      const n = behind.behind || behind.ahead;
      const s = n === 1 ? '' : 's';
      if (behind.behind && onMain) problems.push(`GitHub's main has ${n} change${s} that this folder doesn't have yet, like one merged on GitHub's website. A deploy now would put the older version back online. Run git pull, or select Pull origin in GitHub Desktop, then deploy again.`);
      else if (behind.behind) problems.push(`GitHub's main has ${n} change${s} that this folder's branch "${branch}" doesn't have yet, like one merged on GitHub's website. A deploy now would put the older version back online. Bring ${n === 1 ? 'it' : 'them'} into this branch with git merge origin/main, or in GitHub Desktop with Branch, Update from main, then deploy again.`);
      else if (behind.ahead && onMain) problems.push(`This folder has ${n} commit${s} on main that ${n === 1 ? "isn't" : "aren't"} on GitHub yet. Push ${n === 1 ? 'it' : 'them'} first with git push, or Push origin in GitHub Desktop, so GitHub holds what goes live, then deploy again.`);
      else if (behind.ahead && branch === STAGING_BRANCH) problems.push(`This folder's ${STAGING_BRANCH} branch has ${n} commit${s} that ${n === 1 ? "isn't" : "aren't"} on GitHub's main, as the ${STAGING_BRANCH} branch always does. It is never merged into main, and it publishes only through Cloudflare's staging Worker. To publish your site, switch to main, pull and deploy from there.`);
      else if (behind.ahead) problems.push(`This folder's branch "${branch}" has ${n} commit${s} that ${n === 1 ? "isn't" : "aren't"} on GitHub's main. Only what main holds goes live, so merge ${n === 1 ? 'it' : 'them'} into main first, then switch to main, pull and deploy from there.`);
    }
  }
  // A site set up to publish from the live branch on Cloudflare (Path A) puts main online only through a merge
  // into live, which Cloudflare then builds and tests, and in the busy weeks waits for the hosts to select
  // Deploy. A deploy from a computer signed in to Wrangler would skip all of that.
  if (head && !demo) {
    const live = hasLiveBranch();
    if (live && process.env.DEPLOY_FROM_COMPUTER === '1') warnings.push(`This site publishes from the ${LIVE_BRANCH} branch on Cloudflare, and this deploy from your computer goes around it. Going on because DEPLOY_FROM_COMPUTER is 1.`);
    else if (live) problems.push(`This site publishes from the ${LIVE_BRANCH} branch on Cloudflare, because your copy on GitHub has a ${LIVE_BRANCH} branch (START-HERE.md, step 8A). A deploy from this computer would put this folder online right away, without the merge into ${LIVE_BRANCH}, without Cloudflare's own build and tests, and without waiting for you to select Deploy. To publish, merge main into ${LIVE_BRANCH} on GitHub (START-HERE.md, step 8A-3). If this site now publishes only from your computer, delete the ${LIVE_BRANCH} branch on GitHub. If you really mean to publish from here this once, run it as ${wayPast('DEPLOY_FROM_COMPUTER')} (guides/01-setup.md).`);
  }
}

if (ci) {
  // Cloudflare's GitHub deploys can't make the database, so they need its id written down first.
  // A file that couldn't be read says nothing about its id or name, and its own problem above comes first.
  if (read && !dbId) problems.push(`${file}: add the "database_id" of your D1 database before connecting GitHub deploys (START-HERE.md, step 8A-1).`);

  // Cloudflare may skip the step Wrangler runs before it publishes, which is where a build with no tests run
  // on it is otherwise stopped, so the build checks the command it was started by. Only a real Workers Builds
  // run, which always names its build, is checked, and a command that can't be read is left to that step and
  // to the build's own lock (scripts/site-name.mjs).
  if (process.env.WORKERS_CI_BUILD_UUID && !summary) {
    const { testsFollowBuild } = await import('./build-command.mjs');
    const seen = testsFollowBuild();
    if (seen.follow === false) {
      const typed = seen.command.trim().replace(/\s+/g, ' ');
      problems.push(`Nothing was published, because this build's command (${typed.length > 80 ? `${typed.slice(0, 77)}...` : typed}) doesn't run the kit's tests after the build, joined to it with &&, so a build that stopped partway or a change that breaks the site could go live. In the Cloudflare dashboard, open Workers & Pages, then your Worker, then Settings, Build, and set the Build command to npm run build && npm test, exactly like that on one line. Then build again (START-HERE.md, step 8A-2).`);
    }
  }

  // Workers Builds deploys every push to its production branch without waiting for any other check,
  // and a free private repository can't protect a branch. So main never publishes: only a deliberate
  // push or merge to the live branch does, and a build for any other branch stops here.
  const branch = process.env.WORKERS_CI_BRANCH;
  // Workers Builds deploys under the Worker name typed in the dashboard, whatever wrangler.jsonc says.
  const override = process.env.WRANGLER_CI_OVERRIDE_NAME;
  // A new staging Worker's first build runs on main, before its production branch can be set to staging, so
  // it is told that one thing, and not to rename itself to the live site's name or to change main's names.
  const stagingWorker = STAGING_SUFFIX.test(override ?? '');
  // A staging Worker is a second Worker with its own empty database, so its own branch may publish it.
  const staging = branch === STAGING_BRANCH && (STAGING_SUFFIX.test(name ?? '') || stagingWorker);
  const stagingSection = 'guides/01-setup.md, "Optional: a staging site to look at changes first"';
  if (branch && branch !== STAGING_BRANCH && stagingWorker) problems.push(`This build is for the staging Worker "${override}", but Cloudflare built the branch "${branch}" for it, so nothing was put online. A staging Worker publishes only the ${STAGING_BRANCH} branch, and its first build always stops here, because Cloudflare builds main before the branch can be set. In the Cloudflare dashboard, open Workers & Pages, then ${override}, then Settings, Build, Branch control. Set the production branch to ${STAGING_BRANCH}, leave Enable Preview Builds unchecked, and build again. Keep the Worker's name as it is, and leave ${file} on ${branch} unchanged (${stagingSection}).`);
  else if (!branch && process.env.ALLOW_UNKNOWN_BRANCH === '1') warnings.push(`Cloudflare didn't say which branch this build is for, so the check that only the ${LIVE_BRANCH} branch publishes was skipped, because ALLOW_UNKNOWN_BRANCH is 1.`);
  else if (!branch) problems.push(`Nothing was published, because Cloudflare didn't say which branch this build is for, so there is no way to tell whether it's the ${LIVE_BRANCH} branch. Check under your Worker's Settings, Build, Branch control that the production branch is ${LIVE_BRANCH}, then try the build again. If it keeps stopping and you're sure this build is for ${LIVE_BRANCH}, set the variable ALLOW_UNKNOWN_BRANCH to 1 under your Worker's Settings, Build, Variables and secrets (guides/01-setup.md).`);
  else if (branch !== LIVE_BRANCH && !staging) problems.push(`This build is for the branch "${branch}". Only the "${LIVE_BRANCH}" branch publishes the site, so nothing was put online. In the Cloudflare dashboard, open Workers & Pages, then your Worker, then Settings, Build, Branch control. Set the production branch to ${LIVE_BRANCH} and leave Enable Preview Builds unchecked. To publish, merge main into ${LIVE_BRANCH} (START-HERE.md, step 8A-3).`);

  // Main is where changes are looked at and checked, but GitHub's website lets anyone who can edit the
  // repository change the live branch directly, and a push can send any branch there. So live publishes only
  // what one of main's commits holds, file for file.
  if (branch === LIVE_BRANCH) {
    const allow = 'ALLOW_LIVE_NOT_ON_MAIN';
    const setIt = `set the variable ${allow} to 1 under your Worker's Settings, Build, Variables and secrets, then build again, and delete the variable afterwards (guides/01-setup.md).`;
    const onMain = process.env[allow] === '1' ? 'waived' : liveIsOnMain();
    if (onMain === 'waived') warnings.push(`The check that the ${LIVE_BRANCH} branch holds what main holds was skipped, because ${allow} is 1. Delete that variable once this build is done.`);
    else if (onMain === false) problems.push(`Nothing was published, because the ${LIVE_BRANCH} branch holds something that isn't on main, like a change made on GitHub's website straight on ${LIVE_BRANCH}, or another branch pushed to it. Only what main holds goes live. Make the change on main, then merge main into ${LIVE_BRANCH} (START-HERE.md, step 8A-3). If you really mean to publish ${LIVE_BRANCH} as it is, ${setIt}`);
    // Cloudflare's copy may hold only the live branch and be unable to fetch main, and stopping there would
    // stop every publish and teach the hosts to waive this check for good. So only a main that was read
    // and doesn't match stops the build.
    else if (onMain === undefined) loud.push(`GitHub's main couldn't be read from Cloudflare's copy of the repository, so nothing checked that the ${LIVE_BRANCH} branch holds only what main holds. The build goes on. Make every change on main and publish it by merging main into ${LIVE_BRANCH} (START-HERE.md, step 8A-3), and check under your Worker's Deployments that what went live is what you merged. If this shows on every build, Cloudflare's copy can't reach GitHub by itself, so this check can't run for your site, and that look at Deployments after each publish stands in for it.`);
  }

  // The Worker name typed in the dashboard is the one that goes live, so every check above would be about a
  // different Worker than the one going live.
  if (read && override && override !== name && stagingWorker && branch === STAGING_BRANCH) {
    problems.push(`Cloudflare is building the staging Worker "${override}" from the ${STAGING_BRANCH} branch, but ${file} on that branch still says "name": "${name}". On the ${STAGING_BRANCH} branch only, set "name" and "database_name" in ${file} to ${override}, and "database_id" to the id of the staging database, as the D1 page of the Cloudflare dashboard shows it. Keep the Worker's name as it is, and never make this change on main or ${LIVE_BRANCH} (${stagingSection}).`);
  } else if (read && override && override !== name && !stagingWorker) {
    // Cloudflare names a Worker after the repository when it's connected, so the dashboard's name may carry the
    // family's name into the public workers.dev address. The name in wrangler.jsonc was picked for that address.
    const address = 'The Worker\'s name becomes part of the site\'s public workers.dev address, so it should hold no family names.';
    // my-event-site is the kit's placeholder, so a Worker of that name is never the way forward.
    const fix = name === 'my-event-site'
      ? `${address} Pick a name like spring-celebration, put it in "name" and "database_name" in ${file}, and give the Worker in the Cloudflare dashboard the same name.`
      : `${address} The safer fix is in the Cloudflare dashboard: rename the Worker "${override}" to ${name}, or connect GitHub to a new Worker named ${name} and then delete "${override}" so its address stops working. Only if "${override}" holds no family names, you can instead change "name" and "database_name" in ${file} to ${override}.`;
    problems.push(`${demo ? `Set DEMO_MODE to "false" in ${file} if this is your own event. Then make the names match: ` : ''}Cloudflare is building the Worker "${override}", but ${file} says "name": "${name}". ${fix} Check that "database_id" is the id of this site's own database, as the D1 page of the Cloudflare dashboard shows it, and not the id of another site's database, like a staging one. If Cloudflare opens a pull request that changes the name, check it before you merge it.`);
  }
}

// The staging branch's wrangler.jsonc names the staging Worker and its own database. Merged into main, it
// would point the live site at the staging database, and every guest would see a site that isn't ready.
// It runs on every check, so a live site named with that ending is caught before its first deploy, and when
// the branch can't be told, it runs too, so no variable gets past it.
const staged = [['name', name], ['database_name', dbName]].filter(([, v]) => STAGING_SUFFIX.test(v ?? ''));
if (staged.length) {
  const { branch, pullRequest } = ci ? { branch: process.env.WORKERS_CI_BRANCH } : folderBranch();
  const where = pullRequest ?? (branch ? `the branch "${branch}"` : 'a branch that couldn\'t be told');
  if (branch !== STAGING_BRANCH) problems.push(`${file}: ${staged.map(([k, v]) => `"${k}" (${v})`).join(' and ')} ${staged.length === 1 ? 'ends' : 'end'} in -staging, which belongs only to the staging branch, but this ${deploying ? 'deploy' : 'build'} is for ${where}. If the staging branch's ${file} was merged in, put back the "name", "database_name" and "database_id" this branch had before, the ones of your live site's own database. If you picked this name for your live site, pick one that doesn't end in -staging, since that ending is kept for a staging Worker. The staging branch is never merged into main or ${LIVE_BRANCH} (guides/01-setup.md).`);
}

// The second level many countries sell names under, like .co.uk, .com.au, .org.nz, .ne.jp or .net.il.
const COUNTRY_SUFFIX = /\.(?:co|com|net|org|gov|edu|ac|or|ne|go|ltd|plc|me|id|gen|nom|sch|biz|info|asn|web)\.[a-z]{2}\.?$/;

// Wrangler adds every custom domain listed here on each deploy. When no one can answer it, as on Cloudflare's
// GitHub deploys or for an AI assistant, it moves the domain from any other Worker that has it and replaces a
// DNS record already there, like the family's own website at that name, without asking. Wrangler touches only
// the custom domains this file lists, so one added in the dashboard, which asks first, stays through every deploy.

const routes = [...(Array.isArray(wrangler.routes) ? wrangler.routes : []), ...(wrangler.route ? [wrangler.route] : [])];
const domains = routes.filter((r) => r && typeof r === 'object' && r.custom_domain === true).map((r) => String(r.pattern ?? ''));
if (deploying && STAGING_SUFFIX.test(name ?? '') && routes.length) {
  problems.push(`${file}: "${wrangler.routes ? 'routes' : 'route'}" is set for the staging Worker ${name}, so its deploy would try to put the staging site on your live site's own web address, and guests would see a site with other passwords and an empty guest list. Delete "${wrangler.routes ? 'routes' : 'route'}" from ${file} on the staging branch. The staging site uses its own workers.dev address (guides/01-setup.md, "Optional: a staging site to look at changes first").`);
} else if (deploying && domains.length) {
  problems.push(`${file}: ${domains.map((d) => `"${d}"`).join(', ')} ${domains.length === 1 ? 'is listed as a custom domain' : 'are listed as custom domains'}. A deploy from Cloudflare or from an AI assistant would move ${domains.length === 1 ? 'it' : 'them'} to this Worker from any other Worker and replace a DNS record already there, without asking. Delete the custom domain entries from ${file}. A domain that already reaches your site keeps working, and a new one is added in the Cloudflare dashboard, which asks before it changes anything (guides/01-setup.md, "Optional: your own web address").`);
} else if (deploying && takeovers(routes).length) {
  const over = takeovers(routes);
  problems.push(`${file}: the route${over.length === 1 ? '' : 's'} ${over.map((p) => `"${p}"`).join(', ')} cover${over.length === 1 ? 's' : ''} a whole domain, its www address or every address that ends the same way. The next deploy would send every visitor to the website already there, like the family's own site, to this event's sign-in page instead, without asking. Delete ${over.length === 1 ? 'that route' : 'those routes'} from ${file}. To put the site on its own address, like event.example.com, add it in the Cloudflare dashboard, which asks before it changes anything (guides/01-setup.md, "Optional: your own web address").`);
}

/**
 * The zone routes that would take over a website already on the domain: a pattern that starts with *, so it
 * matches every subdomain, or one on the zone itself or its www address. A route on an address of its own,
 * like event.example.com/*, reaches only that address.
 */
function takeovers(list) {
  const zoneRoutes = list.filter((r) => typeof r === 'string' || (r && typeof r === 'object' && r.custom_domain !== true));
  return zoneRoutes.map((r) => (typeof r === 'string' ? { pattern: r } : { pattern: String(r.pattern ?? ''), zone: r.zone_name })).filter(({ pattern, zone }) => {
    const host = pattern.replace(/^https?:\/\//i, '').split('/')[0].toLowerCase();
    if (host.startsWith('*')) return true;
    const bare = host.replace(/^www\./, '');
    // Without a zone_name, as with a zone_id or a route written as text, a name of two parts, like
    // example.com, is the whole domain, and so is one of three under a country's own ending for companies,
    // groups and families, like example.co.uk, example.com.au or example.co.il.
    return typeof zone === 'string' && zone ? bare === zone.toLowerCase().replace(/\.$/, '') : bare.split('.').length <= (COUNTRY_SUFFIX.test(bare) ? 3 : 2);
  }).map(({ pattern }) => pattern);
}

// The event's details live in the repository, and Cloudflare or Wrangler deploys a public one just the same.
if (deploying && !demo) {
  const v = await repoVisibility();
  const confirmed = process.env.REPO_PRIVATE_CONFIRMED === '1';
  // Built only for a stop that offers it, since wayPast notes each variable it offers.
  const setConfirmed = () => `set the variable REPO_PRIVATE_CONFIRMED to 1: ${ci ? 'in the Cloudflare dashboard, under your Worker\'s Settings, Build, Variables and secrets' : `run it as ${wayPast('REPO_PRIVATE_CONFIRMED')}`} (guides/01-setup.md).`;
  // A copy kept somewhere other than GitHub stops the same way on every try, so waiting is no help there.
  const confirm = () => v.offGithub
    ? `Trying again won't change that. If your copy is kept somewhere other than GitHub on purpose, check there that only the people you choose can see it, then ${setConfirmed()}${ci ? '' : ' If it should be on GitHub, deploy from a copy you got from GitHub with GitHub Desktop or git clone (START-HERE.md, step 8B).'}`
    : `If it keeps stopping, open the repository on GitHub and check that it says Private next to its name. Then ${setConfirmed()}`;
  if (v.fork) problems.push(`This repository (${v.repo}) is a fork of the kit. A fork of a public repository is always public, so anyone can read your event details in event.config.ts and content, and GitHub turns off its own checks in a new fork. Make a new copy with Use this template, pick Private, and move your changes there (START-HERE.md, step 1).`);
  else if (v.public) problems.push(`This repository (${v.repo}) is public, so anyone can read your event details in event.config.ts and content. Make it private on GitHub in Settings, General, Danger Zone, then deploy again. If GitHub won't let you, it may be a fork, which is always public, so make a new copy with Use this template instead (START-HERE.md, step 1). Treat anything that was in it while it was public as already seen.`);
  // From a computer, a folder with no GitHub address is almost always a Download ZIP copy, and confirming
  // by hand wouldn't help: nothing done there reaches GitHub. Cloudflare always builds from GitHub.
  else if (v.noOrigin && !ci) {
    // Without a Git that runs, nothing can be asked, so the hosts are sent to fix it, with no way past.
    if (gitProblem && gitCopy) problems.push(gitProblem);
    else if (gitCopy) problems.push(`This folder has no GitHub address (no git remote named origin), so there is no way to ask GitHub whether your copy is private, and nothing changed here can be saved back to GitHub. Deploy from a copy you got with GitHub Desktop or git clone, not Download ZIP (START-HERE.md, step 8B).`);
  } else if (v.unknown && !confirmed) problems.push(`Nothing was published, because ${v.unknown}. ${v.rateLimited ? 'GitHub limits how often it answers, and it asked to wait, so try again in a few minutes. ' : ''}${confirm()}`);
  else if (v.unknown) warnings.push(`${v.unknown[0].toUpperCase()}${v.unknown.slice(1)}. Going on because REPO_PRIVATE_CONFIRMED is 1.${v.asked ? ' A public answer would still stop the deploy.' : ' GitHub wasn\'t asked at all, so nothing checked that the repository is private.'}`);
}

// Wrangler connects a first deploy, one with no database_id yet, to any database in the account with its
// database_name, and replaces any Worker with its name, without asking. The database's own record of the
// site's name can't tell the two sites apart when the names are the same. So another site of the same name
// in the account would be replaced, and this site's admin pages would read and change that site's guests.
// Only `npm run deploy` asks, as the last check, because asking takes a few seconds and Wrangler signed in.
if (deploying && !ci && !problems.length && read && !dbId && name && process.env.npm_lifecycle_event === 'deploy') {
  const taken = process.env.EXISTING_NAME_CONFIRMED === '1' ? 'waived' : await nameInCloudflare(dbName ?? name, name);
  if (taken === 'waived') warnings.push(`Nothing checked whether your Cloudflare account already has a database or Worker named ${name}, because EXISTING_NAME_CONFIRMED is 1. This deploy connects to a database of that name, and replaces a Worker of that name, if there is one.`);
  // With no account named, Wrangler asks in the terminal which account to publish into, where the wrong pick puts
  // the Worker and the guest list in another account, or it stops partway when an assistant runs it. Another site
  // of the same name may also be in one of those accounts, and nothing could check that.
  else if (taken.manyAccounts) problems.push(`Nothing was published, because ${MANY_ACCOUNTS}, so Wrangler would ask which one to publish into, and nothing could check whether another site there already uses the name ${name}. Run npx wrangler whoami, which lists each account's name and its 32-character Account ID. Then add a line to ${file}, right under "name", that reads "account_id": "", with the ID of the account this site belongs in between the last two quote marks, and a comma at the end of the line. Then deploy again. The ID isn't a secret, so it's fine in your code on GitHub (START-HERE.md, step 8B).`);
  else if (taken.unknown) warnings.push(`Nothing checked whether your Cloudflare account already has a database or Worker named ${name}, because ${taken.unknown}. If another site in this account already uses that name, this first deploy replaces that site and shares its guest list. While the build and tests run, check in the Cloudflare dashboard, under Workers & Pages and on the D1 page, that nothing there is named ${name}. If something is, press Ctrl+C to stop the deploy, and pick another name (START-HERE.md, step 4).`);
  else if (taken.database || taken.worker) {
    const what = taken.database && taken.worker ? 'a Worker and a D1 database' : taken.database ? 'a D1 database' : 'a Worker';
    const own = taken.database
      ? `put that database's id in "database_id" in ${file}: run npx wrangler d1 info ${dbName ?? name} --json to see it, paste the "uuid" it shows, and deploy again. With the id there, this check doesn't run again`
      : `run it as ${wayPast('EXISTING_NAME_CONFIRMED')}`;
    problems.push(`Nothing was published, because your Cloudflare account already has ${what} named ${name}, and ${file} has no "database_id" yet, so this would be this site's first deploy. Wrangler would ${taken.worker ? `replace that Worker, so its address would show this site, ` : ''}${taken.database ? `connect this site to that database, so this site's admin pages would show and change the guest list kept in it, ` : ''}without asking. If ${taken.database && taken.worker ? 'they belong' : 'it belongs'} to another site, pick a new name for this one, one no other site in your account uses: change "name" and "database_name" in ${file}, and deploy again (START-HERE.md, step 4). If ${taken.database && taken.worker ? 'they are' : 'it is'} this site's own, from an earlier deploy whose database id wasn't written down, as when an AI assistant ran it, ${own} (guides/01-setup.md).`);
  }
}

/**
 * event.config.ts, or a plain explanation instead of Node's own error. The file is the one hosts most often
 * edit by hand, on GitHub's website, and an apostrophe typed inside 'single quotes' ends the text early.
 */
async function loadEventConfig() {
  try {
    // A file address, not a plain path: on Windows a path starts with a drive letter like C:, which
    // Node would read as the start of a web address and refuse.
    return (await import(pathToFileURL(join(root, 'event.config.ts')).href)).default;
  } catch (err) {
    // Node names the line at the top of the error's stack, but the text it prints under that is the line
    // before, so the line itself is read from the file.
    const at = Number(/event\.config\.ts:(\d+)/.exec(String(err?.stack ?? ''))?.[1]);
    let text;
    let lines = [];
    try {
      lines = readFileSync(join(root, 'event.config.ts'), 'utf8').split(/\r?\n/);
      text = lines[at - 1]?.trim();
    } catch {
      // The number alone still helps.
    }
    const line = at ? ` on line ${at}${text ? `:\n      ${text}\n    ` : '. '}` : '. ';
    const said = String(err?.message ?? err).split('\n')[0];
    // TextEdit, Word and Notes turn the quote marks typed around words into curly ones, which code can't
    // read as quote marks. A curly apostrophe inside straight quotes is fine, so those words are set aside
    // first, and a curly mark still left over is one that stands where a quote mark should.
    const curly = (l = '') => /[‘’“”]/.test(l.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, ''));
    if (err instanceof SyntaxError && (curly(lines[at - 1]) || (!at && lines.some((l) => curly(l))))) {
      console.error(`event.config.ts couldn't be read, because some words${line}start or end with curly quote marks (‘ ’ or “ ”) where straight ones (' or ") belong. An editor like TextEdit, Word or Notes types curly ones by itself. Type straight quote marks around the words instead, or edit the file in a code editor or on GitHub's website on a computer, which keep them straight. An iPhone or iPad keyboard types curly ones even on GitHub's website, unless Smart Punctuation is off under Settings, General, Keyboard. A curly apostrophe inside words, like 'Lee and Morgan’s family', is fine. (Node said: ${said})`);
    } else if (err instanceof SyntaxError) {
      console.error(`event.config.ts couldn't be read, because of a typing mistake${line}The most common cause is an apostrophe inside words that start and end with a single quote, like 'Lee and Morgan's family'. Type a curly apostrophe (’) instead, or put the words in double quotes, like "Lee and Morgan's family". A missing comma, quote mark or bracket, on that line or the one before it, does the same. (Node said: ${said})`);
    } else if (err instanceof ReferenceError && /^(\S+) is not defined/.test(said)) {
      // An unquoted word, like public: yes, reads to Node as the name of something that doesn't exist.
      const word = /^(\S+) is not defined/.exec(said)[1];
      const onOff = /^(yes|no|on|off|true|false|y|n)$/i.test(word);
      console.error(`event.config.ts couldn't be read, because the word ${word}${line}has no quote marks around it. ${onOff ? `A setting that is switched on or off, like public, takes true or false, in lowercase with no quote marks, like public: false, not ${word} or 'false'.` : `Words go between quote marks, like hosts: 'Lee and Morgan', and a setting that is switched on or off takes true or false with no quote marks, like public: false.`} (Node said: ${said})`);
    } else {
      console.error(`event.config.ts couldn't be read: ${said}. Check that every piece of text in it starts and ends with a quote mark.`);
    }
    process.exit(1);
  }
}

/**
 * Each line of the comments in event.config.ts, with its line number: a line after //, and every line of a
 * comment between /* and its closing mark. A // inside quote marks, as in a web address, is part of the
 * words, not a comment.
 */
function configComments(text) {
  const out = [];
  let line = 1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') line++;
    else if (c === '"' || c === "'" || c === '`') {
      for (i++; i < text.length && text[i] !== c; i++) {
        if (text[i] === '\\') i++;
        else if (text[i] === '\n') {
          line++;
          if (c !== '`') break;
        }
      }
    } else if (c === '/' && text[i + 1] === '/') {
      const end = text.indexOf('\n', i);
      out.push({ line, text: text.slice(i + 2, end === -1 ? undefined : end) });
      i = (end === -1 ? text.length : end) - 1;
    } else if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      const body = text.slice(i + 2, end === -1 ? undefined : end);
      body.split('\n').forEach((part, n) => out.push({ line: line + n, text: part }));
      line += body.split('\n').length - 1;
      i = (end === -1 ? text.length : end + 2) - 1;
    }
  }
  return out;
}

/**
 * A page's settings that the build can't read, like an indented for: line or a list with no closing ]. The
 * build would stop on them with a long error from its YAML reader, which a host editing on GitHub's website
 * can't follow. They are read here with that same reader and the options Astro gives it, so this stops on
 * what the build would stop on, and nothing else. A page whose unquoted colon was named above is left out,
 * since that is the same mistake said more plainly.
 */
async function settingsMistakes() {
  let parseDocument;
  try {
    ({ parseDocument } = await import('yaml'));
  } catch {
    // Astro brings the reader in. Without it, the build still stops on the page, only less plainly.
    return [];
  }
  const out = [];
  for (const [f, text] of Object.entries(pageText)) {
    // How Astro finds the settings (@astrojs/internal-helpers, frontmatter.js).
    const m = /(?:^﻿?|^\s*\n)---([\s\S]*?\n)---/.exec(text);
    // A page whose colon or apostrophe already has its own plain message gets no second, vaguer one.
    const head = pageSettings(text) ?? '';
    if (!m || unquotedColonProblems(basename(f, '.md'), head).length || pageApostropheProblems(basename(f, '.md'), head).length) continue;
    const error = parseDocument(m[1], { customTags: ['timestamp'], merge: true, schema: 'core' }).errors[0];
    if (!error) continue;
    // The settings start just after the first ---, on that same line.
    const line = text.slice(0, m.index + m[0].indexOf('---')).split('\n').length - 1 + (error.linePos?.[0]?.line ?? 1);
    const said = String(error.message).split('\n')[0].replace(/ at line \d+, column \d+:?$/, '');
    out.push(`${f}, near line ${line}: the settings at the top of the page can't be read, so the site can't be built. Each setting starts at the very beginning of its line, with no spaces or tabs before it, like for: [friday-night]. A list in square brackets needs its closing ], and a quote mark that opens some words needs one that closes them (guides/07-pages.md). (The settings reader said: ${said})`);
  }
  return out;
}

/**
 * How to run a deploy with one of the variables set, as one command to paste. On Windows it runs in a
 * Command Prompt of its own, which works when pasted into PowerShell too, and the variable ends with that
 * one run instead of staying set in the window for the next deploy.
 */
function runWith(...variables) {
  const set = variables.map((v) => (Array.isArray(v) ? v : [v, '1']));
  // Git Bash, where an AI assistant on Windows often runs its commands, sets MSYSTEM. It takes the Mac and
  // Linux form, and it may turn the /c of cmd /c into a folder name, so cmd would open and wait instead.
  if (process.platform === 'win32' && !process.env.MSYSTEM) return `\`cmd /c "${set.map(([k, v]) => `set ${k}=${v}&& `).join('')}npm run deploy"\` (in Command Prompt or PowerShell)`;
  return `\`${set.map(([k, v]) => `${k}=${/^[\w.,-]+$/.test(v) ? v : `"${v}"`} `).join('')}npm run deploy\`${process.platform === 'win32' ? ' (in Git Bash)' : ''}`;
}

/**
 * A warning that a safety check couldn't run on a Cloudflare build, framed so it stands out in a build log of
 * thousands of lines. The build goes on past them, so a change that check would have stopped may go live,
 * and the hosts need to see that it wasn't checked.
 */
function loudly(text) {
  const bar = '!'.repeat(72);
  return `${bar}\n!! READ THIS: one of the site's safety checks couldn't run on this build.\n!! Warning: ${text}\n${bar}`;
}

/** The command for one stop's way past, noted so a deploy that stops on several can also give one for all. */
function wayPast(variable) {
  offered.add(variable);
  return runWith(variable);
}

/** The branch this folder is on, or undefined when Git can't say. */
function currentBranch() {
  try {
    return git('rev-parse', '--abbrev-ref', 'HEAD');
  } catch {
    return undefined;
  }
}

/**
 * The branch this folder's commit is for, as { branch }, with { pullRequest } describing it when it is GitHub's
 * check of a pull request, or {} when it can't be told. GitHub checks a pull request on the commit that merging
 * it would make, and a copy may be checked out at a commit rather than on a branch, so neither is on a branch of
 * its own. Then the branch is the one a pull request goes into, as GitHub's run names it, or else the one branch
 * whose newest commit this is.
 */
function folderBranch() {
  const own = currentBranch();
  if (own && own !== 'HEAD') return { branch: own };
  const run = process.env;
  // Only the folder GitHub's run checked out, never a copy made inside the run, like the kit's own tests make.
  if (run.GITHUB_ACTIONS === 'true' && run.GITHUB_WORKSPACE && samePath(run.GITHUB_WORKSPACE, process.cwd())) {
    if (run.GITHUB_BASE_REF) return { branch: run.GITHUB_BASE_REF, pullRequest: `a pull request${run.GITHUB_HEAD_REF ? ` from the branch "${run.GITHUB_HEAD_REF}"` : ''} into the branch "${run.GITHUB_BASE_REF}"` };
    if (run.GITHUB_REF_TYPE === 'branch' && run.GITHUB_REF_NAME) return { branch: run.GITHUB_REF_NAME };
  }
  if (own !== 'HEAD') return {};
  try {
    const names = new Set(git('for-each-ref', '--points-at', 'HEAD', '--format=%(refname)', 'refs/heads', 'refs/remotes/origin').split('\n')
      .filter(Boolean).map((r) => r.replace(/^refs\/(?:heads|remotes\/origin)\//, '')).filter((n) => n !== 'HEAD'));
    // When main and staging are at the same commit, it can't be told which one this is for.
    return names.size === 1 ? { branch: [...names][0] } : {};
  } catch {
    return {};
  }
}

/** Whether two paths name the same folder, however each is written. */
function samePath(a, b) {
  try {
    const [x, y] = [realpathSync(a), realpathSync(b)];
    return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y;
  } catch {
    return false;
  }
}

/**
 * Whether the commit being built holds the same files as one of main's latest commits, as it does after
 * main is merged into live. Undefined when main can't be read at all, which the build only warns about.
 * Cloudflare may clone only the live branch, or only its last commits, so main is fetched first, and only
 * as far back as the check looks.
 */
function liveIsOnMain() {
  let tree;
  try {
    tree = git('rev-parse', 'HEAD^{tree}');
  } catch {
    return undefined;
  }
  let shallow = false;
  try {
    shallow = git('rev-parse', '--is-shallow-repository') === 'true';
  } catch {
    // An older Git, which can't say. A full fetch works either way.
  }
  const depth = shallow ? [`--depth=${MAIN_COMMITS}`] : [];
  const fetched = spawnSync('git', ['fetch', '--quiet', '--no-tags', ...depth, 'origin', '+refs/heads/main:refs/remotes/origin/main'], { stdio: 'ignore', timeout: 60000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  // Without a fetch, the copy's own idea of main is still a commit that was on main.
  const refs = fetched.status === 0 ? ['refs/remotes/origin/main'] : ['refs/remotes/origin/main', 'refs/heads/main'];
  let read = false;
  for (const ref of refs) {
    try {
      const trees = git('log', '-n', String(MAIN_COMMITS), '--format=%T', ref).split('\n');
      read = true;
      if (trees.includes(tree)) return true;
    } catch {
      // Not in this copy.
    }
  }
  return read ? false : undefined;
}

/**
 * Why a Git that is installed won't run, as on a Mac whose git is only Apple's stand-in until the developer
 * tools are installed. Without this, the deploy would call the folder a Download ZIP copy.
 */
function gitCantRun() {
  const r = spawnSync('git', ['--version'], { encoding: 'utf8', timeout: 15000 });
  if (r.error || r.status === 0) return undefined;
  const said = `${r.stderr ?? ''}\n${r.stdout ?? ''}`.split('\n').map((l) => l.trim()).find(Boolean) ?? `it stopped with code ${r.status}`;
  // Git that can't read one of its own settings files, like the .gitconfig in the user's folder, stops on every
  // command, and installing the developer tools wouldn't help.
  if (/\bbad (?:numeric )?config\b|\bconfig(?:uration)? files?\b|\bin file\b/i.test(said)) {
    const settings = /in file '?(.+?)'?(?: at line \d+)?(?::\s.*)?$/.exec(said)?.[1];
    return `Git is installed, but it can't read one of its own settings files${settings ? ` (${settings})` : ''}, so it stops on every command and this folder can't be compared with your copy on GitHub. Git said: "${said.replace(/[.\s]+$/, '')}". Open that file in a plain text editor and fix or remove the line Git names, or ask your assistant to. Then deploy again (START-HERE.md, step 8B).`;
  }
  return `Git is installed but can't run, so this folder can't be compared with your copy on GitHub. Git said: "${said.replace(/[.\s]+$/, '')}". On a Mac, run xcode-select --install in the terminal and finish the install it opens. Then close this terminal, open a new one in the same folder and deploy again (START-HERE.md, step 8B).`;
}

/**
 * Git refuses a folder that another user account owns, or one on a drive whose owner it can't read, like a USB
 * stick, an exFAT drive or a network folder. Without this, the deploy would call the folder a Download ZIP
 * copy, and cloning again onto the same drive meets the same refusal.
 */
function gitRefused(err) {
  const said = String(err?.stderr ?? '');
  if (!/dubious ownership/i.test(said)) return undefined;
  // Git names the exact command for the folder, with the path written the way it reads it.
  const fix = /git config --global --add safe\.directory .+/.exec(said)?.[0].trim() ?? `git config --global --add safe.directory "${process.cwd().replace(/\\/g, '/')}"`;
  return `Git won't open this folder, because it belongs to another user account on this computer, or sits on a drive where Git can't tell who owns it, like a USB stick, an exFAT drive or a network folder (Git said it "detected dubious ownership"). Move the folder into your own user folder, like Documents, and deploy from there. Or, if the folder is yours, run \`${fix}\` once, then deploy again (START-HERE.md, step 8B).`;
}

function git(...a) {
  // Git's own error is kept on the thrown error, for gitRefused, and isn't printed.
  return execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/**
 * Whether GitHub's copy has a live branch, read from GitHub, or from the last fetch when GitHub can't be reached.
 */
function hasLiveBranch() {
  const r = spawnSync('git', ['ls-remote', 'origin', `refs/heads/${LIVE_BRANCH}`], { encoding: 'utf8', timeout: 30000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  if (r.status === 0) return r.stdout.trim() !== '';
  try {
    git('rev-parse', '--verify', '--quiet', `refs/remotes/origin/${LIVE_BRANCH}`);
    return true;
  } catch {
    return false;
  }
}

/** Runs Wrangler from this site's own packages and gives what it printed, without letting it ask anything. */
function runWrangler(...a) {
  const bin = join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
  if (!existsSync(bin)) return Promise.resolve({ status: -1, out: '', err: 'Wrangler isn\'t installed in this folder' });
  return new Promise((done) => {
    // Without a terminal to read from, Wrangler never opens a browser to sign in or asks which account to use.
    const child = spawn(process.execPath, [bin, ...a, '--config', configPath], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1', FORCE_COLOR: '0' } });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    const timer = setTimeout(() => child.kill(), 60000);
    child.on('error', (e) => err += String(e?.message ?? e));
    // Wrangler may color its messages even when asked not to, which would hide the codes read below.
    const plain = (t) => t.replace(/\x1b\[[0-9;]*m/g, '');
    child.on('close', (status) => {
      clearTimeout(timer);
      done({ status, out: plain(out), err: plain(err) });
    });
  });
}

/**
 * Whether the Cloudflare account Wrangler is signed in to already has a D1 database or a Worker of these names:
 * { database, worker }, or { unknown } with the reason when Wrangler couldn't say.
 */
async function nameInCloudflare(databaseName, workerName) {
  const [list, deployments] = await Promise.all([runWrangler('d1', 'list', '--json'), runWrangler('deployments', 'list', '--name', workerName, '--json')]);
  const why = (r) => {
    const text = `${r.err}\n${r.out}`;
    if (/non-interactive environment|not authenticated|wrangler login|\[code: 10000\]|Invalid access token|token.*expired/i.test(text)) return 'Wrangler isn\'t signed in to Cloudflare on this computer yet. Run npx wrangler login and deploy again, and this is checked';
    if (/More than one account/i.test(text)) return MANY_ACCOUNTS;
    // Wrangler's error can hold the account's id, which is left out.
    const line = text.split('\n').map((l) => l.replace(/^[^\w]*\[ERROR\]\s*/, '').trim()).find((l) => l && !/^[▲⛅─]/.test(l));
    return `Wrangler couldn't ask Cloudflare${line ? ` (Wrangler said: "${line.replace(/[0-9a-f]{32}/gi, '…').slice(0, 200)}")` : ''}`;
  };
  let databases;
  try {
    databases = list.status === 0 ? JSON.parse(list.out.slice(list.out.indexOf('['))) : undefined;
  } catch {
    // Read as unknown below.
  }
  const unknown = (r) => ({ unknown: why(r), manyAccounts: why(r) === MANY_ACCOUNTS });
  if (!Array.isArray(databases)) return unknown(list);
  let worker;
  if (deployments.status === 0) worker = true;
  // The Cloudflare API's own codes for a Worker that isn't in the account.
  else if (/\[code: 100(?:07|90)\]/.test(deployments.err)) worker = false;
  else return unknown(deployments);
  return { database: databases.some((d) => d?.name === databaseName), worker };
}

/**
 * On Cloudflare, whether the branch being built has a newer commit on GitHub than the one this build is of:
 * { tip } when it has, { unread } when GitHub's copy of the branch couldn't be read, and undefined when this
 * build is of the newest commit or Cloudflare named no branch.
 */
function branchMovedOn() {
  const branch = process.env.WORKERS_CI_BRANCH;
  if (!branch) return undefined;
  let building = (process.env.WORKERS_CI_COMMIT_SHA ?? '').toLowerCase();
  try {
    building ||= git('rev-parse', 'HEAD');
  } catch {
    return { branch, unread: true };
  }
  const r = spawnSync('git', ['ls-remote', 'origin', `refs/heads/${branch}`], { encoding: 'utf8', timeout: 30000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  const tip = r.status === 0 ? r.stdout.split(/\s/)[0].toLowerCase() : '';
  if (!/^[0-9a-f]{40,64}$/.test(tip) || building.length < 7) return { branch, unread: true };
  return tip.startsWith(building) ? undefined : { branch, tip, building };
}

/**
 * Writes down the commit `npm run deploy`'s first check approved, or takes an older one away when this check
 * stopped, for the check Wrangler runs at the deploy's end. Only that first check writes it.
 */
function noteApproval(commit) {
  if (ci || fromWrangler || !deploying || process.env.npm_lifecycle_event !== 'deploy') return;
  try {
    if (commit) writeFileSync(approvalFile(), `${commit}\n`);
    else rmSync(approvalFile(), { force: true });
  } catch {
    // Without Git nothing is written, and the build then holds no commit for Wrangler's check to compare.
  }
}

/**
 * Stops the run Wrangler started as its last step before publishing. When that step fails, Wrangler prints
 * its whole record of it, over a hundred lines, after the message above, so the message is lost among them.
 * A step ended by a signal gets one short error instead, so the shell Wrangler ran this in is ended, but only
 * when its own command line shows it is that shell. Windows has no such signal, and there the long record
 * still holds the message near its end.
 */
function endBuild() {
  if (process.env.WRANGLER_COMMAND && process.platform !== 'win32') {
    const shell = spawnSync('ps', ['-o', 'args=', '-p', String(process.ppid)], { encoding: 'utf8', timeout: 5000 });
    if (shell.status === 0 && /^\S*sh -c .*check-config\.mjs['"]? --from-wrangler/.test(shell.stdout.trim())) {
      try {
        process.kill(process.ppid, 'SIGTERM');
      } catch {
        // Already gone, and the failure below stops Wrangler the usual way.
      }
    }
  }
  process.exit(1);
}
/** How many commits this folder's main is behind and ahead of GitHub's, or undefined when GitHub can't be asked. */
function compareWithGitHub() {
  let origin;
  try {
    origin = git('remote', 'get-url', 'origin');
  } catch {
    // With no GitHub address, the visibility check below stops the deploy and says why.
    return { behind: 0, ahead: 0 };
  }
  // Git empties FETCH_HEAD when a fetch fails, and makes an empty one when there was none, so what it held
  // and when is read before this fetch, and put back after a failed one. Otherwise the next deploy would take
  // this failed fetch, or a failed git pull, for one that just reached GitHub.
  let fetchHead;
  let before;
  try {
    fetchHead = resolve(git('rev-parse', '--git-path', 'FETCH_HEAD'));
    before = { text: readFileSync(fetchHead), time: statSync(fetchHead) };
  } catch {
    // Never fetched.
  }
  const fetched = spawnSync('git', ['fetch', '--quiet', 'origin', 'main'], { stdio: 'ignore', timeout: 30000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  let against = 'FETCH_HEAD';
  let fetchedAgo;
  if (fetched.status !== 0) {
    try {
      if (before) {
        writeFileSync(fetchHead, before.text);
        utimesSync(fetchHead, before.time.atime, before.time.mtime);
      } else if (fetchHead && existsSync(fetchHead) && statSync(fetchHead).size === 0) rmSync(fetchHead);
    } catch {
      // Only a later deploy's fallback reads it, and an empty one never counts.
    }
    // The terminal's Git may not be signed in to GitHub, while GitHub Desktop, which is, fetches every few
    // minutes into this same folder. What it fetched is used when that happened just now.
    const last = lastFetchOfMain(origin, before);
    if (!last) return undefined;
    against = last.commit;
    fetchedAgo = Math.max(1, Math.round(last.age / 60000));
  }
  try {
    const [behind, ahead] = git('rev-list', '--left-right', '--count', `${against}...HEAD`).split(/\s+/).map(Number);
    return { behind, ahead, fetchedAgo };
  } catch {
    return undefined;
  }
}

/**
 * The newest fetch of GitHub's main that really reached GitHub in the last few minutes, as { commit, age }, or
 * undefined. Two records prove one: FETCH_HEAD, when it names main of this same origin, since a failed fetch
 * leaves it empty, and the moment Git last moved its copy of origin/main by a fetch or pull. A file's time
 * alone proves nothing, because a failed fetch or pull rewrites it too.
 */
function lastFetchOfMain(origin, before) {
  const found = [];
  const plain = (u) => u.trim().replace(/\\/g, '/').replace(/^([a-z][a-z0-9+.-]*:\/\/)[^@/]*@/i, '$1').replace(/\/+$/, '').replace(/\.git$/i, '').toLowerCase();
  for (const line of String(before?.text ?? '').split(/\r?\n/)) {
    const m = /^([0-9a-f]{40,64})\t(?:not-for-merge)?\tbranch 'main' of (.+)$/.exec(line);
    if (!m || plain(m[2]) !== plain(origin)) continue;
    try {
      git('rev-parse', '--verify', '--quiet', `${m[1]}^{commit}`);
      found.push({ commit: m[1], at: before.time.mtimeMs });
    } catch {
      // That commit is no longer in this copy.
    }
  }
  try {
    const [stamp, why] = git('reflog', 'show', '--date=unix', '--format=%gd%x09%gs', '-n', '1', 'refs/remotes/origin/main').split('\t');
    const at = Number(/@\{(\d+)\}$/.exec(stamp)?.[1]) * 1000;
    // A push moves it too, but only a fetch, a pull or the clone itself shows what GitHub held.
    if (at && /^(fetch|pull|clone)\b/.test(why ?? '')) found.push({ commit: 'refs/remotes/origin/main', at });
  } catch {
    // Git keeps no such record here.
  }
  const now = Date.now();
  const recent = found.map((f) => ({ ...f, age: now - f.at })).filter((f) => f.age >= 0 && f.age < RECENT_FETCH_MS).sort((a, b) => a.age - b.age);
  return recent[0];
}

/**
 * The computer's own Git settings for reaching the internet, like a proxy, the certificates a company or school
 * network adds, or Windows' own certificate store (http.sslBackend schannel), as the text of a Git settings file.
 * Without them, Git on such a network can't reach GitHub at all, and every deploy would stop at the privacy check.
 * Only http settings are kept, and none that signs in: an extra header can carry a token, a cookie file a
 * signed-in session, and proactiveAuth asks for a password before GitHub has said anything.
 */
function networkSettings(cwd) {
  const SIGNS_IN = new Set(['extraheader', 'cookiefile', 'savecookies', 'proactiveauth']);
  // Git reads \\ and \" in a quoted value, as well as \n and \t. In a section's quoted site address only the
  // first two count, and Git drops a backslash before anything else there.
  const quote = (v) => `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\t/g, '\\t')}"`;
  const quoteSite = (v) => `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  let text = '';
  // The system's settings first, then the user's own, so the user's win, as they do for Git itself.
  for (const scope of ['--system', '--global']) {
    const r = spawnSync('git', ['config', scope, '--includes', '-z', '--get-regexp', '^http\\.'], { cwd, encoding: 'utf8', timeout: 15000 });
    if (r.status !== 0) continue;
    for (const entry of r.stdout.split('\0').filter(Boolean)) {
      const cut = entry.indexOf('\n');
      const key = cut === -1 ? entry : entry.slice(0, cut);
      const value = cut === -1 ? undefined : entry.slice(cut + 1);
      // http.<name>, or http.<address>.<name> for one site, where the address may hold dots of its own.
      const name = key.slice(key.lastIndexOf('.') + 1);
      const site = key.slice('http.'.length, key.lastIndexOf('.'));
      if (SIGNS_IN.has(name.toLowerCase()) || !/^[a-z][a-z0-9-]*$/i.test(name)) continue;
      text += `[http${site ? ` ${quoteSite(site)}` : ''}]\n\t${name}${value === undefined ? '' : ` = ${quote(value)}`}\n`;
    }
  }
  return text;
}

/** Whether GitHub lists the repository to someone who isn't signed in: public, private or undefined. */
function listedWithoutSignIn(repo) {
  // The address is built from the owner and name alone, never the copy's own remote, which may carry a
  // sign-in token that would make a private repository look public. The user's Git settings are left out
  // for the same reason, since a saved sign-in there would do the same, all but the ones for reaching the
  // internet at all (networkSettings).
  const base = (process.env.GITHUB_GIT_URL || 'https://github.com').replace(/\/$/, '');
  // Settings can also reach Git through the environment, like a token passed as GIT_CONFIG_PARAMETERS, and a
  // saved password in ~/.netrc is read from the home folder, so both are left out too.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_CONFIG/i.test(k)));
  const home = mkdtempSync(join(tmpdir(), 'repo-check-'));
  // A settings file of its own, not the null device, because some Git builds on Windows can't open the null
  // device as a settings file and then never answer, which would stop every Windows deploy.
  const settings = join(home, 'gitconfig');
  let r;
  try {
    writeFileSync(settings, networkSettings(home));
    r = spawnSync('git', ['-c', 'credential.helper=', 'ls-remote', '--heads', `${base}/${repo}.git`], {
      cwd: home,
      encoding: 'utf8',
      timeout: 15000,
      env: { ...env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: home, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', SSH_ASKPASS: '', GIT_CONFIG_GLOBAL: settings, GIT_CONFIG_NOSYSTEM: '1' },
    });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
  if (r.status === 0) return 'public';
  if (/Repository not found/i.test(r.stderr ?? '')) return 'private';
  // A proxy that wants its own password asks for it the same way, and that says nothing about the repository,
  // so only GitHub's own request to sign in counts.
  const asked = /(?:could not read (?:Username|Password) for|Authentication failed for) '([^']+)'/i.exec(r.stderr ?? '')?.[1];
  try {
    if (asked && new URL(asked).host === new URL(base).host) return 'private';
  } catch {
    // Not an address, so not GitHub's.
  }
  return undefined;
}

/**
 * GitHub's API answer for one address, as { status, remaining, body }, where remaining is how many more
 * questions GitHub will answer this hour. Node's own fetch ignores HTTPS_PROXY, so on a network that reaches the
 * internet only through a proxy, as at many offices and schools, it never gets an answer. Node goes through the
 * proxy only when NODE_USE_ENV_PROXY is set as it starts, so there the question is asked from a Node started
 * that way. A Node too old to know that setting asks directly, as it would with no proxy.
 */
async function askApi(url) {
  const ask = async (address) => {
    const res = await fetch(address, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'event-site-check' }, signal: AbortSignal.timeout(8000) });
    const body = res.status === 200 ? await res.json().catch(() => ({})) : {};
    return { status: res.status, remaining: res.headers.get('x-ratelimit-remaining'), body: { private: body?.private, fork: body?.fork } };
  };
  const proxy = url.startsWith('https:') && (process.env.HTTPS_PROXY || process.env.https_proxy);
  const already = process.env.NODE_USE_ENV_PROXY === '1' || process.execArgv.includes('--use-env-proxy') || /--use-env-proxy/.test(process.env.NODE_OPTIONS ?? '');
  if (!proxy || already) return ask(url);
  const code = `const ask = ${ask.toString()};\nprocess.stdout.write(JSON.stringify(await ask(process.argv[1])));`;
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, ['--no-warnings', '--input-type=module', '-e', code, url], { env: { ...process.env, NODE_USE_ENV_PROXY: '1' }, stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    const timer = setTimeout(() => child.kill(), 15000);
    child.on('error', fail);
    child.on('close', () => {
      clearTimeout(timer);
      try {
        done(JSON.parse(out));
      } catch {
        fail(new Error('GitHub couldn\'t be reached through the proxy'));
      }
    });
  });
}

/**
 * Asks GitHub about the repository this copy was cloned from. Git asks first, because GitHub's git server
 * lists a public repository to anyone and asks for a sign-in on a private one, and unlike GitHub's API it
 * doesn't cap how often one address may ask. That matters on Cloudflare's build machines, which many
 * sites share. The API is still asked when Git says public, since only it says whether the copy is a fork,
 * and when Git can't say. A busy or unreachable API gets one more try, and then counts as unknown, which
 * stops the deploy unless the hosts confirm by hand.
 */
async function repoVisibility() {
  let url;
  try {
    url = git('remote', 'get-url', 'origin');
  } catch {
    return { noOrigin: true, unknown: 'Cloudflare\'s copy of this repository has no GitHub address (no git remote named origin), so GitHub couldn\'t be asked whether it\'s private' };
  }
  // The address may carry a sign-in token, so only the owner and the repository name are kept. A copy
  // cloned from a folder on Windows has backslashes in its address, as the kit's own tests make there.
  // GitHub's SSH address on port 443, at ssh.github.com:443, serves where port 22 is blocked.
  const m = /github\.com(?::\d+)?[:/\\]+([A-Za-z0-9_.-]+)[/\\]([A-Za-z0-9_.-]+?)(?:\.git)?[/\\]?$/.exec(url);
  if (!m) return { offGithub: true, unknown: 'this copy\'s git remote isn\'t on github.com, so GitHub couldn\'t be asked whether it\'s private' };
  const repo = `${m[1]}/${m[2]}`;
  const listed = listedWithoutSignIn(repo);
  if (listed === 'private') return { repo };
  const api = (process.env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, '');
  let unknown = '';
  let rateLimited = false;
  for (let tries = 0; tries < 2; tries++) {
    if (tries) await new Promise((r) => setTimeout(r, 2000));
    try {
      const res = await askApi(`${api}/repos/${repo}`);
      if (res.status === 404 && listed === 'public') return { public: true, repo };
      // GitHub's API answers 404 for a private repository, but so does a proxy or a sign-in page on a
      // public network that blocks GitHub, and Git, which would have told them apart, got no answer either.
      if (res.status === 404) return { unknown: 'GitHub didn\'t say whether this repository is private (Git got no answer, and GitHub\'s API answered 404, which a private repository and a network that blocks GitHub both give)', asked: true, repo };
      if (res.status === 200) {
        const { body } = res;
        if (body.private === true && listed !== 'public') return { repo };
        // Only a signed-in request is told about a private repository, so something on this computer signed
        // in for this check, and Git's answer may have been signed in too.
        if (body.private === true) return { unknown: 'GitHub gave two answers: its API says this repository is private, but Git could list it without a sign-in. Something on this computer may sign in to GitHub on its own, like a coding tool\'s connection or a token in the environment, so there is no way to tell what a stranger would see', asked: true, repo };
        return { public: true, fork: body.fork === true, repo };
      }
      rateLimited = res.status === 429 || (res.status === 403 && res.remaining === '0');
      unknown = `GitHub didn't say whether this repository is private (GitHub answered ${res.status})`;
    } catch {
      rateLimited = false;
      unknown = 'GitHub didn’t say whether this repository is private (GitHub couldn’t be reached)';
    }
  }
  if (listed === 'public') return { public: true, repo };
  return { unknown, rateLimited, asked: true, repo };
}

if (!summary) for (const w of warnings) console.warn(`Warning: ${w}`);
if (problems.length) {
  if (!summary) for (const w of loud) console.warn(loudly(w));
  console.error(`Found ${problems.length} thing${problems.length === 1 ? '' : 's'} to fix:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  // The command for all of them can't help while a stop with no way past, like a folder ahead of GitHub's
  // main, is also there, so it is offered for after that one is fixed.
  const others = problems.filter((p) => ![...offered].some((v) => p.includes(runWith(v)))).length;
  if (!ci && offered.size > 1) console.error(`${others ? `Once the ${others === 1 ? 'other thing' : `other ${others} things`} above ${others === 1 ? 'is' : 'are'} fixed, which no variable gets past: to` : 'To'} pass all ${problems.length - others} of the checks above that name a variable, on purpose and in one run, run it as ${runWith(...offered)}.`);
  if (fromWrangler) endBuild();
  noteApproval(undefined);
  process.exit(1);
}
noteApproval(checkedHead);
if (!summary) console.log(`event.config.ts, the pages and ${file} look right.`);
// Last, so it is what the build's log shows just before Astro's own long output.
if (!summary) for (const w of loud) console.warn(loudly(w));
// `npm run check` gets this far only when every check and test before it passed, and thousands of lines of test
// results end in figures a host can't easily read, so it says so in one plain line.
if (summary && process.env.npm_lifecycle_event === 'check') console.log(notReady.length ? 'All checks passed.' : 'All checks passed. Ready to publish.');
if (notReady.length) console.warn(`Not ready to publish yet. A deploy stops on each of these, which is expected until your own details replace the sample's. Still there: ${notReady.join(', ')} (START-HERE.md, steps 4 and 6).`);

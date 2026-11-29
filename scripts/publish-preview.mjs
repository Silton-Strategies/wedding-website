// Puts a preview made by scripts/build-preview.mjs on this repository's gh-pages branch, for GitHub Pages.
//
//   node scripts/publish-preview.mjs <preview-folder>
//
// The branch gets one commit that holds exactly the folder's files, dotfiles included, apart from the note
// of which commit the preview was built from. Copying the folder by hand tends to leave out .nojekyll, and
// without it GitHub Pages hides the _astro folder, so every page loses its styles and fonts. Making the
// branch in the working folder instead would carry the whole source onto it. So the commit is made straight in Git's own store, and the working folder, its staged changes
// and the branch you're on stay exactly as they were. Nothing is pushed. The command to push is printed.
//
// The commit message names the commit the preview was built from, which build-preview.mjs writes into the
// folder. That commit must already be on GitHub's main, as last fetched, so the public branch never names
// a commit nobody else can see. The commit is made as the kit, not as the person running this, because
// gh-pages is public and Git would otherwise put their own name, email and time zone on it.
import { spawnSync } from 'node:child_process';
import { lstatSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PREVIEW_CSP, PREVIEW_SOURCE, stillActive } from './build-preview.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
export const BRANCH = 'gh-pages';
/** GitHub's main as this repository last fetched it. */
export const MAIN = 'refs/remotes/origin/main';
/** The command that brings MAIN up to date, whatever fetch settings the repository has. */
export const FETCH_MAIN = 'git fetch origin +main:refs/remotes/origin/main';
// Who the gh-pages commit is from. An .invalid address can never be delivered, and no GitHub account can
// claim it, so the commit is never linked to a person.
export const KIT_IDENTITY = { name: 'Event site kit', email: 'noreply@event-site-kit.invalid' };

/** The commit named in the folder's PREVIEW_SOURCE file, or a reason it can't be used. */
export function previewSource(dir) {
  let record;
  try {
    record = JSON.parse(readFileSync(join(dir, PREVIEW_SOURCE), 'utf8'));
  } catch {
    return { problem: `There is no readable ${PREVIEW_SOURCE} at the top of the folder, so nothing says which commit the preview was built from. Build it again with npm run preview:pages.` };
  }
  if (record?.uncommitted === true) return { problem: 'The preview was built with --allow-uncommitted, from changes that weren\'t committed, so it may show what no commit holds. Commit the changes or put them aside, then build it again.' };
  if (record?.uncommitted !== false || typeof record.commit !== 'string' || !/^[0-9a-f]{40,64}$/.test(record.commit)) return { problem: `${PREVIEW_SOURCE} doesn't name a commit. Build the preview again with npm run preview:pages.` };
  return { commit: record.commit };
}

/** Every file in the folder, as paths with forward slashes, or a reason the folder can't be published. */
export function previewFiles(dir) {
  const files = [];
  const problems = [];
  const walk = (rel) => {
    for (const entry of readdirSync(join(dir, rel), { withFileTypes: true })) {
      const path = rel ? `${rel}/${entry.name}` : entry.name;
      // Git can't store a .git folder, a link or a name with a line break, so the branch would differ from the folder.
      if (entry.name.toLowerCase() === '.git') problems.push(`${path} is a Git folder, so this looks like a repository, not a preview.`);
      else if (/[\n\r\\]/.test(entry.name)) problems.push(`${JSON.stringify(path)} has a name Git can't keep as it is.`);
      else if (entry.isSymbolicLink()) problems.push(`${path} is a link to another place, and the preview never makes one.`);
      else if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) files.push(path);
      else problems.push(`${path} isn't a plain file.`);
    }
  };
  walk('');
  return { files: files.sort(), problems };
}

/**
 * Every reason the folder doesn't look like a finished preview from build-preview.mjs, or an empty list.
 * The branch is public the moment it's pushed, so a folder of anything else is turned down.
 */
export function previewProblems(dir) {
  let stat;
  try {
    stat = lstatSync(dir);
  } catch {
    return [`${dir} doesn't exist. Build the preview first with npm run preview:pages.`];
  }
  if (!stat.isDirectory()) return [`${dir} isn't a folder.`];
  const { files, problems } = previewFiles(dir);
  // GitHub Pages runs Jekyll on the branch without this file, and Jekyll drops the _astro folder.
  if (!files.includes('.nojekyll')) problems.push('There is no .nojekyll file at the top of the folder, so GitHub Pages would hide the styles and fonts.');
  if (!files.includes('index.html')) problems.push('There is no index.html at the top of the folder, so the preview\'s address would show nothing.');
  if (!files.includes('404.html')) problems.push('There is no 404.html at the top of the folder, which every preview has.');
  const { problem } = previewSource(dir);
  if (problem) problems.push(problem);
  const pages = files.filter((f) => /\.html?$/i.test(f));
  const notPreview = pages.filter((f) => {
    const html = readFileSync(join(dir, f), 'utf8');
    return !html.includes(`content="${PREVIEW_CSP}"`) || !html.includes('class="kit-preview"') || stillActive(html).length > 0;
  });
  if (notPreview.length) problems.push(`These pages weren't made by build-preview.mjs, or were changed after it, since they lack its banner or its switched-off forms and scripts: ${notPreview.slice(0, 5).join(', ')}${notPreview.length > 5 ? ` and ${notPreview.length - 5} more` : ''}.`);
  return problems;
}

function git(args, { cwd = root, env = process.env, input } = {}) {
  const r = spawnSync('git', args, { cwd, env, input, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.error) throw new Error(`Git didn't run (${r.error.code ?? r.error.message}). Install Git, then try again.`);
  return { ok: r.status === 0, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim() };
}

function must(args, opts) {
  const r = git(args, opts);
  if (!r.ok) throw new Error(`git ${args[0]} didn't work:\n${r.err || r.out}`);
  return r.out;
}

/** Makes `dir` the single commit of the gh-pages branch of the repository at `repo`, and returns what changed. */
export function publish(dir, repo = root) {
  const problems = previewProblems(dir);
  if (problems.length) throw new Error(`Nothing was published. ${dir} doesn't look like a finished preview:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  const found = git(['rev-parse', '--git-dir'], { cwd: repo });
  if (!found.ok) throw new Error(`Git can't use the repository at ${repo}, so there is no gh-pages branch to make:\n${found.err}`);
  const ref = `refs/heads/${BRANCH}`;
  // A folder that has gh-pages checked out would suddenly show every file as changed.
  const busy = must(['worktree', 'list', '--porcelain'], { cwd: repo }).split('\n').some((l) => l.trim() === `branch ${ref}`);
  if (busy) throw new Error(`The ${BRANCH} branch is checked out in a working folder (see git worktree list). Switch that folder to another branch first, then run this again.`);

  const { commit: from } = previewSource(dir);
  const main = git(['rev-parse', '--verify', '-q', `${MAIN}^{commit}`], { cwd: repo });
  if (!main.ok) throw new Error(`Nothing was published. This repository has no copy of GitHub's main to check the preview against. Fetch it first with:\n  ${FETCH_MAIN}\nthen run this again.`);
  // Exit 1 means it isn't on main, and 128 that this repository doesn't have the commit at all.
  if (!git(['merge-base', '--is-ancestor', from, main.out], { cwd: repo }).ok) {
    throw new Error(`Nothing was published. The preview was built from commit ${from.slice(0, 12)}, which GitHub's main doesn't have, as last fetched here. The gh-pages branch is public, so it may only name a commit anyone can see there.\n`
      + `Fetch GitHub's main first with:\n  ${FETCH_MAIN}\nIf the commit still isn't on it, check out a commit GitHub's main has, like origin/main, build the preview again, and then publish it.`);
  }

  // The record stays off the branch, whose commit message names the commit instead.
  const files = previewFiles(dir).files.filter((f) => f !== PREVIEW_SOURCE);
  // Each file is stored byte for byte, whatever line-ending, filter or ignore settings this computer or
  // repository has, and a staging list of its own keeps the repository's own staged changes untouched.
  const shas = must(['hash-object', '-w', '--no-filters', '--stdin-paths'], { cwd: repo, input: files.map((f) => join(dir, f)).join('\n') + '\n' }).split('\n');
  if (shas.length !== files.length) throw new Error('Git didn\'t store every file of the preview.');
  const scratch = mkdtempSync(join(tmpdir(), 'publish-preview-'));
  try {
    const env = { ...process.env, GIT_INDEX_FILE: join(scratch, 'index') };
    must(['update-index', '-z', '--add', '--index-info'], { cwd: repo, env, input: files.map((f, i) => `100644 ${shas[i]}\t${f}\0`).join('') });
    const tree = must(['write-tree'], { cwd: repo, env });
    // The time is written in UTC, since a local one would show the time zone of whoever ran this.
    const when = `${Math.floor(Date.now() / 1000)} +0000`;
    const as = { ...process.env, GIT_AUTHOR_NAME: KIT_IDENTITY.name, GIT_AUTHOR_EMAIL: KIT_IDENTITY.email, GIT_COMMITTER_NAME: KIT_IDENTITY.name, GIT_COMMITTER_EMAIL: KIT_IDENTITY.email, GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when };
    // A signature would carry the key of whoever ran this, so a signing setting is turned off for this one commit.
    const commit = must(['commit-tree', '--no-gpg-sign', tree, '-m', `Static preview of the sample site, built from ${from}`], { cwd: repo, env: as });
    const before = git(['rev-parse', '--verify', '-q', ref], { cwd: repo });
    must(['update-ref', '-m', 'publish-preview', ref, commit], { cwd: repo, env: as });
    return { commit, files, replaced: before.ok ? before.out : undefined };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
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
  try {
    const args = process.argv.slice(2);
    if (args.length !== 1 || args[0].startsWith('-')) throw new Error('Usage: node scripts/publish-preview.mjs <preview-folder>, like node scripts/publish-preview.mjs static-preview');
    const dir = resolve(args[0]);
    const { commit, files, replaced } = publish(dir);
    console.log(`The ${BRANCH} branch now holds the ${files.length} files of ${dir}, .nojekyll included, as one commit (${commit.slice(0, 12)}) that names the commit it was built from.`);
    if (replaced) console.log(`It replaced the branch's earlier commit ${replaced.slice(0, 12)}. Git keeps that one for a while if you need it back.`);
    console.log('Your working folder and the branch you\'re on are just as they were. Nothing was pushed.');
    console.log(`\nLook it over, then put it on GitHub with:\n  git push --force origin ${BRANCH}`);
    console.log('The push replaces what GitHub has on that branch, which is how a preview is refreshed.');
  } catch (err) {
    console.error(err?.message ?? err);
    process.exit(1);
  }
}

// Puts a preview made by scripts/build-preview.mjs on this repository's gh-pages branch, for GitHub Pages.
//
//   node scripts/publish-preview.mjs <preview-folder>
//
// The branch gets one commit that holds exactly the folder's files, dotfiles included. Copying the folder by
// hand tends to leave out .nojekyll, and without it GitHub Pages hides the _astro folder, so every page
// loses its styles and fonts. Making the branch in the working folder instead would carry the whole source
// onto it. So the commit is made straight in Git's own store, and the working folder, its staged changes
// and the branch you're on stay exactly as they were. Nothing is pushed. The command to push is printed.
import { spawnSync } from 'node:child_process';
import { lstatSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PREVIEW_CSP, stillActive } from './build-preview.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
export const BRANCH = 'gh-pages';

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

  const { files } = previewFiles(dir);
  // Each file is stored byte for byte, whatever line-ending, filter or ignore settings this computer or
  // repository has, and a staging list of its own keeps the repository's own staged changes untouched.
  const shas = must(['hash-object', '-w', '--no-filters', '--stdin-paths'], { cwd: repo, input: files.map((f) => join(dir, f)).join('\n') + '\n' }).split('\n');
  if (shas.length !== files.length) throw new Error('Git didn\'t store every file of the preview.');
  const scratch = mkdtempSync(join(tmpdir(), 'publish-preview-'));
  try {
    const env = { ...process.env, GIT_INDEX_FILE: join(scratch, 'index') };
    must(['update-index', '-z', '--add', '--index-info'], { cwd: repo, env, input: files.map((f, i) => `100644 ${shas[i]}\t${f}\0`).join('') });
    const tree = must(['write-tree'], { cwd: repo, env });
    const from = git(['rev-parse', '--short', 'HEAD'], { cwd: repo });
    const message = `Static preview of the sample site${from.ok ? `, built from ${from.out}` : ''}`;
    const commit = must(['commit-tree', tree, '-m', message], { cwd: repo });
    const before = git(['rev-parse', '--verify', '-q', ref], { cwd: repo });
    must(['update-ref', '-m', 'publish-preview', ref, commit], { cwd: repo });
    return { commit, files, replaced: before.ok ? before.out : undefined };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 1 || args[0].startsWith('-')) throw new Error('Usage: node scripts/publish-preview.mjs <preview-folder>, like node scripts/publish-preview.mjs static-preview');
    const dir = resolve(args[0]);
    const { commit, files, replaced } = publish(dir);
    console.log(`The ${BRANCH} branch now holds the ${files.length} files of ${dir}, .nojekyll included, as one commit (${commit.slice(0, 12)}).`);
    if (replaced) console.log(`It replaced the branch's earlier commit ${replaced.slice(0, 12)}. Git keeps that one for a while if you need it back.`);
    console.log('Your working folder and the branch you\'re on are just as they were. Nothing was pushed.');
    console.log(`\nLook it over, then put it on GitHub with:\n  git push --force origin ${BRANCH}`);
    console.log('The push replaces what GitHub has on that branch, which is how a preview is refreshed.');
  } catch (err) {
    console.error(err?.message ?? err);
    process.exit(1);
  }
}

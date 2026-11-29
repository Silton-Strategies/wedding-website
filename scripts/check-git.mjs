// `npm test` runs this first. Most of the kit's tests make throwaway Git folders, so in a terminal with no
// Git that runs, as when only GitHub Desktop's own Git is installed, over a hundred of them fail with errors
// like "spawnSync git ENOENT", and the site looks broken when it isn't. This stops the run once instead, and
// says what to do. The tests leave out the computer's own Git settings (test/support/register.mjs), so this
// does too, and a broken settings file there doesn't stop them.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const git = spawnSync('git', ['--version'], {
  encoding: 'utf8',
  timeout: 15000,
  env: { ...process.env, GIT_CONFIG_GLOBAL: fileURLToPath(new URL('../test/support/no-git-settings.gitconfig', import.meta.url)), GIT_CONFIG_NOSYSTEM: '1' },
});
if (git.error || git.status !== 0) {
  const said = `${git.stderr ?? ''}\n${git.stdout ?? ''}`.split('\n').map((l) => l.trim()).find(Boolean);
  const why = git.error?.code === 'ENOENT'
    ? 'Git isn\'t installed for this terminal. GitHub Desktop keeps its own Git, which a terminal can\'t use.'
    : `Git is installed but can't run here${said ? ` (Git said: "${said.replace(/[.\s]+$/, '')}")` : ''}.`;
  console.error(`The kit's tests didn't run, because they need Git. ${why} Install Git from git-scm.com, or on a Mac run xcode-select --install and finish the install it opens. Then close this terminal, open a new one in this folder and run the tests again (START-HERE.md, step 7). Nothing is wrong with the site itself, and Cloudflare's own build has Git.`);
  process.exit(1);
}

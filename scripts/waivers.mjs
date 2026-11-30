// The deploy check reads these from the environment (scripts/check-config.mjs), and `npm run deploy` then runs
// the kit's own tests with whatever the host typed still set. The tests strip every one of them
// (test/support/register.mjs and site-copy.mjs) from this one list, so a new way past a stop can't leave the
// tests failing on the very deploy it was made for.

/** Each variable that passes one deploy stop on purpose, named in that stop's message, and the check it turns off (guides/01-setup.md). */
export function deployWaivers(liveBranch) {
  return {
    REPO_PRIVATE_CONFIRMED: 'the check that GitHub says the repository is private',
    DEPLOY_OUTSIDE_MAIN: 'the checks that this folder is on main with every change committed',
    DEPLOY_FROM_COMPUTER: `the check that the site doesn't publish from the ${liveBranch} branch on Cloudflare`,
    EXISTING_NAME_CONFIRMED: 'the check that no database or Worker in the Cloudflare account already has this site\'s name',
    KEEP_SAMPLE_WORDS: 'the check for the sample\'s made-up names and places',
    ALLOW_UNKNOWN_BRANCH: `the check that Cloudflare says the build is for the ${liveBranch} branch`,
    ALLOW_LIVE_NOT_ON_MAIN: `the check that the ${liveBranch} branch holds only what main holds`,
  };
}

/**
 * Every variable that changes what the deploy check does: the ways past a stop above, Cloudflare's and
 * Wrangler's own, which say where a build runs or carry an account's token, and the ones other hosting
 * services set, on which the check stops every build. Windows reads a variable's
 * name in any case, so set deploy_from_computer=1 there turns its check off too.
 */
export const DEPLOY_CHECK_VARIABLE = new RegExp(`^(?:WORKERS_CI|WRANGLER_|CLOUDFLARE_|CF_PAGES$|NETLIFY$|VERCEL$|(?:${Object.keys(deployWaivers('')).join('|')})$)`, 'i');

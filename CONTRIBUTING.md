# Contributing

Thank you for wanting to make this kit better. Most people who use it are planning a family event, not writing software, so the most helpful changes make it clearer, kinder or safer for them. You don't have to be a programmer to help. A note about a confusing step is just as welcome as a code change. Everyone who takes part follows our [Code of Conduct](CODE_OF_CONDUCT.md).

## Suggest a change or report a problem

Open an issue on the kit's own GitHub page, [brit-mitzvah-website](https://github.com/Silton-Strategies/brit-mitzvah-website) or [wedding-website](https://github.com/Silton-Strategies/wedding-website), not on your own copy. Select the **Issues** tab, then **New issue**, and pick a template: a bug report, a feature request, or a question when the guides don't answer it. Say what you were trying to do, what you expected, and what happened instead. A screenshot helps, as long as it shows no real guest's details.

**Never paste real guest names, emails, addresses, personal links or passwords** into an issue or pull request. Issues are public. Use made-up examples instead.

If you found a security problem, please don't open a public issue. Follow [SECURITY.md](SECURITY.md) instead.

## Send a pull request

A pull request is a proposed change that the maintainers can look at and accept.

1. Fork the kit's repository on GitHub, or ask your AI assistant to do it for you. A fork is a public copy made only for sending changes back to the kit. Never build your own event site in a fork, because anyone can read it. A family's site starts from **Use this template**, as a private repository (START-HERE.md, step 1).
2. Make your change on a new branch.
3. Run the checks below.
4. Open a pull request. Say what you changed and why, in plain words.

You can send a change to either kit. Both run the same engine, so a fix to the code, the checks, the tests or the guides belongs in both, and the maintainers bring it over to the other kit for you ([How the two kits are made](#how-the-two-kits-are-made)). Only the sample event itself differs between them.

Small, focused changes are easiest to review. If you're planning something big, open an issue first so we can talk it over.

**Paste this to your AI assistant:**

```text
I'd like to suggest a change to an open source event website kit.
The change: (describe it)
Please read AGENTS.md and CONTRIBUTING.md, make the change on a new branch
in my fork, run npm run build and npm run check, and draft a pull request
description in plain words. Show me the draft before you open it.
```

## Keep it private, always

This kit exists to keep guests' details safe, so contributions follow the same rules as everyone's own site.

- **No real guest data, ever.** No real names, emails, phone numbers or home addresses in code, docs, tests, screenshots, issues, commit messages or pull requests.
- **Use made-up examples.** Use `example.com` for email addresses and phone numbers from 555-0100 to 555-0199, in North American shapes. These are set aside for examples and never reach a real person. For a number abroad, use London's 020 7946 0xxx. The privacy check flags any other email (only addresses at `example.com`, `example.org` or `example.net`, and `noreply@`, `no-reply@` and `git@` addresses, pass), any US phone number with or without separators, any number written with a `+`, or with `00` or `011` in its place, and any number written at home that starts with 0 and has its digit groups split by a space, dot or dash, like a London number written as 020 and two groups of four digits, in any file Git tracks, and any spreadsheet file except the made-up demo guest list, `src/demo/guests.csv`. A home number written as one run of digits with no marks between them, like `02079460123`, isn't caught, so look for those yourself.
- **Every page stays behind the sign-in.** Don't add public pages or put files in `public/` other than fonts, styles and ornaments.
- **Keep text readable.** Color pairs must meet WCAG AA contrast: at least 4.5 to 1 for normal text, and 3 to 1 for large titles, field borders and focus rings.

## Run the checks

```sh
npm ci
npm run build
npm run check
npm run check:dev
```

`npm run build` catches mistakes in the event settings and pages. Run `npm run check` after it, because it reads the built site. It makes sure nothing private would be served as a public file, no spreadsheet or contact details are in the repository, photos are small enough, every theme's colors are easy to read, and the tests pass. `npm run check:dev` starts the local test server on a temporary copy of the site, signs in as a guest with a made-up password, opens the home page and one page from `content/pages`, and stops it. It never reads your own `.dev.vars`. The same build and checks run on GitHub on every pull request and every push to `main`. In a family's copy, GitHub's own **Merge pull request** commit is skipped, because its pull request already checked it, and each run has 25 minutes. The kit's own two repositories check every push to `main`, merges too, and a later merge never cancels an earlier one's run, because two pull requests that each passed alone can break `main` together. There, the Linux `check` job has 45 minutes, runs the suite again inside all 9 sample site shapes, and builds the read-only preview and throws it away. The `windows` jobs have 75 minutes and build 2 of the 9 shapes. `windows` and `macos` run the newest LTS Node, `windows-node-version` and `macos-node-version` run the version in `.node-version`, and `windows-node-22` runs the oldest Node 22 that `package.json` allows. The `newest-lts` and `node-22` jobs run the tests on Linux with those same two versions, and every job also runs `npm run check:dev`. On a pull request into `live` in a family's copy, the `check` job also warns when the site still holds the sample, which Cloudflare refuses to publish. The kit's own two repositories run all of them once a week too, even with no push, and a family's copy skips that weekly run. A push to `live` isn't checked there, because Cloudflare runs the tests before it publishes. On a fork they end with a red X for the public repository, which is expected.

The suite inside the 9 sample site shapes runs only in GitHub's check in the kit's own repositories, so on your computer, in a fork or a clone of the kit itself, `npm test` skips it and finishes in a few minutes. So do the tests of the kit's own docs and GitHub check, which a family's copy may rewrite or delete. Your pull request then runs them all on GitHub, which takes about 20 minutes. To run it at home first, run `GITHUB_REPOSITORY=Silton-Strategies/brit-mitzvah-website npm test`, or the same with `wedding-website`, on a Mac or Linux.

To try the site on your computer, copy `.dev.vars.example` to `.dev.vars`, replace both sample passwords with made-up ones of your own (the site refuses the sample values), and run `npm run dev`. Stop it with Ctrl+C, or with `npx astro dev stop` if it runs in the background. Set `DEMO_MODE="true"` in `.dev.vars` to fill it with made-up guests. Demo mode needs a local database that has never run as a real site. If it refuses, delete the `.wrangler/state` folder, which holds only your local test data. The same goes for a local database first used under another Worker `name`. `npm run smoke` checks a site running on your computer from start to finish. After `npm run build`, `npm test` also starts the built site on a copy, the way Cloudflare runs it, with its own empty database and made-up passwords. It checks that a guest can sign in there, and in the kit itself it runs `npm run smoke` against it too. It skips that when the build is older than the site's files.

## For maintainers

These steps are only for the people who look after the kit's two public repositories. Never follow them in a family's own copy of the kit.

- **Repository settings.** In each repository, check **Template repository** under **Settings**, **General**. Under **Settings**, **Advanced Security** (or **Code security**), turn on **Private vulnerability reporting**, then **Dependabot alerts**, and then **Dependabot security updates**. GitHub keeps the security updates switched off until Dependabot alerts are on, and keeps the **Dependency graph** on for every public repository. The kit carries no `dependabot.yml`, because every family's copy would inherit it and get update pull requests of its own.
- **Dependabot pull requests are signals only.** Review one like any other change, then don't merge it in the kit's repository. Make the fix in the engine, bump the version, add a CHANGELOG entry under **Security fixes**, release it in both kits, and close the pull request. Merged in one kit alone, it would make the two kits drift apart, and families would never hear about it, because the update prompt goes by the CHANGELOG.
- **The GitHub check.** `.github/workflows/check.yml` fails on any public repository except the kit's two own repositories, so a family copy made public by mistake shows a red X, and so does a contributor's fork. Its Windows, macOS, newest LTS Node and Node 22 jobs, and its weekly run, happen only in the kit's own two repositories. A family's copy shows those jobs as skipped, and GitHub counts a skipped job as passed. The two names are written in the file, so update them if the repositories move. In the kit's own two repositories, it also fails while `README.md` still has a `DEMO_LINK` or `DEMO_LINK_WEDDING` placeholder where a preview's address belongs. A family's copy skips that step.
- **Releases.** Bump `"version"` in `package.json` with each change families should take, and add its entry at the top of `CHANGELOG.md`: security fixes first, then other fixes, then new things, plus **What you need to do** when a family has a step of their own, like a new Cloudflare setting. A number names one state of the code. Once a version is on GitHub's `main`, a copy may already hold it, so a later change families should take gets a new number, even when the earlier one was never tagged. Then release it in both repositories, in the order under **Release steps** below. Families are asked to watch Releases (SECURITY.md), so a Release is how a fix reaches them. Publish a security problem as a GitHub Security Advisory once it's fixed and released. The update prompt in START-HERE reads the newest GitHub Release, and its `CHANGELOG.md` from the version in a family's `package.json` on. **Use this template** copies `main` as it is, so merge into `main` only what's ready to release, and release it soon after, so a new copy's `package.json` version matches what it holds. Before each release, move `actions/checkout` and `actions/setup-node` in `check.yml` to their newest releases, pinned by full SHA. Refresh the dependencies too: run `npm update`, then `npm audit`, fix anything it reports, run the checks in both kits, and commit the new `package-lock.json`.
- **Release steps, in this order.** Do each step in both kits' repositories before the next one, so nothing reaches families before it's known to pass:
  1. **Prepare it.** In the engine, bump the version, write the CHANGELOG entry, and move the actions and refresh the dependencies as above. If the version before it reached `main`, make sure its commits are in the table at the end of CHANGELOG.md. Bring the change into each kit's repository, then run `npm run build`, `npm run check` and `npm run check:dev` in each kit's folder.
  2. **Open the release's pull request into `main`,** from a branch named `release-check`, and wait until its **Check** run on GitHub's **Actions** tab finishes with every job passed, Windows and macOS included. In the kit's own two repositories, a push to `release-check` runs all 8 jobs (`check`, `windows`, `windows-node-version`, `windows-node-22`, `macos`, `macos-node-version`, `newest-lts` and `node-22`), and a family's copy skips every job there. A release that doesn't go through a pull request is pushed to `release-check` first, and `main` is moved only to that exact commit, once all 8 jobs of that push's run have passed, because **Use this template** copies `main` the moment it moves.
  3. **Run the Cloudflare canary** on the pull request's newest commit, as **Before a release, try it on a real Cloudflare build** says below, and write each result in the pull request. If any step goes differently, fix the kit, push the fix to the pull request, and go back to step 2.
  4. **Merge the pull request** with a merge commit. The ruleset on `main` requires the branch to be up to date first, so the merge holds the same files the checks and the canary tried. Wait until the **Check** run of that push to `main` also finishes with every job passed.
  5. **Tag that commit and publish the Release.** Tag the merge commit on GitHub's `main` (like `v1.1.0`) and publish a GitHub Release with the version's notes from CHANGELOG.md. The simplest way is to make the tag on GitHub while publishing the Release, with **Choose a tag**, a new tag name, and `main` as the target. From a terminal, run `git fetch origin main` and tag `origin/main`, never a local commit GitHub doesn't have, because pushing a tag uploads every commit behind it, and the tag ruleset then keeps those commits public.
  6. **Publish the previews last,** built from that same commit, as [The static previews](#the-static-previews) says. A preview goes live as soon as it's pushed, so publish it only once that commit's checks have all passed.
  7. **Publish a security problem** the release fixes as a GitHub Security Advisory.

### How the two kits are made

The bar or bat mitzvah kit and the wedding kit share one engine. The maintainers keep the engine and the two samples side by side, and each kit's repository is the engine with that kit's sample laid on top.

- **Each kit's own files** are `README.md`, `event.config.ts`, the pages in `content/pages/` and the made-up demo guest list `src/demo/guests.csv`. Change these in one kit only. A change to a part the two READMEs share goes into both by hand.
- **Everything else is shared**: `src`, `scripts`, `test`, `public`, `guides`, `content/photos`, the docs (START-HERE, AGENTS, CONTRIBUTING, SECURITY, CODE_OF_CONDUCT and CHANGELOG), `package.json` (all but its `repository`, `homepage` and `bugs` addresses, which `build-variants.sh` sets to each kit's own repository), `package-lock.json`, `astro.config.mjs`, `wrangler.jsonc`, `.gitignore`, `.node-version`, `.dev.vars.example` and `.github`. Make a change to these in the engine, never in one kit's repository alone, and release it in both kits together with the same version number. A pull request to a shared file in either kit is brought into the engine first, then into both kits. This list is for the maintainers. What a family's update may copy into their own copy is a different, shorter list, kept in one place: AGENTS.md, "Updating from the kit". Change that list there, never here.
- **Words that name the event,** like "bar or bat mitzvah" or "wedding", come from `event.config.ts`, so shared files stay neutral and work for both.
- **One test looks at both samples.** In `test/sample-check.test.mjs`, the test "both kits' untouched samples are caught" reads a `variants` folder beside the engine, with one folder per kit holding its own files. It runs only in the maintainers' workspace and is skipped in a kit's repository, which holds one sample that the other tests already cover.
- **Before a release,** run `npm run build`, `npm run check` and `npm run check:dev` in each kit's folder, not only in the engine, because each sample builds and checks on its own.
- **Before a release, try it on a real Cloudflare build.** Path A's stops read things only Cloudflare's build has: the build command as it was typed, the `WORKERS_CI_*` variables, the entry that only `npm test` removes, and the build's own clone of the repository, which has to read GitHub's `main` and `live`. The tests can only imitate those, so a change on Cloudflare's side would reach every family unseen. Keep one private canary copy of each kit, made with **Use this template** on a maintainer's own GitHub account and connected to Workers Builds on that maintainer's own Cloudflare account, set up as START-HERE's Path A says, with made-up passwords and no real guests. Before the release's pull request is merged, merge that pull request's newest commit into the canary's `main`, then run each of these and read each build's log:
  1. A build of `main` stops before publishing, with the message that only `live` publishes.
  2. Merging `main` into `live` with a pull request publishes the site.
  3. A commit made straight to `live` stops before publishing, and its log doesn't say "GitHub's main couldn't be read".
  4. With the **Build command** set to `npm run build` alone, a build of `live` stops before publishing. Set it back to `npm run build && npm test` afterwards.
  5. With the **Deploy command** set to `npx wrangler versions upload`, a build of `live` uploads a version and doesn't deploy it. Set it back to `npx wrangler deploy` afterwards.

  Write each result in the release's pull request. If any of them goes differently, fix the kit before tagging. If step 3 shows that warning, Cloudflare's clone can't read GitHub, so the check that `live` holds only what `main` holds can only warn for every family. Keep START-HERE's step 8A-3 saying so plainly, and say it in the release notes too.

### Before the repositories go public

The repositories' owner does every step below on GitHub, in both repositories, before the kits are announced anywhere. No file in the kit can tag a release, publish one or turn on a ruleset, and a change to these files doesn't do it either. Until a Release exists, the update prompt stops and families who watch Releases hear nothing, and until the rulesets are active, a direct push can reach the `main` that **Use this template** copies.

Check each repository as an outsider would. Use a private window, signed out of GitHub, except where a line says to sign in as an account that isn't a member of the organization:

- [ ] **Template repository** is checked, and the **Use this template** button shows.
- [ ] Signed out, the security policy page (`/security/policy`) opens and shows SECURITY.md.
- [ ] Signed in as an account that isn't a member of the organization, the **Security** tab's **Report a vulnerability** button opens the private report form. That shows **Private vulnerability reporting** is on. CODE_OF_CONDUCT.md sends conduct reports to that same form, so without it nobody has a private way to reach the maintainers.
- [ ] Each kit's preview is published on its `gh-pages` branch, built from the tagged commit after its checks all passed, opens at the address in the README, and shows only the made-up sample ([The static previews](#the-static-previews)).
- [ ] `.nojekyll` is at the root of `gh-pages`, and the preview loads its styles.
- [ ] The history holds only commits meant to be public.
- [ ] The newest version in CHANGELOG.md, the same as `"version"` in `package.json`, is tagged (like `v1.0.2`) on a commit that is already on GitHub's `main`, and a GitHub Release with its notes from CHANGELOG.md is published, in both repositories, so families who watch Releases see one, and the update prompt has a release to read. Tag only a commit whose **Check** run on GitHub's **Actions** tab finished with every job passed, Windows and macOS included. A run that is still in progress, or one with a failed job, doesn't count. A version that reached `main` and was never tagged keeps its commits in the table at the end of CHANGELOG.md, so a copy made from it still has a starting point.
- [ ] The repository's **About** box, on its front page, has a short description, the kit's preview address under **Website**, and topics (the gear beside **About**, where **Use your GitHub Pages website** fills in the address), like `event-website`, `rsvp`, `cloudflare-workers` and `wedding` or `bar-mitzvah`. A stranger who arrives from a search sees what the kit is and where to try it.

Then, signed in as an owner, check each repository's settings. **Use this template** and every family's update read these repositories, so a change pushed to them reaches families:

- [ ] A branch ruleset on `main` (**Settings**, **Rules**, **Rulesets**). Make one if there isn't one, with **New ruleset**, then **New branch ruleset**, and **Add target**, **Include default branch**, and set its **Enforcement status** to **Active**. Give it **Require a pull request before merging**, **Require status checks to pass** with the checks `check`, `windows`, `windows-node-version`, `windows-node-22`, `macos`, `macos-node-version`, `newest-lts` and `node-22`, which are every job in `.github/workflows/check.yml`, and with **Require branches to be up to date before merging** checked, **Block force pushes** and **Restrict deletions**. Leave its bypass list empty, or set each bypass to **For pull requests only**, so no one can push to `main` directly. GitHub offers a check by name only once it has run in the repository, so add the checks after one pull request's run, and type any name that isn't offered. Two pull requests that each pass against an older `main` can still break it together, and **Use this template** copies `main` as it is.
- [ ] Every change, a release included, reaches `main` through a pull request whose checks passed. Look at `main`'s recent history on GitHub: a commit there that no pull request merged means the ruleset isn't stopping direct pushes yet.
- [ ] A tag ruleset on `v*`, active, with **Restrict updates**, **Restrict deletions** and **Block force pushes**, so a released version can't be moved or removed. Make it with **New ruleset**, then **New tag ruleset**, and **Add target**, **Include by pattern**, `v*`. Leave **Restrict creations** unchecked, or the owner can't tag a release either.
- [ ] The organization requires two-factor sign-in for every member (the organization's **Settings**, **Authentication security**, **Require two-factor authentication for everyone**).
- [ ] **Dependabot alerts** are on (**Settings**, **Advanced Security**, or **Code security**). GitHub keeps the **Dependency graph** on for every public repository, so it has no switch there.
- [ ] **Dependabot security updates** are on. GitHub greys this out until Dependabot alerts are on.
- [ ] **Secret scanning** and its **Push protection** are on (**Settings**, **Advanced Security**, or **Code security**). GitHub turns secret scanning on by itself for a public repository, so check **Push protection** in particular.
- [ ] Workflows from outside contributors' forks wait for a maintainer's approval (**Settings**, **Actions**, **General**, **Require approval for all external contributors**, the strictest choice under the approval for fork pull request workflows).
- [ ] GitHub Pages publishes from the `gh-pages` branch, from its root folder (**Settings**, **Pages**, **Deploy from a branch**).
- [ ] No branches other than `main` and `gh-pages`, and no issues or pull requests, are left over from before the repository went public.
- [ ] The commit you tag passed all five steps of the Cloudflare canary run (**Before a release, try it on a real Cloudflare build**, above), or is the merge of the pull request whose newest commit did, with each result written in that pull request.
- **Cloudflare.** The kit's own repositories have no Cloudflare site. Never connect Workers Builds to them, and never put demo settings in the kit's `wrangler.jsonc`, because every family's copy starts from that file. The only Cloudflare site is the private canary copy, on a maintainer's own accounts.

### The static previews

Each kit's README links to a preview of that kit, built from its sample event with made-up guests. A preview is a read-only set of plain pages on GitHub Pages, with no Cloudflare site behind it. It shows the sign-in page, the help and contact page, one household's personal invitation and reply form, the guest pages with their events and calendar files, and the hosts' **Replies**, **Guest list** and **Settings** pages. Every page opens with a banner that says it's a preview with made-up guests. Every form is switched off and every script is removed, so nobody can sign in, reply, upload or change anything there, nothing typed is sent anywhere, and the sign-in page's **Enter** just opens the guest pages. A visitor can still open and save the calendar files for the demo household's events, the photos, the site icon and the **Guest list** page's sheet template, which has made-up `example.com` rows, and the wedding preview's home and RSVP pages link the hosts' made-up `hosts@example.com`, which opens a visitor's own mail app. Neither preview has a phone link. All of them hold only the sample's made-up details. The hosts' downloads, like the guest list and the personal links, aren't in the preview. It lives on the `gh-pages` branch, not on `main`. **Use this template** copies only `main` unless someone ticks **Include all branches**, so a family's copy starts without it.

To publish a preview, or refresh it after a release, build it in that kit's repository, after `npm ci`, from a commit that is already on GitHub's `main` and whose **Check** run finished with every job passed, for example after resetting local `main` to `origin/main`. A preview is public the moment it's pushed, so don't publish one while that run is still going. A preview built from any other commit can't be published. The build refuses with "Nothing was built…" while Git shows any change that isn't committed, or any new file that isn't ignored. It names up to 5 of them and suggests committing them or running `git stash -u`. It also refuses outside a Git repository or before the first commit. `npm run preview:pages -- --allow-uncommitted` builds anyway, only for a look on your own computer, and that preview can't be published. The pages are built for the address GitHub Pages serves them at, which for these repositories is `/<repository name>/`. Without `--base`, the script takes that name from `GITHUB_REPOSITORY` or the `origin` remote, gives a repository named `<owner>.github.io` the address `/`, and stops and asks for `--base` when it finds no repository. A `--base` you give always wins, so this works in either kit:

```sh
npm run preview:pages -- --base /brit-mitzvah-website/
npm run preview:pages -- --base /wedding-website/
```

Run the one for the kit you're in. It runs `node scripts/build-preview.mjs static-preview`, which writes the preview to the `static-preview` folder, along with `.preview-source.json`, which names the commit it was built from. Git ignores that folder. Before you publish, look through the folder to be sure it holds only the sample's made-up names and nothing from a real event.

Then fetch GitHub's `main`, put the folder on the `gh-pages` branch, look over what the script reports, and push that branch:

```sh
git fetch origin +main:refs/remotes/origin/main
npm run preview:publish
git push --force origin gh-pages
```

`npm run preview:publish` runs `node scripts/publish-preview.mjs static-preview`, which makes `gh-pages` hold exactly the folder's files, dotfiles included, as a single commit. Only `.preview-source.json` stays off the branch. The commit's message is "Static preview of the sample site, built from" and the full id of the commit the preview was built from. The commit is made as "Event site kit" `<noreply@event-site-kit.invalid>`, with a UTC time and no signature, so no maintainer's own name or email reaches the public branch. It makes that commit straight in Git's own store, so your working folder, its staged changes and the branch you're on stay as they were, and it pushes nothing. It refuses a folder that isn't a finished preview from `build-preview.mjs`, and it refuses one with no `.nojekyll` at its top. That empty file must be at the root of `gh-pages`. Without it, GitHub Pages runs Jekyll on the branch, and Jekyll hides the `_astro` folder that holds every style and font, so the preview shows plain, unstyled pages. The script also refuses, with "Nothing was published…", when there's no fetched copy of GitHub's `main`, when the preview's commit isn't on it, or when the preview was built with `--allow-uncommitted`. If `gh-pages` is checked out in a working folder (see `git worktree list`), switch that folder to another branch first. Each publish replaces the branch's earlier commit, so the push needs `--force`. It replaces what GitHub has on `gh-pages`, which is how a preview is refreshed, and it reaches no other branch.

Publish the preview only this way. Each of these common ways breaks it:

- `cp -r static-preview/* …` leaves out `.nojekyll`, because the shell's `*` skips names that start with a dot.
- `npx gh-pages -d static-preview` leaves out `.nojekyll` too, unless it's given `--dotfiles`.
- Dragging the files onto GitHub's web page to upload them can leave out `.nojekyll`.
- `git checkout --orphan gh-pages` in your working folder starts the branch with the kit's whole source staged, so the source would be published too.

After the push, open the preview's address and check that its pages have the theme's colors and fonts. GitHub Pages can take a few minutes to show a new push.

The script builds and runs a throwaway copy of the site in demo mode, so it never reads `.dev.vars` and never changes `dist`, `.wrangler` or the local database. It needs Node.js 22.23.4 or newer and the kit's installed packages, and no Cloudflare account. It refuses to run unless `event.config.ts` and every page still have `sample: true`, the sample's made-up places are still there, and `src/demo/guests.csv` holds only addresses that can never reach anyone and 555-01xx numbers, which may have `+1` and an area code before them. Those addresses are at `example.com`, `example.org` or `example.net`, or any name under them, or at any name ending in `.example`, `.invalid`, `.test` or `.localhost`, the endings set aside for examples and testing. It also stops when a saved page holds any other email address. So it can't publish a family's real site, and families never need it. Their site goes to their own Cloudflare account, as START-HERE.md says.

## Writing style

Docs and messages on the site are written for people who aren't technical. Use plain words, short sentences and US spelling. Explain any technical term in one line the first time it appears. Describe how things work now, not how they used to work.

## License

This kit is MIT licensed. By sending a contribution, you agree that it's shared under the same [MIT License](LICENSE).

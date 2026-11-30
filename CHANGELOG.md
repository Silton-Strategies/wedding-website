# Changelog

Every version of the kit is listed here, newest first. Within each version, security fixes come first, then other fixes, then new things. Your copy's version is the `"version"` in its `package.json`. To bring a newer version into your copy, paste the update prompt in [START-HERE.md](START-HERE.md#after-launch) to your AI assistant. Take the prompt from the kit's own START-HERE.md, as it is in the kit's newest GitHub Release, because the one in an older copy may be older too. It reads this file as it is in that release and starts from your version.

The wedding kit and the bar or bat mitzvah kit share the same engine, so each version comes out for both at once, with the same number.

When a version changes something you have to do yourself, like a new setting in Cloudflare, its entry says so under **What you need to do**.

## 1.0.1

Fixes for copies made from the kit before this version. Each of those copies says 1.0.0 in its `package.json`, whatever day it was made, because the kit's main branch kept that number while these fixes went in. So if your copy says 1.0.0, take this update. The update prompt compares your files with this version one by one, so it works whichever day you made your copy.

**If your copy says 1.0.0, paste the update prompt from the kit, not from your copy.** Open START-HERE.md on the kit's GitHub page, as it is in this release, and copy the prompt under **After launch** from there. A 1.0.0 copy holds an older prompt. It compares with the kit's main branch instead of a release, and it copies only some folders. It leaves out `package-lock.json`, the `test` folder, `guides`, `astro.config.mjs` and `.node-version`, which have to come along. Without them, Cloudflare's build stops with "package.json and package-lock.json are not in sync", or the new scripts run against the old tests, and the fixes below never go live. This version also drops the Cormorant Garamond and Lexend fonts, which the Art deco theme used in 1.0.0. If a theme you made yourself uses either one, ask your assistant to add its font package back after the update.

### Security fixes

- **The guest password has a cap across everyone.** Before, each visitor's wrong tries were capped, but a stranger using many addresses could keep guessing all day. Now every door also has a cap shared by everyone, and each try is counted in one step before the password is compared, so tries sent at the same moment can't slip past a cap.
- **Plain `http://` visits go to `https://` first.** On your own web address, a visit typed without `https://`, or from an `http://` link on a printed card, is sent to the secure address before anyone types a password or opens a personal link.
- **A form sent from another website is refused.** A trick page elsewhere can't send a reply or an admin action to your site in a signed-in guest's or host's name.
- **Admin pages need the admin sign-in however their address is written,** with odd capital letters or encoded characters included.
- **The test door that `npm run smoke` uses answers only on your own computer,** never on the live site.
- **A site refuses a database that belongs to another site,** and a real site and a demo never share one. A database id copied from an earlier event, or a reused site name, can no longer open that event's guest list or make its old personal links work.
- **The sample passwords count as not set.** The demo's passwords and the ones in `.dev.vars.example` are printed in the kit's public repositories, so a site that uses one stays closed until you set your own.
- **The admin password needs at least 16 characters,** up from 12.
- **The guest list import keeps each guest's details with that guest.** A family row, or a `household_id` reused for new people, could hand one household's answers, note or personal link to someone else. The import now stops or starts that household over, and the preview says so.
- **Personal link codes and guests' email addresses are taken out of the error lines the site writes to Cloudflare's logs.** A signed-in browser also keeps a photo for an hour instead of a week, and signing out clears the photos that browser kept.
- **The privacy check catches more.** Phone numbers written with `+`, `00` or `011`, numbers written at home with a leading 0 and their digits split by a space, dot, slash or dash, numbers typed in wide or Arabic digits, documents, zip files, saved emails and contact cards, UTF-16 text, a file named like a picture that isn't one, a drawing in `public/` with words in it, a note for the hosts on a page that is missing its closing `-->`, and photos that still hold hidden details like their location. A spreadsheet that is already committed is named with a warning that it stays in the history.
- **Deploys check more before anything goes online.** Every deploy runs the kit's tests, and stops when your repository is public or a fork, when the sample's made-up text is still there, or when a draft could go live. On Path A, only a branch named `live` publishes.

### Other fixes

- Many fixes to the guest list import, replies and the admin counts, so that an import that stops partway, a household of one, a family listed by size, children, removed households and phones saved by Excel are all handled the way the preview says.
- Clearer messages when a setup step goes wrong, and guides that match what the site does.

### New things

- **Sign everyone out** and a contact setting, **How guests can reach you**, on the admin **Settings** page.
- A fifth theme, Sea glass.

### What you need to do

- **On Path A, publish from a `live` branch.** Make a branch named `live` from main on GitHub. In the Cloudflare dashboard, open your Worker, then **Settings**, **Build**. Set the **Build command** to `npm run build && npm test`, and under **Branch control** set the production branch to `live`. Until you do, a build publishes nothing and its log says what to change ([START-HERE.md, step 8A](START-HERE.md#step-8-path-a-put-it-online-from-the-browser)).
- **On Path B, install Git** from git-scm.com, even if you use GitHub Desktop. Each deploy now uses it to check that your folder matches your copy on GitHub.
- **Check your two passwords.** If `ADMIN_PASSWORD` is shorter than 16 characters, or either password is one of the kit's sample ones, the site keeps that door closed until you change it in Cloudflare ([guide 1](guides/01-setup.md), step 5).
- **On your own web address, turn on Always Use HTTPS** in Cloudflare too ([guide 1](guides/01-setup.md#optional-your-own-web-address)).
- Your guest list and replies stay as they are. The database brings its own tables up to date the first time the new version runs.

## 1.0.0

The first version.

### Security fixes

None. This is the first version.

### What the kit does

- A private event website on Cloudflare Workers, with the guest list and replies kept in a Cloudflare D1 database and never in the repository.
- Every page behind a sign-in: a shared guest password, a personal link for each household, and an admin password for the hosts. Strangers see only a neutral sign-in page.
- Events that each household sees only when it's invited, with private home addresses typed on the admin page.
- An RSVP page for each household, and an optional open RSVP for one public event through the guest password.
- An admin area with reply counts, the guest list import from a spreadsheet, new personal links, lists to download, and **Delete everything** for after the event.
- Pages written as plain text files, four themes, add to calendar, maps and an optional livestream link.
- Checks with every build that stop on an email address or phone number in the repository's text files, on a photo or page left in `public/`, and on a Worker whose database has another name. A deploy also stops while the Worker still has the sample's name, `my-event-site`. 1.0.0 doesn't check whether the repository is public or a fork, whether the sample's own text is still there, or which branch goes live. Those checks came in 1.0.1.

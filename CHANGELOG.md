# Changelog

Every version of the kit is listed here, newest first. Within each version, security fixes come first, then other fixes, then new things. Your copy's version is the `"version"` in its `package.json`. To bring a newer version into your copy, paste the update prompt in [START-HERE.md](START-HERE.md#after-launch) to your AI assistant. Take the prompt from the kit's own START-HERE.md, as it is in the kit's newest GitHub Release, because the one in an older copy may be older too. It reads this file as it is in that release and starts from your version.

The wedding kit and the bar or bat mitzvah kit share the same engine, so each version comes out for both at once, with the same number.

When a version changes something you have to do yourself, like a new setting in Cloudflare, its entry says so under **What you need to do**.

## 1.0.3

Fixes for copies that say 1.0.2, 1.0.1 or 1.0.0 in their `package.json`. The update prompt compares your files with this version one by one, so it brings in whatever your copy is missing.

Versions 1.0.0, 1.0.1 and 1.0.2 came out on the kit's main branch before the kit had GitHub Releases, and 1.0.0 and 1.0.1 each name several states of the kit. So the number in your `package.json` doesn't always say which files your copy started with. The update now works that out from your copy's first commit, the one **Use this template** made. [Early versions and their commits](#early-versions-and-their-commits), at the end of this file, lists the commits behind each of those numbers.

**If your copy says 1.0.1 or 1.0.0,** read the entries below back to your version as well. Everything under **What you need to do** for those versions is listed again here, so you can do it all in one go. **If your copy says 1.0.0,** paste the update prompt from the kit, not from your copy, as the 1.0.1 entry says.

### Security fixes

- **A drawing in `public/` can't carry a photo or hidden words.** The privacy check now also stops an SVG there with a title or description, HTML inside it, a note between `<!--` and `-->`, notes a drawing app saved about the file, or a picture saved inside it, which can carry where and when the photo was taken. Save an ornament again as a plain SVG, or keep the drawing in `content/photos/`.
- **A copy of the site's database can't go into the repository.** A `.sql`, `.sqlite`, `.sqlite3` or `.db` file, or text that reads like a database export from `wrangler d1 export`, stops the privacy check, because it holds every guest's name and reply and the key that signs their links.
- **"Confirmation" alone no longer lets a phone number through.** A number passes after "Confirmation number", "Confirmation no.", "Confirmation code" or "Confirmation #". After "confirmation" alone, it passes only when its digits are written together, as after "code" or "ID".
- **A demo runs only on the kit's untouched sample.** Demo mode now needs the sample's own names, events, dates and places exactly as the kit has them, not only the line `sample: true` and one sample word.
- **A deploy can't go live without the kit's tests.** If the `test` folder is missing or emptied, `npm test` now stops and says to put it back, so Cloudflare, `npm run deploy` and GitHub's check no longer pass with nothing tested.
- **`npm run deploy` stops when a file changed while the site was being built,** so a change that was never committed can't go live with it.
- **Wrangler started with `--domain`, `--route` or `--routes` publishes nothing,** since that would move a web address to your site from another Worker and replace a DNS record without asking. Add a web address in the Cloudflare dashboard instead.

### Other fixes

- **Family members replying with the shared password each count.** When two people replied from one phone or one browser, or gave one home phone, under their own names, the newer reply quietly replaced the older one, so the caterer's numbers came up short. Now two replies count as one guest's only when the names fit each other, like "Pat Lee" and "Pat and Sam Lee", and two different emails are two guests. A guest who changes their own reply, with the same email, the same phone written another way, or **Change this reply**, still counts once. The **Replies** page notes when two counted replies share an email, phone or browser, so you can check they aren't one guest counted twice.
- **A reply from a household you removed is pointed out.** The shared password still works for a household you removed or marked uninvited, so a reply with its email or phone is now marked on the **Replies** page with that household's name.
- **A child is never named as the one who replied.** For siblings invited without a parent, the **Replies** page and `households.csv` left the last change credited to the first child. That name is now left blank.
- **Importing a sheet with a total row or a second header row stops with a message.** Before, a "Total" row or a header row repeated where two sheets were joined became a household with its own link, counted at every event. The preview now names the row to delete.
- **The import preview names a household invited to no event.** A household with no Y in any event column still gets a personal link that signs in to the site. The preview now lists it and says to mark it uninvited if it isn't invited yet.
- **A shared-password guest can still see their own reply once replies close.** The RSVP page shows **Your reply**, as it does for a household.
- **A form sent after a sign-out gives back what the guest typed.** Their note, any need, a guest's name and, on the shared-password form, their name and contact are shown as plain text to copy before signing in again. Nothing is saved.
- **A long email or a pasted link no longer pushes the thank-you page sideways on a phone.** The thank-you, **Your reply** and **What you sent** boxes break a long line instead.
- **The sample check knows the 1.0.0 sample's Riverbend places too,** like its synagogue, hotels, venues and addresses, so a copy made from 1.0.0 stops while that sample's room blocks, ramp or shuttle are still on its pages.
- A warning when an event runs longer than about 12 hours, as when an end time of 09:00 was meant to be 21:00, which guests' calendars would show as overnight.
- A warning when the note of an event at a home holds a street address, which would be in your code on GitHub and on every invited household's page.
- Two events with one slug no longer print the same reply-date message twice.
- A copy without the `src/demo` folder stops with a plain message that says to put it back, not a bundler error.
- `npm run check:dev` copies only the site's own files into the system's temporary folder, so a guest spreadsheet or a list of personal links kept in your folder stays out of it, and it deletes its copy even when it is stopped partway.
- The tests no longer see any Cloudflare variable from the build, an account token included.
- **Dietary and access needs are called that on the admin pages and in the downloads.** They were labeled "Accommodations", which many people, and many caterers and venues, read as a hotel room. The download columns are now `dietary_or_access_needs` and `household_dietary_or_access_needs (once per household)`.
- **Erasing one person says what really goes with them.** When that person sent the household's last reply, the note and dietary or access needs that reply carried are erased too, even if someone else in the household wrote them first. The page used to say the person wrote them. It now also says that a reply they sent with the shared password stays, and how to remove it on the **Replies** page.
- **A refreshed Apply points to the quick way to replace lost links.** When an import was already applied and its links page never showed, the message now names **New links for households that haven't opened theirs**, which makes them all at once, instead of one **New link** at a time.
- **Every table on the admin pages has a name a screen reader announces,** taken from the heading above it.
- **Guide 1 says what to do when GitHub's check can't run** with the recommended ruleset on: roll back in Cloudflare first, then turn the ruleset off for one merge and back on right after.
- **Guides 1 and 9 say to stay on Workers Paid until the downloads and Delete everything are done,** because a long list can need more computer time than the free plan gives, and the paid plan keeps 30 days of Time Travel.
- **Guide 9 says to delete the `.wrangler/state` folder** on your own computer if you ever imported your real guest list there, because Delete everything doesn't wipe that local database file.
- **Guide 2 says how names in another alphabet read.** They're kept and shown as typed, but a guest's screen reader may skip or misread them.
- **Guide 5's prompt for marking other languages no longer tells your assistant to skip Spanish or Tagalog written in English letters.** Only Hebrew or Yiddish words used inside an English sentence, like mazel tov, stay unmarked.
- **Guide 6 is more careful about customs.** Seventh-day Adventists keep the Sabbath from Friday sunset to Saturday sunset, and customs on music during Chol HaMoed differ, with the middle days of Passover inside the Omer, so ask your rabbi.
- **The wedding sample explains its rehearsal dinner and its dress code where guests meet them,** and its ceremony note names the pheras and the saptapadi instead of one region's custom.
- **The update finds where your copy started.** It matches your copy's first commit with the kit's own history, so it can tell your own edits from the kit's changes. Before, a copy that said 1.0.0 or 1.0.1 could be asked about dozens of kit files as if they were the owner's own edits, and an older kit file could be kept as one.
- The update brings `.gitattributes` along too. It keeps line endings the same on Windows computers, and some copies that say 1.0.0 don't have it.
- **GitHub's check on a pull request into `live` warns while the site still holds the sample's text or name.** Cloudflare refuses to publish such a site, so the check now says so before you merge, not after. Look for "Not ready to publish yet" under the check's **Details** ([START-HERE.md, step 8A-3](START-HERE.md#8a-3-choose-the-live-branch-and-publish)).
- The forms for a new issue in your own copy say that an issue there reaches only the people with access to it, and link to the kit's own Issues page for a problem with the kit itself.
- START-HERE has you take the test household off the list before you bring in your guest list, so your test reply isn't counted with your real guests.

### What you need to do

- **If your copy says 1.0.0, read every page of your site again after updating.** The kit's first sample, which some of those copies started from, used other made-up places, like a town named Riverbend, with rooms held at an inn and a ramp at the entrance. The check for the sample's text may not catch every sentence of it, so one you never replaced can still be on a page. Open each file in `content/pages`, and change or remove anything that isn't true for your event.
- **If your test household from step 11 is still on your guest list,** select **Erase** or **Remove** next to it on the **Guest list** page, so your test reply isn't counted with your guests' replies ([START-HERE.md, step 11](START-HERE.md#step-11-test-it-with-yourself-as-a-guest)).
- **Keep the `test` and `src/demo` folders,** even when you tidy up your copy. README's "What's in the folders" lists them. The site never shows either to guests, but it doesn't build or publish without them.
- **If you keep an SVG in `public/`,** run `npm run check:private`. If it stops on a title, a picture or a drawing app's notes, save the drawing again as a plain SVG, or move it to `content/photos/`.
- **If a spreadsheet or mail merge of yours reads the `accommodations` column of a download,** point it at `dietary_or_access_needs` instead. The events' lists now call it `household_dietary_or_access_needs (once per household)`.
- **If your copy says 1.0.1 or 1.0.0, also do these, which came in 1.0.2:**
  - **If you build or deploy on your own computer (Path B), check your Node.js version.** Run `node --version`. If it says 22 and is older than 22.23.4, or 23 and older than 23.6, install Node.js 24, or the newest LTS version, from nodejs.org ([START-HERE.md, step 8B](START-HERE.md#step-8-path-b-put-it-online-from-your-computer)). On Path A, Cloudflare builds with the version in `.node-version`, which the update brings along, so there's nothing to do.
  - **On Path A, check your Build command.** In the Cloudflare dashboard, under your Worker's **Settings**, **Build**, it must be exactly `npm run build && npm test`, with `&&` between them. A command joined any other way publishes nothing, and the build's log says so.
  - **If you made your own theme,** its title color now needs 4.5 to 1 against each background, as reading text does, because titles also color small text. Run `npm run check:contrast` after updating.
  - **If you turned on demo mode for your own event,** set `DEMO_MODE` to `"false"`. The build says so if it is still on.
- **If your copy says 1.0.0, also do these, which came in 1.0.1:**
  - **On Path A, publish from a `live` branch.** Until you do, a build publishes nothing, your site stays on the version it had, and the build's log says what to change. Do these in this order, once the update is merged into main:
    1. In the Cloudflare dashboard, open your Worker, then **Settings**, **Build**. Set the **Build command** to `npm run build && npm test`.
    2. On that same page, under **Branch control**, set the production branch to `live`, make sure **Enable Preview Builds** is unchecked, and save.
    3. On GitHub, make a branch named `live` from main.
    4. Under your Worker's **Deployments**, check that a build of `live` starts and says the deploy succeeded. If no build of `live` starts within a few minutes, start one: have your assistant make a small change on a separate branch, like one word on a page, and merge it into main. Then merge main into `live` with a pull request, as in [START-HERE.md, step 8A-3](START-HERE.md#8a-3-choose-the-live-branch-and-publish).
  - **On Path B, install Git** from git-scm.com, even if you use GitHub Desktop. Each deploy uses it to check that your folder matches your copy on GitHub.
  - **Check your two passwords.** If `ADMIN_PASSWORD` is shorter than 16 characters, or either password is one of the kit's sample ones, the site keeps that door closed until you change it in Cloudflare ([guide 1](guides/01-setup.md), step 5).
  - **On your own web address, turn on Always Use HTTPS** in Cloudflare too ([guide 1](guides/01-setup.md#optional-your-own-web-address)).
- Your guest list and replies stay as they are. The database brings its own tables up to date the first time the new version runs.

## 1.0.2

Fixes for copies that say 1.0.1 or 1.0.0 in their `package.json`. After 1.0.1 first came out, the kit's main branch kept that number for a while as more fixes went in. So a copy that says 1.0.1 may hold some of the fixes below or none of them, and you can't tell from the number. Take this update either way. The update prompt compares your files with this version one by one, so it brings in whatever your copy is missing.

**If your copy says 1.0.0,** read the 1.0.1 entry below as well, and paste the update prompt from the kit, not from your copy, as that entry says. Everything under **What you need to do** for 1.0.1 is listed again here, so you can do it all in one go.

### Security fixes

- **A demo never shows a real event.** Demo mode prints its passwords on the sign-in page for anyone, so the site and the build now refuse to run it unless `event.config.ts` is still the kit's untouched sample.
- **The privacy check catches more.** Phone numbers split by a slash, like 030/xxxxxxx, numbers typed in wide or Arabic digits, a file named like a picture that isn't one inside, like a guest list saved as `guests.png`, a drawing in `public/` with words written in it, and a note for the hosts on a page that is missing its closing `-->`, which guests would see as text. When the file it stops on is already committed, it says the file stays in the repository's history and points to what to do next.
- **Nothing goes live from a build that stopped partway.** A deploy now needs the whole build to have finished, its privacy check included, not only the tests that ran after it. The Cloudflare build command must join the two with `&&`.
- **A replaced personal link stays closed while the database isn't answering.** A household's personal link shows the error page then, which points guests to their invitation, so nobody sees an event they aren't invited to.
- **A `household_id` reused for another family starts over with a new link,** so one family never sees another's link, answers or notes. The sheet template's example rows now use the ids EX1 to EX3, which no real list would.
- **`npm run smoke` refuses to run against a live site,** before it sends anything.
- **The privacy check catches a phone number with an extension written right after it,** like x12 or ext12.
- **A password in your own notes no longer stops a deploy or shows up in a build log.** The kit only checks its own docs for example passwords.
- **A warning when an event at someone's home has its address typed in `event.config.ts`.** That address is in your code on GitHub and on the page of everyone who can see the event, so the warning says how to keep it to invited households instead.

### Other fixes

- **Node.js 22.23.4 is the oldest Node 22 the kit works with.** The tools that build the site need it. A copy that says 1.0.1 may still allow Node 22.18, which then stops with a message that doesn't say what to do. The site's own check now asks for 22.23.4 by name.
- **Guests who signed in with the shared password may still see the home page, your pages, photos and calendar files while the database isn't answering,** so a guest on the way can still find the time and place. This works on a copy of the site that read its key in the last six hours. Replying and the admin pages wait until it answers again.
- A guest who types the guest password with spaces where the card shows hyphens, as they would after hearing it said aloud, gets in.
- Shared-password replies stay with the event they were sent for when you move `openRsvp` to another event.
- The guest list import offers again any new links whose save didn't finish, so no household is left with a link nobody saw. It also flags names that were saved in the wrong encoding, and a column of ticks or "Yes!" that would take everyone off an event.
- A reply that says no to bringing one guest but yes to a later one is asked about again instead of guessed.
- Clearer messages for a page setting with an apostrophe inside single quotes, a time typed on the 12-hour clock, and curly quotes from an iPhone or iPad keyboard.
- Photos on your pages load as a guest scrolls to them, and the words below don't jump as they arrive.
- On phones, the site's header wraps its links onto a second row when they don't fit, and scrolls away with the page.
- `npm run check:dev` works on Windows computers whose temporary folder has a short name.
- A copy that deletes files the site never reads, like the kit's docs, `AGENTS.md`, `.dev.vars.example` or the preview scripts, still passes its own tests and publishes.
- **New links for households that haven't opened theirs** replaces only the households its confirmation listed, and a refresh or a second press changes nothing more. The same goes for **New link**.
- The guest list import stops on names with a question mark where a letter was, and on a sheet whose ids a spreadsheet changed so that households would be doubled. It warns about person ids that look like dates, and about a `family_size` that isn't a whole number. An import that stopped partway says so instead of "Imported".
- The big number for the event open to the shared password includes the yeses sent with the shared password, and names both parts.
- Brothers and sisters invited without a parent aren't asked which of them is answering.
- A new Worker copy checks a database that is already set up with one read.
- Guide 5 keeps Hebrew words written in English letters left to right, and the sample explains a few more terms.

### New things

- **The Replies page shows who is coming to each event and who hasn't replied,** with links that narrow the table to the households you still need to reach.
- **A guest who replied with the shared password sees what they sent,** and can change it without typing it all again.
- **Erase one person.** Beside a household's **Erase**, you can erase one person with their named guests and replies, for example when someone asks to be taken off. The **Guest list** page lists the people taken off the list, so nothing stays where you can't see it.
- Each kit's `package.json` names its own GitHub repository, so your assistant can find the right kit to update from.

### What you need to do

- **If you build or deploy on your own computer (Path B), check your Node.js version.** Copies that say 1.0.1 need this too. Run `node --version`. If it says 22 and is older than 22.23.4, or 23 and older than 23.6, install Node.js 24, or the newest LTS version, from nodejs.org ([START-HERE.md, step 8B](START-HERE.md#step-8-path-b-put-it-online-from-your-computer)). On Path A, Cloudflare builds with the version in `.node-version`, which the update brings along, so there's nothing to do.
- **On Path A, check your Build command.** In the Cloudflare dashboard, under your Worker's **Settings**, **Build**, it must be exactly `npm run build && npm test`, with `&&` between them. A command joined any other way publishes nothing, and the build's log says so.
- **If you made your own theme,** its title color now needs 4.5 to 1 against each background, as reading text does, because titles also color small text. Run `npm run check:contrast` after updating.
- **If you turned on demo mode for your own event,** set `DEMO_MODE` to `"false"`. The build says so if it is still on.
- **If your copy says 1.0.0, also do these, which came in 1.0.1:**
  - **On Path A, publish from a `live` branch.** Until you do, a build publishes nothing, your site stays on the version it had, and the build's log says what to change. Do these in this order, once the update is merged into main:
    1. In the Cloudflare dashboard, open your Worker, then **Settings**, **Build**. Set the **Build command** to `npm run build && npm test`.
    2. On that same page, under **Branch control**, set the production branch to `live`, make sure **Enable Preview Builds** is unchecked, and save.
    3. On GitHub, make a branch named `live` from main.
    4. Under your Worker's **Deployments**, check that a build of `live` starts and says the deploy succeeded. If no build of `live` starts within a few minutes, start one: have your assistant make a small change on a separate branch, like one word on a page, and merge it into main. Then merge main into `live` with a pull request, as in [START-HERE.md, step 8A-3](START-HERE.md#8a-3-choose-the-live-branch-and-publish).
  - **On Path B, install Git** from git-scm.com, even if you use GitHub Desktop. Each deploy uses it to check that your folder matches your copy on GitHub.
  - **Check your two passwords.** If `ADMIN_PASSWORD` is shorter than 16 characters, or either password is one of the kit's sample ones, the site keeps that door closed until you change it in Cloudflare ([guide 1](guides/01-setup.md), step 5).
  - **On your own web address, turn on Always Use HTTPS** in Cloudflare too ([guide 1](guides/01-setup.md#optional-your-own-web-address)).
- Your guest list and replies stay as they are. The database brings its own tables up to date the first time the new version runs.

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
- **The privacy check catches more.** Phone numbers written with `+`, `00` or `011`, numbers written at home with a leading 0 and their digits split by a space, dot or dash, documents, zip files, saved emails and contact cards, UTF-16 text, and photos that still hold hidden details like their location.
- **Deploys check more before anything goes online.** Every deploy runs the kit's tests, and stops when your repository is public or a fork, when the sample's made-up text is still there, or when a draft could go live. On Path A, only a branch named `live` publishes.

### Other fixes

- Many fixes to the guest list import, replies and the admin counts, so that an import that stops partway, a household of one, a family listed by size, children, removed households and phones saved by Excel are all handled the way the preview says.
- Clearer messages when a setup step goes wrong, and guides that match what the site does.

### New things

- **Sign everyone out** and a contact setting, **How guests can reach you**, on the admin **Settings** page.
- A fifth theme, Sea glass.

### What you need to do

- **On Path A, publish from a `live` branch.** Until you do, a build publishes nothing, your site stays on the version it had, and the build's log says what to change. Do these in this order, once the update is merged into main:
  1. In the Cloudflare dashboard, open your Worker, then **Settings**, **Build**. Set the **Build command** to `npm run build && npm test`.
  2. On that same page, under **Branch control**, set the production branch to `live`, make sure **Enable Preview Builds** is unchecked, and save.
  3. On GitHub, make a branch named `live` from main.
  4. Under your Worker's **Deployments**, check that a build of `live` starts and says the deploy succeeded. If no build of `live` starts within a few minutes, start one: have your assistant make a small change on a separate branch, like one word on a page, and merge it into main. Then merge main into `live` with a pull request, as in [START-HERE.md, step 8A-3](START-HERE.md#8a-3-choose-the-live-branch-and-publish).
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

## Early versions and their commits

Versions 1.0.0, 1.0.1 and 1.0.2 came out on each kit's `main` branch before the kit had GitHub Releases, and 1.0.0 and 1.0.1 kept their number while more changes went in. Each commit below is on `main` and has that `version` in its `package.json`, oldest first. A copy made with **Use this template** on one of those days started from one of them. The update matches your copy's first commit against these, so it knows which files the kit gave you.

| Version | Bar or bat mitzvah kit (`brit-mitzvah-website`) | Wedding kit (`wedding-website`) |
| --- | --- | --- |
| 1.0.0 | `2913a54`, `e9d71e5`, `ea171d8`, `d7f88e0`, `f134ec9` | `0bd9360`, `e703ded`, `970ed3a`, `6e89ec9`, `b9eba81` |
| 1.0.1 | `325bf1e`, `f8a2b49` | `e414d49`, `1506757` |
| 1.0.2 | `ef5de26` | `871be42` |

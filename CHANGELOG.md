# Changelog

Every version of the kit is listed here, newest first. Within each version, security fixes come first, then other fixes, then new things. Your copy's version is the `"version"` in its `package.json`. To bring a newer version into your copy, paste the update prompt in [START-HERE.md](START-HERE.md#after-launch) to your AI assistant. Take the prompt from the kit's own START-HERE.md, as it is in the kit's newest GitHub Release, because the one in an older copy may be older too. It reads this file as it is in that release and starts from your version.

The wedding kit and the bar or bat mitzvah kit share the same engine, so each version comes out for both at once, with the same number.

When a version changes something you have to do yourself, like a new setting in Cloudflare, its entry says so under **What you need to do**.

## 1.0.7

Fixes for copies that say 1.0.6, 1.0.5, 1.0.4, 1.0.3, 1.0.2, 1.0.1 or 1.0.0 in their `package.json`. The update prompt compares your files with this version one by one, so it brings in whatever your copy is missing.

The update works out which files your copy started with from its first commit, the one **Use this template** made. [Early versions and their commits](#early-versions-and-their-commits), at the end of this file, lists the commits on the kit's main branch behind 1.0.0 to 1.0.6, and marks the ones a copy must update from even when its version is the newest.

**If your copy says 1.0.5, 1.0.4, 1.0.3, 1.0.2, 1.0.1 or 1.0.0,** read the entries below back to your version as well. Everything under **What you need to do** for those versions is listed again here, so you can do it all in one go. **If your copy says 1.0.0,** paste the update prompt from the kit, not from your copy, as the 1.0.1 entry says.

### Security fixes

- **A password typed into `.dev.vars.example` now stops the build.** That file goes to GitHub with your code, and only its copy, `.dev.vars`, stays on your computer. The check names which setting holds a value of its own, never the value, and says to put it in `.dev.vars` instead. The file's own note now says to copy it to `.dev.vars`, then edit the copy.
- **A deploy refuses `--name`, `--var`, `--env` and `--keep-vars` on Wrangler's command line,** as it already refused `--domain` and `--route`. They would publish over another Worker, put a password where the dashboard shows it as plain text, or get around the checks on `wrangler.jsonc` some other way.
- **`npm run deploy` publishes only the commit its first check approved.** A commit, a pull or a switch to another branch while the build and tests ran, as when an assistant goes on working during a deploy, now stops it before anything is published.
- **Demo mode compares more of `event.config.ts` with the kit's sample.** The hosts, the contact, the site's name, and each event's times, address and note now count too, so a demo with your own names or venue address beside the sample's events refuses to run.
- **Changing a shared-password reply no longer fills in the whole email and phone.** The summary showed only part of them, in case someone else uses the same family or office computer, but **Change this reply** put both back in the form in full. Now the form leaves them empty, and an empty box keeps the one from the earlier reply, so the change still replaces it. Someone else replying under their own name never sends in the earlier guest's email or phone.

### Other fixes

- **An update no longer calls a copy made from a broken 1.0.6 commit up to date.** Each kit's first 1.0.6 commit fails its tests on Node 23 and newer. The table at the end of this file marks it as broken, and the update prompt in START-HERE and AGENTS.md go on with the update for a copy that started from it, even though its version is the newest.
- **Your assistant is told never to make up a name in another script.** START-HERE's step 3 asks for the name exactly as your family writes it, and for a Hebrew name, the one the child is called to the Torah by. AGENTS.md and guide 5 tell assistants never to transliterate, translate or guess a name in another script, a Torah portion, or candle-lighting and Havdalah times.
- **Every host is told to check their account's `workers.dev` name for a family name,** even on a brand-new Cloudflare account, since Cloudflare may pick it by itself (START-HERE step 8 and README).
- **START-HERE and guide 1 say what to do when your Cloudflare login reaches more than one account.** Add the site's account id to `wrangler.jsonc` as `account_id` before the first deploy. Logging in again doesn't help then.
- **AGENTS.md lists "never set a variable that gets past a stop" among its numbered rules,** and says it at the top too.
- **START-HERE suggests a folder outside OneDrive and other synced folders,** and a repository name with no family names, since Cloudflare suggests it for the site's address.
- **The docs no longer say every change to the kit's wording in `src/` fails the tests.** Some sentences are checked by a test and others aren't, so a change that passes can still remove something guests need.
- **The docs say an `openRsvp` event gets no shared-password replies while `GUEST_PASSWORD` is unset.** Households with personal links can still reply to it.
- **Guide 6 gives Kharmas both its seasons,** mid-December to mid-January and mid-March to mid-April, **and says an event that starts after midnight takes the next day's date.**
- **The samples' date notes send you to guide 6 to check an interfaith calendar,** and the wedding sample's ceremony note names a wedding Mass and the crowning at an Orthodox wedding.
- **README says a check on GitHub takes up to about 10 minutes.**
- **The 1.0.6 entry's example of a phone number with its last digits in pairs is no longer one the check lets through as a made-up number.**
- **GitHub's check also runs on a branch named `release-check`, in the kit's own repositories only,** so a release can be checked before it reaches main. A family's copy skips every job there.
- **A first deploy stops when your Cloudflare login reaches more than one account and `wrangler.jsonc` doesn't name one.** It used to only warn, then Wrangler asked which account to use, or failed when an assistant ran it. The message says to add `"account_id"` for the right account, which isn't a secret. An `account_id` that isn't one stops the check too.
- **The "Not ready to publish yet" summary also names a site name with the word demo and a `database_id` that isn't one,** so a pull request into `live` warns about them before the merge, not after it.
- **`npm run check` ends with one plain line when everything passed,** "All checks passed. Ready to publish.", or "All checks passed." just above the note saying what is still the sample's.
- **The check warns about an event that starts between midnight and 5 AM on the same date as a later event,** like an after-party typed with the wedding day's date, and gives the next day's date to use if that was meant.
- **`npm run smoke` skips a reply step once every event it needs is over,** and prints one line saying why, since the site then shows no reply form. Every other check and the cleanup still run.
- **Once your events are over, guests are no longer asked to reply,** even if you haven't closed replies. The home page and the RSVP page say replies are closed now that the events are over, and a household still sees the reply it sent.
- **Hebrew and Arabic names in a list read in the right order.** Lists of names on the RSVP page, the thank-you page and the home page's greeting set each name apart, so the comma between two names written right to left no longer swaps them.
- **An event that starts at `00:00` shows as "12:00 AM (the start of Saturday)"** instead of "midnight", so a guest can tell it means the very start of that day, not the night before.
- **A short phone number's error only offers to leave the phone blank when that would work,** with an email given or a No. Otherwise it says "Enter the whole phone number, or an email instead."
- **A note longer than its box that ends in an emoji is cut between whole characters,** so sending the same reply twice by a double tap still ends on the thank-you page.
- **A household of more than about 95 people who all say no can save its reply.** The list of who is declining used to pass the database's limit of 100 values in one step.
- **Guides 1 and 9 and the site's setup messages no longer say the local `.wrangler/state` folder holds only test data.** It holds whatever you tried on your own computer, which can include a guest list you imported there.
- **A sheet with no guest rows stops the import with "This sheet has no guest rows".** The template with its example rows deleted, a header row alone or the wrong file no longer previews as 0 households and then says the sheet is applied.
- **Names and contacts in the guest list sheet keep the lengths the reply form takes.** A longer cell, usually a note pasted into the wrong column, is cut, and the preview names its row. `first` and `last` keep 80 characters, `household_name` and `group` keep 120, `email` keeps 200 and `phone` keeps 40.
- **A line break or a run of spaces inside a name in the sheet becomes one space,** so a mail merge never greets a household over two lines.
- **A cell with two emails or two phone numbers, as a couple's often has, keeps the first one, and the preview names the row.** Two phone numbers were read as one long number before, so a shared-password reply from the first number was never matched to the household. The preview says each household has one email and one phone, and to move the other to the `notes` column.
- **An Apply refused before any part of it was saved says "nothing from this import was saved",** in its message and its heading, instead of saying the rest wasn't saved.
- **The preview of a household id change says that anyone signed in with its link stays signed in,** which is what happens.
- **A pasted sheet comes back in the paste box after the preview,** with the box open, so a fix typed there isn't lost when the sheet has a mistake.
- **"Download the personal links as a CSV" is a solid button,** since the links show only once.
- **The Remove question also says to mark the household's rows uninvited in your sheet,** or the next import brings it back with a new link.
- **On the test site on your computer, the Guest list page says that links made there open only on that computer,** in a banner at the top and above every new link, and to import your real guest list on your live site.
- **A note saved during an Apply by someone leaving a household of more than 90 people is cleared too,** like one from a smaller household.

### New things

- **The admin Replies page says whether replies are open,** and when the reply-by date or your events have passed, with a link to close them on **Settings**.
- **The admin Replies page reminds you while How guests can reach you is empty,** since guests who need help then see only your names.
- **The guest and admin sign-in forms each name their own user,** "Guest" or "Admin", so a password manager keeps both passwords instead of one replacing the other.
- **Tests now check the sign-in page's safety lines,** the private-window advice and the line about personal links, and the reply forms' reminder to sign out on a shared device.

### What you need to do

- **If your copy says 1.0.6 and started from `ecfb96a` in the bar or bat mitzvah kit or `b5788d3` in the wedding kit, update it to 1.0.7.** Those were each kit's first 1.0.6 commit, and their tests fail on Node 23 and newer. So on Path A, Cloudflare builds with Node 24 and publishes nothing, and on Path B, `npm run deploy` with Node 24 stops. The update prompt finds which commit your copy started from, and a copy that started from one of those isn't up to date, even though its version says 1.0.6. Take the prompt from the kit's newest release, because the one in your copy says a 1.0.6 copy is up to date.
- **If your copy says 1.0.5, 1.0.4, 1.0.3, 1.0.2, 1.0.1 or 1.0.0, also do these, which came in 1.0.6:**
  - **If the check stops on a password or livestream setting under `"vars"` in `wrangler.jsonc`,** delete that line, ask your assistant to take it out of your Git history, and add it under your Worker's **Settings**, **Variables and Secrets** as a Secret (START-HERE.md, step 9). Pick a new password, since the old one may have been seen.
  - **If your site was ever connected to Cloudflare Pages, Netlify or Vercel,** delete that project there, since it may have published the site's private files, and connect your repository as a Worker (START-HERE.md, step 8A-2).
- **If your copy says 1.0.4, 1.0.3, 1.0.2, 1.0.1 or 1.0.0, also do these, which came in 1.0.5:**
  - **If a deploy now stops on the sample's wording or places,** change or remove each sentence it names in the file it names. If one is really true of your event, add it to `KEEP_SAMPLE_WORDS`, as you would a place ([guide 1](guides/01-setup.md#what-every-deploy-checks-first)).
  - **If an event has `privateAddress: true` and a deploy now stops on its place, its note or a comment,** change the place to words like "At our home", take the map link out of the note, and delete the commented `address` lines from `event.config.ts`. The address stays in admin Settings.
  - **If you deploy from a Windows computer with an ARM processor and have the ARM64 Node.js,** uninstall it, install the x64 one from nodejs.org, and run `npm ci` again before your next `npm run deploy` ([START-HERE.md, step 8B](START-HERE.md#step-8-path-b-put-it-online-from-your-computer)).
- **If your copy says 1.0.3, 1.0.2, 1.0.1 or 1.0.0, also do these, which came in 1.0.4:**
  - **On Path B, run `npm ci` before each `npm run deploy`,** so the packages your copy lists are the ones that go live ([START-HERE.md, step 8B](START-HERE.md#step-8-path-b-put-it-online-from-your-computer)). On Path A, Cloudflare does this for you.
  - **If a deploy now stops on a route in `wrangler.jsonc`,** delete that route, and add the web address in the Cloudflare dashboard instead ([guide 1](guides/01-setup.md#optional-your-own-web-address)). A web address already attached in the dashboard keeps working.
  - **If a deploy now stops on an `address` for an event with `privateAddress: true`,** delete the address lines from `event.config.ts` and type the address in admin Settings.
  - **If your copy says 1.0.0 and the build or the check says `content/photos/placeholder.png` is the kit's own sample photo from version 1.0.0,** delete that file. Its hidden details are notes from the program that drew it, not anything about you or your phone. The kit's newer sample photo doesn't have them. Then put your own photo in `content/photos/`, or take the photo out of your pages, as the sample check asks.
- **If your copy says 1.0.2, 1.0.1 or 1.0.0, also do these, which came in 1.0.3:**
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

## 1.0.6

Fixes for copies that say 1.0.5, 1.0.4, 1.0.3, 1.0.2, 1.0.1 or 1.0.0 in their `package.json`. The update prompt compares your files with this version one by one, so it brings in whatever your copy is missing.

The update works out which files your copy started with from its first commit, the one **Use this template** made. [Early versions and their commits](#early-versions-and-their-commits), at the end of this file, lists the commits on the kit's main branch behind 1.0.0 to 1.0.5.

**If your copy says 1.0.4, 1.0.3, 1.0.2, 1.0.1 or 1.0.0,** read the entries below back to your version as well. Everything under **What you need to do** for those versions is listed again here, so you can do it all in one go. **If your copy says 1.0.0,** paste the update prompt from the kit, not from your copy, as the 1.0.1 entry says.

### Security fixes

- **A deploy now stops on a map link or street address in a private event's note, as 1.0.5 said it would.** For an event with `privateAddress: true`, a street address in its `note`, typed out or spelled by the words of a map link, only warned before, so `npm run deploy` could publish it to every invited household and leave it on GitHub. A plain check still only warns while you work on your copy.
- **A password written into `wrangler.jsonc` stops the check.** The site reads `GUEST_PASSWORD`, `ADMIN_PASSWORD`, `LIVESTREAM_LINK` and `LIVESTREAM_NOTE` the same way whether they are Secrets or lines under `"vars"`, so one written there went live with no word, while it sat in your code on GitHub and in Cloudflare's build log as plain text. The check now stops and says to delete the line, take it out of your Git history and add it as a Secret.
- **A build on Cloudflare Pages, Netlify or Vercel stops.** Those publish the whole build folder as plain files, and the site's private files there hold every page, the event's details and the photos, so anyone could read them without a password. The site runs only as a Cloudflare Worker. Use Workers, never Pages.
- **Demo mode refuses a copy with your own pages or photos.** It already refused one whose `event.config.ts` wasn't the sample's. Now a page without the line `sample: true`, or a photo other than the sample's, stops it too, at run time and in the build, since the demo prints its passwords on the door.
- **The privacy check catches more shapes of private details.** It now stops on the key that signs the site's sign-ins copied out with no name beside it, as a query for its value prints it or as a file holding only the key. It also catches a phone number with its last digits in pairs, written like `212 xxx xx xx`, a UK number with its 0 written apart, and an email address with quote marks around the mailbox, a space after the `@` or `%2E` in place of the dot.
- **The Guest list page can replace every personal link at once.** If the links file, or a list of personal links, reached someone it wasn't meant for, **New links for every household** under **Links file seen by someone else?** replaces every link, opened or not, and signs out everyone signed in with an old one. It asks first, shows the new links once with a download, and a refresh changes nothing ([guide 3](guides/03-invitation-links.md#lost-or-leaked-links)). Before, only links nobody had opened could be replaced together.
- **A shared-password reply shown again on the same browser gives only part of the email and phone.** The sign-in lasts until after the events, so a family or office computer can show it to the next person. **What you sent** now shows the first letter and the end of the email and the last four digits of the phone. **Change this reply** still fills in the whole email and phone, because a changed reply needs them to replace the earlier one, and the page says so. The sign-in page suggests a private window on a borrowed or shared device.

### Other fixes

- **Guide 1 says how to move a site from Path B to Path A.** It keeps the site's name, its database and every personal link you've sent, and connects your repository to the Worker you already have. START-HERE's step 8A-1 used to tell you to pick a new name when the database already existed, even when it was your own site's database from Path B.
- **AGENTS.md tells assistants that the kit's own wording and markup in `src/` are covered by its tests.** Changing a sentence the kit shows, like one on the sign-in page, stops every publish until it's put back, so assistants now say so and offer what you can change: your event's details, your pages and the theme's look.
- **START-HERE's step for publishing from your computer is easier to follow.** It's split into the normal publish and a short list of what makes a deploy stop.
- **Guide 1 says plainly what guests with only the guest password can do while strangers keep the door busy.** They have no other way in then, so it says to send personal links to every household you can and to put a way to reach you in whatever carries the guest password.
- **START-HERE says a site can use personal links alone.** Leave `GUEST_PASSWORD` unset, and only personal links open the site.
- **Guide 6 names more seasons when families don't hold weddings,** like Chaturmas and Kharmas for many Hindu families and Vassa for many Theravada Buddhist families.
- **The wedding sample's notes are more accurate.** The ceremony's date note says it also falls in Chaturmas and Vassa and on a Saturday, when a Jewish ceremony would start after nightfall. The note on guests invited to only part of the day now describes the UK custom the right way round: evening guests come only to the reception.
- **`DEPLOY_FROM_COMPUTER=1 npm run deploy` and `EXISTING_NAME_CONFIRMED=1 npm run deploy` work again.** The kit's own tests ran with those variables still set and failed on the very stops they pass, so nothing published. The tests now leave out every variable the deploy check offers, from one list, and a test runs the deploy checks' tests with all of them set.
- **An event's note kept from the sample no longer stops a deploy by itself.** A sentence like "Please arrive 15 minutes early to find a seat" in an event's note in `event.config.ts` no longer counts toward the three plainer sample sentences that stop a deploy on their own. It is still named next to other sample leftovers. The message's `KEEP_SAMPLE_WORDS` example is now a plain sentence that could be true of your event, never a line of the sample's made-up story.
- **A new file the privacy check stops is to be deleted or moved.** For a file Git hasn't been told about, the message said "Delete it from the repository", where it never was. It now says to delete it or move it out of the folder.
- **Apply from an older preview is refused when another import changed the guest list since.** A co-host or a second tab could add the same family in the meantime, and Apply then added it a second time, with its own link, without the warning a fresh preview gives. Now Apply says "The guest list changed since your preview" and shows a new preview, as guide 2 says.
- **New link answered after someone else already made one changes nothing.** When two hosts answered the same "my link doesn't work" message, the first link sent was already dead. Now the second answer says the household changed since you asked, and the link already sent keeps working. **New links for households that haven't opened theirs** leaves such a household as it is too.
- **Rows with a guest but no `household_id` stop the import.** A Google Sheet with a family's `household_id` cell merged across its rows downloads with the id on the first row only, and the rest of the family was quietly left off. The import now names those rows and says to fill the id down. A row with a `person_id` but no first name stops it too.
- **Two households in one sheet that look like one family get a warning.** That's two households with the same name, or with the same email and a last name in common, when at least one is new to the guest list. Each would get its own link and both would count. The import still goes ahead.
- **Two people with the same full name in one household are asked to be told apart.** The preview used to say nothing needed to change, but the family then saw the same name twice on its reply form. Now it suggests `Jr.`, a middle initial or a nickname.
- **A CSV UTF-8 file with one stray character names the row that holds it.** The preview used to say the whole file wasn't saved as CSV UTF-8, which pointed at the wrong fix. The mark at the start of such a file is no longer read as part of the header either.
- **Erase says that a copy of the guest list on your own computer stays too.** If you imported your real guest list with `npm run dev`, the `.wrangler/state` folder in your copy of the kit still holds erased guests, so the Erase question and guides 2 and 9 now say to delete it.
- **A guest's guest keeps the name as it was typed.** A name like "Kim Min-jun" or "Mary Ann Okafor" used to be split at the first space, so each event's download put part of it under `last`. The whole name now goes under `first`, as it does for a shared-password reply. A reply saved before keeps its split until it's changed, and every page still shows the name whole.
- **A long web address or a wide table on one of your pages no longer pushes a phone's screen sideways.** The address breaks to fit, and a wide table or block of code scrolls inside its own box.
- **The household thank-you page starts with "We have your reply."** It's the first thing a screen reader reads after a save.
- **The Replies page names your time zone the way people say it,** like "Central Time", instead of its id.
- **A site run on personal links alone has a clearer front door.** With `GUEST_PASSWORD` unset, a guest who types at the door is told to open the personal link you sent, or to see Help, instead of "The site isn't open to guests yet".
- **A guest kept out at the door by too many tries from strangers is told who can help.** The message now adds "If you weren't sent a personal link, get in touch with the people who invited you", or with your names when `showNameOnDoor` is on. Your email or phone from Settings still shows only to guests who are signed in.
- **A guest who has sent the day's shared-password replies from one sign-in is given your contact.** The message used to say only to try again tomorrow.
- **The Settings page no longer says deleting the database ends Cloudflare's restorable copy.** It matches SECURITY.md and guide 9: Cloudflare's documents don't say, so count on that copy lasting its 7 or 30 days.

### What you need to do

- **If the check stops on a password or livestream setting under `"vars"` in `wrangler.jsonc`,** delete that line, ask your assistant to take it out of your Git history, and add it under your Worker's **Settings**, **Variables and Secrets** as a Secret (START-HERE.md, step 9). Pick a new password, since the old one may have been seen.
- **If your site was ever connected to Cloudflare Pages, Netlify or Vercel,** delete that project there, since it may have published the site's private files, and connect your repository as a Worker (START-HERE.md, step 8A-2).
- **If your copy says 1.0.4, 1.0.3, 1.0.2, 1.0.1 or 1.0.0, also do these, which came in 1.0.5:**
  - **If a deploy now stops on the sample's wording or places,** change or remove each sentence it names in the file it names. If one is really true of your event, add it to `KEEP_SAMPLE_WORDS`, as you would a place ([guide 1](guides/01-setup.md#what-every-deploy-checks-first)).
  - **If an event has `privateAddress: true` and a deploy now stops on its place, its note or a comment,** change the place to words like "At our home", take the map link out of the note, and delete the commented `address` lines from `event.config.ts`. The address stays in admin Settings.
  - **If you deploy from a Windows computer with an ARM processor and have the ARM64 Node.js,** uninstall it, install the x64 one from nodejs.org, and run `npm ci` again before your next `npm run deploy` ([START-HERE.md, step 8B](START-HERE.md#step-8-path-b-put-it-online-from-your-computer)).
- **If your copy says 1.0.3, 1.0.2, 1.0.1 or 1.0.0, also do these, which came in 1.0.4:**
  - **On Path B, run `npm ci` before each `npm run deploy`,** so the packages your copy lists are the ones that go live ([START-HERE.md, step 8B](START-HERE.md#step-8-path-b-put-it-online-from-your-computer)). On Path A, Cloudflare does this for you.
  - **If a deploy now stops on a route in `wrangler.jsonc`,** delete that route, and add the web address in the Cloudflare dashboard instead ([guide 1](guides/01-setup.md#optional-your-own-web-address)). A web address already attached in the dashboard keeps working.
  - **If a deploy now stops on an `address` for an event with `privateAddress: true`,** delete the address lines from `event.config.ts` and type the address in admin Settings.
  - **If your copy says 1.0.0 and the build or the check says `content/photos/placeholder.png` is the kit's own sample photo from version 1.0.0,** delete that file. Its hidden details are notes from the program that drew it, not anything about you or your phone. The kit's newer sample photo doesn't have them. Then put your own photo in `content/photos/`, or take the photo out of your pages, as the sample check asks.
- **If your copy says 1.0.2, 1.0.1 or 1.0.0, also do these, which came in 1.0.3:**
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

## 1.0.5

Fixes for copies that say 1.0.4, 1.0.3, 1.0.2, 1.0.1 or 1.0.0 in their `package.json`. The update prompt compares your files with this version one by one, so it brings in whatever your copy is missing.

The update works out which files your copy started with from its first commit, the one **Use this template** made. [Early versions and their commits](#early-versions-and-their-commits), at the end of this file, lists the commits on the kit's main branch behind 1.0.0 to 1.0.4.

**If your copy says 1.0.3, 1.0.2, 1.0.1 or 1.0.0,** read the entries below back to your version as well. Everything under **What you need to do** for those versions is listed again here, so you can do it all in one go. **If your copy says 1.0.0,** paste the update prompt from the kit, not from your copy, as the 1.0.1 entry says.

### Security fixes

- **Keep never puts one guest's dietary need and note on someone else's reply.** On a shared computer, the next person could press **Change this reply**, type their own name and email over it, and send it with **Keep** still ticked. Their reply was saved with the first guest's need and private note, and the caterer's list and the CSV showed them under the wrong name. Keep now carries them only into a reply that is still the same guest's, under a name that fits the earlier one, as the admin page counts it. Otherwise the page saves nothing yet and says the need and the note stay with the earlier reply, so the new guest can add their own. Typing a new name also unticks Keep on the page.
- **Remove and Erase act only once, and only on the household you were asked about.** A refresh, the Back button or a co-host's tab left open used to send the answer again and act on whoever held that household_id by then, so it could erase another family an import had given the id, or stop the new link of a household you had brought back. Each question now carries a one-time mark and a fingerprint of the household. An answer sent again says it was done already, and one about a household that changed since you asked changes nothing and says so. Erase for one person works the same way.
- **The privacy check finds the signing key in what `wrangler d1 execute` prints.** The key that signs every admin and guest sign-in stops the check in each way Wrangler shows the settings table: as JSON, in a table drawn with lines, or as `signing_key: …`. A database export's rows stop it too when they start with spaces or a tab. The key itself is never printed in the message.
- **The privacy check reads more of an SVG's hidden words.** A drawing in `public/` now stops on a link's `xlink:title`, an app's own instructions between `<?` and `?>`, a designer's name for a part in a `class`, any `data-` setting or a class name in its styles, and a name written with single quote marks. A name an app makes up itself, like `cls-1` or `st0`, still passes.

### Other fixes

- **Sending again after a relative's change no longer drops their dietary need or note.** When two family members replied at once, the page that said "Your household's reply changed" listed the need as a difference but left its box empty, and sending again, as the page asked, saved the reply without it. A need or note only the newer reply has is now filled back in, with "Uncheck the box to remove it" under it, and the link in the list goes to the box. A need or note that differs says what the reply has now.
- **A household is reminded to sign out on a shared device.** Its reply form and thank-you page show its dietary need and note in full, and now also say "On a shared device, sign out when you're done," as the shared-password form already did.
- **The error page has a Sign out button while the database isn't answering.** A guest who opened their link on a borrowed device during an outage can now sign out there. The button shows only to a browser that is signed in.
- **Send comes back after a stopped send.** A guest who pressed the browser's Stop button while a reply was on its way was left with Send stuck on "Sending…" until they reloaded the page. It now comes back after 15 seconds.
- **Small fixes on the reply form.** An empty count no longer reads its "Enter 0" sentence twice to screen readers. The shared-password form says "You replied on November 29" without the year, as a household's does. A reply sent back with something to fix starts its tab title with "Error:", so a screen reader hears it without JavaScript too.
- **An old preview's Apply after Delete everything says so, and offers no Apply.** It used to say the guest list changed and show a fresh preview with an Apply button that brought every guest back with new links. It now says Delete everything was used since that preview, and the guest list stays empty until you import again on purpose.
- **Invisible characters pasted into the sheet no longer change who a row is.** A zero-width space or a similar character in an id, email, phone or Y or N cell, as a paste from a web page or chat can leave, made the preview add a person and take the same person off. They're now dropped there. Names keep the joiners and direction marks their scripts need.
- **A title row above the header gets a clear message.** A line like "Our guest list" or Excel's `sep=,` above the header used to get a message that the household_id, first and event columns were missing. The preview now says which row is the header and to delete the rows above it.
- **The admin door names `.dev.vars` on your own computer.** When the admin password isn't set or breaks a rule on the local site, it used to say to change it in Cloudflare. It now points to `.dev.vars`, where the local site reads its passwords.
- **The Settings page says "When the event is over"** above Delete everything, not "When the celebration is over", for a memorial, an unveiling or a shiva.
- **Guide 6 says what else to change for an event that isn't a celebration,** `doorTitle` and the hero's lines, and its list of times when families don't hold weddings now names Ramadan, Muharram, Pitru Paksha and the Orthodox fasts.
- **The sample check finds the sample's own sentences, not just its names.** If the sample's names and town were swapped for yours with find and replace, the deploy now stops on the sample's made-up stories, like "bakes the family's favorite lemon cake" or "met on a rainy Tuesday", on three or more of its sentences about hotels and plans, and on its places under another town's name, like "Millbrook Boathouse". A sentence that's true of your event too is kept with `KEEP_SAMPLE_WORDS`, and a page that shares an ordinary word with the sample is fine.
- **A route on a country's own domain counts as the whole site.** A `wrangler.jsonc` route for a name like `example.co.uk` or `example.com.au` now stops a deploy as `example.com` does, and a part of it like `party.example.com.au` still passes.
- **The privacy check reads an email or phone number however it's typed.** An `@` written as `&#64;`, `&#x40;` or `&commat;`, and a phone number split by tabs or by ー, are now found.
- **A private event's address can't slip out another way.** For an event with `privateAddress: true`, the check names a street address typed as its `place`, and a map link in its `note` whose words spell the address, and a deploy stops on either. An `address` line turned off with `//` in `event.config.ts` stops a deploy too, since anyone who can open your repository could read it. Another street address in a comment only warns.
- **A theme missing from `src/themes/index.ts` is named plainly.** If a theme file isn't in the list, or the list names a file that's gone, the check names the file and the theme, instead of saying "there is no theme called".
- **An email in `event.config.ts` points you to admin Settings.** The message says to type your own address under **How guests can reach you**, where signed-in guests see it, instead of suggesting an `example.com` address. A phone number there gets the same advice.
- **A wrong `lang` for the name in another script says what to type.** For `hero.otherName`, a language's name, like `Malayalam`, gets "Use the short tag for the language, like 'ml' for Malayalam."
- **START-HERE says plainly when two of Path A's stops can only warn.** When Cloudflare's copy of your repository can't read GitHub, a change saved straight to `live` goes live, and an older build can replace a newer one, with only a warning in the build log. Step 8A-3 now quotes both warnings, and says to never let anyone commit to `live` and to check **Deployments** after each publish if you see one.
- **START-HERE no longer says `npm run deploy` works with the ARM64 Node.js on Windows.** Each deploy runs the tests, and one of them starts your built site with a part of Cloudflare's tools that has no ARM64 version for Windows. It now says to switch to the x64 Node.js.
- **Guide 1 warns before you move a domain to Cloudflare.** Moving a domain that's somewhere else, like GoDaddy or Squarespace, moves its email records too, and one can go missing. It says to ask whoever manages the domain first, or to buy a separate name for the event.
- **On Path B, guide 1 says to look at a change with `npm run preview`,** which runs the built site the way Cloudflare does, not `npm run dev`. It also says that a fix on the event day needs the computer you deploy from, and that **Rollback** in the Cloudflare dashboard works from any device, a phone included.
- **AGENTS.md and guide 1 describe the sample-name stop the way the check runs it.** A sample person's first name, like Dana, stops a deploy on its own unless it's one of your own names in `event.config.ts`, so an aunt named Dana on your FAQ page needs `KEEP_SAMPLE_WORDS="Dana"`. They used to say such a name stopped counting once the rest of the sample was gone.
- **AGENTS.md says the shared-password replies are counted in the open event's big number,** as the **Replies** page and guide 6 say, so an assistant never tells you to add them in again for the caterer.
- **AGENTS.md lists what the privacy check looks for** in a copy of the database or its settings, the signing key included, and in a drawing in `public/`, like the names a designer gave its layers.
- **The sample date notes name the other faiths' days that fall on them.** The bar or bat mitzvah sample's party is also on Pentecost Sunday in Western churches, and the wedding sample's ceremony falls in Pitru Paksha, when many Hindu families don't hold weddings.
- **The wedding sample's registry note names gift customs besides a registry,** like cash in a card, red envelopes, shagun or a money dance, and its ceremony guide spells pyebaek the standard way.
- **Guide 7's prompt for the guide page asks your assistant to explain each custom in plain words and never make one up.** It also has the assistant list the customs it kept from the sample, so you can check each one with your rabbi, officiant or family.
- **The packages the kit builds with are refreshed** to their newest fixes, Wrangler 4.169.1 among them.

### New things

- **The privacy check warns about each photo over 200 KB.** It names the photo and its size, and says to shrink it to about 150 KB and 1600 pixels across, so pages load quickly on phones. It doesn't stop the deploy.

### What you need to do

- **If a deploy now stops on the sample's wording or places,** change or remove each sentence it names in the file it names. If one is really true of your event, add it to `KEEP_SAMPLE_WORDS`, as you would a place ([guide 1](guides/01-setup.md#what-every-deploy-checks-first)).
- **If an event has `privateAddress: true` and a deploy now stops on its place, its note or a comment,** change the place to words like "At our home", take the map link out of the note, and delete the commented `address` lines from `event.config.ts`. The address stays in admin Settings.
- **If you deploy from a Windows computer with an ARM processor and have the ARM64 Node.js,** uninstall it, install the x64 one from nodejs.org, and run `npm ci` again before your next `npm run deploy` ([START-HERE.md, step 8B](START-HERE.md#step-8-path-b-put-it-online-from-your-computer)).
- **If your copy says 1.0.3, 1.0.2, 1.0.1 or 1.0.0, also do these, which came in 1.0.4:**
  - **On Path B, run `npm ci` before each `npm run deploy`,** so the packages your copy lists are the ones that go live ([START-HERE.md, step 8B](START-HERE.md#step-8-path-b-put-it-online-from-your-computer)). On Path A, Cloudflare does this for you.
  - **If a deploy now stops on a route in `wrangler.jsonc`,** delete that route, and add the web address in the Cloudflare dashboard instead ([guide 1](guides/01-setup.md#optional-your-own-web-address)). A web address already attached in the dashboard keeps working.
  - **If a deploy now stops on an `address` for an event with `privateAddress: true`,** delete the address lines from `event.config.ts` and type the address in admin Settings.
  - **If your copy says 1.0.0 and the build or the check says `content/photos/placeholder.png` is the kit's own sample photo from version 1.0.0,** delete that file. Its hidden details are notes from the program that drew it, not anything about you or your phone. The kit's newer sample photo doesn't have them. Then put your own photo in `content/photos/`, or take the photo out of your pages, as the sample check asks.
- **If your copy says 1.0.2, 1.0.1 or 1.0.0, also do these, which came in 1.0.3:**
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

## 1.0.4

Fixes for copies that say 1.0.3, 1.0.2, 1.0.1 or 1.0.0 in their `package.json`. The update prompt compares your files with this version one by one, so it brings in whatever your copy is missing.

Versions 1.0.0 and 1.0.1 each name several states of the kit's main branch. The update works out which files your copy started with from its first commit, the one **Use this template** made. [Early versions and their commits](#early-versions-and-their-commits), at the end of this file, lists the commits behind each of those numbers.

**If your copy says 1.0.2, 1.0.1 or 1.0.0,** read the entries below back to your version as well. Everything under **What you need to do** for those versions is listed again here, so you can do it all in one go. **If your copy says 1.0.0,** paste the update prompt from the kit, not from your copy, as the 1.0.1 entry says.

### Security fixes

- **A shared-password guest's dietary need and note stay private on a shared device.** The thank-you notes a reply leaves in the browser now count only for the sign-in that sent it, and **Sign out** deletes them, so the next person to sign in on that computer is never shown the last guest's reply. A guest who comes back still sees **What you sent**, with the name, contact and how many are coming, but the dietary or accessibility need and the note are only said to be saved, because the sign-in lasts until after the events. **Change this reply** has a **Keep** box, ticked, that carries them into the changed reply without showing them. The shared-password form and its thank-you page now say "On a shared device, sign out when you're done."
- **An old Apply page can't bring the guest list back after Delete everything or Erase.** Reloading the "Save these personal links now" page, or pressing Apply on a preview made before the delete, saved every household again with its contact details and new links. A preview made before Delete everything or an Erase is now refused, and the site keeps a record of every Apply it ran, so the same one can never run twice.
- **The privacy check reads the layer names in an SVG in `public/`.** Figma and Illustrator save each layer's name in the drawing, as `id` or `data-name`, and a layer named after the couple or a street went out where anyone could open it. It now stops on a layer name made of real words, a label for screen readers (`aria-label`), a note inside the drawing's styles and a DTD entity. Names a drawing app makes up itself, like `Layer_1` or `clip0_1_2`, still pass.
- **A deploy from a computer stops when `node_modules` doesn't match `package-lock.json`.** After a pull that brought in a package update, like a security fix merged on GitHub, `npm run deploy` built the site with the old packages and every check passed. It now says "Run npm ci, then deploy again."
- **A deploy stops on a zone route that would take over a website already on the domain.** A route in `wrangler.jsonc` on a whole domain, its `www` address, or one that starts with `*` sent every visitor of the family's own website there to the event's sign-in page, with nobody asked. A route on an address of its own, like `event.example.com/*`, still passes.
- **The stop on `--domain`, `--route` and `--routes` works on Windows too.** It reads Wrangler's command line through PowerShell there. Where that can't be read, the deploy says the command wasn't checked instead of passing in silence.
- **The privacy check catches more ways of writing an email or a phone number.** A phone number with a math minus sign or a middle dot between its parts, a `mailto:` link with `%40` for its @, an address at a domain written in another language's letters, and a copy of the database's rows alone, as `wrangler d1 export --no-schema` makes, or a row with the signing key, now stop it.
- **A deploy stops while an event with `privateAddress: true` still has an `address` in `event.config.ts`.** The site never showed it, but it stayed in the repository for good. A build and a check still only warn, while you work on your copy.

### Other fixes

- **A double tap on Send reply no longer says the reply wasn't saved.** When a household's form arrives twice, the second copy now ends on the thank-you page when it says exactly what is saved, instead of saying someone else changed the reply. Send also stays pressed once a reply form is on its way, so a double tap on the shared-password form no longer adds a second row marked "replaced by the newer reply".
- **A household told its reply changed sees which answers differ.** When a relative saved first, the message above the form now lists each answer in the form that differs from the reply saved now, and each of those questions says what the saved reply has, so sending again never quietly undoes someone else's change.
- **A household invited to no event isn't thanked for a reply it never sent.** Its home page and RSVP page now say there's nothing to reply to yet, and the RSVP page has no form to send.
- **A household whose link you replaced or removed is told why.** The password door it lands on now says its personal link no longer opens the site and points to "Lost your personal link, or need help?". Only a browser that was signed in with that link sees it.
- **"Sam Lee" and "Sam Lee Jr." replying from one phone both count.** Two shared-password replies now count as one guest's only when both names have the same Jr., Sr., II, III or IV, or neither does. A shortened first name still fits a longer one, so "Pat Lee" fits "Patricia Lee", and "Dan Okafor" still fits "Dana Okafor", because nothing in the letters tells Dana from Daniel. The older reply stays on the **Replies** page, marked with the newer reply's name, so you can spot two people counted as one.
- A family that types too big a number, or a number below 0, is now told "a number from 0 to" its limit either way, for adults and children alike.
- In Windows high contrast mode, a question left open keeps its bar at the left, as a border.
- The demo banner's styles load only while the banner shows, so a real site no longer downloads them.
- **The Replies page says the same as guide 6 about a second reply.** It said a newer reply with the same email or phone counts in place of the older one even under another name. A name that fits the first one, like Pat Lee and then Pat and Sam Lee, replaces it, and another name, like Sam Lee, counts as another guest, as the counts have it.
- **Erasing one person offers to take their name out of a household name you typed.** A name like "Kim & Lee" kept greeting the household with Lee's name after Lee was erased. The confirmation now says so and offers, checked already, to change it to a name made from the people who stay.
- **Choosing an Excel or Numbers workbook on the Guest list page says to save it as CSV UTF-8 first.** It used to read the file as text and say its encoding was wrong.
- **Guide 7's prompt for a guide page starts from the page your kit already has,** `what-to-expect.md` in the mitzvah kit or `ceremony-guide.md` in the wedding kit. It used to make a new `what-to-expect.md` every time, which gave the wedding kit a second ceremony guide sharing a menu place with the reception page.
- **The sample's people stop a deploy on their own.** With every `sample: true` line deleted, a page that still said "Avery chants from the Torah" or "please ask Jamie or Morgan" passed every check, because the sample's names counted only next to another leftover. Now a page that names one of the sample's people counts by itself, unless one of your own names in `event.config.ts` (`hero.name`, `hosts`, `contact` or `siteName`) is that name, so a family named Dana still passes. To keep one on purpose, the message names the `KEEP_SAMPLE_WORDS` to set.
- **A 1.0.0 copy's old sample photo is called what it is.** The check used to say `content/photos/placeholder.png` held hidden details from your phone or camera. It now says it's the kit's own sample photo from 1.0.0, with notes from the tool that drew it, and to delete it.
- **The privacy check says when Git couldn't list the files.** Without Git installed, or outside a Git copy, it checked only `content/`, `src/`, `public/` and `event.config.ts` and still printed "passed". It now warns that the other files weren't checked.
- **`PORT=4400 npm run check:dev` stops when that port is taken,** before it signs in anywhere. It used to send its made-up password to whatever program held the port and fail with a misleading answer.
- **`npm run check:dev` leaves out every kind of file the privacy check stops on** when it copies your site to the system's temporary folder, archives and slide decks included. The two now share one list.
- **A missing `wrangler.jsonc` is called missing,** and a `wrangler.json` beside it is named, instead of a message about a missing quote mark.
- **The command that passes several deploy stops at once counts the stops,** not the variables, in "To pass all N of the checks above that name a variable".
- **README's folder table says to keep `scripts/`,** with `test/` and `src/demo/`. The tests run the scripts for testing on a computer, so a copy without one stopped every publish with raw errors. Only the two preview scripts may go.
- **`npm run smoke` says what it leaves behind.** It removes its test household and replies, and the counts of sign-in tries it adds stay until the site clears them after three days.
- **On Path B, START-HERE says to run `npm ci` before each later `npm run deploy`.** Without it, a change that updated a package, like a security fix merged on GitHub, was built with the old package still on your computer, so the old code went live while every check passed.
- **AGENTS.md tells assistants never to add `routes` to `wrangler.jsonc`.** A zone route like `example.com/*` takes that whole domain on the next deploy, so a family's own website there would show the event's sign-in page instead. Web addresses are added only in the Cloudflare dashboard.
- **The update finds your copy's starting commit again.** Its step compared a full tree hash with a shortened one, so no commit ever matched, and it fell back to the version table. It now reads full tree hashes.
- **The RSVP page reads right for a L'Chaim, and for titles in Portuguese or Dutch.** "Coming to the L’Chaim Kiddush?" keeps its "the", since L'Chaim is Hebrew for "to life", not a French article. A title that starts with its own Portuguese or Dutch article, like "O Casamento" or "De Bruiloft", gets no second one in front.
- **Guide 4's prompt for a new font has `package.json` and `package-lock.json` change together,** by running `npm install` on a computer or with an assistant that can run commands. A `package.json` edited by hand stops Cloudflare's build with "package.json and package-lock.json are not in sync".
- **Guide 1 says when you need Workers Paid,** about 5 dollars a month from your first guest list import until after the event, as README and START-HERE do. It used to call Cloudflare a free account.
- **The bar or bat mitzvah sample says what a gift in multiples of 18 is,** a check or cash, like $36 or $54, with a note to write it in your own currency. Its service dress code reads "Dressy clothes, like a suit or a dress", since dress for a daytime wedding differs from one culture to another.
- **Both samples' event dates point to guide 6's interfaith calendar,** since they were checked against one calendar only. The bar or bat mitzvah sample's party is on the expected date of Eid al-Adha.

### New things

- **Guide 6 explains `kind: 'other'`** for a memorial, an unveiling or another event that isn't a celebration. Shared-password guests are then thanked with "We look forward to seeing you." instead of "We can’t wait to celebrate with you."
- **Guide 6 says what to expect right after you announce an open event.** Past 30 shared-password replies in ten minutes, the next guests are asked to try again in a few minutes. It suggests announcing in waves and using personal links for guests you know.

### What you need to do

- **On Path B, run `npm ci` before each `npm run deploy`,** so the packages your copy lists are the ones that go live ([START-HERE.md, step 8B](START-HERE.md#step-8-path-b-put-it-online-from-your-computer)). On Path A, Cloudflare does this for you.
- **If a deploy now stops on a route in `wrangler.jsonc`,** delete that route, and add the web address in the Cloudflare dashboard instead ([guide 1](guides/01-setup.md#optional-your-own-web-address)). A web address already attached in the dashboard keeps working.
- **If a deploy now stops on an `address` for an event with `privateAddress: true`,** delete the address lines from `event.config.ts` and type the address in admin Settings.
- **If your copy says 1.0.0 and the build or the check says `content/photos/placeholder.png` is the kit's own sample photo from version 1.0.0,** delete that file. Its hidden details are notes from the program that drew it, not anything about you or your phone. The kit's newer sample photo doesn't have them. Then put your own photo in `content/photos/`, or take the photo out of your pages, as the sample check asks.
- **If your copy says 1.0.2, 1.0.1 or 1.0.0, also do these, which came in 1.0.3:**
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

## 1.0.3

Fixes for copies that say 1.0.2, 1.0.1 or 1.0.0 in their `package.json`. The update prompt compares your files with this version one by one, so it brings in whatever your copy is missing.

Versions 1.0.0 and 1.0.1 each name several states of the kit's main branch. So the number in your `package.json` doesn't always say which files your copy started with. The update now works that out from your copy's first commit, the one **Use this template** made. [Early versions and their commits](#early-versions-and-their-commits), at the end of this file, lists the commits behind each of those numbers.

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

Versions 1.0.0 to 1.0.6 came out on each kit's `main` branch, and 1.0.0, 1.0.1 and 1.0.6 kept their number while more changes went in. A version the maintainers have also published as a GitHub Release has a `v` tag, like `v1.0.4`, but its row here still names the commits a copy could have started from. Each commit below is on `main` and has that `version` in its `package.json`, oldest first. A copy made with **Use this template** on one of those days started from one of them. The update matches your copy's first commit against these, so it knows which files the kit gave you. A commit marked broken fails the kit's own tests, so nothing built from it publishes. A copy that started from one isn't up to date, even when its version is the same as the newest release's, and the update brings it to that release.

| Version | Bar or bat mitzvah kit (`brit-mitzvah-website`) | Wedding kit (`wedding-website`) |
| --- | --- | --- |
| 1.0.0 | `2913a54`, `e9d71e5`, `ea171d8`, `d7f88e0`, `f134ec9` | `0bd9360`, `e703ded`, `970ed3a`, `6e89ec9`, `b9eba81` |
| 1.0.1 | `325bf1e`, `f8a2b49` | `e414d49`, `1506757` |
| 1.0.2 | `ef5de26` | `871be42` |
| 1.0.3 | `d09b98f` | `be7259b` |
| 1.0.4 | `3f35374` | `006ae1b` |
| 1.0.5 | `91ffee5` | `8878c96` |
| 1.0.6 | `ecfb96a` (broken: its tests fail on Node 23 and newer), `01aacfe` | `b5788d3` (broken: its tests fail on Node 23 and newer), `5296c00` |

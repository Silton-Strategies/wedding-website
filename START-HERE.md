# Start here

This is your guided setup. By the end, your site will be online, you'll have signed in as a guest and as the host, and you'll be ready to send personal links. Writing your pages and building your real guest list can take longer, and you can do those at your own pace.

Each step says what to do, what you'll see, and what to paste to your AI assistant. Take them in order. If a step goes wrong, tell your AI assistant exactly what you see on the screen. That is almost always enough for it to help.

## Three things to know first

**Keep passwords out of the chat.** Your AI assistant never needs your real passwords. You'll type them into Cloudflare yourself in step 9.

**Keep your guest list out of the code and out of the chat.** Guests' names, emails and phone numbers never go into your GitHub copy, not even for a moment. You keep the list in a spreadsheet and bring it in on the site's admin page. If you want help with the spreadsheet, show your AI assistant made-up rows instead of real ones.

**Only the live branch publishes your site.** Your copy has a main branch, where finished changes wait, and on Path A below a second branch named `live`, which is what Cloudflare puts online. Saving to main never publishes anything. You and your assistant make edits on a separate branch and merge them into main when they look right. Publishing is then one deliberate step that you decide on: merging main into live. Anyone or anything that can push to live can publish, so your assistant's promise to ask you first is what keeps it deliberate. For the weeks around your reply date and the event, we recommend a second lock, a **Deploy** button you press yourself ([guide 1](guides/01-setup.md#press-deploy-yourself-in-the-busy-weeks)).

## Pick your path

There are two ways to put the site online. Both end in the same place.

- **Path A: everything in the browser.** You connect your GitHub copy to Cloudflare once. From then on, you publish by merging main into the live branch, and the site updates a few minutes later. Pick this if you'd rather not install anything. Path A has no preview: guests and you see a change at the same moment, when it's published. If you want to look first, you can add a second, practice site later ([guide 1](guides/01-setup.md#optional-a-staging-site-to-look-at-changes-first)).
- **Path B: from your own computer.** You install a few free tools and publish with one command. Pick this if you use Claude Code or Codex on your computer, or you'd like to see each change run on your computer before it goes live.

Steps 1 to 7 are the same for both. Step 8 splits into A and B.

---

## Step 1. Make your own copy

**Do this:** On this kit's GitHub page, select **Use this template**, then **Create a new repository**. Give it a name, like `our-celebration`, with no family names in it, because Cloudflare suggests the repository's name for your site's public address later. Choose **Private**. Then select **Create repository**.

Keep it private. Your event details, pages and photos will live in this copy, and a public repository lets anyone on the internet read them, even though the site itself has a password. GitHub's check fails on a public copy. Every deploy, from Cloudflare or from your computer, asks GitHub whether your copy is public or a fork, and stops when it is, or when GitHub can't say ([guide 1](guides/01-setup.md#what-every-deploy-checks-first)). Don't use GitHub's **Fork** button for this, because a fork of the kit is always public, and GitHub turns its checks off at first in a new fork.

**Hear about fixes.** Your copy doesn't update by itself. On the kit's GitHub page, select **Watch**, then **Custom**, and check **Releases**, so GitHub tells you when a new version comes out. Each one lists its security fixes first, in the release and in `CHANGELOG.md`. In your own copy, open **Settings**, then **Code security** (or **Advanced Security**), and turn on **Dependabot alerts**. [After launch](#after-launch) has a prompt that brings a fix in. **Use this template** copies the kit's main branch as it is on the day you copy it, and your copy's version is the `"version"` in its `package.json`.

**You'll see:** Your own copy, at an address like `github.com/your-name/our-celebration`. GitHub calls a copy like this a repository, or repo. Everything you change from now on happens in your copy, never in the kit.

Your copy also has the kit's forms for reporting a problem with the kit, in `.github/ISSUE_TEMPLATE`, and its pull request form, `.github/pull_request_template.md`. They warn that anyone can read what you write, which is true only on a public repository like the kit's own. In your private copy, only the people with access can read it. If you'd like to use GitHub's **Issues** tab for your own planning notes, you can delete that folder from your copy, and the pull request form too. Keep guests' details out of issues and pull requests, the same as out of the files.

**Paste this to your AI assistant:**

```text
I just made a private copy of an event website kit on GitHub:
(paste the address of your repository here)
Please read START-HERE.md and AGENTS.md, then walk me through setup one step
at a time. I'm not a programmer. Use plain words. Make changes on a separate
branch. Ask me before you merge anything into main, and ask me again
before anything reaches the live branch or gets deployed, because that
publishes the site.
```

## Step 2. Check what your AI assistant can do

**Do this:** Connect your assistant to your GitHub copy, if it can connect, and give it access to this one repository only. Assistants differ. Claude Code and Codex can usually open a repository, make a branch and change files. A regular Claude or ChatGPT chat may only be able to read, or may not connect at all. Then ask the question below.

**You'll see:** Your assistant lists the files in your copy, like `event.config.ts` and `content/pages`, and says plainly what it can and can't do there.

If it can't do a step, it can still tell you exactly what to change, and you do that step yourself on the GitHub or Cloudflare website. On GitHub, the pencil button edits a file. Choose **Create a new branch** when you save, not the main branch. When you type into `event.config.ts` yourself, an apostrophe inside words needs care, like the one in Morgan’s. Either type a curly apostrophe (’), or, if that's hard to type on your keyboard, as it is on most Windows ones, change the straight quote marks around those words to double ones, like "Lee and Morgan's family". A straight apostrophe inside single quotes ends the words early, and the build then stops with a message that says so. Around the words themselves, keep straight quote marks. An editor like TextEdit, Word or Notes types curly ones there by itself, and so does an iPhone or iPad keyboard, even on GitHub's website, unless **Smart Punctuation** is off under **Settings**, **General**, **Keyboard**. The build stops then too, with a message that names the line.

**Paste this to your AI assistant:**

```text
Before we start, please check what you can do in my repository:
1. Can you see the files? List the main folders in a sentence each.
2. Can you see any other repository of mine? You should only need this one.
3. Can you make a branch, change a file there, and open a pull request?
4. Can you run commands like npm ci and npm run build?
5. Is my repository private? Check before you write any of my real details
   into it, and if it's public or you can't tell, stop and tell me.
Tell me plainly which of these you can't do, so I know which steps are mine.
```

## Step 3. Tell your AI assistant about your event

**Do this:** Fill in the blanks below and paste it. Leave out anything you don't know yet. You can change all of it later.

**You'll see:** Your assistant updates `event.config.ts`, the one file that holds your event's names, dates, times and places. Right now it holds this kit's made-up sample event, with made-up names and places. All of that gets replaced with yours. Each event also gets a short id, its slug, like `party`, which becomes a column in your guest list. It uses lowercase letters, numbers and hyphens, up to 31 characters, and your assistant picks it. If you'd like, your assistant can also show the name in a second script, under the name on the home page. Give it that name exactly as your family writes it. A Hebrew name is often a different name from the English one, the one a child is called to the Torah by, and a name in Chinese or Korean characters is one your family chose, so nobody can work either out from the English spelling. For a script like Korean, Chinese, Arabic or Devanagari, it uses `hero.otherName`, with the name and its language, like `otherName: { text: '하늘', lang: 'ko' }`, so screen readers read it in that language's voice. For a name in Hebrew letters, it uses `hero.hebrewName` instead, which shows in a Hebrew font, right to left. If you have both, the other script shows under the Hebrew name. For a language written right to left, like Arabic, Farsi, Urdu or Yiddish, it adds `dir: 'rtl'` ([guide 5, step 6](guides/05-accessibility.md)).

The sign-in page stays neutral. It says “You’re invited” and shows no names, dates or places to anyone who isn't signed in. Your assistant can change those words with `doorTitle`. To show your event's name there instead, it can set `showNameOnDoor: true`, but then anyone who has the address can read the name.

**Paste this to your AI assistant:**

```text
Please update event.config.ts for my event. Replace every made-up detail.

What kind of event: (for example: a wedding, a bar, bat or b'mitzvah, b'nai or b'not mitzvah for twins or a group of adults, or another celebration)
Whose celebration: (for example: Jamie Park and Morgan Ellis, our daughter Avery Rose Goldman, or our child Avery)
Their name in another script, if you'd like it shown, exactly as your family writes it: (optional, like Hebrew, Korean or Arabic, and which language it is.
  For a Hebrew name, the name they're called to the Torah by, spelled as your rabbi or tutor gave it.)
Their pronouns, so the site's wording fits: (for example: she, he, they, or each person's own)
What we call the ceremony: (for example: wedding, bat mitzvah, b'mitzvah, b'nai mitzvah, or your community's own name for it)
Hosted by: (as you'd sign a card, for example: Dana and Chris, Dana, or Dana and Sam with Chris)
Who guests should contact with questions: (names only, for example: Dana or Chris.
  Your email or phone number goes in the admin Settings page in step 10.)
Town or city:
Time zone: (for example: US Eastern, US Pacific, Europe/London or Asia/Jerusalem)
Last day to reply:

The events, one per line, in order:
- Name, day, start time, end time, place, street address, a short note
  guests see with it (like the dress code or a meal after), and whether
  everyone with the guest password can see it or only invited households.
  (for example: Ceremony, Saturday May 15 2027, 10:00 AM to 12:30 PM,
  Quillmere Community Hall, 100 Quillmere Avenue, everyone)
  (for example: Welcome Dinner, Friday May 14 2027, 6:30 PM to 9:30 PM,
  Quillmere Orchard Hall, 48 Quillmere Orchard Road, invited households only)
- Is any event at a private home? If so, don't put its address in the file.
  I'll type it on the admin page later.

Ask me about anything you'd otherwise have to invent. Never write a name
in another script yourself, in Hebrew letters or any other: if I haven't
given it exactly, ask me for it. When you're done, show me what you
changed in plain words.
```

## Step 4. Give your site its name

**Do this:** Pick a short, neutral name using only lowercase letters, numbers and hyphens, like `spring-celebration` or `garden-party-2027`. It becomes part of your free web address, which looks like `spring-celebration.your-cloudflare-name.workers.dev`. Leave out family names. The sign-in page doesn't show who the event is for, but the address does, to anyone who has it. Don't use `demo` as a part of the name either, like `spring-demo-party`, because that's kept for demo sites. A word that only contains it, like `pandemonium`, is fine.

**You'll see:** Your assistant changes two lines in `wrangler.jsonc`, the file that tells Cloudflare how to run your site. One is the site's `name`. The other is the `database_name`, the name of the database where the guest list and replies are kept. They must match, and neither can stay `my-event-site`. `npm run build` stops if they don't match, and a deploy, from your computer or from Cloudflare, also stops while they still say `my-event-site`. The site also writes its name into its database the first time it runs, and refuses to open a database that holds another site's name. That guard only catches a different name, so each site needs a name of its own in your Cloudflare account. If you already have another site there, like one from an earlier event or a staging site, pick a name none of them uses. A second site with the same name would replace the first one's site and open its guest list. On Path B, the first deploy checks this. When your Cloudflare account already has a Worker or database with the name, it stops with "Nothing was published, because your Cloudflare account already has…" and says what to do. When it can't ask Cloudflare, it warns that nothing checked the name, so look in the dashboard yourself. On Path A, nothing checks it for you, so look under **Workers & Pages** and on the D1 page first.

**Paste this to your AI assistant:**

```text
In wrangler.jsonc, please set "name" to (your site name) and set the
"database_name" in d1_databases to the same thing. Don't change anything else.
```

Pick the name now and keep it. Changing it once the site is live takes several steps, and every personal link you've sent with the `workers.dev` address has the old name in it, so each one stops working until you send it again ([guide 1](guides/01-setup.md#if-something-goes-wrong), under "This site isn't ready yet"). On Path B, a new name before the `database_id` is in `wrangler.jsonc` would also give the site a new, empty database.

## Step 5. Pick a look

**Do this:** Choose one of the five themes.

- **Art deco:** onyx, champagne gold and ivory, with fine deco corners. Glamorous and formal.
- **Classic garden:** ivory, sage and deep green with a soft serif. Warm, romantic and outdoorsy.
- **Modern minimal:** black and white, one clean typeface, lots of space. Simple and confident.
- **Bold celebration:** deep plum, coral and cream with lively rounded type. Fun and full of energy.
- **Sea glass:** deep teal, sea glass and apricot on soft paper, with a fine arch over each frame. Calm and warm.

Or describe your invitation and ask for a theme of your own. [Guide 4](guides/04-design-and-themes.md) has more.

**You'll see:** One word changes in `event.config.ts`. You'll see the look itself after step 8.

**Paste this to your AI assistant:**

```text
Please set the theme in event.config.ts to (art-deco, classic-garden,
modern-minimal, bold-celebration or sea-glass).
```

## Step 6. Write your pages

**Do this:** Look at the sample pages in `content/pages`. Each one is a plain text file that becomes a page with a link in the menu, like travel, questions and answers, gifts or a registry, and a page about the people being celebrated. They're all about the made-up sample event, so each one needs your words or needs to go. The sample photo in `content/photos` is a placeholder too.

Sample pages make promises that may not be true for you. Replace or remove each of these:

- [ ] Names of the people celebrated, the hosts and the wedding party or family honors
- [ ] Dates, times, places and addresses
- [ ] Your children policy, and who is welcome at each event
- [ ] Accessibility details you've confirmed with the venue, like step-free routes, ramps and restrooms
- [ ] Keep the RSVP form's promise. It tells guests "We share dietary and access needs only with the people who need them to get things ready," so share those needs only with them, such as your caterer and venue.
- [ ] Transport, like a shuttle, parking or room blocks at a hotel
- [ ] Registry, gift or charity links
- [ ] Livestream, only if you will really stream
- [ ] Customs and dress, checked with your congregation, officiant or venue
- [ ] Pronouns and the event's name, like wedding, bat mitzvah or b'mitzvah, everywhere they appear
- [ ] The other wording in `event.config.ts`: each event's note, the reply form's note label and the home page's guide box (`guide`), like "How we got here" or "New to a bat mitzvah?"
- [ ] The `sample: true` line at the top of each page and in `event.config.ts`. Delete it once that file is all yours. Every deploy stops while any of these lines is left.

**You'll see:** Your assistant rewrites, removes or adds pages. [Guide 7](guides/07-pages.md) explains everything a page can do, like showing a page only to guests invited to a certain event.

**Paste this to your AI assistant:**

```text
Please go through every file in content/pages. They describe a made-up
event. For each one, tell me what it's for, then:
- Keep and rewrite these pages for my event: (for example: travel, faq)
- Delete these pages: (for example: gifts or registry)
- Add these new pages: (for example: a wedding party page, a things-to-do page)
Here's what I want them to say: (paste your notes, hotel names, dress code,
and anything else)
Remove any promise I haven't confirmed, like a shuttle, a room block, a
livestream or step-free access.
Also remove the placeholder photo and any line that shows it, unless I give
you a photo to use. If you delete the page that "guide" in event.config.ts
points to, update or remove "guide" too, and make its words fit my event.
Once a page is all mine, delete its sample: true line, and do the same in
event.config.ts once every detail there is mine. Ask me about anything
you'd otherwise have to invent.
```

## Step 7. Check the work

**Do this:** Ask your assistant to look over everything before it goes online.

**You'll see:** On Path B, or in Claude Code or Codex, your assistant runs the same checks Cloudflare will run. It builds the site and checks that nothing private would be left out in the open. On Path A in a regular chat, these checks run for you on GitHub for each pull request and each change to main, and on Cloudflare each time you publish. Either way, your assistant should read the changed files and say plainly what's left. Every deploy also stops while the sample's own names and places, the placeholder photo, a visible "(Hosts: …)" note or a `sample: true` line are still in the site. Notes for you between `<!--` and `-->` are fine, because the site drops them when it's built and guests never see them. A note whose `-->` is missing would show, so the deploy stops on it too. That check can't spot a sample promise that names nothing, like a dress code or a children policy, so the list in step 6 still matters. The build also stops when `guide` in `event.config.ts` points to a page that isn't there.

If your assistant runs these checks on your computer, the tests need Git that the terminal can use, from git-scm.com, even on Path A, because GitHub Desktop's own Git doesn't count. Without it, the tests stop right away and say so.

**Paste this to your AI assistant:**

```text
Before we put the site online, please check:
1. Nothing made-up from the template is left in event.config.ts or
   content/pages (the sample names like Avery Rose Goldman, Dana and Chris,
   Jamie Park and Morgan Ellis, and the sample town of Quillmere and its
   places) unless I asked to keep it. Check every item on the sample
   content list in step 6 too.
   Search for she, her, he, his, daughter, son, girl, boy, bride, groom,
   bat and bar, and check that each one fits the people and the event I
   told you about.
2. Every date, time and place matches what I told you.
3. If you can run commands, run npm ci, npm run build and then
   npm run check, and tell me in plain words whether they passed.
   If npm run check says "Not ready to publish yet", before or after
   the tests, tell me what it lists, because a deploy stops on each of
   those.
4. Save the changes to GitHub on a separate branch, tell me what you saved,
   and ask me before you merge it into main.
```

---

## Step 8, Path A. Put it online from the browser

You'll make a `live` branch on GitHub, make the database in the Cloudflare dashboard (the website where you manage your Cloudflare account), connect your GitHub copy, and then publish for the first time. Do them in this order.

These steps are for a new site. If your site is already online from your computer (Path B) and you want to publish from the browser instead, don't follow them, because they would give it a new, empty database. Follow [Switching from Path B to Path A](guides/01-setup.md#switching-from-path-b-to-path-a) in guide 1.

### 8A-1. Make the live branch and the database

On Path A, Cloudflare's automatic builds don't have permission to create a database by themselves. So you make it once, by hand. It takes a minute.

**Do this:**

1. First, make the `live` branch. On your repository's page on GitHub, select the branch menu that says **main**, type `live`, and select **Create branch live from main**. This is the branch Cloudflare will publish. You never edit it directly. GitHub now shows the `live` branch, so select the branch menu again and pick **main**. A file you edit on GitHub is saved to the branch the menu shows.
2. Sign in at dash.cloudflare.com.
3. In the menu on the left, open **Storage & databases**, then **D1 SQL database**, then select **Create Database**.
4. For the name, type the exact same name you chose in step 4. Leave the location hint empty. Select **Create**. If the dashboard says a database with that name already exists, that database belongs to another site in your account, unless it is this same site's own database from Path B. Never reuse another site's database or copy its ID, because your new site would then read and change that site's guest list. Nothing in the kit can catch this on Path A, because you paste the ID yourself. Pick a new name instead, change it in `wrangler.jsonc` as in step 4, and make the database with the new name. If it is this site's own database, because the site is already online from Path B, stop here and follow [Switching from Path B to Path A](guides/01-setup.md#switching-from-path-b-to-path-a) in guide 1 instead. It keeps the site's name, its database and every link you've sent.
5. On the new database's page, find the **Database ID**. It's a long string of letters, numbers and dashes. Copy it.

**You'll see:** An empty database with your site's name. The site fills in its own tables the first time it runs.

**Paste this to your AI assistant:**

```text
I made the database in Cloudflare. Its Database ID is:
(paste the ID here)
Please add it to wrangler.jsonc as "database_id" in the d1_databases entry,
next to "database_name". Saving to main never publishes anything, because
only the live branch does. Save this change to the main branch, and merge
the branch from step 7 into main too. Don't touch the live branch.
```

The Database ID isn't a password. It only works inside your own Cloudflare account, so it's fine in your private GitHub copy.

### 8A-2. Connect GitHub to Cloudflare

Cloudflare calls this Workers Builds. A Worker is the small program that runs your site on Cloudflare's computers.

**Do this:**

1. In the Cloudflare dashboard, open **Workers & Pages**, then select **Create application**. Use Workers, never Pages. If the dashboard asks which one, pick **Workers**. Cloudflare Pages would put the site's own program files online as plain files that anyone could read without a password, with your pages, event details and photos inside them, and it skips the checks that keep drafts off your site.
2. Choose to import a repository from **GitHub**. The button may say **Continue with GitHub** or **Import a repository**. Cloudflare asks to connect to your GitHub account. Allow it, and give it access to your site's repository only.
3. Pick your repository from the list.
4. Fill in the settings:
   - **Project name:** the exact name from step 4. It has to match the `name` in `wrangler.jsonc`, or the build stops.
   - **Build command:** `npm run build && npm test`. Type exactly this, because Cloudflare may fill in only `npm run build`. It builds the site, then runs the kit's own tests, so a change that breaks something stops before it goes live. A build without the tests publishes nothing and says "Nothing was published, because the kit's tests didn't run on this build". The tests add a few minutes to each publish. Type `&&` between them, not `;` or a new line, because a build that stops partway, like on a privacy problem, then publishes nothing either. They leave two small files, `dist/.build-passed` and `dist/.tests-passed`, behind for that check. Git ignores them, and they're harmless.
   - **Deploy command:** leave it as `npx wrangler deploy` for now. Later, for the weeks around your reply date and the event, we recommend changing it to `npx wrangler versions upload`, so nothing reaches guests until you press **Deploy** yourself ([guide 1](guides/01-setup.md#press-deploy-yourself-in-the-busy-weeks)).
   - **Builds for non-production branches** (it may say **Enable Preview Builds**): turn this off. Those builds would try to put your drafts online at an address of their own. The site's own check stops every build that isn't for the `live` branch, but leaving them off keeps it simple.
   - Leave everything else as it is, including the path, which is also called the root directory.
5. Select **Save and Deploy** (or **Deploy**).

The build command builds the site and runs its checks and tests. They stop a deploy if something private would be left out in the open, if your copy is public, if the sample's made-up names are still in it, or if a test fails. The deploy command puts it online.

Your account's free `workers.dev` name becomes part of every address, like `spring-celebration.your-name.workers.dev`. If the dashboard asks you to pick it, pick something neutral, with no family names. Then check it either way, even if your Cloudflare account is brand new, because Cloudflare may have picked one for you, and an account you've used before may hold your family name. Look on the **Workers & Pages** overview, under **Account details**, for **Subdomain**. If any part of it names your family, change it there before you send any links, because links already sent stop working when it changes.

**You'll see:** A build log scrolling by. This first build stops before going live, with a message that only the `live` branch publishes the site. If you picked the live branch here, it lists several things to fix instead, like the site's name, the sample's text and the `database_id`. That's expected too, because live was made before your changes reached main, and 8A-3 brings them in. Go on to 8A-3.

Cloudflare changes its dashboard from time to time, so this first build may look different, or ask you a question these steps don't mention. What matters is that your new Worker now shows under **Workers & Pages**. If it doesn't, publish first: do step 3 of 8A-3 below, which brings your changes into `live`. Then come back, connect the repository again as above, and pick `live` if Cloudflare asks which branch to build. That build should pass. Then do steps 1 and 2 of 8A-3 to check the branch settings.

**Paste this to your AI assistant, if a build fails with any other message:**

```text
My Cloudflare build failed. Here are the last lines of the build log:
(paste them here)
What went wrong, and what should I change? Please explain in plain words.
```

### 8A-3. Choose the live branch and publish

**Do this:**

1. In the Cloudflare dashboard, open **Workers & Pages**, then your new Worker, then **Settings**, **Build**, **Branch control**.
2. Set the **production branch** to `live`. Make sure **Enable Preview Builds** is unchecked. Save.
3. Publish: on your repository's page on GitHub, open **Pull requests**, select **New pull request**, set **base** to `live` and **compare** to `main`, then select **Create pull request**. Wait a few minutes for its check to finish with a green check, then select **Merge pull request**. A red X means something is wrong, so don't merge then, and paste the error to your assistant. A green check can still carry a warning that starts "Not ready to publish yet", shown under the check's **Details**. That means the sample's text or name is still in your site, and Cloudflare will stop instead of publishing. Paste the warning to your assistant and fix what it names on main first. Use that button as it is, which makes a merge commit. Don't pick **Squash and merge** or **Rebase and merge** from its menu, because then the next publish shows old changes again or stops with a conflict. Or ask your assistant to do it.

**You'll see:** A new build in Cloudflare. After a few minutes, it says the deploy succeeded and shows your site's address. If you changed the deploy command to `npx wrangler versions upload`, it says it uploaded a version instead, and you deploy that version from the Worker's **Deployments** tab. Your site shows a sign-in box, but no password works until step 9. That's expected. If the build fails, copy the last 20 lines of the log and paste them to your assistant.

**This is how you publish from now on.** Changes go to main first, where nothing is published. When you're ready for guests to see them, merge main into live as in step 3, or say yes when your assistant asks to. Editing a file on GitHub saves to whichever branch the branch menu shows, so check that it says main, or pick **Create a new branch**, before you save. Never edit while it says `live`. A change saved there usually stops before it goes out, because `live` then holds something main doesn't. That stop only works when Cloudflare's copy of your repository can read main to compare the two. When it can't, the change goes live anyway, and the build log only shows a warning that says "GitHub's main couldn't be read". The check that keeps an older build from replacing a newer one works the same way, and its warning says "GitHub's live branch couldn't be read". If you ever see either warning, these two checks can only warn for your site, not stop anything. So never let anyone commit to `live`, and after each publish, check under **Deployments** that what went live is what you merged. If a build ever runs on another branch, it stops with a message instead of publishing. You'll find each build under your Worker's **Deployments** in the Cloudflare dashboard.

**Paste this to your AI assistant, when you're ready to publish:**

```text
Please publish my site: show me in plain words what changed on main since
the last publish, then ask me before you merge main into the live branch.
Merge it with a pull request into live, and only once GitHub's check on
that pull request has passed. Never commit to live directly or force-push it.
```

The green check on GitHub tests your files, not your Cloudflare settings. Look in the dashboard yourself: the Worker's name, its database, the build command, the two secrets in step 9, that the production branch is `live`, and that preview builds are off.

Now skip ahead to step 9.

---

## Step 8, Path B. Put it online from your computer

**Do this:**

1. Install **Node.js** from nodejs.org, version 24 or the newest one marked LTS, which means long-term support. It's the engine that builds the site. The kit is tested on both, and Cloudflare's builds use 24. On a Windows computer with an ARM processor (Windows **Settings**, **System**, **About** says "ARM-based processor"), pick the **x64** installer, not ARM64. The local test site that Cloudflare's tools start on your computer has no ARM64 version for Windows, and `npm run deploy` needs it too, because one of the tests it runs starts your built site that way. If you already have the ARM64 Node, uninstall it, install the x64 one, and run `npm ci` again in your site's folder before you deploy.
2. Install **Git** from git-scm.com, and take the choices the installer suggests. The deploy uses it to check that your folder matches your copy on GitHub. GitHub Desktop has a Git of its own, but a terminal can't use that one, so install Git even if you use GitHub Desktop. Claude Code and Codex usually have it already. On a Mac, if the deploy later says Git is installed but can't run, run `xcode-select --install`, which adds the Apple tools Git needs.
3. Get your copy onto your computer. Claude Code and Codex do this for you. Otherwise, use GitHub Desktop: on your repository's page, select the green **Code** button, then **Open with GitHub Desktop**. Don't choose **Download ZIP**. A ZIP copy isn't connected to GitHub, so nothing you change in it is saved there, and the deploy refuses it. Put it in a folder that OneDrive, iCloud Drive, Dropbox or Google Drive doesn't keep in sync, like a new folder named `sites` in your user folder (`C:\Users\(your name)\sites` on Windows). On many Windows computers, Documents is synced to OneDrive, and GitHub Desktop suggests a folder inside it. A synced folder copies the site's tools, several hundred MB, to the cloud, and its locks on files can make `npm ci` fail.
4. Open a terminal in the folder, or ask your assistant to run these for you. In GitHub Desktop, open the **Repository** menu, then **Open in Command Prompt** on Windows or **Open in Terminal** on a Mac.

   ```sh
   npm ci
   npx wrangler login
   npx wrangler whoami
   npm run deploy
   ```

   **On Windows,** Command Prompt is the simplest choice. PowerShell, the other terminal Windows has, may refuse with "running scripts is disabled on this system". Then type `npm.cmd` in place of `npm` and `npx.cmd` in place of `npx`, which run the same tools without that setting. Or change the setting once with `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, which lets PowerShell run scripts that are on your own computer, like npm's, and still refuses a downloaded script that its maker didn't sign.

   `npm ci` downloads the exact tools the kit was tested with. `npx wrangler login` opens your browser so you can let your computer publish to your Cloudflare account. `npx wrangler whoami` shows which Cloudflare account that is. Check it before your first deploy, because the deploy makes the site and its database in that account. If it's the wrong one, run `npx wrangler logout` and log in again with the right one. If it lists more than one account, your login reaches all of them, so logging in again won't help. Add the line `"account_id": "(the Account ID of this site's account, from that list)",` near the top of `wrangler.jsonc` before you deploy, and save it to GitHub. An account id isn't a secret. Without it, the deploy stops and says so. `npm run deploy` runs the checks, builds the site, runs the kit's tests and puts it online, which takes a few minutes.

   **Normal publish.** The deploy publishes whatever is in the folder, so it wants the folder on main, with every change committed, and matching main on GitHub. Before each deploy:

   - If you merged something on GitHub's website, bring it in: run `git pull`, or in GitHub Desktop select **Fetch origin** and then **Pull origin**.
   - If you made a commit on your computer, send it up to GitHub with `git push`, or **Push origin** in GitHub Desktop.
   - Then run `npm run deploy` within 10 minutes. The deploy compares your folder with GitHub, and only a fetch that reached GitHub, from the same address, in the last 10 minutes counts. **Fetch origin** also works when the terminal's Git isn't signed in to GitHub.

   **If the deploy stops.** Nothing was published, and the message says why. It stops when:

   - The folder isn't on main, or has changes that aren't committed.
   - It can't reach GitHub to compare, because then it can't tell whether your folder is missing a change. Run `git pull` and check that it finishes without an error, or select **Fetch origin** in GitHub Desktop, and deploy again within 10 minutes.
   - The folder is behind or ahead of main on GitHub. This stops on any branch, so pull or push first.
   - Your copy is public, or GitHub can't say whether it is.
   - The sample's made-up names are still there.
   - Your copy on GitHub has a `live` branch, because then the site publishes from Cloudflare (Path A).
   - It says "Git won't open this folder". The folder belongs to another user account or sits on a drive like a USB stick, so move it into your own user folder, like a `sites` folder there.

   [Guide 1](guides/01-setup.md#what-every-deploy-checks-first) lists every stop. For a deliberate exception, run `DEPLOY_OUTSIDE_MAIN=1 npm run deploy` on a Mac or Linux, or `cmd /c "set DEPLOY_OUTSIDE_MAIN=1&& npm run deploy"` on Windows, in Command Prompt or PowerShell. It passes only another branch, changes that aren't committed and a GitHub that can't be reached, and still lists each check it skipped. A folder behind or ahead of main on GitHub always stops, so another branch passes only when it holds just what GitHub's main holds. When the deploy stops on two or more of these at once, its message ends with one command that passes them all for that run.

   That login lets your computer, and any assistant working on it, reach everything in your Cloudflare account, including the guest list. When setup is done, run `npx wrangler logout`, and log in again only when you publish.

**You'll see:** The first `npm run deploy` creates your database by itself, using the database name from step 4, and prints your site's address. When you run it in your own terminal, it also writes the new database's id into `wrangler.jsonc`. When your AI assistant runs it, the id usually isn't written, because Wrangler only does that in a terminal where you can answer it. Your assistant then finds the id with `npx wrangler d1 info (your site name) --json`, or in the list from `npx wrangler d1 list`, and pastes it in as `database_id`. The database already exists, so it never needs a new one. If it asks you to pick your free `workers.dev` name first, leave out family names, because that name becomes part of every address. Then check the address it prints either way, even if your Cloudflare account is brand new, because Cloudflare may have picked that name for you. If any part of it names your family, change it on the dashboard's **Workers & Pages** overview, under **Account details**, **Subdomain**, before you send any links. Your site shows a sign-in box, but no password works until step 9. That's expected.

**Keep that id.** Save the changed `wrangler.jsonc` to GitHub (in GitHub Desktop, commit it to main, then select **Push origin**), so every later deploy uses the same database and no replies are lost. It also lets you switch to Path A later ([guide 1](guides/01-setup.md#switching-from-path-b-to-path-a)).

**Paste this to your AI assistant:**

```text
Please run npm ci, then npm run build and npm run check, and tell me if
they passed. Then ask me before you run npx wrangler login and npm run deploy,
and run npx wrangler whoami in between, so I can check it's my account.
If it lists more than one account, ask me which one is for this site, and
add its id to wrangler.jsonc as "account_id" before you deploy.
After the first deploy, check whether wrangler.jsonc now has a database_id.
If it doesn't, run npx wrangler d1 info (my site name) --json, paste the
id it shows into wrangler.jsonc as "database_id", and save that change to
GitHub. Never make a new database for this. The deploy already made it.
Always publish with npm run deploy. Never run npx wrangler deploy on its own.
```

To publish later changes, merge them into main, then run `npm ci` and then `npm run deploy` again from main. `npm ci` installs the packages exactly as `package-lock.json` lists them. Without it, a change that updated a package, like a security fix you merged on GitHub, is built with the old package still on your computer, and the old code would go live. If you forget, `npm run deploy` stops and says so. Always use `npm run deploy`, never a bare `npx wrangler deploy`. A bare one publishes the last build as it was, so it stops when that build came from another commit, had changes that weren't committed or didn't pass the kit's tests, and says to run `npm run deploy` instead. No setting gets past those stops. `npm run deploy` runs the checks, then builds fresh and runs the tests.

**Optional: try it on your computer first.** Copy `.dev.vars.example` to a new file named `.dev.vars` and replace both passwords in it with made-up ones of your own. On Windows, Notepad adds `.txt` to a new file's name unless you set **Save as type** to **All files**, and the site never reads `.dev.vars.txt`. On a Mac, Finder hides files whose names start with a dot, and TextEdit may save formatted text the site can't read. On either one, the easy way is to have your assistant make the file. On a Mac you can also run `cp .dev.vars.example .dev.vars` in the terminal, then change the passwords in it. `npm run build` and `npm run check` warn when `.dev.vars` is saved as rich text, or when there's a file named almost like it, such as `.dev.vars.txt`, and no `.dev.vars`. The sample values in that file are printed in the kit's public repositories, so the site treats them as not set. Then run `npm run dev` and open the address it prints, on that same computer. A phone on your Wi-Fi can't open it at the computer's network address, because the site sends every such visit to `https://`, which the local site doesn't have. That file stays on your computer, and a deploy never uploads it. If your folder sits inside one that OneDrive, iCloud Drive, Dropbox or Google Drive keeps in sync, like a synced Documents folder, that service copies it to its cloud too, along with everything else in the folder. Its passwords are only for trying the site, so keep them different from your real ones. A build says "Using secrets defined in .dev.vars" and puts a copy of it in `dist/server`, only for running the site on your computer. A deploy never uploads that copy either. Your local site has its own empty database, separate from the real one. To stop the local site, press Ctrl+C in the terminal. If it keeps running in the background, which it may when an assistant started it, run `npx astro dev stop`. When an assistant starts it that way, the first start can stop with "Dev server failed to start within 30s." on a busy computer. Running `npm run dev` again works, because the second start is quicker.

---

## Step 9. Set the two passwords

The site uses two passwords, and they're the only ones it needs.

- **The guest password** opens the general view of the site, for anyone you tell it to. Make it three or more ordinary random words that are easy to type on a phone, like `maple river lantern` or `blue kite orchard sunday`, but not those exact words, because the site refuses the guides' examples. Don't take words from your invitation, like a name or the date, because anyone who has seen the invitation could guess them. It must be at least 8 characters, not counting spaces or dashes. Capital letters, spaces and dashes don't matter when guests type it, so a guest who heard it said aloud, or whose phone turns - into –, still gets in.
- **The admin password** is yours alone. It opens the guest list, the replies and the settings, and it works only at the `/admin/` address. It must be at least 16 characters and different from the guest password. Let a password manager make one for you. The site refuses an admin password that's too short or the same as the guest one, and it has to be typed exactly.

**Personal links only, if you like.** The guest password is optional. If every guest will get a personal link and you'd rather nobody came in any other way, set only `ADMIN_PASSWORD` and leave `GUEST_PASSWORD` out. The site works the same for households with their links. The front door then lets nobody in with a password, so a guest who lost their link and types something there is turned away. Make sure each household has its link, and that the message it came in says how to reach you. An event with `openRsvp: true` then gets no shared-password replies, because those guests come in with the guest password. Households with personal links can still reply to it. You can add `GUEST_PASSWORD` later at any time.

You type both into Cloudflare yourself. They're called secrets because Cloudflare keeps them hidden after you save them.

**Do this:**

1. In the Cloudflare dashboard, open **Workers & Pages**, then your site.
2. Open **Settings**. Under **Variables and Secrets**, select **Add**. Use this section, not the one with a similar name under **Build**. Values there reach only the build, so a password put there never reaches the site, and it says it "isn't open to guests yet".
3. Choose the type **Secret**, not **Text**. A Text value is wiped the next time the site deploys. Name it `GUEST_PASSWORD` and type your guest password as the value.
4. Add a second secret named `ADMIN_PASSWORD` with your admin password.
5. Select **Deploy** so the site picks them up.

**You'll see:** Both names listed, with their values hidden. Write the admin password down somewhere safe, like a password manager.

Changing either password later signs out everyone who used the old one. Guests with personal links stay signed in.

**Paste this to your AI assistant:**

```text
I'm about to set GUEST_PASSWORD and ADMIN_PASSWORD as secrets in Cloudflare.
I won't tell you the passwords. Please walk me through where to click, and
remind me of the rules for each one.
```

## Step 10. Sign in and look around

**Do this:** Open your site's address. Type the guest password. Then add `/admin/` to the end of the address and sign in with the admin password.

**You'll see:** As a guest, you see the home page, the events marked for everyone, and the pages. As the host, you see the admin pages: **Replies**, **Guest list** and **Settings**. The replies page is empty for now. While you're signed in as the host, the RSVP page won't take a reply, so reply as a guest in a private window instead (step 11).

Open **Settings** on the admin page. Under **How guests can reach you**, type one email address or one phone number, and select **Save**. Every signed-in guest, including anyone with the guest password, sees it wherever the site asks them to get in touch with you, like the **Help and contact** page, with a link to tap. Visitors who aren't signed in never see it. It's kept in the site's database, not in your files, so the privacy check doesn't stop it. Leave it empty and guests see only the names from step 3. If an event is at a private home, type its address there too. Only households invited to that event will see it.

**Paste this to your AI assistant:**

```text
My site is live at (paste the address). I signed in as a guest and as the
host. Here's what I'd like to change: (describe it)
```

## Step 11. Test it with yourself as a guest

Before anyone else sees the site, be your own first guest.

**First, switch your Cloudflare account to Workers Paid, and keep it until after the event.** This test is your site's first guest list import, and even a one-row import can need it. Cloudflare's free plan gives each visit to the site about 10 thousandths of a second of computer time. An import can take longer than that, even for a short list, and so can the **Replies** page for a big list. Cloudflare then stops it and shows its own error page, "Worker exceeded resource limits" (error 1102), instead of the site's. So on the free plan, an import can stop partway at any size. Workers Paid costs about 5 dollars a month and allows far more. It also keeps a stranger from taking the site down by using up the free plan's daily limits ([guide 1](guides/01-setup.md#the-free-plan-and-its-limits) explains it, with the billing notification to set). If you see that error after **Apply**, part of the import was probably saved, and its links not shown. [Guide 2](guides/02-guest-list.md#if-something-goes-wrong) says how to finish it and get them.

**Do this:**

1. On the admin page, open **Guest list** and select **Download the sheet template**. Open it in Google Sheets or Excel.
2. Keep the first row, which holds the column names. Replace the example rows with one row for yourself. Use a household id that no real guest will get, like `TEST1`, with `TEST1-1` as your person id. Add your own name, `adult`, and a `Y` in the column of each event. Put your own email or phone in it if you like. That's your own information, so it's fine.
3. Download it as a CSV file. In Google Sheets, that's **File**, then **Download**, then **Comma-separated values (.csv)**.
4. Back on **Guest list**, choose the file under **Import the sheet** and select **Import**. The page shows what will change. Nothing is saved until you select **Apply**.
5. The page shows your personal link once. Copy it.
6. Open a private browser window, paste your link, and select **Open your invitation**.
7. Open the **RSVP** page and reply. Then check the **Replies** page as the host and see your answer counted.
8. In another private window, sign in with the guest password instead. Check that you only see what everyone should see.
9. Take your test household off the list before step 12. Otherwise your test reply is counted with your real guests, and it's in the lists you download for the caterer. Importing your real sheet doesn't take it off, because an import leaves households that aren't in the sheet as they are. On the **Guest list** page, select **Erase** next to your household, which removes it and deletes its details for good. If you also sent a test reply with the shared password using the same email or phone, leave the box to delete it checked. Or select **Remove** instead, which stops your link and takes you out of the counts, but keeps your name, email and reply saved, marked uninvited. **Erase** shows next to removed households too. Take your row out of your sheet too, or the next import brings your household back with a new link.

**You'll see:** Exactly what your guests will see. This is the best moment to catch a wrong time or a typo.

**Paste this to your AI assistant:**

```text
I tested my site as a guest. Here's what looked wrong or confusing:
(describe it, or paste a screenshot)
Please fix it, and tell me in plain words what you changed.
```

## Step 12. Bring in your guest list

**Do this:** First check that your test household from step 11 is off the **Guest list** page (step 11, item 9). Then build your real list in the spreadsheet from step 11, one row per person. Each household shares one `household_id`, like `H001`. Each event has its own column, where `Y` means invited. Then download it as CSV and import it on the **Guest list** page. Check the preview of what will change, then select **Apply**. [Guide 2](guides/02-guest-list.md) explains every column, including plus-ones and families you'd rather list as a number instead of by name.

If you want your own web address, like `event.example.com`, set it up first (see [After launch](#after-launch)) and open the admin page at that address when you import. Each personal link starts with the address you're using when you import.

**Keep Workers Paid on**, the plan you switched to in step 11, until after the event, and after it until you've downloaded everything and used **Delete everything** ([guide 9](guides/09-privacy-and-after.md#after-the-event)). Every import compares the whole sheet with the whole saved list, so it needs that room each time, not only the first.

**You'll see:** A count of households and people, and a table with one personal link per household. **Download the personal links as a CSV right away.** The links show only this once, because the site keeps only a scrambled fingerprint of each one. If you lose one, you can always make a new link for that household.

Importing again later updates the list. It shows you what will change first, and it keeps the answers and links that already went out. [Guide 2](guides/02-guest-list.md#changing-the-list-later) explains the few cases it stops on.

**Paste this to your AI assistant:**

```text
I'm making my guest list sheet. My events are: (list them). Using made-up
names only, show me three example rows: a family of four invited to
everything, a single guest who may bring a plus-one, and a family I want
to list by size instead of by name. Don't ask me for my real list.
```

## Step 13. Send the personal links

**Do this:** Send each household its own link from your own email or phone. The site doesn't send messages itself. Many people send the link with a short note, and print the site's address and guest password on the paper invitation. [Guide 3](guides/03-invitation-links.md) has ideas, a ready-to-use message and a short checklist to go through before you send.

Put the date, the start time and the place of each event the household is invited to in the message itself, not only on the site. If Cloudflare has a problem on the day, guests on their way may not be able to open the site, and they still have what they need. Leave a private home's address out of a message to anyone not invited there. On the day, if the site won't open for you either, check Cloudflare's status page, cloudflarestatus.com, and send guests those details again by email or text ([guide 1](guides/01-setup.md#if-something-goes-wrong)).

A personal link works like a key. Anyone who has it can see that household's invitation and change its reply. Send the direct link, not a shortened or tracked one. If one goes to the wrong person, make a new link for that household.

Share the guest password only with people you're happy to see the general view, like a congregation or a wider circle of friends. If you'd rather nobody come in that way, you can leave the guest password unset and send only personal links ([step 9](#step-9-set-the-two-passwords)).

**Personal links are the sure way in.** The guest password has a cap on wrong tries across everyone, to stop guessing. A stranger who keeps sending wrong guesses from one machine with several networks can hold that cap full, and keep anyone who hasn't signed in before away from the guest password for as long as they keep at it, all day if they like. Personal links, and anyone already signed in on that browser, still work. So if your event can't risk guests being turned away, send everyone a personal link, and treat the guest password as the extra way in. Guests on one connection, like a venue's or hotel's Wi-Fi, also share one count of wrong tries, and the message tells them when to try again ([guide 1](guides/01-setup.md#if-something-goes-wrong), "Too many tries"). Right guest passwords from browsers that aren't signed in yet are capped too. One IPv4 address, which is often a whole venue's or hotel's Wi-Fi, takes 300 a day. After that, browsers there that aren't signed in yet get in only 5 at a time in each ten minutes, and the rest are asked to wait or use their personal link. One phone or home on IPv6 (a /64 network) takes 100 a day and is then turned away until midnight UTC, and one bigger IPv6 network (a /48) takes 300 before the same 5 in each ten minutes. So if more than about 300 guests may first sign in on the same Wi-Fi on the day, like at a big wedding or a service, the rest get in only a few at a time. For an event that size, send personal links, or ask guests to open the site at home before the day.

**You'll see:** On the **Replies** page, each household's **Personal link opened** changes from "Not yet" to the time it was opened, and replies start coming in.

**Paste this to your AI assistant:**

```text
Please write a short, warm message I can send with each personal link.
The event is (describe it). Replies are due by (date). Include the date,
start time and place of each event, so guests have them even if the site
won't open. Keep it under 100 words and leave a spot for the link. Don't put
any guest's name or details in the repository.
```

---

## You did it

Your site is live, tested and on its way to your guests.

## After launch

- **Making changes:** tell your assistant what to change, on a separate branch. On Path A, the change waits on main and goes live once main is merged into live, so your assistant asks you first. On Path B, run `npm run deploy` again. Your event's details, your pages, the theme's colors and fonts are all yours to change. The sentences and buttons the kit itself shows, like those on the sign-in page and the RSVP form, are best left as they are: the kit's tests check some of them, and changing one of those stops every publish until it's put back. Some of the others carry safety advice for your guests.
- **Undoing a publish:** if something looks wrong after a change goes live, put the last good version back from your Worker's **Deployments** tab in the Cloudflare dashboard. Then your assistant undoes the change on main, and you publish main as usual. [Guide 1](guides/01-setup.md#undo-a-publish) has the steps.
- **From before your first guest list import until after the event:** use Cloudflare's Workers Paid plan, about 5 dollars a month. Importing needs it, from the test household in step 11 on. And the free plan's daily limits count every site in your account together, so a stranger can use them up on purpose and take the site down until midnight UTC. Only Workers Paid prevents that. Its use is billed with no cap unless you set a Workers spending limit, and a limit reached on your event day takes the site down. So set a billing notification too ([guide 1](guides/01-setup.md#the-free-plan-and-its-limits)).
- **Your own web address:** this is optional, and the free `workers.dev` address works well. [Guide 1](guides/01-setup.md#optional-your-own-web-address) walks through it. Do it before you import your guest list if you can.
- **A livestream for guests at home:** see [guide 1](guides/01-setup.md#optional-a-livestream-link).
- **The weeks around your reply date and the event:** consider having Cloudflare wait for you to press **Deploy** on each publish ([guide 1](guides/01-setup.md#press-deploy-yourself-in-the-busy-weeks)).
- **The week of the event:** close replies, download the lists for the caterer and venue, and check the livestream link. [Guide 6](guides/06-rsvp-and-events.md#the-week-of-the-event) has a short checklist.
- **After the event:** download your lists, then use **Delete everything** on the admin **Settings** page. See [guide 9](guides/09-privacy-and-after.md).
- **Getting the kit's later improvements:** your copy doesn't update by itself when the kit does. When you want the newest fixes, copy the prompt below from the kit's own START-HERE.md, as it is in the kit's newest release, because it may have changed since you made your copy. On the kit's **Releases** page, open the newest release and select its tag to see its files. Then paste it to your AI assistant:

  ```text
  My event site was made from an event website kit on GitHub:
  (paste the kit's address, the GitHub page you started from)
  My copy's version is the "version" in its package.json. Please find the
  kit's newest release on its GitHub Releases page, and use the kit's files
  as they are in that release, not its main branch. If the kit has no
  release yet, stop and tell me. Don't read its main branch instead. If
  my version is the same as that release's, or newer, stop and tell me
  my copy is up to date, and change nothing. The one exception is a copy
  that started from a kit commit that the table at the end of the kit's
  CHANGELOG.md marks as broken (find that commit as below). That copy
  isn't up to date even when its version equals the release's, so go on
  with the update. Otherwise read the kit's
  CHANGELOG.md from the newest entry back to my version, starting with
  any security fixes and anything I need to do myself. To tell my own
  edits from the kit's changes, first find the kit commit my copy started
  from: my copy's first commit, the one Use this template made, holds the
  same files as one commit in the kit's history. If none matches, use my
  version and the table at the end of the kit's CHANGELOG.md. Reading the
  kit's history for this is fine, but copy files only from the release.
  Tell me which commit you start from. Then compare my copy with that
  release and list, in plain words, what changed in each file that the
  kit's AGENTS.md in that release, under "Updating from the kit", says an
  update may change. Follow that list exactly: copy only
  what it says to copy, show me wrangler.jsonc line by line, and never
  touch my event.config.ts, content or the database. Keep anything I added
  myself, like my own theme or a font I installed. Ask me before you copy
  anything over, work on a separate branch, then run npm ci, npm run build
  and npm run check. Ask me again before you merge into main, and again
  before anything is published.
  ```

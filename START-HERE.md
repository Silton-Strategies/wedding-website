# Start here

This is your guided first hour. By the end, your site will be online, you'll have signed in as a guest and as the host, and you'll be ready to send personal links. Writing your pages and building your real guest list can take longer, and you can do those at your own pace.

Each step says what to do, what you'll see, and what to paste to your AI assistant. Take them in order. If a step goes wrong, tell your AI assistant exactly what you see on the screen. That is almost always enough for it to help.

## Two things to know first

**Keep passwords out of the chat.** Your AI assistant never needs your real passwords. You'll type them into Cloudflare yourself in step 9.

**Keep your guest list out of the code.** Guests' names, emails and phone numbers never go into your GitHub copy, not even for a moment. You keep the list in a spreadsheet and bring it in on the site's admin page. If you want help with the spreadsheet, show your AI assistant made-up rows instead of real ones.

## Pick your path

There are two ways to put the site online. Both end in the same place.

- **Path A: everything in the browser.** You connect your GitHub copy to Cloudflare once. From then on, every change saved on GitHub goes live by itself in a minute or two. Pick this if you'd rather not install anything.
- **Path B: from your own computer.** You install a few free tools and publish with one command. Pick this if you use Claude Code or Codex on your computer, or you like seeing things run before they go live.

Steps 1 to 7 are the same for both. Step 8 splits into A and B.

---

## Step 1. Make your own copy

**Do this:** On this kit's GitHub page, select **Use this template**, then **Create a new repository**. Give it a name, like `avery-bat-mitzvah` or `jamie-and-morgan-wedding`. Choose **Private**. Then select **Create repository**.

Keep it private. Your event details, pages and photos will live in this copy, and a public repository lets anyone on the internet read them, even though the site itself has a password. The check that runs on GitHub warns you if the repository is public.

**You'll see:** Your own copy, at an address like `github.com/your-name/avery-bat-mitzvah`. GitHub calls a copy like this a repository, or repo. Everything you change from now on happens in your copy, never in the kit.

**Paste this to your AI assistant:**

```text
I just made a private copy of an event website kit on GitHub:
(paste the address of your repository here)
Please read START-HERE.md and AGENTS.md, then walk me through setup one step
at a time. I'm not a programmer. Use plain words, and ask me before you
publish or deploy anything.
```

## Step 2. Let your AI assistant work in your copy

**Do this:** Connect your assistant to your GitHub copy, if it can connect.

- **Claude Code** (on the web at claude.ai/code, or on your computer) and **Codex** can open your repository and change files for you once you connect GitHub.
- **Claude** or **ChatGPT** in a regular chat may be able to connect to GitHub too. If yours can't, it can still tell you exactly what to change, and you edit the file on github.com yourself with the pencil button.

**You'll see:** Your assistant can list the files in your copy, like `event.config.ts` and `content/pages`.

**Paste this to your AI assistant:**

```text
Can you see the files in my repository? Please list the main folders and
tell me in one or two sentences what each one is for.
```

## Step 3. Tell your AI assistant about your event

**Do this:** Fill in the blanks below and paste it. Leave out anything you don't know yet. You can change all of it later.

**You'll see:** Your assistant updates `event.config.ts`, the one file that holds your event's names, dates, times and places. Right now it holds a made-up event: a bat mitzvah for Avery Rose Goldman hosted by Dana and Chris, or a wedding for Jamie Park and Morgan Ellis. All of that gets replaced with yours.

**Paste this to your AI assistant:**

```text
Please update event.config.ts for my event. Replace every made-up detail.

What kind of event: (for example: bat mitzvah, bar mitzvah, b'nai mitzvah, wedding)
Whose celebration: (for example: our daughter Avery Rose Goldman, or Jamie Park and Morgan Ellis)
Hosted by: (as you'd sign a card, for example: Dana and Chris)
Who guests should contact with questions: (for example: Dana or Chris)
Town or city:
Time zone: (for example: Eastern, Central, Mountain, Pacific)
Last day to reply:

The events, one per line, in order:
- Name, day, start time, end time, place, street address, and whether
  everyone with the guest password can see it or only invited households.
  (for example: Shabbat Morning Service, Saturday May 15 2027, 10:00 AM to
  12:30 PM, Congregation Beit Lev, 100 Willow Lane, everyone)
  (for example: Rehearsal Dinner, Friday September 17 2027, 6:30 PM to
  9:30 PM, Orchard House, 48 Orchard Road, invited households only)
- Is any event at a private home? If so, don't put its address in the file.
  I'll type it on the admin page later.

When you're done, show me what you changed in plain words.
```

## Step 4. Give your site its name

**Do this:** Pick a short name using only lowercase letters, numbers and hyphens, like `avery-bat-mitzvah` or `jamie-morgan-wedding`. It becomes part of your free web address, which looks like `avery-bat-mitzvah.your-cloudflare-name.workers.dev`.

**You'll see:** Your assistant changes two lines in `wrangler.jsonc`, the file that tells Cloudflare how to run your site. One is the site's `name`. The other is the `database_name`, the name of the database where the guest list and replies are kept. They must match, and neither can stay `my-event-site`. The build stops if they don't, so two sites in one Cloudflare account can never share a guest list.

**Paste this to your AI assistant:**

```text
In wrangler.jsonc, please set "name" to (your site name) and set the
"database_name" in d1_databases to the same thing. Don't change anything else.
```

Pick the name now and keep it. Changing the database name after the site is live would give it a new, empty database.

## Step 5. Pick a look

**Do this:** Choose one of the four themes.

- **Art deco:** navy, warm tan and cream, with fine deco corners. Formal and timeless.
- **Classic garden:** ivory, sage and deep green with a soft serif. Warm, romantic and outdoorsy.
- **Modern minimal:** black and white, one clean typeface, lots of space. Simple and confident.
- **Bold celebration:** deep plum, coral and cream with lively rounded type. Fun and full of energy.

Or describe your invitation and ask for a theme of your own. [Guide 4](guides/04-design-and-themes.md) has more.

**You'll see:** One word changes in `event.config.ts`. You'll see the look itself after step 8.

**Paste this to your AI assistant:**

```text
Please set the theme in event.config.ts to (art-deco, classic-garden,
modern-minimal or bold-celebration).
```

## Step 6. Write your pages

**Do this:** Look at the sample pages in `content/pages`. Each one is a plain text file that becomes a page with a link in the menu, like travel, questions and answers, gifts or a registry, and a page about the people being celebrated. They're all about the made-up sample event, so each one needs your words or needs to go. The sample photo in `content/photos` is a placeholder too.

**You'll see:** Your assistant rewrites, removes or adds pages. [Guide 7](guides/07-pages.md) explains everything a page can do, like showing a page only to guests invited to a certain event.

**Paste this to your AI assistant:**

```text
Please go through every file in content/pages. They describe a made-up
event. For each one, tell me what it's for, then:
- Keep and rewrite these pages for my event: (for example: travel, faq)
- Delete these pages: (for example: gifts)
- Add these new pages: (for example: a wedding party page, a things-to-do page)
Here's what I want them to say: (paste your notes, hotel names, dress code,
and anything else)
Also remove the placeholder photo and any line that shows it, unless I give
you a photo to use. If you delete the page that "guide" in event.config.ts
points to, update or remove "guide" too. Ask me about anything you'd
otherwise have to invent.
```

## Step 7. Check the work

**Do this:** Ask your assistant to look over everything before it goes online.

**You'll see:** On Path B, or in Claude Code or Codex, your assistant runs the same checks Cloudflare will run. It builds the site and checks that nothing private would be left out in the open. On Path A in a regular chat, these checks run for you on GitHub and Cloudflare each time you save. Either way, your assistant should read the changed files and say plainly what's left.

**Paste this to your AI assistant:**

```text
Before we put the site online, please check:
1. Nothing made-up from the template is left in event.config.ts or
   content/pages (the sample names like Avery Rose Goldman, Dana and Chris,
   Jamie Park and Morgan Ellis, and the sample town of Riverbend and its
   places) unless I asked to keep it.
2. Every date, time and place matches what I told you.
3. If you can run commands, run npm install, npm run build and then
   npm run check, and tell me in plain words whether they passed.
4. Save the changes to GitHub on the main branch, then tell me what you saved.
```

---

## Step 8, Path A. Put it online from the browser

You'll do two things in the Cloudflare dashboard, which is the website where you manage your Cloudflare account: make the database, then connect your GitHub copy. Do them in this order.

### 8A-1. Make the database

On Path A, Cloudflare's automatic builds don't have permission to create a database by themselves. So you make it once, by hand. It takes a minute.

**Do this:**

1. Sign in at dash.cloudflare.com.
2. In the menu on the left, open **Storage & databases**, then **D1 SQL database**, then select **Create Database**.
3. For the name, type the exact same name you chose in step 4. Leave the location hint empty. Select **Create**.
4. On the new database's page, find the **Database ID**. It's a long string of letters, numbers and dashes. Copy it.

**You'll see:** An empty database with your site's name. The site fills in its own tables the first time it runs.

**Paste this to your AI assistant:**

```text
I made the database in Cloudflare. Its Database ID is:
(paste the ID here)
Please add it to wrangler.jsonc as "database_id" in the d1_databases entry,
next to "database_name", and save the change to GitHub on the main branch.
```

The Database ID isn't a password. It only works inside your own Cloudflare account, so it's fine in your private GitHub copy.

### 8A-2. Connect GitHub so every change goes live by itself

Cloudflare calls this Workers Builds. A Worker is the small program that runs your site on Cloudflare's computers.

**Do this:**

1. In the Cloudflare dashboard, open **Workers & Pages**, then select **Create application**.
2. Choose to import a repository from **GitHub**. The button may say **Continue with GitHub** or **Import a repository**. Cloudflare asks to connect to your GitHub account. Allow it, and give it access to your site's repository only.
3. Pick your repository from the list.
4. Fill in the settings:
   - **Project name:** the exact name from step 4. It has to match the `name` in `wrangler.jsonc`, or the build stops.
   - **Build command:** `npm run build`
   - **Deploy command:** leave it as `npx wrangler deploy`.
   - **Builds for non-production branches:** turn this off. Those test copies have no database, so they can't work.
   - Leave everything else as it is, including the path, which is also called the root directory.
5. Select **Save and Deploy** (or **Deploy**).

The build command builds the site and runs its privacy check, which stops a deploy if something private would be left out in the open. The deploy command puts it online.

If this is your first time using Cloudflare Workers, the dashboard may ask you to pick your free `workers.dev` name first. That name becomes part of every address, so pick something you're happy with.

**You'll see:** A build log scrolling by. After a minute or two, it says the deploy succeeded and shows your site's address. Your site shows a sign-in box, but no password works until step 9. That's expected. If the build fails, copy the last 20 lines of the log and paste them to your assistant.

**Paste this to your AI assistant, if the build fails:**

```text
My Cloudflare build failed. Here are the last lines of the build log:
(paste them here)
What went wrong, and what should I change? Please explain in plain words.
```

From now on, every change saved to the main branch on GitHub goes live by itself. You'll find each build under your Worker's **Deployments** in the Cloudflare dashboard.

Now skip ahead to step 9.

---

## Step 8, Path B. Put it online from your computer

**Do this:**

1. Install **Node.js** from nodejs.org. Pick the version marked LTS, which means long-term support. It's the engine that builds the site. Version 22.18 or newer works.
2. Get your copy onto your computer. Claude Code and Codex do this for you. Otherwise, use GitHub Desktop or the green **Code** button on your repository.
3. Open a terminal in the folder, or ask your assistant to run these for you:

   ```sh
   npm install
   npx wrangler login
   npm run deploy
   ```

   `npm install` downloads the tools. `npx wrangler login` opens your browser so you can let your computer publish to your Cloudflare account. `npm run deploy` builds the site, runs the privacy check and puts it online.

**You'll see:** The first `npm run deploy` creates your database by itself, using the database name from step 4. Then it writes the new database's id into `wrangler.jsonc` and prints your site's address. If this is your first time using Cloudflare Workers, it may ask you to pick your free `workers.dev` name first. Your site shows a sign-in box, but no password works until step 9. That's expected.

**Keep that id.** Save the changed `wrangler.jsonc` to GitHub, so every later deploy uses the same database and no replies are lost.

**Paste this to your AI assistant:**

```text
Please run npm install, then npm run build and npm run check, and tell me if
they passed. Then ask me before you run npx wrangler login and npm run deploy.
After the first deploy, check that wrangler.jsonc now has a database_id, and
save that change to GitHub.
```

To publish later changes, run `npm run deploy` again. Always use `npm run deploy`, never a bare `npx wrangler deploy`, because only `npm run deploy` runs the privacy check first.

**Optional: try it on your computer first.** Copy `.dev.vars.example` to a new file named `.dev.vars` and put any made-up passwords in it. Then run `npm run dev` and open the address it prints. That file stays on your computer and is never uploaded. Your local site has its own empty database, separate from the real one.

---

## Step 9. Set the two passwords

The site uses two passwords, and they're the only ones it needs.

- **The guest password** opens the general view of the site, for anyone you tell it to. Make it easy to type on a phone, like two or three words from your invitation, such as `mazel tov avery` or `see you in the garden`. It must be at least 8 characters. Capital letters, spaces and dashes don't matter when guests type it.
- **The admin password** is yours alone. It opens the guest list, the replies and the settings, and it works only at the `/admin/` address. Make it at least 12 characters long and different from the guest password. A few random words work well. The site refuses an admin password that's too short or the same as the guest one, and it has to be typed exactly.

You type both into Cloudflare yourself. They're called secrets because Cloudflare keeps them hidden after you save them.

**Do this:**

1. In the Cloudflare dashboard, open **Workers & Pages**, then your site.
2. Open **Settings**. Under **Variables and Secrets**, select **Add**.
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

If an event is at a private home, open **Settings** on the admin page, type its address there and select **Save**. Only households invited to that event will see it.

**Paste this to your AI assistant:**

```text
My site is live at (paste the address). I signed in as a guest and as the
host. Here's what I'd like to change: (describe it)
```

## Step 11. Test it with yourself as a guest

Before anyone else sees the site, be your own first guest.

**Do this:**

1. On the admin page, open **Guest list** and select **Download the sheet template**. Open it in Google Sheets or Excel.
2. Keep the first row, which holds the column names. Replace the example rows with one row for yourself. Use a household id that no real guest will get, like `TEST1`, with `TEST1-1` as your person id. Add your own name, `adult`, and a `Y` in the column of each event. Put your own email or phone in it if you like. That's your own information, so it's fine.
3. Download it as a CSV file. In Google Sheets, that's **File**, then **Download**, then **Comma-separated values (.csv)**.
4. Back on **Guest list**, choose the file under **Import the sheet** and select **Import**.
5. The page shows your personal link once. Copy it.
6. Open a private browser window, paste your link, and select **Open your invitation**.
7. Open the **RSVP** page and reply. Then check the **Replies** page as the host and see your answer counted.
8. In another private window, sign in with the guest password instead. Check that you only see what everyone should see.
9. If you'd rather not be on the list, select **Remove** next to your household on the **Guest list** page.

**You'll see:** Exactly what your guests will see. This is the best moment to catch a wrong time or a typo.

**Paste this to your AI assistant:**

```text
I tested my site as a guest. Here's what looked wrong or confusing:
(describe it, or paste a screenshot)
Please fix it, and tell me in plain words what you changed.
```

## Step 12. Bring in your guest list

**Do this:** Build your real list in the spreadsheet from step 11, one row per person. Each household shares one `household_id`, like `H001`. Each event has its own column, where `Y` means invited. Then download it as CSV and import it on the **Guest list** page. [Guide 2](guides/02-guest-list.md) explains every column, including plus-ones and families you'd rather list as a number instead of by name.

If you want your own web address, like `averysbatmitzvah.com`, set it up first (see [After launch](#after-launch)) and open the admin page at that address when you import. Each personal link starts with the address you're using when you import.

**You'll see:** A count of households and people, and a table with one personal link per household. **Download the links as a CSV right away.** The links show only this once, because the site keeps only a scrambled fingerprint of each one. If you lose one, you can always make a new link for that household.

Importing again later updates the list. It never wipes anyone's answers or changes a link you already sent.

**Paste this to your AI assistant:**

```text
I'm making my guest list sheet. My events are: (list them). Using made-up
names only, show me three example rows: a family of four invited to
everything, a single guest who may bring a plus-one, and a family I want
to list by size instead of by name. Don't ask me for my real list.
```

## Step 13. Send the personal links

**Do this:** Send each household its own link from your own email or phone. The site doesn't send messages itself. Many people send the link with a short note, and print the site's address and guest password on the paper invitation. [Guide 3](guides/03-invitation-links.md) has ideas and a ready-to-use message.

Share the guest password only with people you're happy to see the general view, like a congregation or a wider circle of friends.

**You'll see:** On the **Replies** page, each household's **Link opened** changes from "Not yet" to the time it was opened, and replies start coming in.

**Paste this to your AI assistant:**

```text
Please write a short, warm message I can send with each personal link.
The event is (describe it). Replies are due by (date). Keep it under 80 words
and leave a spot for the link. Don't put any guest's name or details in the
repository.
```

---

## You did it

Your site is live, tested and on its way to your guests.

## After launch

- **Making changes:** tell your assistant what to change. On Path A, the change goes live once it's saved to GitHub. On Path B, run `npm run deploy` again.
- **Your own web address:** add it to your site in the Cloudflare dashboard, both with and without `www`. [Guide 1](guides/01-setup.md#optional-your-own-web-address) walks through it. Do it before you import your guest list if you can.
- **A livestream for guests at home:** see [guide 1](guides/01-setup.md#optional-a-livestream-link).
- **The week of the event:** close replies, download the lists for the caterer and venue, and check the livestream link. [Guide 6](guides/06-rsvp-and-events.md#the-week-of-the-event) has a short checklist.
- **After the event:** download your lists, then use **Delete everything** on the admin **Settings** page. See [guide 9](guides/09-privacy-and-after.md).
- **Getting the kit's later improvements:** your copy doesn't update by itself when the kit does. When you want the newest fixes, paste this to your AI assistant:

  ```text
  My event site was made from an event website kit on GitHub:
  (paste the kit's address, the GitHub page you started from)
  Please compare my copy with the kit's newest version and list what changed
  in src, scripts, public, .github and package.json, in plain words. Don't touch my
  event.config.ts, content, wrangler.jsonc or the database. Ask me before
  you copy anything over, then run npm run build and npm run check.
  ```

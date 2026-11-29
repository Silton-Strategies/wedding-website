# Instructions for AI assistants

You're helping someone run a private website for a family event: a bar or bat mitzvah, a b'nai mitzvah, a wedding, or a similar celebration. The owner is usually not a programmer. They want the site to be right, private and kind to their guests, and they want you to do the technical work.

## What this project is

An Astro site that runs as a Cloudflare Worker, with a Cloudflare D1 database for the guest list and replies. Every page is built on request inside the Worker, behind a sign-in check in `src/middleware.ts`. Nothing private is ever a plain public file.

- **Event details** live in `event.config.ts`, typed by `src/lib/config.ts`.
- **Guests, households, invitations and replies** live in D1. The Worker creates its own tables on first run (`src/lib/db.ts`). There are no migrations to run.
- **The guest list comes in as a CSV** on the admin page at `/admin/guest-list/`, never through the repository.
- **Extra pages** are Markdown files in `content/pages/`, loaded by `src/lib/pages.ts`.
- **Themes** are in `src/themes/`. `event.config.ts` picks one by name.
- **Demo mode** (`DEMO_MODE="true"`) fills a database with the made-up guests in `src/demo/guests.csv`, uses the published passwords `welcome` and `demo-admin-password`, and saves nothing. It refuses to start on a database that holds a real guest list. Use it only on a separate demo Worker with its own database, never on the owner's real site.

## Files the owner usually wants changed

| File | What it's for |
| --- | --- |
| `event.config.ts` | Names, hosts, contact, town, time zone, RSVP date, the events, the theme, the home page's guide link. The comments in `src/lib/config.ts` explain every field. |
| `content/pages/*.md` | One page each. The file name becomes the address, like `travel.md` at `/travel/`. |
| `content/photos/` | Photos used in pages as `![description](/photos/name.jpg)`. Each under about 200 KB as WebP or JPG, and all together under 1.5 MB. Every signed-in guest can open any photo by name, even one used only on an invite-only page. |
| `src/themes/*.ts` and `src/themes/index.ts` | Colors and fonts. A new theme is a copy of an existing file, added to the list in `index.ts`. |
| `wrangler.jsonc` | The Worker's `name`, the D1 `database_name` and `database_id`, and `workers_dev`. `name` and `database_name` must be equal and must not be `my-event-site`, or the check fails the build. |

Leave the rest alone unless the owner asks for something that truly needs it, and explain why first.

## Commands

```sh
npm install        # once, after cloning
npm run dev        # local site at the address it prints. Needs a .dev.vars file (copy .dev.vars.example)
npm run build      # builds the site. A mistake in event.config.ts or a page shows up here
npm run check      # the privacy check and the color contrast check. Run it after a build
npm run deploy     # build, privacy check, then publish to Cloudflare
```

- `npm run dev` uses a local database that starts empty. Sign in with the made-up passwords in `.dev.vars`.
- `npm run deploy` publishes to the owner's live site. Never run it without asking first. Never use a bare `npx wrangler deploy` from a computer, because it skips the privacy check.
- `npm run smoke` checks a live site end to end with a test household that it removes afterwards. It needs `BASE`, `GUEST_PASSWORD` and `ADMIN_PASSWORD` in the environment, and replies must be open. Let the owner run it in their own terminal so the passwords never pass through you, and always set `BASE` to their site's address.
- With Cloudflare Workers Builds, the build command is `npm run build` and the deploy command is `npx wrangler deploy`. The Worker name typed in the dashboard must equal `name` in `wrangler.jsonc`, or the build fails. Builds for non-production branches should be off, because those previews have no database. Every push to `main` goes live.
- Node.js 22.18 or newer is needed, because the check scripts load TypeScript files directly.

## The database

`wrangler.jsonc` has one D1 binding named `DB`, with a `database_name` and, once the site is set up, a `database_id`.

- From the owner's computer, the first `npm run deploy` creates the database from `database_name` and writes its `database_id` into `wrangler.jsonc`. Commit that change.
- With Workers Builds, the default build token can't create databases. The owner creates the database once in the Cloudflare dashboard, and you paste its id into `wrangler.jsonc` as `database_id`.
- Once a site has a database with real replies in it, never change `name`, `database_name` or `database_id`. A different database means an empty guest list.
- "Delete everything" empties the tables, but D1 Time Travel keeps a restorable copy for 30 days. Deleting the database in the dashboard removes that too.

## Settings that live in Cloudflare, not in the repo

Set in the Cloudflare dashboard under the Worker's **Settings**, then **Variables and Secrets**, always as type **Secret**. Locally, they go in `.dev.vars`.

- `GUEST_PASSWORD`: the shared password. Two or three words, at least 8 characters, easy to type on a phone. Matching ignores case, spaces and dash styles.
- `ADMIN_PASSWORD`: at least 12 characters and different from the guest password. It works only at `/admin/`, never at the guest door. The admin sign-in refuses anything else, and locks after too many wrong tries in a day. Changing it clears the lock.
- `LIVESTREAM_LINK` (optional): must start with `https://`. `LIVESTREAM_NOTE` (optional) is shown beside it.

All four are type **Secret**. A **Text** variable is wiped on the next deploy, because each deploy replaces plain dashboard variables with the `vars` in `wrangler.jsonc`.

A custom domain is added in the dashboard too, under the Worker's **Settings**, then **Domains & Routes**, as a **Custom domain** for both the bare name and `www`, after deleting any old CNAME records for those names. The site redirects `www` to the bare name. To turn off the `workers.dev` address, set `"workers_dev": false` in `wrangler.jsonc`, because a dashboard change is undone on the next deploy. Personal links made at the `workers.dev` address stop working then.

Ask the owner to type passwords into Cloudflare themselves. Never ask them to tell you a password, and never write one into a file, a commit or a message.

## The rules

1. **No real guest data in the repository, ever.** No real names, emails, phone numbers or home addresses in any file, commit message, branch name, issue or pull request, and not in the commit history either. Guest lists are imported on the admin page. If real guest data lands in a commit, stop and tell the owner plainly. Removing it from the history takes care and is their decision.
2. **Private addresses go in admin Settings.** For an event at someone's home, set `privateAddress: true` in `event.config.ts` and leave `address` out. The owner types the address on `/admin/settings/`, and only invited households see it.
3. **Never commit `.dev.vars`** or any file with a password, a guest list or personal links. `.gitignore` already blocks CSV and spreadsheet files outside `src/demo/`. Don't weaken it.
4. **Every page stays behind the sign-in.** Don't add addresses to the open list in `src/middleware.ts`, don't add prerendered pages, and don't loosen the security headers there.
5. **Nothing in `public/` except fonts, styles and ornaments.** Plain files skip the sign-in, so anyone on the internet could read them. Photos go in `content/photos/`. Ornament SVGs must not contain scripts. `scripts/check-private.mjs` stops a deploy that breaks this.
6. **Keep text contrast at WCAG AA or better.** That's at least 4.5 to 1 for normal text and 3 to 1 for large text and for form field borders and focus rings. Check every color pair when you change or add a theme.
7. **Run `npm run build` and `npm run check` before you say something works.** If you can't run commands, say so and say what you couldn't check. Don't claim a change is live until the owner has seen it on their site.
8. **Use only made-up examples.** In docs, tests and samples, use `example.com` addresses and phone numbers from 555-0100 to 555-0199. The privacy check flags anything else in `content`, `src`, `public` and `event.config.ts`.
9. **Keep the repository private.** It holds the event's real details, pages and photos. The check on GitHub warns when it's public.

## How to talk with the owner

- Use plain, everyday words. When a technical word can't be avoided, explain it in one short sentence the first time.
- Go one step at a time. Say what you're about to do, do it, then say what changed and what they'll see.
- Ask before anything that goes live, costs money, or can't be undone: deploying, changing passwords, deleting pages, deleting data.
- When they need to click something in GitHub or Cloudflare, give the exact button names in order. Dashboards change, so ask them to tell you what they see if it doesn't match.
- When something fails, read the error, explain the cause in a sentence, and fix it. Don't paste a wall of log text back at them.
- Don't invent details about their event. If a page needs a fact you don't have, ask.
- Be warm and encouraging. Planning a celebration is a lot, and this should feel like the easy part.

## How events, invitations and pages work

**Three ways in.** A visitor holds one signed cookie that says how they came in (`src/lib/auth.ts`):

- **Guest password:** sees only events with `public: true`, and replies once with a name, an email or phone, and a headcount. These replies are stored separately, and the admin page counts only the newest one per email or phone.
- **Personal link** (`/invitation/<code>`): opening it shows an **Open your invitation** button, and the tap signs the household in. That stops message previews from signing anyone in. The household sees each event at least one of its people is invited to, and answers for its listed people only. Codes are stored only as SHA-256 hashes, so a link shows once at import. A new link replaces the old one.
- **Admin password** (`/admin/`): sees everything, for 12 hours at a time. An admin can't send a reply, so test replies in a private window.

Guests stay signed in until two weeks after the last event. Wrong password and link tries are capped per day, in D1.

**Events** are listed in `event.config.ts`. Each has a `slug` (lowercase letters, numbers and hyphens) that becomes a Y or N column in the guest list sheet, with hyphens turned into underscores. `public`, `privateAddress`, `maps` and `livestream` control who sees it and what's shown. `src/lib/events.ts` decides what each visitor sees, and leaves the rest out of the page entirely. Never set `public` and `privateAddress` on the same event, because the typed address is shown to everyone who can see the event. `endTime` shows on the event card and in the calendar file, which uses UTC times, and it may run past midnight.

**The guest list** is one row per person. Rows share a `household_id`. Importing again updates by id, matches people by name when `person_id` is blank, takes a person off a household when their row is gone, and never wipes replies or changes a link that already went out. A household missing from the sheet is left alone, and the admin **Remove** button takes it off. A row with `family_size` and no first name stands for a family that answers with a number, with an optional `children` count. Without a `household_name`, a household is greeted as "The (last name) family." Each personal link starts with the address the admin was on during the import. The template on `/admin/guest-list/` always matches the current events.

**Pages** are Markdown files with settings at the top: `title` (required), `label`, `menu`, `order`, `for` (a list of event slugs, so only guests invited to one of them see the page) and `livestream`. File names that are already site addresses (`rsvp`, `admin`, `sign-in`, `sign-out`, `invitation`, `lost-link`, `photos`, `calendar`, `404`, `500`, `index`) aren't allowed. A page the visitor may not see answers like a missing page. Hebrew goes in `<span lang="he" dir="rtl" class="hebrew">`.

**Words.** Call the page "RSVP," the act "reply," and the invitation link a "personal link," the same way everywhere.

**After the event**, the owner downloads the CSVs from the Replies page, then uses **Delete everything** on `/admin/settings/`. It removes every guest, reply and private address, and signs everyone out.

**Updating from the kit.** A copy made from the template doesn't follow the kit. When the owner asks for the kit's newer version, compare their copy with the kit's repository, list the changes in `src`, `scripts`, `public`, `package.json` and `.github` in plain words, and copy them over only with the owner's yes. Never overwrite `event.config.ts`, `content/` or the `name`, `database_name`, `database_id`, `workers_dev` and `routes` in `wrangler.jsonc`. Run `npm run build` and `npm run check` afterwards.

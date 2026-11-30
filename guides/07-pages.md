---
name: event-site-pages
description: Use when someone wants to add, write, edit, reorder or remove a page on their event website, like travel, FAQ, our story or what to expect, or needs help with Markdown.
---

# Add your own pages

This guide helps you add pages to your site, like travel tips, a FAQ or a guide to the ceremony, and write them in simple Markdown.

## How pages work

Each page is one text file in the folder `content/pages`. Add a file and it becomes a page, with its own link in the menu if you give it a `menu` name. Delete the file and the page is gone. Every page sits behind the sign-in, like the rest of the site.

The file name becomes the page's address. `travel.md` becomes `/travel/`. Use only lowercase letters, numbers and hyphens, start with a letter or number, and keep it to 31 characters before `.md`, like `our-story.md`. A few names are already pages of the site, like `rsvp`, so a file can't use them. Every page needs a `title:` line. A file that breaks one of these rules stops the build and `npm run check`, with a message that says how to fix it.

A few names already belong to the site and can't be used: `rsvp`, `admin`, `sign-in`, `sign-out`, `invitation`, `lost-link`, `photos`, `calendar`, `404`, `500` and `index`.

## The settings at the top

Each page starts with a few settings between two lines of three dashes. This part is called the front matter.

```
---
title: Travel and stay
label: Coming from out of town
menu: Travel
order: 30
---
```

| Setting | What it does |
| --- | --- |
| `title` | The page's big heading. Required. If it has a colon followed by a space, wrap it in quotes, like `title: "Theo's Q&A: the basics"`. |
| `label` | A small line above the heading. Optional. |
| `menu` | The short word in the menu, like `Travel`. Leave it out to keep the page off the menu. You can still link to it. |
| `order` | Where it sits in the menu. Low numbers come first. |
| `for` | A list of event slugs in square brackets, like `for: [party]` or `for: [luncheon, sunday-bowling]`. Only guests who can see one of those events can see the page. An event marked `public: true` is seen by everyone with the shared guest password, so to keep a page to invited households, list only invite-only events. Leave `for` out for everyone. |
| `livestream` | `livestream: true` adds a **Watching from home** section with your livestream link at the end. |
| `sample` | `sample: true` marks one of the kit's sample pages. Every deploy stops while it's there. Delete the line once you've read the page through and made every word yours. A page you write yourself doesn't need it. |

Each setting starts at the very beginning of its line, with no spaces or tabs before it. A list in square brackets needs its closing `]`, and a quote mark that opens some words needs one that closes them. When the settings can't be read, the build stops with a message that names the page and a line near the mistake.

Every page ends with an **RSVP** button while replies are open.

Here's the top of a page for the guests of one event. Only households invited to the event with the slug `party` see it in their menu, and guests with the shared password never do. Put one of your own event slugs there, like `reception` or `rehearsal-dinner` in the wedding kit. The mitzvah kit's sample page `content/pages/evening.md` works this way, and so does the wedding kit's `content/pages/schedule.md`, which describes the reception.

```
---
title: The evening celebration
menu: Evening
for: [party]
---
```

A longer list can also go one event per line, under `for:`, each line starting with `- `.

To feature a page in a band on the home page, like a guide for guests new to the ceremony, ask your assistant to set `guide` in `event.config.ts`. The band shows only to guests who can see that page, so a guide kept to the service with `for: [service]` never reaches households invited only to the party. Explain any custom they'll meet on a page they do see. If you later delete or rename that page, update `guide` too. Until you do, the build and `npm run check` stop with a message that names the missing page.

## Ideas for pages

- **About the honoree, or about the couple.** A few warm paragraphs and a photo.
- **Our story.** How the couple met, or the family's journey to this day.
- **What to expect.** Describe what you're planning, since customs differ from one community to the next. For a mitzvah: how long the service is, what to wear, what a Torah reading and a d'var Torah are, and customs like tossing soft candies, which some congregations don't do. Who can be called for an aliyah or another honor differs by movement and by congregation, and so does the Torah portion for your date, so check every detail with your rabbi, cantor, tutor or community leader. If there's no Torah reading, or your service isn't on Shabbat morning, describe what will happen instead. For a wedding: how long the ceremony is, its traditions, whatever your families' cultures and faiths, or none, and whether it's indoors or out. Explain each custom in a few words the first time it appears, say what your dress code means, and say whether traditional or cultural dress is welcome. The wedding kit's sample `content/pages/ceremony-guide.md` is a place to start.
- **Travel and hotels.** Room blocks, the nearest airport, parking and things to do.
- **Registry or tzedakah.** A registry, gift ideas, a mitzvah project, or charities you care about. Tzedakah is giving to those in need.
- **FAQ.** Kids, dress code, dietary needs, whether the food is kosher or halal and who supervises it, whether it's vegetarian (common at Hindu and Jain gatherings), whether alcohol will be served, parking, photos during the service.
- **Schedule.** The day or the weekend at a glance.
- **For kids.** What there is to do, and where they'll be during the party.
- **In memory.** A few words for a grandparent or someone else who would have been there, if your family would like that. Your assistant can add it to a page you already have.

If the hosts are co-parents in two households, say who is hosting the way you'd write it on a card, like "Dana and Sam, with Chris", and put it in `hosts` and the hero. Each parent can have their own line on the about page.

## Steps

1. **Ask your assistant for a first draft.**

   **Paste this to your AI assistant:**

   ```
   Rewrite the guide page on my event site for guests who have never
   been to a [wedding like ours / bat mitzvah / ceremony like ours].
   Start from the guide page my kit already has in content/pages:
   what-to-expect.md in the mitzvah kit, or ceremony-guide.md in the
   wedding kit. Change that page instead of adding a second one, and
   keep its front matter, with its own menu and order. If neither page
   is there, make one with an order no other page in content/pages uses.
   Use ## headings for each section, short paragraphs and plain words.
   Explain each word guests may not know, like a custom or a word
   in another language, in a few words the first time it appears.
   Don't add any custom that isn't in my notes or already on the
   page, and never make one up. Then list the customs you kept from
   the sample, so I can check each one with my rabbi, officiant or
   family.
   Here's what guests should know: [your notes].
   ```

2. **Read it as a guest would.** Change anything that isn't true for your family, and remove any promise you haven't confirmed, like a shuttle or a livestream.
3. **Save it to GitHub** and merge it into main. On Path A, guests see it once you publish, by merging main into `live`, a few minutes later. On Path B, run `npm run deploy`.
4. **Check it on your phone**, with the menu and the RSVP button.

**Paste this to your AI assistant:**

```
Look at all the pages in content/pages. Suggest a menu order that makes
sense to a guest, set the order numbers to match, and tell me if any
page is missing something guests usually ask about.
```

## Markdown basics

Markdown is a simple way to format text with a few symbols.

| You type | You get |
| --- | --- |
| `## Where to stay` | A section heading |
| `### The Quillmere Inn` | A smaller heading inside a section |
| `**bold words**` | **bold words** |
| `*slanted words*` | *slanted words* |
| `- one thing` on each line | A bulleted list |
| `1. first step` on each line | A numbered list |
| `[Book a room](https://example.com/hotel)` | A link with those words |
| `![Our dog Pepper in a bow tie](/photos/pepper.jpg)` | A photo. See [guide 8](08-photos.md). |
| A blank line | A new paragraph |

Keep headings in order, starting at `##`. The page title is already the biggest heading.

## Things to leave out

- **Real email addresses and phone numbers.** Your pages and `event.config.ts` are part of your site's files, so keep both out of them. The site's privacy check stops a deploy when it finds an email address there, or a phone number written in the US style, with a `+` country code or with `00` or `011` in its place, or the way it's dialed at home starting with 0, like a London number written as 020 and two groups of four digits. Numbers set aside for examples pass, like 555-0100 to 555-0199 and London's 020 7946 0000 to 0999, so testing the check with one of those shows nothing. It can't recognize every way a number is written, like digits with no spaces or dashes, or a home number that doesn't start with 0, as in India or Brazil, so a number that gets past it still ends up in your files and on the page. Link to a hotel's or venue's own website instead of giving its phone number, and leave out the phone numbers of friends and family. For your own email or phone, put one in admin **Settings**, under **How guests can reach you**, not in the config or pages. So where a page tells guests to get in touch, point them to the **Help and contact** page (`/lost-link/`), which shows it to anyone signed in.
- **Pictures from other websites.** Your site's security rules only show photos stored in your own site. Put the photo in `content/photos` instead.
- **Anything you wouldn't want every signed-in guest to read.** Use `for:` to keep a page to the guests of one event. A photo on that page can still be opened by any signed-in guest ([guide 8](08-photos.md)).
- **Details that tell a stranger where to find a child.** A child's school, grade, teams, or a place they go every week. The shared guest password can travel far, through a congregation's or community's newsletter or a forwarded email, so people you've never met may read any page without `for:`. Write about interests instead, like music, books or a favorite food.
- **An invite-only event, on a page without `for:`.** Every signed-in guest can read that page, including people invited to only some of your events. A line like "see you at the party" tells them about an event they weren't invited to. Put it on a page with `for:` instead.
- **One event's details, where guests of another event read them.** A household invited to only one event sees only that event, even when another one is `public`. So if some households are invited only to the reception, the pages they can read, and the reception's own label and note, shouldn't talk about the ceremony either. A line like "after the ceremony" or "the celebration continues" tells them about an event they weren't invited to. Put what only ceremony guests need in the ceremony's own note in `event.config.ts`, or on a page with `for: [ceremony]`.
- **Clock times that are already in `event.config.ts`.** The home page shows each event's time from there. A time typed into a page doesn't change when you change the event, so write "a little before the ceremony" instead of "3:45".
- **Promises nobody has checked.** A ramp, a step-free route, a livestream or a shuttle. Say it only once the venue or the service has confirmed it.
- **The sample's notes and facts.** Each sample page has notes for you between `<!--` and `-->`. They never reach guests: the site drops them when it's built, so they aren't on any page guests are sent. They do stay in your repository and in the site's server files, which guests can't read. A note needs its closing `-->`. Without it, guests would see the note as text, so the check before going live stops and names the line. Read them, and change every sample fact, like the dress code, the service length or the children policy, to yours. Then delete the page's `sample: true` line.

## If something goes wrong

- **"a page's file name may only use lowercase letters, numbers and hyphens, start with a letter or number, and be up to 31 characters before .md."** Rename the file, like `Our Story.md` to `our-story.md`. The message suggests a name.
- **"the file name is ... characters before .md, and a page's file name can be up to 31."** Pick a shorter name, like the one the message suggests.
- **A warning says a file in `content/pages` "doesn't appear on the site".** Only files whose names end in `.md`, in lowercase, are pages. A name like `our-story.md.txt`, which Notepad can save, `things.MD`, `x.markdown` or a name with no ending never shows. Rename it as the warning suggests, or move it out of the folder if it isn't a page. A folder inside `content/pages` gets a warning too, because the site shows only the pages right inside it, so move its pages up.
- **"... is already a page of the site, so a page file can't use that name."** You used a reserved name. Rename it, like `our-rsvp.md`.
- **"... needs a title: line at the top, in the settings between the two --- lines."** Add a line like `title: Travel` between the two `---` lines. It's the page's heading.
- **"the title: setting has a colon followed by a space in its words".** The page's settings can't read a colon there. Wrap the words in quotes, like `title: "Theo's Q&A: the basics"`. If the words have a double quote in them, use single quotes instead. The same goes for `label:` and the other settings.
- **"for: lists more than one event without brackets, so it's read as one name."** Put the list in square brackets, like `for: [luncheon, sunday-bowling]`.
- **The page isn't in the menu.** Add a `menu:` line.
- **A guest can't open the page.** It has a `for:` list and they can't see any of those events.
- **Guests with the shared password can open a page meant for invited households.** Its `for:` list names a public event. List only invite-only events there. `npm run check` and the build warn about this, naming the public event, so take that event out of the list to keep the page to invited households. If you do want everyone with the password to read the page, leave `for:` out instead.
- **"the link to ... leads to a page that isn't there, because content/pages has no ... .md."** A page links to another page that was deleted or renamed, and the deploy stops. The message lists the pages there are. Change the link to one of them, or remove it.
- **The whole page looks like plain text with dashes at the top.** The front matter needs exactly three dashes on the line before and after it.

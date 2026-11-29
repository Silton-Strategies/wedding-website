---
name: event-site-pages
description: Use when someone wants to add, write, edit, reorder or remove a page on their event website, like travel, FAQ, our story or what to expect, or needs help with Markdown.
---

# Add your own pages

This guide helps you add pages to your site, like travel tips, a FAQ or a guide to the ceremony, and write them in simple Markdown.

## How pages work

Each page is one text file in the folder `content/pages`. Add a file and it becomes a page with its own link in the menu. Delete the file and the page is gone. Every page sits behind the sign-in, like the rest of the site.

The file name becomes the page's address. `travel.md` becomes `/travel/`. Use only lowercase letters, numbers and hyphens, like `our-story.md`.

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
| `title` | The page's big heading. Required. |
| `label` | A small line above the heading. Optional. |
| `menu` | The short word in the menu, like `Travel`. Leave it out to keep the page off the menu. You can still link to it. |
| `order` | Where it sits in the menu. Low numbers come first. |
| `for` | A list of event slugs, like `for: [party]`. Only guests invited to one of those events can see the page. Leave it out for everyone. |
| `livestream` | `livestream: true` adds a **Watching from home** section with your livestream link at the end. |

Every page ends with an **RSVP** button while replies are open.

The sample bat mitzvah has a page that uses `for:`. Open `content/pages/evening.md` to see it: it has `for: [party]`, so only households invited to the party see it in their menu, and guests with the shared password never do.

To feature a page in a band on the home page, like a guide for guests new to the ceremony, ask your assistant to set `guide` in `event.config.ts`. If you later delete or rename that page, the band quietly disappears, so update `guide` too.

## Ideas for pages

- **About the honoree, or about the couple.** A few warm paragraphs and a photo.
- **Our story.** How the couple met, or the family's journey to this day.
- **What to expect.** For a mitzvah: how long the service is, what to wear, what a Torah reading and a d'var Torah are, and customs like tossing soft candies. For a wedding: how long the ceremony is, its traditions, like a unity candle, the chuppah or the breaking of the glass, and whether it's indoors or out.
- **Travel and hotels.** Room blocks, the nearest airport, parking and things to do.
- **Registry or tzedakah.** Gift ideas, a mitzvah project, or charities you care about. Tzedakah is giving to those in need.
- **FAQ.** Kids, dress code, dietary needs, parking, photos during the service.
- **Schedule.** The whole weekend at a glance.
- **For kids.** What there is to do, and where they'll be during the party.

## Steps

1. **Ask your assistant for a first draft.**

   **Paste this to your AI assistant:**

   ```
   Write a new page for my event site at content/pages/what-to-expect.md.
   It's a guide for guests who have never been to a [bat mitzvah /
   Jewish wedding / ceremony like ours]. Use the same front matter as
   the other pages in content/pages, with menu: Guide and order: 20.
   Use ## headings for each section, short paragraphs and plain words.
   Here's what guests should know: [your notes].
   ```

2. **Read it as a guest would.** Change anything that isn't true for your family.
3. **Save it to GitHub.** On Path A, the page shows up on your site a minute later. On Path B, run `npm run deploy`.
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
| `### The Riverbend Inn` | A smaller heading inside a section |
| `**bold words**` | **bold words** |
| `*slanted words*` | *slanted words* |
| `- one thing` on each line | A bulleted list |
| `1. first step` on each line | A numbered list |
| `[Book a room](https://example.com/hotel)` | A link with those words |
| `![Avery and her cello](/photos/cello.jpg)` | A photo. See [guide 8](08-photos.md). |
| A blank line | A new paragraph |

Keep headings in order, starting at `##`. The page title is already the biggest heading.

## Things to leave out

- **Real email addresses and phone numbers.** The site's privacy check stops any deploy that finds one in your pages, because pages are part of your site's files. Link to a hotel's website instead of giving its phone number.
- **Pictures from other websites.** Your site's security rules only show photos stored in your own site. Put the photo in `content/photos` instead.
- **Anything you wouldn't want every signed-in guest to read.** Use `for:` to keep a page to the guests of one event.

## If something goes wrong

- **"page file names may only use lowercase letters, numbers and hyphens."** Rename the file, like `Our Story.md` to `our-story.md`.
- **"... is already a page of the site. Rename the file."** You used a reserved name. Pick another.
- **"... needs a title: line at the top."** Add `title:` to the front matter.
- **The page isn't in the menu.** Add a `menu:` line.
- **A guest can't open the page.** It has a `for:` list and they aren't invited to any of those events.
- **The whole page looks like plain text with dashes at the top.** The front matter needs exactly three dashes on the line before and after it.

# Your event website

A private website for your family celebration, with an RSVP page, that you set up with the help of an AI assistant. It works for a bar or bat mitzvah, a b'nai mitzvah, a wedding, or any gathering with a few events and a guest list.

You don't need to know how to code. You tell your AI assistant what you want in plain words, and it makes the changes. These guides show you what to ask for at every step.

## What the site does

- **Only your guests can see it.** Every page sits behind a password. Someone who isn't signed in sees a sign-in box and nothing else: no dates, no places, no names. Search engines are told to stay away.
- **Personal links.** Each household on your guest list gets its own link. Opening it shows that household's invitation, with their names, and lets them reply.
- **Each guest sees their own events.** Maybe everyone is invited to the service or the ceremony, but only family comes to the Friday dinner. The site shows each household only the events they're invited to. The others are left out of the page completely.
- **An RSVP page with counts.** Guests answer yes or no for each person and each event. They can name a plus-one, mention a food allergy or an accessibility need, and leave a note.
- **An admin page for you.** It has its own password. You see how many adults and children are coming to each event, who hasn't answered yet, and whose link has been opened. You can download lists for the caterer, the venue and your own records.
- **Extra pages in plain text.** Travel, hotels, a guide for first-time guests, gifts, questions and answers. Each page is a simple text file. You can show a page to everyone or only to guests invited to a certain event.
- **Themes.** Pick one of four looks, or ask your AI assistant to make your own from your invitation's colors.
- **Private addresses stay private.** A dinner at someone's home can have its address typed on the admin page instead of in the code. Only households invited to that dinner ever see it.
- **Add to calendar, maps and a livestream link** for guests who watch from home.
- **Demo mode** fills the site with made-up guests, so anyone can try it without changing anything.
- **Delete everything after the event.** One button on the admin page removes every guest, reply and private address.

## Try the demo

See it working before you set anything up. The demo uses made-up guests, and nothing you type is saved.

- Mitzvah demo: DEMO_LINK
- Wedding demo: DEMO_LINK_WEDDING
- Guest password: `welcome`
- Admin page: add `/admin/` to the end of the address. The admin password is `demo-admin-password`.

The yellow box at the top of the demo has personal links you can open, so you can see the site the way different guests would.

## What you need

- **A computer** with a web browser.
- **A free GitHub account** at github.com. GitHub keeps your copy of the site's files and a history of every change.
- **A free Cloudflare account** at cloudflare.com. Cloudflare runs your site on the internet and keeps your guest list and replies.
- **An AI assistant.** Claude (claude.ai or Claude Code) or ChatGPT (including Codex) all work. If your assistant can open your GitHub copy and change files there, the whole thing can be done in a browser.
- **About an hour** to get the site online. Writing your pages and building your guest list take longer, at your own pace. After that, each change takes a few minutes.

## The quickest path

1. At the top of this page on GitHub, select **Use this template**, then **Create a new repository**. That makes your own copy. Make it **private**, because it will hold your event's real details, pages and photos.
2. Open [START-HERE.md](START-HERE.md) in your copy and follow it step by step.

The kit comes in two versions with different sample content: one for a [bar or bat mitzvah](https://github.com/Silton-Strategies/brit-mitzvah-website) and one for a [wedding](https://github.com/Silton-Strategies/wedding-website). They work the same way, so start from whichever is closer to your event.

You can paste this to your AI assistant to get going:

```text
I want to set up my own private event website from a GitHub template.
My copy is at: (paste the address of your GitHub repository here)
Please read START-HERE.md and AGENTS.md in it, then guide me through setup
one step at a time. I'm not a programmer, so please use plain words and
check with me before you publish anything.
```

## What's in the folders

You'll mostly work with four places. Everything else runs the site and rarely needs a change.

| Where | What it holds | Do you change it? |
| --- | --- | --- |
| `event.config.ts` | Your event's names, dates, times, places and the theme you picked. | Yes, this is the main one. |
| `content/pages/` | The extra pages, one text file each, like `travel.md` or `faq.md`. | Yes. |
| `content/photos/` | Photos used on those pages. They stay behind the sign-in too. | Yes, if you want photos. |
| `src/themes/` | The looks: colors and fonts. | Only to make your own theme. |
| `wrangler.jsonc` | How Cloudflare runs your site: its name and its database. | Once, during setup. |
| `guides/` | Step-by-step guides for each part. | No. |
| `src/`, `scripts/`, `public/` | The workings of the site, the safety checks and the fonts. | Rarely. Leave it to your AI assistant. |

Your guest list never goes in these folders. You keep it in a spreadsheet and bring it in on the admin page.

## What it costs

- **Cloudflare's free plan is enough** for a family event. It handles 100,000 page visits a day, far more than any guest list needs. The database that keeps your guest list is free at this size too.
- **GitHub is free** for this.
- **Your own web address is optional.** The site works right away at a free address like `my-event-site.your-name.workers.dev`. A name of your own, like `jamieandmorgan.com`, costs about 10 to 15 dollars a year.
- **Your AI assistant** may have its own cost, depending on the plan you use.

## Privacy, in short

Guests' names, emails and phone numbers live only in your Cloudflare database, never in your GitHub copy. Personal links are stored only as scrambled fingerprints, so even someone who saw the database couldn't open them. The site shows each guest only what they're invited to. After the event, one button deletes it all. The full story is in [guides/09-privacy-and-after.md](guides/09-privacy-and-after.md), and [SECURITY.md](SECURITY.md) explains what the site protects and what it doesn't.

## The guides

1. [Setup](guides/01-setup.md): every setup step in detail, for when START-HERE moves too fast.
2. [The guest list](guides/02-guest-list.md): how to set up your spreadsheet and import it.
3. [Personal links](guides/03-invitation-links.md): sending each household its personal link, and what to do when one gets lost.
4. [Design and themes](guides/04-design-and-themes.md): picking a look or making one from your invitation.
5. [Accessibility](guides/05-accessibility.md): making sure every guest can read and use the site, on any device.
6. [RSVP and events](guides/06-rsvp-and-events.md): adding events, choosing who sees them, and reading the replies.
7. [Pages](guides/07-pages.md): writing travel, gift, guide and question pages.
8. [Photos](guides/08-photos.md): adding photos that stay private and load fast.
9. [Privacy and after the event](guides/09-privacy-and-after.md): what's kept where, and how to clear it all when you're done.

## Getting help

- **Something looks wrong or an error appears.** Tell your AI assistant exactly what you see, or paste the message. That is almost always enough.
- **You think the kit itself has a problem.** Open an issue on the kit's GitHub page. [CONTRIBUTING.md](CONTRIBUTING.md) explains how.
- **You want the kit's later improvements.** Your copy doesn't update by itself. [START-HERE.md](START-HERE.md#after-launch) has a prompt that brings them in safely.

## For helpers

- [AGENTS.md](AGENTS.md) is written for AI assistants working in this repository.
- [CONTRIBUTING.md](CONTRIBUTING.md) explains how to suggest an improvement.
- [SECURITY.md](SECURITY.md) explains what the site protects and how to report a security problem privately.

This kit is free to use and change under the [MIT License](LICENSE).

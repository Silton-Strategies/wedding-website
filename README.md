# Your event website

A private website for your wedding, with an RSVP page, that you set up with the help of an AI assistant. It works for a wedding of any size or tradition, with as many events as you have, like a rehearsal dinner, a ceremony, a reception and a farewell brunch, as long as they're in one time zone. The site has one time zone and one town or city line for all its events, so a wedding in two countries, like a ceremony abroad and a reception at home, can't show each place's own times. You choose the wording and pronouns on your pages, in your names and in your events. The site's own buttons, form questions and messages are fixed, and some speak as more than one host to a household, like “We can’t wait to celebrate with you.” They, and the dates and times, are in US English, with times on a 12-hour clock, like 6:30 PM.

You don't need to know how to code. You tell your AI assistant what you want in plain words, and it makes the changes. These guides show you what to ask for at every step.

## What the site does

- **Only your guests can see it.** Your event's pages sit behind a password. Someone who isn't signed in sees only a sign-in box that says “You’re invited” and a help page. Neither one shows names, dates or places, in the page, the browser tab or link previews, unless you choose to show your names on the door. Every page tells search engines not to list it.
- **Personal links.** Each household on your guest list gets its own link. Opening it shows that household's invitation, with their names, and lets them reply.
- **Each guest sees their own events.** Maybe everyone is invited to the ceremony, but only family comes to the rehearsal dinner. The site shows each household only the events they're invited to. The others are left out of the page completely.
- **An RSVP page with counts.** Each household replies through its personal link, yes or no for each person and each event. They can name a plus-one, mention a food allergy or an accessibility need, and leave a note. If you want, one event open to everyone, like a service, can also take replies through the shared password.
- **An admin page for you.** It has its own password. You see how many adults and children are coming to each event, who hasn't answered yet, and whose link has been opened. You can download lists for the caterer, the venue and your own records.
- **Extra pages in plain text.** Travel, hotels, your story or a guide to the ceremony, gifts or a registry, questions and answers. Each page is a simple text file. You can show a page to everyone or only to guests invited to a certain event.
- **Themes.** Pick one of five looks, or ask your AI assistant to make your own from your invitation's colors.
- **Private addresses stay private.** A dinner at someone's home can have its address typed on the admin page instead of in the code. Only households invited to that dinner ever see it. Your own email or phone number for guests is typed there too, and only signed-in guests see it.
- **Add to calendar, maps and a livestream link** for guests who watch from home.
- **Demo mode** fills the untouched sample site with made-up guests and saves nothing, so you can try every part of it on your own computer before you change anything. Its made-up guests are written for the sample's events, so once you've put in your own events, try your own site instead ([guide 9](guides/09-privacy-and-after.md#demo-mode)). A demo always gets its own database, never your real site's.
- **Delete everything after the event.** One button on the admin page clears every guest, reply, private address, your contact details and every sign-in from the site. [Guide 9](guides/09-privacy-and-after.md) explains what it doesn't reach, like files you downloaded.

## See a preview

See how the site looks before you set anything up. Each kit has a preview built from its sample event, with made-up guests:

- [Wedding preview](https://silton-strategies.github.io/wedding-website/)
- [Mitzvah preview](https://silton-strategies.github.io/brit-mitzvah-website/)

Each preview shows the sign-in page, the help and contact page, one household's personal invitation and reply form, the guest pages with their events and calendar files, and the hosts' **Replies**, **Guest list** and **Settings** pages. They're read-only copies. You can't sign in, reply, upload or change anything there, and nothing you type is saved or sent anywhere. The sign-in page's **Enter** button just opens the guest pages. You can still open or save its calendar files, photos and the guest list's sheet template, and on the wedding preview's home and RSVP pages, the hosts' made-up email address opens your own mail app. All of them hold only the sample's made-up details.

## What you need

- **A computer** with a web browser.
- **A free GitHub account** at github.com. GitHub keeps your copy of the site's files and a history of every change.
- **A Cloudflare account** at cloudflare.com. Cloudflare runs your site on the internet and keeps your guest list and replies. The free plan is enough to set up and try the site. From your first guest list import, even the one-row test in [START-HERE step 11](START-HERE.md#step-11-test-it-with-yourself-as-a-guest), until after the event, you need its Workers Paid plan, about 5 dollars a month.
- **An AI assistant**, like Claude, Claude Code, ChatGPT or Codex. What each one can do differs, so [START-HERE.md](START-HERE.md#step-2-check-what-your-ai-assistant-can-do) starts with a quick check. Any step it can't do, you can do yourself on the GitHub or Cloudflare website.
- **Some quiet time.** Getting the site online is the first sitting. Writing your pages and building your guest list take longer, at your own pace.

## The quickest path

1. At the top of this page on GitHub, select **Use this template**, then **Create a new repository**. That makes your own copy. Make it **private**, because it will hold your event's real details, pages and photos. A fork of the kit is always public, so use the template. GitHub's check fails on a public copy, and every deploy asks GitHub whether the copy is public or a fork and stops when it is, or when GitHub can't say ([guide 1](guides/01-setup.md#what-every-deploy-checks-first)).
2. Open [START-HERE.md](START-HERE.md) in your copy and follow it step by step.

The kit comes in two versions with different sample content: this one for a wedding, and one for a [bar, bat or b’mitzvah](https://github.com/Silton-Strategies/brit-mitzvah-website). They work the same way, so start from whichever is closer to your event.

You can paste this to your AI assistant to get going:

```text
I want to set up my own private event website from a GitHub template.
My copy is at: (paste the address of your GitHub repository here)
Please read START-HERE.md and AGENTS.md in it, then guide me through setup
one step at a time. I'm not a programmer, so please use plain words.
Work on a separate branch and ask me before you merge into main. Ask me
again before anything is published: on Path A that's anything reaching the
live branch, and on Path B it's running npm run deploy.
```

## What's in the folders

You'll mostly work with the first three places below. Everything else runs the site and rarely needs a change.

| Where | What it holds | Do you change it? |
| --- | --- | --- |
| `event.config.ts` | Your event's names, dates, times, places and the theme you picked. | Yes, this is the main one. |
| `content/pages/` | The extra pages, one text file each, like `travel.md` or `faq.md`. | Yes. |
| `content/photos/` | Photos used on those pages. They stay behind the sign-in too. | Yes, if you want photos. |
| `src/themes/` | The looks: colors and fonts. | Only to make your own theme. |
| `wrangler.jsonc` | How Cloudflare runs your site: its name and its database. | Once, during setup. |
| `guides/` | Step-by-step guides for each part. | No. |
| `src/`, `public/` | The workings of the site and the fonts. | Rarely. Leave it to your AI assistant. |
| `test/`, `scripts/`, `src/demo/` | The kit's tests and safety checks, which run before every publish, and the made-up guests of the kit's demo. | No. Keep all three, even when you tidy up: the site doesn't build or publish without them. In `scripts/`, only the two preview scripts, `build-preview.mjs` and `publish-preview.mjs`, may go. |

Your guest list never goes in these folders. You keep it in a spreadsheet and bring it in on the admin page.

## What it costs

- **Cloudflare costs about 5 dollars a month, from your first guest list import until after the event.** The free plan is enough to set up and try the site. It allows 100,000 requests a day to the site's pages, photos and calendar files. Fonts and styles don't count. The database that keeps your guest list is free at this size too. These daily limits count every site in your Cloudflare account together, and a stranger who knows the address can use them up on purpose, which takes the site down until midnight UTC. Only Workers Paid, about 5 dollars a month, keeps that from happening, because use past the limits is then billed instead of cut off. That's pennies in normal use, but a long flood from a stranger could cost hundreds of dollars. Set a billing notification in Cloudflare to hear about it early. Cloudflare also offers a Workers spending limit, but once it's reached, every site in the account stops answering, so a limit reached on your event day takes the site down, and it may not cover the database's charges. Importing your guest list needs it too, because on the free plan an import can stop partway, even a one-row import. So switch to Workers Paid before your first import, which is the test household in [START-HERE step 11](START-HERE.md#step-11-test-it-with-yourself-as-a-guest), and keep it until after the event. [Guide 1](guides/01-setup.md#the-free-plan-and-its-limits) explains it, along with the billing notification and a free rate-limiting rule for your own web address.
- **GitHub is free** for this. In a private repository, the checks GitHub runs on each change use the free minutes that come with each GitHub account every month. A published change usually takes about 2 runs of up to about 10 minutes each, which those minutes cover for normal use.
- **Your own web address is optional.** The site works right away at a free address like `spring-celebration.your-name.workers.dev`. A name of your own costs about 10 to 15 dollars a year. Either way, leave family names out of the address, because anyone who has it can see it. The middle part of the free address is your Cloudflare account's own `workers.dev` name, which Cloudflare may have picked for you. Check that it holds no family name either, even on a brand-new account, before you send any links ([START-HERE step 8A-2](START-HERE.md#8a-2-connect-github-to-cloudflare)).
- **Your AI assistant** may have its own cost, depending on the plan you use.

## Privacy, in short

Guests' names, emails and phone numbers live only in your Cloudflare database, never in your GitHub copy. Personal links are stored only as scrambled fingerprints, so a copy of the database can't be turned back into the links. The database also holds the key that signs sign-ins, so treat a database export like the passwords. The site shows each guest only what they're invited to. After the event, one button deletes it all. The full story is in [guides/09-privacy-and-after.md](guides/09-privacy-and-after.md), and [SECURITY.md](SECURITY.md) explains what the site protects and what it doesn't.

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
- **You want the kit's later improvements.** Your copy doesn't update by itself. [START-HERE.md](START-HERE.md#after-launch) has a prompt that brings them in safely. Copy that prompt from the kit's own GitHub page, as it is in the kit's newest release, not from your copy. On the kit's **Releases** page, open the newest release and select its tag to see its files. A copy that says 1.0.0 in its `package.json` holds an older prompt, which leaves out files that have to come along, like `package-lock.json` and the `test` folder. Following it stops the site from building on Cloudflare, so the fixes never go live. The [CHANGELOG](CHANGELOG.md) says more.

## For helpers

- [AGENTS.md](AGENTS.md) is written for AI assistants working in this repository.
- [CONTRIBUTING.md](CONTRIBUTING.md) explains how to suggest an improvement.
- [SECURITY.md](SECURITY.md) explains what the site protects and how to report a security problem privately.

This kit is free to use and change under the [MIT License](LICENSE).

**Third-party parts.** The site bundles five fonts from the Fontsource packages `@fontsource-variable/fraunces`, `@fontsource-variable/source-sans-3`, `@fontsource-variable/inter`, `@fontsource-variable/bricolage-grotesque` and `@fontsource/frank-ruhl-libre`: Fraunces, Source Sans 3, Inter, Bricolage Grotesque and Frank Ruhl Libre. Each font is shared under the [SIL Open Font License 1.1](https://openfontlicense.org), which allows using and sharing it on a website, and each package's own `LICENSE` file says so. The kit's other packages, listed in `package.json`, keep their own licenses.

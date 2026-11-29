---
name: event-site-rsvp-and-events
description: Use when someone is adding, changing or removing an event on their event website, deciding who sees which event, setting up the RSVP page, closing replies, or reading and downloading the replies.
---

# Set up your events and RSVP

This guide helps you list each part of your celebration, decide who sees it, and collect and read the replies.

## Your events

Every event lives in the `events` list in `event.config.ts`, like a Shabbat dinner, the service and a party, or a rehearsal dinner, the ceremony, the reception and a brunch. Here is one event:

```
{
  slug: 'ceremony',
  title: 'Ceremony',
  label: 'Saturday afternoon',
  date: '2027-09-18',
  time: '16:00',
  endTime: '16:45',
  place: 'The Old Mill at Riverbend',
  address: ['1 Mill Race Way', 'Riverbend'],
  public: true,
  livestream: true,
  note: 'Outdoors in the garden, with chairs for everyone. Please arrive by 3:45.',
},
```

| Field | What it does |
| --- | --- |
| `slug` | A short id with lowercase letters, numbers and hyphens, like `ceremony` or `rehearsal-dinner`. It becomes a column in your guest list. Don't change it after you import guests. |
| `title` | The event's name. |
| `label` | A small line above the title, like `Friday night`. Optional. |
| `date` | The day, written as year, month, day: `2027-09-18`. |
| `time` | The start time on a 24-hour clock: `16:30` is 4:30 PM. |
| `endTime` | The end time on a 24-hour clock. It shows on the event card and goes in the add-to-calendar file. It can run past midnight, like `00:30` for a party that ends at 12:30 AM. Optional. |
| `place` | The name of the place, like `Congregation Beit Lev`. |
| `address` | The street address, one line per entry. |
| `note` | One or two sentences under the address. Optional. |
| `public` | `true` means anyone with the shared guest password sees it. Leave it out for invite-only events. |
| `privateAddress` | `true` means you type the address in admin Settings instead of here. Good for a dinner at your home. Leave `address` out, and never mark the same event `public`, or everyone with the guest password sees the address. |
| `maps` | Map links are made from the address unless you set `maps: false` for none. You can also give your own Google and Apple Maps links. |
| `livestream` | `true` adds a **Join online** link from your livestream setting. See [guide 1](01-setup.md). |

The other RSVP settings in the same file:

- `rsvpBy` is the reply-by date, written like `'2027-04-17'`. It shows on the site and in the form.
- `rsvp.noteLabel` is the label of the open note box at the end of the form, like `A note for Avery (optional)` or `A song that will get you dancing`. Leave it empty to drop the box.
- `rsvp.askChildren` set to `true` asks shared-password guests how many children are coming.
- `rsvp.openIntro` is the sentence at the top of the shared-password form. Leave it out and the site writes one from your public events.

## Who sees what

- **The shared guest password** shows only events marked `public: true`. Use it for things anyone may come to, like a service.
- **A personal link** shows the events marked `Y` for that household in your guest list, and nothing else. Invite-only events are left out of the page entirely for everyone else, not just hidden.
- **A private address** is never in your site's files. Type it on the admin **Settings** page, street on the first line and town on the second. Only invited households see it.
- **You, the hosts,** see every event at `/admin/`.

## The RSVP page

**With a personal link,** a household answers on one page:

1. If more than one person is listed, who is answering.
2. Yes or no for each person, for each of their events. An **Everyone's coming** button fills in yes for the whole group.
3. If anyone is coming, a name for each guest they may bring, and a box to tick for a food allergy or special accommodations.
4. Your note box, if you set a `noteLabel`.

A family listed without names answers with how many are coming to each event. A household can change its answers any time while replies are open.

**With the shared password,** a guest says whether they're coming, gives a name and an email or phone, how many adults (and children, if you ask) and can tick the accommodations box. If someone replies twice with the same email or phone, only the newer reply counts.

## Steps

1. **List your events** with your AI assistant.

   **Paste this to your AI assistant:**

   ```
   Help me update the events in event.config.ts. Here are my events:
   [for each one: name, day, start and end time, place, address, who's
   invited, and anything guests should know]. Ask me which should be
   public and whether any address should stay private. Show me the new
   events list before you change it.
   ```

2. **Type any private address** on the admin **Settings** page and choose **Save**.
3. **Test both ways in.** Sign in with the shared password and send a reply. Then open your own personal link and reply. Check both on the admin **Replies** page, then select **Remove** next to your shared-password test reply so it doesn't count.
4. **Close replies when you're done.** On the admin **Settings** page, tick **Close replies** and choose **Save**. Guests can still see the site. Replies don't close on their own on the `rsvpBy` date, so close them yourself when you're ready.

## Reading the replies

The admin **Replies** page shows:

- a box for each event with how many adults and children are coming, how many said no, how many haven't answered and how many are invited
- each household, when it first opened its link and whether it has replied
- every shared-password reply, with a **Remove** button for a mistake or a prank

Each event box has **Download this list**, a CSV for the caterer or venue. There are also downloads of all households and all shared-password replies.

## The week of the event

- **Close replies** on the admin **Settings** page once your final counts are due.
- **Send a last nudge** to anyone the **Replies** page still shows as **Waiting** or **Not yet**.
- **Download each event's list** for the caterer, the venue and the seating plan. Each list marks the households that ticked the food allergy or accommodations box, so you can check with them.
- **Check the livestream link** by opening a page or event that shows it, while signed in as a guest.
- **Check any private address.** While you're signed in as the host, the home page shows every event with its address.
- **Keep the site open.** Guests stay signed in until two weeks after the last event, so they can look up times and places on the day.

## Adding or removing an event or a question

**Paste this to your AI assistant:**

```
Add a new event to event.config.ts: a Sunday brunch on 2027-09-19 at
10:00, at the Riverbend Inn, invite-only. Then tell me the exact name
of the new column I need to add to my guest list sheet.
```

**Paste this to your AI assistant:**

```
On my RSVP page, I'd like to ask each household one more question:
[your question]. Read src/pages/rsvp.astro and src/lib/rsvp.ts, explain
what you would change, and show it on the admin Replies page and in the
downloads too.
```

To remove an event, ask your assistant to take it out of `event.config.ts`, then remove its column from your sheet and import it again.

## If something goes wrong

- **The deploy stops with "the event slug ... may only use lowercase letters."** Use only lowercase letters, numbers and hyphens in a slug.
- **"The date ... should look like 2027-05-15"** or **"the time ... should look like 18:30."** Fix the date or time in that format.
- **A guest can't see an event.** For a personal link, check their `Y` in the guest list. For the shared password, check that the event has `public: true`.
- **A private address doesn't show.** It's empty in admin Settings, or the household isn't invited to that event. Guests who signed in with the shared password never see it.
- **The counts look too high.** Remove test replies or duplicates from the shared-password list.

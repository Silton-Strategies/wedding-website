---
name: event-site-rsvp-and-events
description: Use when someone is adding, changing or removing an event on their event website, deciding who sees which event, setting up the RSVP page, closing replies, or reading and downloading the replies.
---

# Set up your events and RSVP

This guide helps you list each part of your celebration, decide who sees it, and collect and read the replies.

## Your events

Before you set a time, think about the days and hours your guests keep. Many traditions have them. During the month of Ramadan, Muslim guests who fast eat and drink nothing from dawn until sunset, so a meal waits until after sunset. Many Muslim families don't hold weddings during Ramadan, and many Shia families avoid the month of Muharram, above all its first ten days up to Ashura. Orthodox churches don't hold weddings during Great Lent, the Nativity fast before Christmas or the Dormition fast in August, and some other Christian families avoid Lent too. Many Hindu families don't hold weddings during Pitru Paksha, the fortnight for honoring ancestors in September or October, and many, above all in North India, avoid the whole of Chaturmas, roughly July to November, and Kharmas, which comes twice a year, roughly mid-December to mid-January and mid-March to mid-April. Many Theravada Buddhist families, like many Thai, Lao, Cambodian and Burmese families, don't hold weddings during Vassa, the rains retreat, roughly July to October. Some families also avoid the seventh month of the Chinese lunar calendar. Major festival days keep many guests with their own families, like Eid al-Fitr, Eid al-Adha, Diwali, Christmas, Easter, Lunar New Year, Rosh Hashanah, Yom Kippur and the first nights of Passover. Several of them move from year to year with the moon, so check your date on an interfaith calendar. Many Jewish guests who don't otherwise keep Shabbat still spend the High Holy Days and the Passover seders with family. A weekly prayer time, like Friday midday prayers or Sunday morning services, can keep guests away, and Seventh-day Adventist guests keep the Sabbath from Friday sunset to Saturday sunset. Ask the people who will be there, and your officiant or clergy if you have one.

If your event is Jewish, or some of your guests keep Shabbat:

- **Friday evening:** they don't drive after candle lighting, shortly before sunset, so a Friday dinner should start early enough for them to arrive. They won't drive home afterward either, so a dinner away from home works for guests who live close enough to walk, or who stay nearby.
- **Saturday:** Shabbat ends at nightfall, not at sunset, and it changes with your city and the season. In late spring and summer, nightfall is often after 9 PM, and later the further you are from the equator, whether north or south. Guests who keep Shabbat leave home only after that, so start a Saturday night event late enough for them to get there, often 45 minutes to an hour after the Havdalah time.
- **Festival days** (Yom Tov), like Rosh Hashanah, Yom Kippur, the start of Sukkot, Shemini Atzeret and Simchat Torah, the first and last days of Passover, and Shavuot, have much the same limits as Shabbat. Outside Israel most of them last two days. They can fall on any day of the week, so check your date against a Jewish calendar.
- **A Jewish wedding** isn't held on Shabbat or a festival day, so a Saturday ceremony starts after nightfall.
- **Your reply-by date** (`rsvpBy`) is best on a weekday, not on Shabbat or a festival day, because guests who keep them don't go online then.
- **Weddings, and parties with live music or dancing:** many families and guests who keep these customs avoid the weeks of the Omer between Passover and Shavuot (Lag BaOmer is a common exception), the Three Weeks, from the 17th of Tammuz to Tisha B'Av, which start between late June and late July and end between mid-July and mid-August (check the dates for your year), and fast days. Customs differ for a bar or bat mitzvah party, and some rabbis allow music then, so ask yours.
- **The middle days of Passover and Sukkot** (Chol HaMoed): weddings aren't held then. Customs on parties with music differ. The middle days of Passover also fall within the Omer, so the customs above may apply then too. Ask your rabbi.

Customs vary between communities and families, so ask your rabbi or community leader, or look up the candle lighting and Havdalah times for your date and place on a Jewish calendar.

Every event lives in the `events` list in `event.config.ts`, like a rehearsal dinner, the ceremony, the reception and a brunch, or a Shabbat dinner, the service and a party. All the events share the site's one time zone (`timeZone`) and its one town or city line (`placeLine`), which shows under the date. Each event's times are read in that zone, on the site and in guests' calendar files. So events in two time zones, like a ceremony abroad and a reception at home, can't each show their own local times. `timeZone` names a place's time zone, an area and a city like `America/Chicago` or `Europe/London`. The build refuses a short name like `EST` or `UTC`, or a fixed offset, because those stay on the same hours all year, so where the clocks change for summer, guests' calendars would show the event an hour off. Here is one event:

```
{
  slug: 'ceremony',
  title: 'Ceremony',
  label: 'Saturday afternoon',
  date: '2027-09-18',
  time: '16:00',
  endTime: '16:45',
  place: 'Quillmere Mill',
  address: ['1 Quillmere Mill Road', 'Quillmere'],
  public: true,
  note: 'Outdoors in the garden, with chairs for everyone. Please arrive 15 minutes early to find a seat.',
},
```

| Field | What it does |
| --- | --- |
| `slug` | A short id with lowercase letters, numbers and hyphens, like `ceremony` or `rehearsal-dinner`. It becomes a column in your guest list. Don't change it after you import guests, since every invitation and reply is kept under it (see below). |
| `title` | The event's name, written as you'd say it. A title that starts with "The" or holds a name, like `The Kiddush` or `Avery’s Service`, reads right in the site's sentences too. |
| `label` | A small line above the title, like `Friday night`. Optional. |
| `date` | The day, written as year, month, day: `2027-09-18`. |
| `time` | The start time on a 24-hour clock: `16:30` is 4:30 PM. Guests see `12:00` as noon, and a start at `00:00` as "12:00 AM (the start of Saturday)", with that day's own weekday. An end time of `00:00` reads "midnight". An event that starts after midnight, like an after-party at `00:30`, takes the next day's `date`, since `00:00` is the very start of its day. Written with the evening's date, it sorts before that day's ceremony and lands on the night before in guests' calendars. |
| `endTime` | The end time on a 24-hour clock. It shows on the event card and goes in the add-to-calendar file. It can run past midnight, like `00:30` for a party that ends at 12:30 AM. It can't be the same as `time`, because guests' calendars would show a whole-day event, so the build stops and asks for the real end time or no `endTime` line. Optional. |
| `place` | The name of the place, like `Quillmere Hebrew Congregation`. |
| `address` | The street address, one line per entry. |
| `note` | One or two sentences under the address. Optional. Give no clock time here, like "arrive by 3:45", since it won't change when you change `time`. Say "15 minutes early" instead. |
| `public` | `true` means anyone with the shared guest password sees it. Leave it out for invite-only events. |
| `openRsvp` | `true` lets people reply to this event with the shared password, not only with a personal link. Only one event may have it, and it must also be `public: true`. It suits a service that many people are welcome at. Each reply is kept for the event it was sent for, so if you move `openRsvp` to another event later, earlier replies aren’t counted for the new one. Off unless you set it. |
| `privateAddress` | `true` means you type the address in admin Settings instead of here. Good for a dinner at your home. Its add-to-calendar file gives only the street lines you typed, without the `place` name, so "At our home" never reads as the guest's own home there. Until you type the address, the file has no location. Leave `address` out, and never mark the same event `public`, or everyone with the guest password sees the address. |
| `maps` | Map links are made from the address unless you set `maps: false` for none. You can also give your own Google and Apple Maps links. |
| `livestream` | `true` adds a **Join online** link from your livestream setting. See [guide 1](01-setup.md). |

Write `true` and `false` without quote marks. The build stops on `public: 'false'` or `"true"`, with "… should be true or false with no quote marks, not 'false'. Written that way, it counts as on." The same goes for `privateAddress`, `showNameOnDoor` and `rsvp.askChildren`, and for `livestream:` at the top of a page. `maps` must be `false` or a block of links.

The other RSVP settings in the same file:

- `rsvpBy` is the "Please reply by" date, written like `'2027-04-15'`. It shows on the site and in the form. It's a label only. Replies close when you switch them off in Settings.
- `rsvp.noteLabel` is the label of the open note box at the end of the form, like `A note for Avery (optional)` or `A song that will get you dancing`. Leave it empty to drop the box.
- `rsvp.askChildren` set to `true` asks shared-password guests how many children are coming, so the counts don't guess.
- `rsvp.childrenHint` is a short line under that Children count saying who counts as a child, like `Under 13`. Two families can count a 13-year-old differently, and a caterer often prices children's meals by age, so pick an age and use the same one for `adult` or `child` on your guest list.
- `rsvp.openIntro` is the sentence at the top of the shared-password form. Leave it out and the site writes one from your public events.

## Who sees what

- **The shared guest password** shows only events marked `public: true`. Use it for things anyone may come to, like a service. It takes replies only for the one event with `openRsvp: true`, if you set one. The sample mitzvah has it on for the service. The sample wedding has none, and only its ceremony is public, so every wedding reply comes through a personal link and the password shows only the ceremony.
- **A personal link** shows the events marked `Y` for that household in your guest list, and nothing else. Invite-only events are left out of the page entirely for everyone else, not just hidden.
- **A private address** is never in your site's files. Type it on the admin **Settings** page, street on the first line and town on the second. Only invited households see it.
- **You, the hosts,** see every event at `/admin/`.

## The RSVP page

**With a personal link,** a household answers on one page:

1. If the household has more than one adult, who is answering. A household of children with no adult listed, like siblings invited without a parent, isn't asked, because a parent who isn't on the list usually replies for them. Nobody is chosen ahead of time, so whoever fills in the form picks their own name, and a change isn't credited to whoever answered last. Above the form, the page says when the household replied and who last changed it.
2. Yes or no for each person, for each of their events. An **Everyone's coming** button fills in yes for the whole group.
3. If anyone is coming, whether they're bringing each guest they may bring, with the guest's name if they know it. A guest whose name isn't known yet still counts. A guest comes to the same events as the person who brings them, and the form says so. So a guest is counted at every event that person says yes to, a small one like a rehearsal dinner too. To invite a guest to only some events, list the guest as their own person in that household, with their own event columns, and set `plus_ones_allowed` to `0` for the person who brings them.
4. A box to check for a dietary or accessibility need, with a place to say what's needed, like a nut allergy or a wheelchair space.
5. Your note box, if you set a `noteLabel`.

A family listed without names answers with how many are coming to each event, as two numbers, adults and children, when its places include both. A household can change its answers any time while replies are open, with **Change my reply** on the thank-you page or the link on the home page. Once every event a household is invited to is over, from the day after the last one in your event's time zone, its RSVP page shows no form, even while replies are open. It says replies are closed now that the events are over, and still shows the reply it sent. The same goes for the shared password once the event it takes replies for is over. Once replies close, the RSVP page shows the household its saved reply instead of the form, and a reply sent after closing says it wasn't saved, with a **What you sent** list of the answers, so the guest can copy them into a message to you. If you added someone to the household after it replied, that page also says "We don’t have an answer for" their names "for" the event. A family listed by size sees "Your reply doesn’t count everyone now invited to" the event. If two people in a household edit at the same time, the second one sees "Your household’s reply changed since this page was opened, maybe by someone else in your household, or because we updated the guest list, so this change wasn’t saved," with the newest answers, so nobody overwrites anyone by accident. A household of one sees "Your reply changed since this page was opened, maybe in another tab or window, or because we updated the guest list, so this change wasn’t saved." The same happens to a form opened before you imported a sheet that changed the household's people, invitations or note.

Replies through a personal link are the ones that count.

**With the shared password,** only when one event has `openRsvp: true`, a guest says whether they're coming, gives a name and an email or phone, how many adults (and children, if you ask), up to 20 people in all, and can check the dietary or accessibility box and say what's needed. Anyone with the password can send one, so these replies are unverified. To change a reply, a guest sends the form again, and the newer reply counts in place of the earlier one, even when it writes the name another way, like "Pat Lee" and then "Pat and Sam Lee" or "Patricia Lee". Two replies count as the same guest's when they have the same email, the same phone or come from the same browser, and each word of the shorter name matches a word of the other or the start of one, and both names have the same Jr., Sr., II, III or IV, or neither does, so "Sam Lee" and "Sam Lee Jr." both count. Two different emails are two guests, unless they come from the same browser under exactly the same name, as when a guest changes their email with **Change this reply**. So "Pat Lee" and "Sam Lee" replying from one phone or one browser both count, and the **Replies** page notes that they share an email, phone or browser, so you can check it isn't one guest counted twice. A reply with the email or phone of a household you removed is marked with that household's name. A phone counts as the same with or without its country code or the leading 0 many countries write at home, so +1 (555) 555-0100 and (555) 555-0100 are one number, and so are 020 7946 0123 and +44 20 7946 0123. A number of only 7 or 8 digits, like one typed without its area code, also needs the names to share a word, because two families can have the same 7 digits under different area codes. Digits typed in any script, like Arabic or Persian digits, count the same as 0 to 9. A phone too short to call gets the error "Enter the whole phone number, or leave it blank." when the guest also gave an email or said no, and "Enter the whole phone number, or an email instead." otherwise. Names alone never match, so a guest replying for someone else uses that person's own name, and both replies count. A guest who already sent a reply from the same browser sees "You replied on" and the day above the form, with how to change it, and a **What you sent** list of that reply, which only says that a dietary or accessibility need or a note was saved, so the next person on a shared computer can't read them. **Change this reply** there, or **Change my reply** on the thank-you page, fills in the form with the name and the answers, but never the email or phone. When the change comes from the same sign-in, under a name that fits the earlier one, leaving those boxes empty keeps the earlier email and phone, and the form says so. A ticked **Keep** box carries the need and the note into the changed reply, so the guest changes only what changed. Otherwise the form starts blank, so a reply for someone else doesn't carry the earlier email or phone. A count that isn't a whole number, like 1.5, gets "Enter a whole number, like 2." A guest who gives no email or whole phone, like one who can't come and leaves both out, is told to send the form again from the same browser with the same name, or to get in touch with you if plans change. The older reply stays on the **Replies** page, marked with the name on the reply that replaced it, so you can spot a mix-up or a prank. So that nobody can flood the form, shared-password replies are capped: 15 a day from one visitor, 5 a day per sign-in, 15 in ten minutes and 100 a day from one IPv6 /48 (a bigger network that holds many visitors), and 30 in ten minutes and 300 a day across everyone. Once the day's 300 are used, new shared-password replies wait until midnight UTC, and guests see "We’ve had more replies today than we expected, so this one wasn’t saved. Please try again tomorrow, or get in touch with" you. Replies through personal links aren't affected. When you remove made-up replies on the **Replies** page, one at a time or with **Remove many replies at once**, their places go back to the count across everyone, for today and for the current ten minutes. The counts per visitor and per network stay. If you changed `GUEST_PASSWORD` that day, and the other password's count for that day or those ten minutes still holds replies, nothing goes back, because a reply doesn't record which password it was sent under. That count starts fresh at the next ten minutes or at midnight UTC. Changing `GUEST_PASSWORD` starts every shared-password reply count fresh. If you close replies while someone is filling in the form, their reply isn't saved, and the page tells them replies have closed.

**After you announce an open event,** like a service shared with a congregation or a mailing list, many people may reply in the same few minutes. Once 30 shared-password replies arrive within ten minutes, the next guests see "We’ve had a lot of replies in the last few minutes, more than we expected, so this one wasn’t saved. Please try again in a few minutes", and they can send it again once those ten minutes are up. To keep that rare, send the announcement to a few groups at different times rather than all at once, and say in it that a guest whose reply doesn't go through can try again a little later. Guests you already know can answer through a personal link from your guest list, which these caps never count. Set how guests reach you on the **Settings** page, so the message names you. The cap also means that someone with the password, which is printed on invitations, could use up those 30 places with made-up replies. **Remove** them on the **Replies** page, and their places come back.

**Wording for an event that isn't a celebration.** `kind` in `event.config.ts` says which kit your site started from, `'brit-mitzvah'` or `'wedding'`. For a memorial, an unveiling, a shiva gathering or another event that isn't a celebration, set `kind: 'other'`. Guests who reply with the shared password are then thanked with "We look forward to seeing you." instead of "We can’t wait to celebrate with you." Nothing else changes by itself, so change two more things in `event.config.ts`. Set `doorTitle`, the big words on the sign-in page, to something like "Welcome", because it says "You’re invited" when it's left out. And rewrite the hero's `before` and `after` lines, which in the samples ask guests to celebrate.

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
3. **Test both ways in.** Open your own personal link and reply. If one event has `openRsvp`, also sign in with the shared password and send a reply. Check both on the admin **Replies** page, then select **Remove** next to your shared-password test reply.
4. **Close replies when you're done.** On the admin **Settings** page, check **Close replies** and choose **Save**. From that moment, no reply can be saved, even from a form someone already had open. Guests can still see the site. Replies don't close on their own on the `rsvpBy` date, so close them yourself when you're ready. Guests stop seeing the form by themselves only once their events are over, from the day after in your event's time zone. The top of the admin **Replies** page says whether replies are open, closed, or open past the reply-by date or the events, with a link to **Settings**.

## Reading the replies

The admin **Replies** page shows the following, with every time in your event's time zone, as the page labels it, like "Times are America/Chicago time.":

- a box for each event with how many adults and children are coming, how many said no, how many haven't answered and how many are invited, all from your guest list. A family listed by size whose `children` number is more than 0 and less than its `family_size` answers adults and children separately, so its yes answers are counted as adults and children too. Any other family listed by size, such as one without a `children` column, gives one number, shown apart as people from families listed by size. For the event that takes shared-password replies, the big number counts everyone coming, and the lines under it give its two parts, like "coming in all: 6 from the guest list and 1 with the shared password", so the big number is the one to give the caterer.
- each household, when it first opened its link, its reply, any dietary or accessibility need it told you about, and its note. A reply shows as **Coming**, **Partly**, **Not coming**, **No reply** or **Needs to finish**. **Needs to finish** means the household replied but still has a question open, because you added someone or an event, a change of size cleared its numbers, or its note was cleared. A line above the list counts each one, like "12 coming, 3 partly, 2 not coming, 1 still need to finish, 5 no reply yet". The households download has the same in its `reply` column.
- every shared-password reply, marked unverified and kept apart from the guest list's own numbers, with a **Remove** button for a mistake or a prank. The page first asks "Remove (name)’s reply?", and nothing changes until you select **Remove it**, or **Cancel** to keep it. Then it says "Removed 1 shared-password reply." A reply that a newer one with the same email or phone replaced is marked with the newer reply's name. For a flood of made-up replies, **Remove many replies at once** takes off every shared-password reply sent since a day and time you choose, after showing you which ones.

Each event box has a **Download the (event) list** link, a CSV for the caterer or venue, with one row for each person, so counting the `yes` rows gives the headcount. Its `adult_or_child` column shows the split a family listed by size gave, and stays blank for a family that gave one number. A shared-password reply for a group gets one row for each person in it, and its household column says it isn't from your guest list. The name the guest typed goes whole in the `first` column of the first row, as they wrote it, so a place card reads it the same way, and each other person in the group gets a row with that name and "’s guest", like "Sam Rivera’s guest". There are also downloads of all households and all shared-password replies. When a shared-password reply has the same email or phone as a household on your guest list, the CSVs say so, so you can check that nobody is counted twice. The shared-password download has a `same_contact_as_household` column for this, and the Replies page shows the same note under each such reply.

## The week of the event

- **Close replies** on the admin **Settings** page once your final counts are due.
- **Send a last nudge** to any household the **Replies** page still shows as **No reply** or **Needs to finish**, or that hasn't opened its personal link (**Not yet**).
- **Download each event's list** for the caterer, the venue and the seating plan. Each list shows what a household told you it needs once, on the row of the first person coming from that household, so one child's allergy doesn't read as an allergy for everyone in the family. Sort by the `household` column to keep each family's rows together. A household that checked the box without saying what says "no details given", so check with them. One box holds both dietary and access needs, so before you send a list on, delete what that vendor doesn't need from your copy: the caterer needs the dietary needs, and the venue the access needs.
- **Check the livestream link** by opening a page or event that shows it, while signed in as a guest.
- **Check any private address.** While you're signed in as the host, the home page shows every event with its address.
- **Keep the site open.** Guests stay signed in until about two weeks after the last event, so they can look up times and places on the day.

## Adding or removing an event or a question

**Paste this to your AI assistant:**

```
Add a new event to event.config.ts: a Sunday brunch on 2027-09-19 at
10:00, at the Quillmere Inn, invite-only. Then tell me the exact name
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

**Keep each event's slug once you've imported guests.** The site keeps every invitation and reply under the slug. If the slug changes, like `party` becoming `reception`, the event loses everyone invited to it and every reply to it. To change what guests see, change the event's `title` or `label` instead. If your assistant offers to tidy up a slug, say no. A new slug is safe only before you import your guest list and send links.

## If something goes wrong

- **The deploy stops with "the event slug ... may only use lowercase letters."** Use only lowercase letters, numbers and hyphens in a slug.
- **"The date ... should look like 2027-05-15"** or **"the time ... should look like 18:30."** Fix the date or time in that format. Times use the 24-hour clock, so for a time typed like `6:30 PM` the message adds "Use the 24-hour clock: 6:30 PM is 18:30."
- **A warning that an event "looks like it's at a home".** Its `place` reads like someone's home, and its address is typed in `event.config.ts`, so the address is in your code and on the event's page. For a home, delete the address lines, add `privateAddress: true` and type the address in admin Settings. For a venue, you can leave it.
- **A warning says `event.config.ts: "..." isn't a setting the site reads, so it changes nothing.`** A setting's name is misspelled, like `openRSVP` for `openRsvp`, or it's in the wrong place, like `hebrewName` outside `hero`. The warning suggests the name you probably meant, or where the setting goes. Fix it, or the setting does nothing.
- **A guest can't see an event.** For a personal link, check their `Y` in the guest list. For the shared password, check that the event has `public: true`.
- **A private address doesn't show.** It's empty in admin Settings, or the household isn't invited to that event. Guests who signed in with the shared password never see it.
- **The counts look too high.** Check for a test household you forgot to remove. Shared-password replies are never in the totals, so they aren't the cause.

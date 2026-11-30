---
name: event-site-privacy
description: Use when someone asks what their event website stores, who can see it, how to keep guests' details private, what demo mode is, or how to download the replies and delete everything after the event.
---

# Keep it private, and close it after

This guide explains what your site keeps about your guests and who can see it, and walks you through closing the site down cleanly after the celebration.

## What is stored, and where

Your guest list and replies are kept in **Cloudflare D1**, the small database that comes with your Worker, in your own Cloudflare account. It holds:

- **Households and people:** names, adult or child, how many guests each may bring, the email and phone from your sheet, your group labels, and which events each person is invited to.
- **Replies:** each person's yes or no for each event, guests' names, any dietary or accessibility need they described, the note, who in the household answered, and when.
- **People and households you took off the list,** with their answers and the guests they named, marked as no longer invited so they don't count. They stay saved so they come back as they were if you list them again. The **Guest list** page lists them under **Removed households** and **People taken off the guest list**, and they stay until you erase them there or use **Delete everything**.
- **Shared-password replies:** the name, email or phone, how many are coming, any dietary or accessibility need, and the note.
- **When each household first opened its link.**
- **Your settings:** private addresses, how guests can reach you, and whether replies are closed. The email or phone number under **How guests can reach you** shows only to signed-in guests, including anyone with the guest password.
- **Sign-ins:** the key that signs each visitor's cookie, so the site can end every session within about a minute. Because the key is in the database, a copy of the database is enough to sign in as a guest (see below). Each browser where the admin password worked also keeps a host device mark, a cookie that opens nothing by itself. It only lets that browser's admin tries be counted on their own, so a stranger can't lock you out. It lasts until about two weeks after the last event, or 30 days if that's later, and changing `ADMIN_PASSWORD` voids every mark.
- **Counts of sign-in tries, replies and personal-link misses,** kept with a scrambled form of the visitor's internet address. Each running copy of the site clears counts more than three days old once a day, at the first try of any kind it counts that UTC day, like a sign-in try, a saved reply or a wrong personal link, or at the first personal link opened. A try that is refused, or one from a browser that's already signed in, isn't counted, so it clears nothing. Opening a real personal link also clears that visitor's wrong-link counts from earlier days at once. If nobody visits, old counts stay until you use **Delete everything**.

Your site's files on GitHub hold your event details, pages and photos, but never a guest's details.

## Who can see it

- **Guests** see only their own household and the events they're invited to. A guest with the shared password sees only your public events.
- **You** see everything at `/admin/`, behind your admin password. An admin sign-in lasts 12 hours.
- **Anyone else** sees only the sign-in page, which says "You're invited" and shows no event name, date or place, in the page, the browser tab or link previews. Search engines may read the sign-in page, and every page tells them not to list it. If you turn on `showNameOnDoor`, your event's name shows there to anyone with the address.

## How the site protects it

- **Personal links are stored as hashes.** A hash is a scrambled fingerprint of the link's code. The site can check a link but can't show it again, and a copy of the database can't be turned back into the links. The same copy also holds the key that signs sign-ins, though, so someone who has it could make their own sign-in and act as any household, including changing its reply. Treat a database export, and anyone with access to your Cloudflare account, like the passwords.
- **Sign-ins can't be faked.** Each signed-in visitor holds a signed cookie, a small note the browser keeps, that page scripts can't read.
- **A shared-password reply leaves three short notes in that browser.** Page scripts can't read any of them, and each counts only for the sign-in that sent the reply. The first says only that a reply was just saved, so the thank-you page shows after a real save and not from a copied link. The second holds what the guest just sent, how many are coming, any dietary or accessibility need and the note, so the thank-you page can repeat it. Both are deleted when that page opens, or after 5 minutes. The third holds only the day they replied and whether they left an email or phone, so a guest who comes back sees "You replied on" instead of a blank form. **Sign out** deletes all three, and someone who signs in after that, on the same computer, sees none of them.
- **A shared-password guest who comes back sees what they sent, with only part of the contact and without the need and the note.** The sign-in lasts until about two weeks after your last event, and a family or office computer may stay signed in all that time. So the **What you sent** list under "You replied on" shows the name, how many are coming, the first letter and the end of the email (like `p…@example.com`) and the last four digits of the phone. It only says that a dietary or accessibility need or a note was saved. The next person on that computer can't read someone else's health details or private words there, or their whole email or phone at a glance. **Change this reply** fills in the form with the whole email and phone, because a changed reply needs them to replace the earlier one, and the page says so. It leaves out the need and the note, with a **Keep** box, ticked, that carries them into the changed reply. Keep works only while the reply is still the same guest's, under a name that fits the earlier one, as the admin page counts it. If someone else types their own name over it, the page doesn't save it yet. It says the need and the note stay with the earlier reply, so the new guest can add their own. The form and the thank-you page say "On a shared device, sign out when you're done," and the sign-in page suggests a private window on a borrowed or shared device.
- **A household sees its own need and note on the reply page.** A personal link is for one household, so its form and thank-you page show the need and the note in full, to let the family check them. They also say "On a shared device, sign out when you're done," because the sign-in lasts until about two weeks after your last event. If the site's database stops answering, the error page still has a **Sign out** button for anyone signed in.
- **Visit logs are off, and error logs stay short.** Cloudflare can log every visit to a Worker. The kit turns that off, because a personal link carries a private code in its address. Errors are still logged, so you can find out what went wrong. A page that fails gives two lines: Astro's own error with the list of code it went through, and the site's own line with the page's address and the error's message. On Cloudflare, both have any personal link's code taken out of addresses, and email addresses and long codes (16 or more letters, numbers, `-` or `_` in a row) blanked out of the message. The list of code keeps the site's own function and file names. Lines on your own computer during a build are kept whole, because only you see them there. When an import stops partway, its log line leaves out guests' emails, codes and sheet values. The first step of a personal link, the page with the **Open your invitation** button, writes no log line at all, even when the database fails, and the button sends the code in the form, not in the address. A setup problem, like a password that breaks a rule, is logged in the site's own words. Cloudflare keeps these logs for a few days, and you read them under your Worker's **Logs** in the dashboard. Its live view, which only people with access to your Cloudflare account can open, shows each visit's address while it's open.
- **Wrong passwords are capped** each day, so no one can guess their way in.
- **Photos stay on a device for about an hour.** A signed-in browser keeps the photos it loaded for about an hour, so pages open quickly. **Sign out** asks the browser to forget the photos. A session that ends another way (it runs out, **Sign everyone out**, **New link**, **Remove**) can't reach the browser, so photos it loaded may stay there for up to an hour.
- **Checks run before every deploy and on GitHub.** They stop when a file in `public` would be open to everyone, when any file in the repository is a spreadsheet, a document, a zip file, a saved email or a contact card, like a PDF, a Word file or a `.vcf`, a copy of the site's database, like a `.sql` file from `wrangler d1 export`, a drawing in `public` with words, a picture or a drawing app's notes saved inside it, or holds a real email address, a US phone number (with or without dashes or spaces), a number with a `+` country code or with `00` or `011` in its place, or a number written at home that starts with 0 and has its digit groups split by a space, dot, slash or dash, like a London number written as 020 and two groups of four digits (London's 020 7946 0000 to 0999 pass, because they're set aside for examples), when a photo still holds hidden details like its location, when the photos are too big, when the repository is public, or when the sample's made-up names are still there ([guide 1](01-setup.md#what-every-deploy-checks-first)). They're a safety net, not a guarantee. They don't catch names or home addresses, a home number written as one run of digits with no marks between them, like `02079460123`, what's already in your Git history, or links pasted somewhere else.

## What you should do

1. **Never put the guest list in your repo.** Keep it in Google Sheets or Excel and import it on the admin page. See [guide 2](02-guest-list.md).
2. **Keep the links file private.** Store it somewhere only you can open, and don't paste it into a shared document. Each link works like a key.
3. **Keep the admin password to the hosts.** Change it in Cloudflare if it gets out. To end every guest and admin session, use **Sign everyone out** on the admin **Settings** page. The page first asks "Sign out every guest, household and admin, on every device?", and nothing changes until you select **Sign everyone out** there, or **Cancel**. It takes up to a minute to reach every device, because each running copy of the site checks for the new key once a minute. It doesn't change any count of wrong password tries. If you're locked out of the admin page, change `ADMIN_PASSWORD` in Cloudflare, which starts a fresh count at once, or wait until the daily count starts fresh at midnight UTC. Signing out on one device clears only that browser, and photos a device already loaded may stay on it for up to an hour.
4. **Share the smallest file you can.** Give the caterer one event's list, not every household's details. Delete downloads once you're done with them.
5. **Keep children's details off pages anyone with the shared password can read.** That password may reach people you never invited personally. Leave out a child's school, grade, teams and regular places, or keep the page to invited households with `for:` ([guide 7](07-pages.md#things-to-leave-out)).
6. **Erase someone who asks you to.** On the **Guest list** page, **Erase** next to a household deletes the whole household. To erase one person, like an ex-partner or a guest someone brought, while the rest of the household stays, select **Erase** next to the household and then **Erase … only** next to that person, or use **Erase** next to them under **People taken off the guest list**. That deletes them, the guests they named and every answer they gave. If they sent the household's last reply, the note and dietary or access needs that reply carried go too ([guide 2](02-guest-list.md#changing-the-list-later)). A reply they sent with the shared password isn't part of the household, so Erase leaves it. Look for their name on the **Replies** page and select **Remove** next to it. Take them out of your sheet too, and out of any list you downloaded. Cloudflare's Time Travel history keeps a copy for 7 days on the Free plan and 30 days on paid plans. If you ever imported your real guest list on your own computer, with `npm run dev`, the database file in your copy's `.wrangler/state` folder can still hold what you erased there. Delete that folder to remove it. Git never uploads it, and the next `npm run dev` makes a new, empty one.
7. **Be careful with what your AI assistant sees.** Never paste your real guest list or links file into an AI chat. For most help, a few made-up rows work as well as your real list.

**Paste this to your AI assistant:**

```
Check my event site for privacy before I send invitations. Look through
content, src, public, event.config.ts and the Git history for any real
name, email, phone number, address or guest list file that shouldn't be
there. Explain anything you find and how to remove it.
```

## Demo mode

Demo mode fills the site with made-up guests, shows its demo passwords right on the page and saves nothing. It's for trying the kit, or showing it to others. Its made-up guests are written for the sample's own events, so it works on the untouched sample. Once you've put in your own events, the terminal says the demo guests don't fit, and you try your own site instead. Once `event.config.ts` no longer has the line `sample: true`, or its names, events, dates or places differ from the kit's sample, or a page in `content/pages` lacks `sample: true`, or `content/photos` holds a photo other than `placeholder.png`, demo mode shows only "This demo holds a real event, so it stopped before showing anything." A build or deploy with `DEMO_MODE` set to `"true"` in `wrangler.jsonc` stops then too. The demo prints its passwords on the door, so anyone who found its address could otherwise read your real names, dates, places, pages and photos.

The first time a database is used, the site marks it as a demo database or a real one. Demo mode refuses to run on a real database, and a real site refuses to run on a demo database. A real site never accepts the demo's published passwords.

- **On your own computer,** set `DEMO_MODE="true"` in `.dev.vars` and run `npm run dev`. The local site keeps its own database in the `.wrangler/state` folder, which holds only test data. When you switch between the demo and your own site there, the site refuses that local database, so delete the `.wrangler/state` folder, and the next start makes a new, empty one.
- **Online,** a demo needs its own Worker, with `demo` as one part of its name, like `kit-demo`, its own database, and `"DEMO_MODE": "true"` in that Worker's `wrangler.jsonc`. Never turn it on for your real site.

## After the event

Guests stay signed in until about two weeks after your last event, so they can come back for photos and thank-yous. Then close the site in this order. If you're on Workers Paid, stay on it until you've finished steps 1 and 2. On a long list, the downloads and **Delete everything** can need more computer time than the free plan gives, and the paid plan keeps the 30 days of Time Travel history that [If something goes wrong](#if-something-goes-wrong) counts on if you delete too early.

1. **Download what you want to keep.** On the admin **Replies** page, use the **Download the (event) list** link in each event's box, **Download all households**, and **Download the shared-password replies**. Save the files somewhere private.

   Keep these files out of any AI chat, because they hold your guests' names, emails, phones, notes and dietary or access needs. Your assistant can still help: give it only the column names from the first row of a file, and it can show you the steps with made-up rows.

   **Paste this to your AI assistant:**

   ```
   I downloaded CSV files from my event site. I won't share them, because
   they hold my guests' details. The columns are: (paste only the first
   row of each file, the column names). Using a few made-up rows, show me
   how to turn them into a thank-you list in my spreadsheet, with each
   household's name, who came, and a column for the gift or kind words,
   so I can check off notes as I write them.
   ```

2. **Delete every guest and reply.** On the admin **Settings** page, under **After the event**, type `DELETE` in capital letters and choose **Delete everything**. This clears the site's guests and their contact details, replies, private addresses, how guests can reach you, anything left by an import that didn't finish, password-try counts and sign-ins. It signs everyone out, you too, and closes replies, so nobody can send one afterward, not even with the shared password. To open replies again, sign in and uncheck **Close replies** on the same page. Like **Sign everyone out**, it takes up to a minute to sign out every device. It leaves a few settings that hold nothing about any guest: whether the database belongs to a demo or a real site, the site's name, the random keys it signs and scrambles with, random marks it uses to notice when the guest list changes, a random code for each import you applied, so an old import page can't bring the guests back, a random code for each **Remove** or **Erase** you answered, so an old question page can't act again, and that replies are closed. The site's name is your Worker's name, which [guide 1](01-setup.md) asks you to keep free of family names. If yours has one, it stays in the database until you delete the database in step 3. You can't undo it from the site. It doesn't delete CSV files you downloaded, your photos or other files in your GitHub copy. Cloudflare also keeps its own history of the database, a feature called Time Travel, for 7 days on the Free plan and 30 days on paid plans, and deleting the database in step 3 is the last step for that history too.

3. **Take the site down.** In Cloudflare, then on GitHub:
   - Go to **Workers & Pages**, choose your Worker, then **Settings**, and delete the Worker at the bottom of the page. This also removes your passwords and livestream link.
   - Go to **Storage & databases**, then **D1 SQL database**, choose your site's database, and delete it in its **Settings**. That removes the database itself. Cloudflare's documents don't say whether its Time Travel history goes at that same moment, so count on that history lasting up to its 7 or 30 days.
   - If you used your own web address, you can keep the name for later or let it expire.
   - If you published with Path A, take away Cloudflare's access to your copy on GitHub too. Select your picture at the top right, then **Settings**, **Applications**, **Installed GitHub Apps**, and **Configure** next to Cloudflare's app, **Cloudflare Workers and Pages**. Under **Repository access**, remove your event's repository, or uninstall the app if no other site of yours uses it. If the repository belongs to an organization, the app is under the organization's own **Settings**, **GitHub Apps**.

4. **Decide about your repo.** It holds no guest details, but it does hold your event details, pages and photos, in its history too. Keep it private as a memory, or delete it on GitHub under **Settings**.

5. **Tidy your own files.** When the thank-you notes are done, delete the guest list, the links file and the downloads you no longer need. If you ever imported your real guest list into the site on your own computer, with `npm run dev`, also delete the `.wrangler/state` folder in your copy of the kit. **Delete everything** there clears the lists, but the database file in that folder can still hold the erased names, notes and contact details, and the folder also keeps a record of the pages you opened, personal links included. Git never uploads that folder, and the next `npm run dev` makes a new, empty one.

## If something goes wrong

- **"Nothing was deleted. Type DELETE in capital letters to confirm."** Type exactly `DELETE`, with no spaces.
- **A guest can still open the site after you deleted everything.** Personal links stop working right away. The shared password still works until you delete the Worker or change `GUEST_PASSWORD`.
- **You can't find the database in Cloudflare.** Its name is in `wrangler.jsonc`, next to `database_name`.
- **You deleted everything too early.** If you haven't deleted the database, Cloudflare can restore it to a moment before, for up to 7 days on the Free plan or 30 days on paid plans. Ask your AI assistant to help you use D1 Time Travel, and do it soon. Otherwise, import your guest list again to start over, open replies again on the **Settings** page, and send new links.

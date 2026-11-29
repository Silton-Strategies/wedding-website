---
name: event-site-privacy
description: Use when someone asks what their event website stores, who can see it, how to keep guests' details private, what demo mode is, or how to download the replies and delete everything after the event.
---

# Keep it private, and close it after

This guide explains what your site keeps about your guests and who can see it, and walks you through closing the site down cleanly after the celebration.

## What is stored, and where

Your guest list and replies are kept in **Cloudflare D1**, the small database that comes with your Worker, in your own Cloudflare account. It holds:

- **Households and people:** names, adult or child, how many guests each may bring, the email and phone from your sheet, your group labels, and which events each person is invited to.
- **Replies:** each person's yes or no for each event, guests' names, whether the accommodations box was ticked, the note, who in the household answered, and when.
- **Shared-password replies:** the name, email or phone, how many are coming, and the note.
- **When each household first opened its link.**
- **Your settings:** private addresses and whether replies are closed.
- **Counts of wrong password tries,** kept with a scrambled form of the visitor's internet address and cleared after a few days.

Your site's files on GitHub hold your event details, pages and photos, but never a guest's details.

## Who can see it

- **Guests** see only their own household and the events they're invited to. A guest with the shared password sees only your public events.
- **You** see everything at `/admin/`, behind your admin password. An admin sign-in lasts 12 hours.
- **Anyone else** sees only the sign-in page. Search engines are told not to list the site, and link previews show only your site's name.

## How the site protects it

- **Personal links are stored as hashes.** A hash is a scrambled fingerprint of the link's code. The site can check a link but can't show it again, so even someone who saw the database couldn't open an invitation.
- **Sign-ins can't be faked.** Each signed-in visitor holds a signed cookie, a small note the browser keeps, that page scripts can't read.
- **Visit logs are off.** Cloudflare can log every visit to a Worker. The kit turns that off, because a personal link carries a private code in its address.
- **Wrong passwords are capped** each day, so no one can guess their way in.
- **A check runs before every deploy.** It stops the deploy if a file in `public` would be open to everyone, if your site's files hold a real email address or phone number, or if the photos are too big.

## What you should do

1. **Never put the guest list in your repo.** Keep it in Google Sheets or Excel and import it on the admin page. See [guide 2](02-guest-list.md).
2. **Keep the links file private.** Store it somewhere only you can open, and don't paste it into a shared document.
3. **Keep the admin password to the hosts.** Change it in Cloudflare if it gets out. Everyone signed in with the old one is signed out.
4. **Be careful with what your AI assistant sees.** Paste only what a task needs. For most help, a few made-up rows work as well as your real list.

**Paste this to your AI assistant:**

```
Check my event site for privacy before I send invitations. Look through
content, src, public, event.config.ts and the Git history for any real
name, email, phone number, address or guest list file that shouldn't be
there. Explain anything you find and how to remove it.
```

## Demo mode

Demo mode fills the site with made-up guests, shows its demo passwords right on the page and saves nothing. It's for showing the kit to others. It's turned on with `"DEMO_MODE": "true"` in `wrangler.jsonc`.

Never turn it on for your real site. Anyone could get in with the published demo passwords. To guard against that mistake, demo mode only starts on an empty database or one that holds only demo guests. It refuses to start on a real guest list. Run a demo as its own Worker with its own database.

## After the event

Guests stay signed in until two weeks after your last event, so they can come back for photos and thank-yous. Then close the site in this order.

1. **Download what you want to keep.** On the admin **Replies** page, use **Download this list** for each event, **Download all households**, and the download of shared-password replies. Save the files somewhere private.

   **Paste this to your AI assistant:**

   ```
   Here are the CSV files I downloaded from my event site. Help me make
   a thank-you list in a spreadsheet with each household's name, who came,
   and a column for the gift or kind words, so I can check off notes as
   I write them.
   ```

2. **Delete every guest and reply.** On the admin **Settings** page, under **After the event**, type `DELETE` in capital letters and choose **Delete everything**. This removes every guest, reply, private address and password-try count, and signs everyone out. You can't undo it from the site. Cloudflare still keeps a copy it can restore for 30 days, a feature called Time Travel, until you delete the database in step 3.

3. **Take the site down.** In Cloudflare:
   - Go to **Workers & Pages**, choose your Worker, then **Settings**, and delete the Worker at the bottom of the page. This also removes your passwords and livestream link.
   - Go to **Storage & databases**, then **D1 SQL database**, choose your site's database, and delete it in its **Settings**. This also removes Cloudflare's 30-day copy, so nothing about your guests is left.
   - If you used your own web address, you can keep the name for later or let it expire.

4. **Decide about your repo.** It holds no guest details, so you can keep it as a memory or delete it on GitHub under **Settings**.

5. **Tidy your own files.** When the thank-you notes are done, delete the guest list, the links file and the downloads you no longer need.

## If something goes wrong

- **"Nothing was deleted. Type DELETE in capital letters to confirm."** Type exactly `DELETE`, with no spaces.
- **A guest can still open the site after you deleted everything.** Personal links stop working right away. The shared password still works until you delete the Worker or change `GUEST_PASSWORD`.
- **You can't find the database in Cloudflare.** Its name is in `wrangler.jsonc`, next to `database_name`.
- **You deleted everything too early.** If you haven't deleted the database, Cloudflare can restore it to a moment before, for up to 30 days. Ask your AI assistant to help you use D1 Time Travel, and do it soon. Otherwise, import your guest list again to start over, and send new links.

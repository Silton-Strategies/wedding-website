---
name: event-site-setup
description: Use when someone is setting up their event website for the first time, putting it online, setting its two passwords, adding their own web address or adding a livestream link.
---

# Set up your site

This guide is the short version of setup, for when you want the big picture or need to check one step. For every click and screen, follow [START-HERE.md](../START-HERE.md). Getting online takes about an hour.

## What you need

- **GitHub**, a free account where your copy of the site's files lives. A file holder like this is called a repository, or repo for short.
- **Cloudflare**, a free account that runs your site. Your site runs as a Worker, which is a small program on Cloudflare's computers. Your guest list and replies are kept in D1, a small database that comes with it.
- **An AI assistant**, like Claude or ChatGPT, to make changes with you.

You don't need to know how to code. You need to be able to copy, paste and click.

## Steps

1. **Make your own copy.** On the kit's GitHub page, choose **Use this template** and make a new repository. Set it to **Private**, because your event details, pages and photos will live in it. The kit comes in a bar or bat mitzvah version and a wedding version. They work the same way and differ only in their sample content.

2. **Tell the site about your event.** Everything about your event lives in one file, `event.config.ts`. Ask your AI assistant to fill it in with you.

   **Paste this to your AI assistant:**

   ```
   Read event.config.ts in my event site. Help me fill it in for my event.
   Ask me one question at a time: the kind of event, the names, the hosts,
   the city, the time zone, the last day to reply, and each event with its date,
   time and place. Then show me the whole new file.
   ```

3. **Name your Worker and its database.** In `wrangler.jsonc`, change `"name": "my-event-site"` to a short name with lowercase letters, numbers and hyphens, like `avery-bat-mitzvah` or `park-ellis-wedding`. Set `"database_name"` to the same name. The build stops if the two don't match or either is still `my-event-site`, so two sites in one Cloudflare account never share a guest list. The name becomes part of your free web address. Keep it once the site is live.

4. **Put it online for the first time.** This is called a deploy. There are two ways, and [START-HERE.md](../START-HERE.md#step-8-path-a-put-it-online-from-the-browser) shows each screen.
   - **From the browser (Path A).** First make the database by hand in the Cloudflare dashboard, under **Storage & databases**, then **D1 SQL database**, with the same name as in step 3. Your assistant pastes its **Database ID** into `wrangler.jsonc`. Then connect your GitHub repository to a new Worker under **Workers & Pages**, then **Create application**. Type the same name as in step 3 as the project name, or the build fails. Use the build command `npm run build`, leave the deploy command as `npx wrangler deploy`, and turn off builds for non-production branches, because those test copies have no database. From then on, every change you save to GitHub goes live by itself a minute or two later.
   - **From your computer (Path B).** Run `npm install`, `npx wrangler login` and `npm run deploy`. The first deploy makes the database and writes its id into `wrangler.jsonc`. Save that change to GitHub. Always publish with `npm run deploy`, never a bare `npx wrangler deploy`, because only `npm run deploy` runs the privacy check first.

5. **Set the two passwords.** In Cloudflare, go to **Workers & Pages**, then your Worker, then **Settings**, then **Variables and Secrets**. Add each one with the type **Secret**, then select **Deploy**. A secret is a setting Cloudflare keeps hidden, even from you, once it is saved. Don't use the type **Text**, because a Text value is wiped the next time the site deploys.

   - `GUEST_PASSWORD` is what guests type at the front door. Use two or three words that are easy to type on a phone, like `mazel tov avery` or `see you in the garden`. It must be at least 8 characters. Capital letters, spaces and the kind of dash don't matter for this one, because phones change them.
   - `ADMIN_PASSWORD` is for you, the hosts. It opens the guest list and replies, and it works only at `/admin/`. Make it at least 12 characters and never the same as the guest password. It has to match exactly.

   Changing a password later signs out everyone who came in with the old one.

6. **Try it.** Open your site's address. Type the guest password. Then go to `/admin/` and type the admin password. If both work, you're set up.

## Optional: your own web address

Your site starts at a free address like `avery-bat-mitzvah.your-account.workers.dev`. You can use your own, like `averysbatmitzvah.com`. A name costs about 10 to 15 dollars a year.

1. **Get the name onto Cloudflare.** Buy it from Cloudflare, or move a name you already own to Cloudflare.
2. **Delete any old records for it.** In the Cloudflare dashboard, open your domain, then **DNS**, then **Records**. If there's a CNAME record for the bare name (`averysbatmitzvah.com`) or for `www`, delete it. A DNS record tells the internet where a name points, and an old one would get in the way.
3. **Add both names to your site.** Open **Workers & Pages**, then your site, then **Settings**, then **Domains & Routes**, and select **Add**. Choose **Custom domain** and type the bare name. Do it again for the `www` name, like `www.averysbatmitzvah.com`. The site sends visitors from `www` to the bare name by itself.
4. **Wait a few minutes,** then open your own address and sign in.
5. **Optional: turn off the `workers.dev` address,** so the site has only one address. Ask your assistant to set `"workers_dev": false` in `wrangler.jsonc`. Changing it only in the dashboard doesn't last, because the next deploy turns it back on. Personal links made on the `workers.dev` address stop working once it's off.

**Paste this to your AI assistant:**

```
I added my own domain to my event site as a custom domain in Cloudflare.
Please walk me through checking that both the bare name and www work.
Then set "workers_dev": false in wrangler.jsonc and save the change.
Before you do, remind me that any personal link I already sent with the
workers.dev address will stop working, and ask me to confirm.
```

Do this before you import your guest list. Each personal link starts with the address you're using when you import, so sign in to `/admin/` at your own address for the import.

## Optional: a livestream link

For guests watching from home, add two more secrets the same way as the passwords:

- `LIVESTREAM_LINK` is the Zoom, YouTube or other link. It must start with `https://`, or the site leaves it out.
- `LIVESTREAM_NOTE` is a few words shown beside it, like a meeting ID.

Use the type **Secret** for these too, so the next deploy doesn't erase them. Then mark which event and which pages show the stream.

**Paste this to your AI assistant:**

```
In event.config.ts, make sure livestream: true is set on the event that
will be streamed, and on no other event. Then tell me which pages in
content/pages have livestream: true at the top, and add it to any page
where guests would look for the link.
```

Only signed-in guests ever see the link. Until you add it, a page marked for the livestream says the link will be posted before the day.

## If something goes wrong

- **"The site isn't open to guests yet."** `GUEST_PASSWORD` isn't set. Add it as a secret, select **Deploy**, and wait a minute.
- **The admin password doesn't work on the front page.** That's on purpose. It works only at `/admin/`.
- **The admin page says the password is too short or the same as the guest password.** Change `ADMIN_PASSWORD` in Cloudflare, then try again.
- **The deploy failed with "Stopped before going live."** The site's privacy check found a file, an email address or a phone number that shouldn't go out, or photos that are too big. The message names the file. See [guide 8](08-photos.md) for photos and [guide 9](09-privacy-and-after.md) for the rest.
- **"Too many tries today."** Wrong passwords are capped per day to stop guessing. The count starts fresh the next day. If the admin sign-in is locked and you can't wait, change `ADMIN_PASSWORD` in Cloudflare, which clears the lock.
- **The build stops about the database name.** `name` and `database_name` in `wrangler.jsonc` must be the same, and neither can still be `my-event-site`. Ask your assistant to fix both.
- **A red X next to a change on GitHub.** Your copy runs the same checks on GitHub every time you save. Open the red X, copy the error and paste it to your AI assistant.
- **Anything else.** Paste the exact error to your AI assistant.

**Paste this to your AI assistant:**

```
My event site's deploy failed. Here is the full message from Cloudflare:
[paste it here]
Explain in plain words what went wrong and what I should change.
```

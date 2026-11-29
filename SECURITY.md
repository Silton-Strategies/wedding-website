# Security

## Report a problem privately

If you find a way to see something on a site built with this kit that you shouldn't, or any other security problem, please tell us privately first. That gives us time to fix it before anyone can misuse it.

Use GitHub's private vulnerability reporting on the kit's own repository, [brit-mitzvah-website](https://github.com/Silton-Strategies/brit-mitzvah-website) or [wedding-website](https://github.com/Silton-Strategies/wedding-website), not on your own copy. Select the **Security** tab, then **Report a vulnerability**. Describe what you found and the steps to see it. Please don't open a public issue, and please don't test against someone else's real event site. A copy of your own, or the demo, is the right place.

We'll reply as soon as we can, and we'll let you know when it's fixed.

## What the kit protects

- **Every page is behind a password.** The sign-in check runs on the server before any page is sent. Without it, any address shows only the sign-in box: no dates, places or names. Pages are built on request, so nothing private sits around as a plain public file.
- **Each guest sees only their own events.** Events a household isn't invited to are left out of the page entirely, not just hidden. A private address, typed on the admin page instead of in the code, is shown only to households invited to that event.
- **Personal links are stored only as hashes.** A hash is a scrambled fingerprint that can't be turned back into the link. Someone who saw the database still couldn't open an invitation. Opening a link takes a tap on a button, so message previews can't sign anyone in.
- **Password tries are limited.** Wrong guesses at the guest password, the admin password and personal links are capped each day. The admin sign-in locks after too many wrong tries in a day, and changing `ADMIN_PASSWORD` clears the lock. The admin password works only at `/admin/`, must be at least 12 characters, and must differ from the guest password. The guest password must be at least 8 characters.
- **Sign-ins are signed cookies** that page scripts can't read, made with a key kept in the site's own database. Changing a password signs out everyone who used the old one.
- **Checks before every deploy.** The build stops if a photo, document or page would be served as a plain file, or if an email address or phone number turns up in the code.
- **Search engines and caches are told to stay away**, and link previews show only the site's name.
- **Everything can be deleted.** After the event, one button removes every guest, reply and private address and signs everyone out. Cloudflare's D1 Time Travel still keeps a copy it can restore for 30 days. To remove that too, delete the database in the Cloudflare dashboard.

## What it doesn't protect

- **It's built for a family event, not for secrets.** Don't use it for anything that would cause real harm if it got out, like medical, financial or legal details.
- **Anyone with the guest password can share it.** The general view is only as private as the people you give the password to. Put the most private details on events and pages that only invited households can see.
- **A personal link works for whoever has it.** If a guest forwards their link, the person who gets it can see that household's invitation and change its reply. If that happens, make a new link for the household on the admin page, and the old one stops working.
- **Your accounts are part of the lock.** Anyone who can sign in to your Cloudflare or GitHub account can change the site or read the guest list. Use strong passwords and turn on two-step sign-in for both.
- **Your repository must stay private.** The password guards the site, not your GitHub copy. Your event details, pages and photos live in the repository, so a public one lets anyone read them. The check on GitHub warns you if it's public.
- **Every signed-in guest can open every photo.** A photo used only on an invite-only page can still be opened by anyone signed in who knows its file name.
- **Your own copies are yours to look after.** Lists you download from the admin page, and the spreadsheet you keep your guest list in, live outside the site.

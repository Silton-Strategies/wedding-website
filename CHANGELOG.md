# Changelog

Every version of the kit is listed here, newest first. Within each version, security fixes come first, then other fixes, then new things. Your copy's version is the `"version"` in its `package.json`. To bring a newer version into your copy, paste the update prompt in [START-HERE.md](START-HERE.md#after-launch) to your AI assistant. It reads this file as it is in the kit's newest GitHub Release and starts from your version.

The wedding kit and the bar or bat mitzvah kit share the same engine, so each version comes out for both at once, with the same number.

When a version changes something you have to do yourself, like a new setting in Cloudflare, its entry says so under **What you need to do**.

## 1.0.0

The first version.

### Security fixes

None. This is the first version.

### What the kit does

- A private event website on Cloudflare Workers, with the guest list and replies kept in a Cloudflare D1 database and never in the repository.
- Every page behind a sign-in: a shared guest password, a personal link for each household, and an admin password for the hosts. Strangers see only a neutral sign-in page.
- Events that each household sees only when it's invited, with private home addresses typed on the admin page.
- An RSVP page for each household, and an optional open RSVP for one public event through the guest password.
- An admin area with reply counts, the guest list import from a spreadsheet, new personal links, lists to download, and **Delete everything** for after the event.
- Pages written as plain text files, five themes, add to calendar, maps and an optional livestream link.
- Checks with every build that stop on a guest list or contact details in the repository, and checks before every deploy that also stop on a public or forked repository, the sample's own text, and a draft branch going live.

---
name: event-site-guest-list
description: Use when someone is making, fixing or importing the guest list sheet for their event website, or changing who is invited to which event.
---

# Make your guest list

This guide helps you build your guest list as a spreadsheet and bring it into your site, so each household gets its own invitation.

## How the list works

Each row is one person. People belong to households. A household is everyone who gets one invitation and replies together, like a family or a couple. All the rows with the same `household_id` are one household, and each household gets one personal link.

## The columns

Your sheet's first row holds these column names. The admin page builds them from your events, so download its template to get them exactly right (step 1).

| Column | What goes in it |
| --- | --- |
| `household_id` | A short id for the household, like `H001`. Every person in the household has the same one. |
| `person_id` | A short id for the person, like `H001-1`. Never change it once you've imported. |
| `household_name` | How the household is greeted, like `The Rivera family` or `Dana and Chris`. Put it on the first row of the household. Leave it out and the site uses "The (last name) family." |
| `first`, `last` | The person's name as it should show on the RSVP page. |
| `adult_or_child` | `adult` or `child`. The counts on the admin page keep them apart. |
| One column for each event | `Y` if the person is invited, `N` if not. |
| `plus_ones_allowed` | How many guests this person may bring, from 0 to 3. They type the guest's name when they reply. |
| `family_size` | For a family you'd rather not list by name. See below. |
| `children` | Optional, only on a `family_size` row: how many in that family are children. |
| `email`, `phone` | Where you'll send the link. Only you see these. |
| `group` | Any label that helps you sort, like `Family`, `School friends` or `Work`. |
| `status` | `invited`, or `uninvited` to take someone off the list. Blank means invited. |

You can keep a `notes` column for yourself. The site skips it and never saves it.

**Event columns.** Each event in `event.config.ts` has a short id called a slug, like `service` or `rehearsal-dinner`. Its column uses the slug with hyphens turned into underscores, like `rehearsal_dinner`. The sample mitzvah has `shabbat`, `service` and `party`. The sample wedding has `rehearsal_dinner`, `ceremony`, `reception` and `farewell_brunch`.

A personal link shows only the events marked `Y` for that household. So mark `Y` for public events too, like the service, for everyone who should see them.

**A family without names.** Some families are easier to invite as "the Okafors, four of them." Use one row. Fill in `household_id`, `household_name` (or `last`), the event columns and `family_size` (like `4`, up to 20), and leave `first` empty. They'll answer with a number for each event instead of a name. Plus-ones don't apply to these rows. To count children apart from adults, add a `children` column with how many of the family are children, like `2`.

## Steps

1. **Get the template.** Sign in at `/admin/`, open **Guest list**, and choose **Download the sheet template**. It has your event columns and four made-up example rows.

2. **Fill it in.** Open the template in Google Sheets or Excel. Replace the examples with your guests. Your AI assistant can help turn a rough list into rows.

   **Paste this to your AI assistant:**

   ```
   Here is my rough guest list, copied from my notes. Turn it into rows for
   my event site's guest list sheet with these columns:
   [paste the first row of the template]
   Give each household an id like H001 and each person an id like H001-1.
   Ask me about anyone whose events or adult or child status isn't clear.
   [paste your list]
   ```

   Paste the rows it gives you into your own sheet, not into your site's files.

3. **Save it as CSV.** CSV is a plain spreadsheet file that any program can read.
   - Google Sheets: **File**, then **Download**, then **Comma-separated values (.csv)**.
   - Excel: **File**, then **Save As**, then **CSV UTF-8**.

4. **Import it.** On the admin **Guest list** page, choose the file under **Import the sheet**, then **Import**. You can also open **Or paste the CSV** and paste it instead. The page says how many households and people came in and lists any rows it skipped. If you plan to use your own web address, set it up first and import while you're on it, because each new link starts with the address you're using ([guide 1](01-setup.md#optional-your-own-web-address)).

5. **Save the links.** New households get a personal link, shown only once. Choose **Download the links as a CSV** right away and keep that file somewhere private. [Guide 3](03-invitation-links.md) covers sending them.

## Changing the list later

Keep one sheet and import it again whenever it changes. The site matches households by `household_id`, and people by `person_id`, or by name when `person_id` is blank. So:

- answers already given stay put
- links already sent keep working
- only new households get new links
- a person whose row you deleted is taken off their household

A few rules keep this safe:

- **Never change or reuse an id.** If a `person_id` changes, the site treats it as a new person.
- **Fill in every `person_id` if you can.** Matching by name works, but a fixed spelling or a new nickname then counts as a new person.
- **A household missing from the sheet is left alone.** To take a whole household off, select **Remove** next to it on the admin **Guest list** page, which also stops its link. You can also set every one of its rows to `uninvited` and import again.
- **If you use Remove, take the household out of your sheet or mark it `uninvited`.** Otherwise the next import brings it back with a new link.

**Paste this to your AI assistant:**

```
Here are two versions of my guest list CSV, the old one and the new one.
Tell me which households and people were added, removed or changed,
and check that no household_id or person_id changed by mistake.
```

## Why the sheet never goes in your repo

Your repo is your site's files on GitHub. Even a private repo gets copied to computers, shared with helpers and kept in its history forever. So the guest list stays in your spreadsheet program. The kit tells Git, the tool that saves your files to GitHub, to skip spreadsheet files, and a check stops any deploy that finds a real email or phone number in the site's files.

## If something goes wrong

- **"These columns aren't used and were skipped."** A column name doesn't match. Event columns must match the slugs in `event.config.ts`, with underscores. Download a fresh template and compare.
- **"Row 12 needs a household_id and a first name (or a family_size)."** That row is missing one. Fix it and import again.
- **A household shows as "The Guest 1 family."** That's a `family_size` row with no `household_name` and no `last`. Add a `household_name` and import again.
- **Someone sees an event they shouldn't, or misses one.** Check that person's `Y` and `N` columns and import again.
- **The whole import failed.** Nothing changed. The site saves all of it or none of it. Paste the message to your AI assistant.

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
| `person_id` | A short id for the person, like `H001-1`. Never change it once you've imported. Keep a letter at the start of every id, like the `H` in `H001-1`, so a spreadsheet can't turn `1-1` into a date or `001` into `1`. The preview warns about a new household whose id is only digits, like `7`, so you can put a letter at the start, like `H7`, before you send any links. |
| `household_name` | How the household is greeted, like `The Rivera family` or `Dana and Chris`. Put it on the first row of the household. Leave it out and the site names the household from its people: one person by full name, and two or more by first names, with the last name once at the end when they all share it, like "Sam and Lee Rivera" or "Sam, Lee and Ari Rivera", and without it when they don't, like "Jamie, Morgan and Sky" (two people with different last names get both full names). A family listed by size is named by its last name, like "The Okafor family". Without a `household_name`, the home page greets a household of one or two people by first name, like "Welcome, Sam and Lee". Any other household is greeted with "Welcome," and its name, like "Welcome, Sam, Lee and Ari Rivera". A name that ends in "family" or "families" leaves off a leading "The", so `The Rivera family` reads "Welcome, Rivera family". Any other name that starts with "The" keeps it, in lower case, so `The Park household` reads "Welcome, the Park household" and `The Cohens` reads "Welcome, the Cohens". Set it yourself for any household where those greetings won't fit, like anyone you'd greet by a title or by who they are to you, like `Rabbi Levi` or `Grandma Ruth`. A name you type always stays as you typed it. A name the site makes lists only the people still invited, in `person_id` order, and changes when someone leaves the household or is uninvited, even for a household that isn't in the sheet you import. |
| `first`, `last` | The person's name as it should show on the RSVP page. The site always shows `first` before `last`. For a name written family name first, like many Korean, Chinese, Japanese, Vietnamese or Hungarian names, you can type the whole name in `first`, in the person's own order, like `Kim Min-jun`, and leave `last` empty. Then set `household_name` for that household too, because the site builds a family's name from `last`. |
| `adult_or_child` | `adult` or `child`. The counts on the admin page keep them apart. Pick an age that counts as a child, like under 13, ask your caterer if they price by age, and use it for everyone. If shared-password guests count their own children, put the same age in `rsvp.childrenHint` (guide 06). |
| One column for each event | `Y` if the person is invited, `N` if not. |
| `plus_ones_allowed` | How many guests this person may bring, from 0 to 3. When they reply, they say whether they're bringing a guest and can give the name, or leave it blank if they don't know it yet. Either way the guest is counted at each event that person says yes to. |
| `family_size` | For a family you'd rather not list by name. See below. |
| `children` | Optional, only on a `family_size` row: how many in that family are children. A sheet without this column, or a family row that leaves it empty, keeps the children already saved for that family, and the preview says so. Put `0` to clear them. |
| `email`, `phone` | Where you'll send the link. Only you see these. The guest list sheet you download puts them on the household's first invited row. The site reads each household's `household_name`, `email`, `phone` and `group` from the first of its rows that has one. If a later row gives a different one, the preview names both rows, so put the one you want on the earlier row. The preview also warns about an email or phone number the reply form wouldn't take, like `ada@example` or `555-01`, because a mail merge or a text to it would fail. If you import a sheet without one of these columns, or without `group`, what's saved for it stays as it is, and the preview says so. A sheet without a `household_name` column keeps the names an earlier sheet gave, and names the site made itself change with the people. The preview lists each household whose name, email, phone or group changes under **Household details that change**. When more than 12 change, it gives how many of each kind instead, and every one is listed under **Every detail that changes**, so look through them before you apply. |
| `group` | Any label that helps you sort, like `Family`, `School friends` or `Work`. |
| `status` | `invited`, or `uninvited` to take someone off the list. Blank means invited. Anything else, like `declined`, counts as uninvited, and the preview warns you. |

You can keep a `notes` column for yourself. The site skips it and never saves it.

**Event columns.** Each event in `event.config.ts` has a short id called a slug, like `service` or `rehearsal-dinner`. Its column uses the slug with hyphens turned into underscores, like `rehearsal_dinner`. The sample mitzvah has `shabbat`, `service` and `party`. The sample wedding has `rehearsal_dinner`, `ceremony`, `reception` and `farewell_brunch`.

A personal link shows only the events marked `Y` for that household. So mark `Y` for public events too, like the service, for everyone who should see them.

**A family without names.** Some families are easier to invite as "the Okafors, four of them." Use one row. Fill in `household_id`, `household_name` (or `last`), the event columns and `family_size` (like `4`, up to 20), and leave `first` empty. They'll answer with how many are coming to each event instead of giving names. Plus-ones don't apply to these rows. To count children apart from adults, add a `children` column with how many of the family are children, like `2`. When that number is more than 0 and less than the family's size, the family answers with two numbers for each event, adults and children, and you see that split on the **Replies** page and in each event's list. Without a `children` column, or with `0` or the whole family in it, the family gives one number for each event, and the **Replies** page counts it apart from adults and children, as people from families listed by size. If you need to know exactly who is coming, for place cards or a seating plan, list each person by name instead.

**Turning a counted family into named people.** A family row numbers its places from its `household_id`, like `H3-1`, `H3-2`. The adults come first and the children last, so a family of 4 with `children` set to `2` has the adults at `H3-1` and `H3-2` and the children at `H3-3` and `H3-4`. When you list the family by name later, give each person one of those ids as their `person_id`, adults the first ones and children the last, like `H3-1` for the first adult and `H3-4` for the second child. The preview then shows renames, and the family keeps its link. Its numbers carry over to the named people only where they say the same for each person, like "2 of 2 children coming" or nobody coming. Any other event is cleared and the family is asked to reply again, and the preview says so under "had replied before its places changed". If you leave `person_id` blank, the site sees new people, so the household starts over with a new link and the link the family has stops working. Going the other way, from named people to a `family_size` row, turns each named person into a numbered place like "Guest 1." Their answers carry over as how many are coming, where those still fit the new places. Numbers that no longer fit are cleared and the family is asked again, and the preview lists who becomes a place.

## Steps

1. **Get the template.** Sign in at `/admin/`, open **Guest list**, and choose **Download the sheet template**. It has your event columns and four made-up example rows.

2. **Fill it in.** Open the template in Google Sheets or Excel. Replace the examples with your guests. Your AI assistant can show you how, using made-up rows. Never paste your real guest list into an AI chat.

   **Paste this to your AI assistant:**

   ```
   My guest list sheet has these columns:
   [paste the first row of the template]
   Using made-up names only, show me how to fill in a family of four, a
   couple, a single guest with a plus-one, and a family listed by size.
   Give each household an id like H001 and each person an id like H001-1.
   Don't ask me for my real list.
   ```

   Then type your real guests into your own sheet, not into your site's files.

3. **Save it as CSV.** CSV is a plain spreadsheet file that any program can read.
   - Google Sheets: **File**, then **Download**, then **Comma-separated values (.csv)**.
   - Excel: **File**, then **Save As**, then **CSV UTF-8**.

   Every CSV the site gives you, like the template, starts with an invisible mark that tells Excel the file is UTF-8, so names with accents open correctly. A file saved with that mark imports fine. If a file wasn't saved as CSV UTF-8, the site reads it the way Excel on Windows saves it in English, and the preview opens with a warning: "This file wasn't saved as CSV UTF-8, so it was read as Western European text, the way Excel on Windows saves it in English. Names in another alphabet, or with letters like ł, ğ or ő, may have come out garbled." It shows one row as an example. If any name looks wrong, save the sheet again as **CSV UTF-8** and import that file. Excel's **CSV (Comma delimited)** keeps only Western European letters and puts question marks in place of the rest, and that file reads like any other, with no warning. So the import stops and asks for the same fix whenever a name comes back with question marks where its letters were, and whenever a name new to the list is made of question marks, like `??? ???`.

4. **Import it.** On the admin **Guest list** page, choose the file under **Import the sheet**, then **Import**. You can also open **Or paste the sheet** and paste the CSV, or cells copied straight from your spreadsheet, header row included. The page shows a preview of what will change: households and people added, removed, moved between households or renamed, and each person who gains or loses an event, marked when they already answered it. Nothing changes until you select **Apply**. If you plan to use your own web address, set it up first and import while you're on it, because each new link starts with the address you're using ([guide 1](01-setup.md#optional-your-own-web-address)).

5. **Save the links.** New households get a personal link, shown only once. Choose **Download the personal links as a CSV** right away and keep that file somewhere private. [Guide 3](03-invitation-links.md) covers sending them.

## Changing the list later

Keep one sheet and import it again whenever it changes. The site matches households by `household_id`, and people by `person_id`, or by name when `person_id` is blank. So:

- answers already given stay put
- links already sent keep working
- only new households get new links
- a person whose row you deleted is taken off their household

A few rules keep this safe:

- **Read the preview before you select Apply.** It's the moment to catch a mistake.
- **Never change or reuse an id.** If a `person_id` changes, the site treats it as a new person. A `household_id` that comes back with none of the same people starts over as a new household, with a new link and none of the old reply or note, and the preview says so. Any earlier answers of the people listed in it are cleared too, so they're asked again.
- **Fill in every `person_id` if you can.** Matching by name works, but a fixed spelling or a new nickname then counts as a new person.
- **Moving a person to another household.** Keep their `person_id` and name the same. The move is allowed, and their old answers are cleared so the new household can answer for them. A `person_id` that moves under a different name is refused, because it's probably a mistake.
- **Every event needs its column.** A sheet missing an event's column stops the import, and so does an event column left blank for everyone. Add the column, even if it's all `N`.
- **Two people with the same name in one household need their own `person_id`s.** Without them the site can't tell them apart, so the import stops. The **Download** link in each event's box on the **Replies** page gives a list that shows which `person_id` is whose.
- **Two different people can't share a `person_id`.** If two rows have the same `person_id` and different names, like a copied row whose id wasn't changed, the import stops. Two rows with the same id and the same name are a copy, so the second one is skipped and the preview says so.
- **If most households would start over, the import stops.** That usually means a spreadsheet changed the ids. Use the ids from your last import. To get them back, choose **Download the guest list sheet** on the **Guest list** page (`/admin/export/guest-list.csv`). It holds every `household_id` and `person_id` as they're saved now. Its `household_name` is blank only where the site made the name from the people, so the greeting keeps following them if you rename someone. A name you typed comes back as you typed it. A phone number that starts with `+` carries an apostrophe mark in front in every download except the personal links file, like `'+1 555-0100`, so a spreadsheet doesn't read it as a formula. In the guest list sheet, a phone number made only of digits carries the mark too, like `'5550100`, so Excel keeps its leading zeros and doesn't turn a long one into something like `4.47946E+11`. The mark comes off when you import the sheet again. If a sheet comes back with a phone number like `4.47946E+11` or with its leading zeros gone, the phone number saved for that household stays as it is, and the preview names the households whose numbers read that way. To change one, format the phone column as text in your spreadsheet, type the number again, and import again.
- **A cell the site doesn't understand is read its own way, and the preview says so.** For example, `maybe` in an event column counts as not invited, `2 guests` in `plus_ones_allowed` counts as 0, `5` is lowered to 3, and `toddler` in `adult_or_child` counts as an adult. The preview names each row, what it holds and how it was read.
- **Lowering `plus_ones_allowed` takes off a guest someone already added** above the new number. The preview lists each one, and names everyone whose `plus_ones_allowed` goes up or down.
- **Switching someone between `adult` and `child`** changes how their yes is counted. The preview names each one, like "Now listed as a child: …", and says when they already said yes, so a shifted column can't change the counts unnoticed.
- **The preview names everyone it takes off, everyone it adds to a household, and every new household,** so you can spot a mistake even when the totals look the same. A new household whose rows all say `uninvited` is listed on its own line, because it's saved without a link and doesn't count. If one household lists the same name on two rows with two `person_id`s, the preview says that guest would be counted twice. Its line about people marked uninvited names each household and says whether it had already replied.
- **When someone leaves a household, they still have its link.** That's true whether they move to another household or you take them off. They can still open it and change the reply for the people left. The preview names each household that lost someone, with a box to give it a new link in the same Apply. Check that box, then send the new link to the people still in it. If the person who left wrote the household's last reply, its note and accommodations are cleared, so the people still there don't see them. The preview shows what they said, so you can copy it first, and the household is asked to finish its reply again, which brings back any need that still applies.
- **A household that comes back after Remove is named in the preview,** with its earlier reply and note. If you meant to keep it off, mark its rows `uninvited`.
- **A person you add back to the list keeps their earlier answers,** and the preview shows them. To have them asked again, give them a new `person_id`.
- **A family listed by size whose `household_id` lost its zeros,** like `007` turned into `7` by a spreadsheet, is renamed, not added a second time, when its last name or `household_name` and its size are the same, and it keeps its link and reply. When the site can't be sure, the preview warns about a new household that has the same name as one missing from the sheet. If they're one household, give it the old `household_id`.
- **Changing a counted family's `family_size` or `children` after it replied,** or bringing it back after **Remove** or `uninvited` with a new size, keeps its numbers where they still fit. Numbers that no longer fit are cleared, so the family is asked again, and it's asked about any new places. The preview shows what was kept and what was cleared.
- **The preview has to match what Apply does.** If the guest list changes between your preview and Apply, like another import in a second tab, Apply changes nothing and says "The guest list changed since your preview. Check again." Import the sheet again to see the new preview. A refresh or a second press of Apply changes nothing either, and the page says the import was already applied.
- **A household missing from the sheet is left alone,** unless everyone in it moved to other households. Then it's marked uninvited and its link stops working, and the preview says so. To take a whole household off, select **Remove** next to it on the admin **Guest list** page, which also stops its link. The page asks "Remove … from the guest list?" first, and nothing changes until you select **Remove** there. Remove keeps the household's name, contact details, people and replies saved, marked uninvited, so they no longer count. A household that comes back after being removed shows as having replied again, because its earlier answers count once more. You can also set every one of its rows to `uninvited` and import again.
- **Erase one household for good when a guest asks you to delete their details.** Select **Erase** next to it on the **Guest list** page, or under **Removed households** for one you already removed, and confirm. That deletes the household, its people, the guests they named, their answers, its note, accommodations and contact details. When replies sent with the shared password have the same email or phone as the household, older replaced ones included, the confirmation offers a box, checked already, to delete those too, with the names they give. They hold a name, contact details and any accommodations given. A shared-password reply with other contact details isn't found this way, so look for it on the **Replies** page and select **Remove** next to it. Erase can't be undone from the site. Two copies stay: Cloudflare keeps a history of the database, called Time Travel, for 7 days on the Free plan and 30 days on paid plans, and any list you downloaded still holds the household, so delete or edit those files too. Take it out of your sheet too, or the next import adds it again as a new household. **Delete everything** on the **Settings** page erases the whole guest list after the event.
- **If you use Remove, take the household out of your sheet or mark it `uninvited`.** Otherwise the next import brings it back with a new link.

## Why the sheet never goes in your repo

Your repo is your site's files on GitHub. Even a private repo gets copied to computers, shared with helpers and kept in its history forever. So the guest list stays in your spreadsheet program. The kit tells Git, the tool that saves your files to GitHub, to skip spreadsheet files, and a check stops any deploy that finds a real email address or a phone number in most common formats in the site's files.

## A spreadsheet or document went into the repository

GitHub's **Upload files** button doesn't skip spreadsheet files, so a guest list can still land in the repository that way. The deploy then stops and names the file.

1. Delete the file from the repository, and import the list on the admin page instead.
2. Know that deleting it doesn't take it out of the history. Anyone who can read the repository can still open the old version, and GitHub also keeps it in any pull request that added it, even a closed one.
3. Decide what to do about the history. If the repository is private and only you and people you trust can read it, deleting the file may be enough. To take it out of the history too, ask your AI assistant to follow GitHub's guide "Removing sensitive data from a repository", which ends with asking GitHub Support to clear the copies its pull requests keep. Or make a new private repository from your current files, without the history, and delete the old one. It's your decision, so an assistant should ask you before it changes the history.

## If something goes wrong

- **The import stops on a column that holds Y or N and is named almost like an event.** It's probably a misspelled event column. Event columns must match the slugs in `event.config.ts`, with underscores. Download a fresh template and compare. A Y or N column of your own, like `thank_you_sent`, is fine as long as its name isn't close to an event's.
- **The import stops because an event's column is missing.** Add that column. A column of all `N` is fine.
- **The import refuses a person who moved households.** Their `person_id` moved under a different name. Check that the id belongs to the right person.
- **"These columns aren't used and were skipped."** A column that isn't a Y or N event column was skipped. That's fine for your own notes.
- **"Row 12 needs a household_id and a first name (or a family_size)."** That row is missing one. Fix it and import again.
- **The import says a column is missing, like `household_id` or `first`.** The sheet's first row has no column by that name, so every row would fail. Check the spelling in the first row, or download a fresh template. A sheet of families listed only by size can leave out `first` if it has `family_size`.
- **The import stops on a column name that appears twice.** Two columns with a name the site reads, like two `email` columns, leave it unsure which one to use. Delete or rename one and import again. A repeated column the site doesn't read only gets a note.
- **The import stops on a family whose numbered places are already someone else's.** A `family_size` row numbers its places from its `household_id`, like `H7-1`, `H7-2`. If one of those ids belongs to a person who moved to another household, or another row in the sheet uses it as a `person_id`, give the family a `household_id` nobody has used, or give that person another id.
- **The import stops on a household with a `family_size` row and other rows.** A family listed by size is one row. List everyone by name instead, or keep only the `family_size` row.
- **The import stops on a `person_id` ending in `-g1`.** Ids ending in `-g` and a number are kept for guests people name in their replies. Give that person another id.
- **A household's greeting is only "Welcome", or the admin page lists it by its id, like "Household H003".** That's a `family_size` row with no `household_name`, no `first` and no `last`, so the site has no name to greet it by. Add a `household_name` and import again.
- **Someone sees an event they shouldn't, or misses one.** Check that person's `Y` and `N` columns and import again.
- **Apply stopped partway, showed an error like Cloudflare's "Error 1102", or the page closed before you saved the links.** Each household is saved whole or not at all, so nobody's answers are lost halfway. An error page after Apply on a day when Cloudflare is slow is the same case, even when the page says the change may not have been saved, and it has the same fix. First import the same sheet again and apply it, which finishes the job. Then, if the **Guest list** page shows **An import didn't finish**, select **New links for the import that didn't finish**. It replaces only the links that Apply saved but never showed you, so you see each one once and can download them. It also makes a first link for every invited household that has none at all, like one that came back after being removed. **New links for households that haven't opened theirs** also replaces links you already sent that nobody has opened yet, so use it only as a last resort. For a very long list, importing the sheet in parts, a few dozen households at a time, keeps each import small. Households missing from a part are left alone.
- **"A household was erased while this import was saving, so the rest of it wasn’t saved."** Someone selected **Erase** during the import. Any personal links the page shows were saved and work, so keep them. Take the erased household out of the sheet, then import it again to finish. Left in, it's added again as a new household.
- **"The guest list changed while this import was saving, from another tab or by someone else signed in as admin, so the rest of it wasn’t saved."** The guest list was changed during the import, in another tab or by a co-host using **Apply**, **Remove**, **New link** or **Erase**. Import the same sheet again to see what's left to change, then apply it. If the message adds "The personal links below were saved and work now, so keep them.", save those links before you leave the page.
- **"Delete everything was used on the Settings page while this import was saving, so the rest of it wasn’t saved, and the guest list stays empty."** Delete everything stops an import that is still saving, and no links from it are saved. If you want the guest list back, import the sheet again.
- **"… is new to the guest list, but household … has the same name, is still invited and isn’t in this sheet."** If they're one household, give it the `household_id` the message names. Otherwise it's added a second time, with its own link, and both count.
- **Anything else.** Paste the message to your AI assistant, without your guests' details.

---
name: event-site-invitation-links
description: Use when someone is sending personal links to guests by email, text or printed card, writing the invitation message, or replacing a lost or leaked link.
---

# Send your personal links

This guide helps you send each household its own personal link, test it first, and fix a link that gets lost or shared.

## What a personal link is

A personal link is a web address made for one household, like `https://averysbatmitzvah.com/invitation/` followed by a long private code. Opening it shows an **Open your invitation** button. One tap signs that household in. They see their own events and reply for the people on their invitation, with no password to type.

- **The link works like a key.** Anyone who has it can open that household's invitation and change its reply. Ask guests not to forward it.
- **The site shows each link only once.** It keeps a scrambled fingerprint of the code, called a hash, instead of the code itself. So the site can check a link but can never show it to you again. Save the links file the moment you import.
- **Previews can't sign anyone in.** When a link is pasted into a text or email, the app may fetch it to make a preview. That only reaches the button, and the preview shows only your site's name.

The shared guest password still works for anyone without a link. It opens only your public events.

## Steps

1. **Get the links.** After you import your guest list ([guide 2](02-guest-list.md)), choose **Download the links as a CSV**. The file has the columns `household_id`, `household`, `email`, `phone` and `link`, with one row for each new household. Keep it private, out of your site's files and out of shared folders.

2. **Write your message.** Start from one of these and make it yours.

   **For a mitzvah:**

   > Dear Sam and Lee,
   >
   > We're thrilled to invite you to celebrate as our daughter, Avery Rose Goldman, is called to the Torah as a bat mitzvah on May 15, 2027, at Congregation Beit Lev of Riverbend.
   >
   > Your invitation, with the times, places and your RSVP, is here:
   > **Open your invitation** [put the link here]
   >
   > This link is just for your family, so please don't share it. Kindly reply by April 17.
   >
   > With love, Dana and Chris

   **For a wedding:**

   > Dear Alex,
   >
   > Jamie Park and Morgan Ellis are getting married, and we'd love for you to be there on September 18, 2027.
   >
   > Everything you need, from the schedule to the hotel and your RSVP, is on our website:
   > **Open your invitation** [put the link here]
   >
   > This link is just for you and your guest, so please keep it to yourselves. Kindly reply by August 1.
   >
   > Love, Jamie and Morgan

   **Paste this to your AI assistant:**

   ```
   Help me write the email that sends my personal links.
   The event is [describe it]. Our tone is [warm, formal, playful].
   Keep it short, include a line asking guests not to share the link,
   and mark where the link and the guest's names go.
   ```

3. **Choose a button or plain text.** Most email apps let you put the link behind words, like **Open your invitation**, with the link tool in the toolbar. Some older mail apps show only plain text, so you can also paste the full link on its own line below.

4. **Test it on yourself first.** Sending personal links from Gmail works well. Whatever you use, send yourself the real message first, using your own test household from [START-HERE step 11](../START-HERE.md#step-11-test-it-with-yourself-as-a-guest). Open it on your phone and on a computer, and click the link in each. Some mail apps and work security filters rewrite links or check them before you get them, so the address you see may look different. Your test shows you it still lands on **Open your invitation**.

5. **Send them one by one, or with a mail merge.**
   - **One by one.** Copy each link from the CSV into a message from your own email account. Slower, but each note can be personal.
   - **Mail merge.** A mail merge sends one message to many people and fills in each name and link from a spreadsheet. Some Google Workspace plans include one in Gmail, Google Sheets has mail merge add-ons, and Word can mail merge through Outlook. Send from your own account so replies come to you.

   **Paste this to your AI assistant:**

   ```
   I have a CSV of personal links with the columns household_id,
   household, email, phone and link. Walk me through a mail merge in
   [Gmail / Outlook] that
   sends each household its own link, with their household name in the
   greeting. Have me send a test to myself first.
   ```

6. **Watch who opened it.** The admin **Replies** page shows when each household first opened its link. A gentle nudge to anyone who hasn't works wonders.

## Texts

Paste the link into a text message with a line or two of your own. The preview shows only your site's name. Send it from your own phone so guests know it's you.

## Printed cards

A personal link is too long to type from paper. Two good ways:

- **Print your site's address and the guest password** on the card, like `averysbatmitzvah.com`, password `mazel tov avery`. Then send personal links by email or text for the invite-only events. Your own domain is short, so it needs no link shortener.
- **Print a QR code**, the square barcode a phone camera reads. A QR code of your site's main address is safe to print on every card. A QR code of a personal link is a key on paper, so print it only on a card that goes straight to that household.

Skip public link-shortening services for personal links. They can see and keep every link that passes through them.

## Lost or leaked links

- **A guest lost their link.** Your site has a **Lost your link?** page that tells guests to reply to the message their link came in. Because the site can't show an old link, make a new one: on the admin **Guest list** page, find the household and choose **New link**. Send them the new link.
- **A link got shared with the wrong person.** Do the same thing. **New link** stops the old link at once and signs out anyone who used it.

## If something goes wrong

- **"This link isn't working."** The link was replaced by a newer one, the household was removed, or part of the link got cut off. Make a new link and send it again.
- **You lost the links file.** Use **New link** for each household that hasn't opened theirs yet. The Replies page shows which ones.
- **A mail merge sent the wrong links.** Stop the merge, then use **New link** for every household that got someone else's link.

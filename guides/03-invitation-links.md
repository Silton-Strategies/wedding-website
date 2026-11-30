---
name: event-site-invitation-links
description: Use when someone is sending personal links to guests by email, text or printed card, writing the invitation message, or replacing a lost or leaked link.
---

# Send your personal links

This guide helps you send each household its own personal link, test it first, and fix a link that gets lost or shared.

## What a personal link is

A personal link is a web address made for one household, like `https://event.example.com/invitation/` followed by a long private code. Opening it shows an **Open your invitation** button. One tap signs that household in. They see their own events and reply for the people on their invitation, with no password to type.

- **The link works like a key.** Anyone who holds it can see that household's invitation and change its reply. Ask guests not to forward it. If one is forwarded by mistake, make a new link (see below).
- **Send the direct link.** Don't put it through a link shortener or a mail tool's click tracking. Those services see and keep every link that passes through them.
- **The site shows each link only once.** It keeps a scrambled fingerprint of the code, called a hash, instead of the code itself. So the site can check a link but can never show it to you again. Save the links file the moment you import.
- **Previews can't sign anyone in.** When a link is pasted into a text or email, the app may fetch it to make a preview. That only reaches the button, and the preview shows no event name, date or place.

The shared guest password still works for anyone without a link. It opens only your public events, and replies through it count only as unverified ([guide 6](06-rsvp-and-events.md#who-sees-what)).

## Steps

1. **Get the links.** After you import your guest list ([guide 2](02-guest-list.md)), choose **Download the personal links as a CSV**. The file has the columns `household_id`, `household`, `email`, `phone` and `link`, with one row for each new household. Its phone numbers are just as you typed them, with no mark in front, so a mail merge or texting tool sends them as they are. Keep it private, out of your site's files and out of shared folders.

2. **Write your message.** Start from one of these and make it yours.

   **For a wedding:**

   > Dear Alex,
   >
   > We're getting married, and we'd love for you to be there on September 18, 2027.
   >
   > Everything you need, from the schedule to the hotel and your RSVP, is on our website:
   > **Open your invitation** [put the link here]
   >
   > This link is made just for you, so please don't pass it on. Kindly reply by August 1.
   >
   > Love, Jamie and Morgan

   **For a mitzvah:**

   > Dear Sam and Lee,
   >
   > We're thrilled to invite you to celebrate with us as our daughter, Avery Rose Goldman, becomes a bat mitzvah in May 2027.
   >
   > Your invitation, with the events you're invited to, their times and places, and your RSVP, is here:
   > **Open your invitation** [put the link here]
   >
   > This link is made just for you, so please don't share it. Kindly reply by April 15.
   >
   > With love, Dana and Chris

   If some households are invited to only some of your events, keep the message to what every household shares, like the occasion and when it is. Each household's invitation shows only its own events, with their days, times and places, so the message doesn't need to name them. A line like "see you at the service" in a message to a household invited only to the party tells them about an event that isn't theirs. The same goes for a guest: the RSVP asks about one only where you've allowed it, so mention a guest only in messages to those households.

   **Paste this to your AI assistant:**

   ```
   Help me write the email that sends my personal links.
   The event is [describe it]. Our tone is [warm, formal, playful].
   Keep it short, include a line asking guests not to share the link,
   and mark where the link and the guest's names go.
   ```

3. **Choose a button or plain text.** Most email apps let you put the link behind words, like **Open your invitation**, with the link tool in the toolbar. Some older mail apps show only plain text, so you can also paste the full link on its own line below.

4. **Test it on yourself first.** Send yourself the real message first, using your own test household from [START-HERE step 11](../START-HERE.md#step-11-test-it-with-yourself-as-a-guest). Send it to a Gmail address and to one other mail app, like Outlook or Apple Mail. Open it on your phone and on a computer, and click the link in each. Some mail apps and work security filters rewrite links or check them before you get them, so the address you see may look different. Your test shows you it still lands on **Open your invitation**.

5. **Send them one by one, or with a mail merge.**
   - **One by one.** Copy each link from the CSV into a message from your own email account. Slower, but each note can be personal.
   - **Mail merge.** A mail merge sends one message to many people and fills in each name and link from a spreadsheet. Some Google Workspace plans include one in Gmail, Google Sheets has mail merge add-ons, and Word can mail merge through Outlook. Send from your own account so replies come to you.

   A mail merge can go wrong for everyone at once, so take it slowly:

   - Try it with your AI assistant using made-up rows. Never paste the real links file or guest list into an AI chat.
   - Preview the message for two different households, and check that each shows its own name and its own link.
   - Send a test to yourself, in Gmail and one other mail app, and open the link.
   - Sending is a separate step that you do yourself, once the previews look right.

   **Paste this to your AI assistant:**

   ```
   I have a CSV of personal links with the columns household_id,
   household, email, phone and link. Using two made-up rows, walk me
   through a mail merge in [Gmail / Outlook] that sends each household its
   own link, with their household name in the greeting. Show me how to
   preview two households and send a test to myself. I'll do the real
   merge and the sending myself.
   ```

6. **Watch who opened it.** The admin **Replies** page shows when each household first opened its link. A gentle nudge to anyone who hasn't works wonders.

## Ready to send

Go through this list before the first real link goes out.

- [ ] A test household is on your guest list.
- [ ] Its link opened on a phone, and **Open your invitation** worked.
- [ ] You sent a reply with it.
- [ ] The admin **Replies** page shows that reply.
- [ ] You checked the message preview for two real households, and each has its own name and link.
- [ ] You removed the test household with **Remove** on the **Guest list** page. Remove stops its link and takes it out of the counts, but keeps its name, email, people and replies saved, marked uninvited. To erase the test household too, use **Erase** under **Removed households** on the same page.
- [ ] Replies are open on the admin **Settings** page.

## Texts

Paste the link into a text message with a line or two of your own. The preview shows no event name, date or place. Send it from your own phone so guests know it's you.

## Printed cards

A personal link is too long to type from paper. Two good ways:

- **Print your site's address and the guest password** on the card, like `event.example.com`, password `maple river lantern`. Pick your own words, because the site refuses the guides' example passwords. Then send personal links by email or text for the invite-only events. Your own domain is short, so it needs no link shortener.
- **Print a QR code**, the square barcode a phone camera reads. A QR code of your site's main address is safe to print on every card. A QR code of a personal link is a key on paper, so print it only on a card that goes straight to that household.


## Lost or leaked links

- **A guest lost their link.** Your site has a **Help and contact** page (`/lost-link/`), linked from the sign-in page as "Lost your personal link, or need help?". It opens "We’re glad to help." Anyone can open it, so to a visitor who isn't signed in it says to get in touch with "the people who invited you" and names no one. A guest who is signed in, with the guest password or a personal link, sees the names from `contact` in `event.config.ts` there instead, followed by the email or phone you saved under **Settings**, **How guests can reach you**. If you turned on `showNameOnDoor`, visitors who aren't signed in see those names too, but never the email or phone. Then it says "Lost your personal link? If it came by email or text, reply to that message and we’ll send it again. If it was on a printed card, or you can’t find it, get in touch with us and we’ll send it." Because the site can't show an old link, make a new one: on the admin **Guest list** page, find the household and choose **New link**. The page asks "Make a new personal link for …?" first, and makes it only when you select **Make a new link**. If a co-host or another tab made that household a new link after the page asked, nothing changes and the page says "That household changed since you asked", so the link they sent keeps working. The old link stops working, everyone signed in with it is signed out, and the household's count of reply saves for the day starts fresh. Send them the new link.
- **The links file was seen by someone else.** That file opens every household's invitation, so anyone holding it can read names and private addresses and change replies. That can happen when it sat in a shared drive or a mail-merge tool, or on a laptop that was lost or borrowed. On the admin **Guest list** page, under **Links file seen by someone else?**, select **New links for every household**. The page lists every invited household and asks first, and nothing changes until you select **Make new links for every household**. Every personal link then stops working, including links households already opened, and everyone signed in with one is signed out. The new links show once, with the same download as after an import, and a refresh or a second press changes nothing. Send each household its new link, and keep the new file somewhere only you can open. Replies, notes and contact details stay saved. Guests who sign in with the shared password aren't affected, because the links file never holds it. A household that got a new link from another tab or a co-host after the page asked keeps that link, and the page says how many.
- **A link got shared with the wrong person.** Do the same thing. **New link** stops the old link at once, and any session that came from it. While the site's database isn't answering, a personal link shows the error page, which asks guests to look in their invitation or message you, so a replaced link opens nothing then either. The **Replies** page then shows that household's link as not opened yet, until the new one is opened.
- **Someone left a household.** Whoever had the household's link still has it, even after you move them to another household or take them off. The import preview offers a new link for that household, so check its box and send the new link to the people still in it.

## If something goes wrong

- **"This personal link isn’t working. It may have been replaced by a newer one."** The link was replaced by a newer one, the household was removed, or part of the link got cut off. Make a new link and send it again.
- **You lost the links file, or the page closed before you saved it.** If the **Guest list** page shows **An import didn't finish**, select **New links for the import that didn't finish** first. It replaces only the links that import saved but never showed you. It also makes a first link for every invited household that has none at all, like one that came back after being removed ([guide 2](02-guest-list.md#if-something-goes-wrong)). On the **Guest list** page, the **Households** list shows **No link yet** under a household that has no personal link. Otherwise, select **New links for households that haven't opened theirs**. It shows which households first, and after you confirm it shows their new links, once, with the same download. A household that already opened its link keeps it. Only the households it listed get new links, and a refresh or a second press of **Make new links** changes nothing, so the links it showed keep working.
- **A mail merge sent the wrong links.** Stop the merge. If none of the households opened theirs yet, use **New links for households that haven't opened theirs**. Otherwise use **New link** for every household that got someone else's link.
- **You moved to your own web address after sending links.** Only the start of each link changes. The code after `/invitation/` keeps working on the new address, so `https://spring-celebration.your-account.workers.dev/invitation/` followed by the code becomes `https://event.example.com/invitation/` followed by the same code. You can change the start of every link in your links file at once with find and replace. The old `workers.dev` links still work as long as that address is on.

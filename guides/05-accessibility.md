---
name: event-site-accessibility
description: Use when someone wants to make sure their event website works for every guest, including people who use a keyboard, a screen reader, large text or a phone, or before they send invitations.
---

# Make your site easy for every guest

This guide helps you keep your site easy to use for every guest, including grandparents, guests with low vision and guests who use a screen reader.

Accessibility means a site works for people with different abilities and devices. The kit does most of the work. Your part is the words and pictures you add.

## What the kit already does

- **Keyboard use.** Every link, button and question can be reached with the Tab key and used with Enter or Space. A **Skip to the page** link comes first, so keyboard users can jump past the menu.
- **Focus rings.** A clear outline shows which item the keyboard is on, in a color from your theme.
- **Large touch targets.** Buttons, links in the menu, yes and no choices and the plus and minus buttons are at least 44 pixels tall, so they're easy to tap.
- **Reduced motion.** If a guest has asked their phone or computer for less motion, the site uses none.
- **Clear form errors.** If a reply is missing an answer, the site says exactly what's missing, marks each open question and moves to it. Screen readers announce the message out loud.
- **Readable sizes.** Reading text starts at about 17 pixels and small print never goes below about 15 pixels. Text grows when a guest zooms in or sets large text.
- **Real labels.** Every question has a label a screen reader can read, and each group of yes and no choices is named after the person and the event.
- **A contrast check** for every theme color. See [guide 4](04-design-and-themes.md).

## What you should do

1. **Describe every photo.** The words in the square brackets of a photo, like `![Avery and her cello at the spring concert](/photos/cello.jpg)`, are the alt text. Alt text is what a screen reader says in place of the picture. Say what's in the photo in one short sentence. Skip "photo of." See [guide 8](08-photos.md).

2. **Use link words that make sense alone.** Write `[Book a room at the Riverbend Inn](https://example.com)`, not "click here." Screen reader users often jump from link to link and hear only the link words.

3. **Use clear headings in your pages.** In a Markdown page, start each section with `## ` and a short heading, like `## Where to stay`. Use `### ` for a smaller part inside it. Never skip from `##` to `####`. Headings let guests scan and let screen readers jump between sections. See [guide 7](07-pages.md).

4. **Don't use color alone.** Never write "the events in green are for family only." Say it in words.

5. **Keep the text sizes.** Don't shrink fonts or make text paler in a new theme. If something feels too big, ask your assistant for more space around it instead.

6. **Mark other languages.** For Hebrew in a page, write it inside a span like this, so screen readers read it in Hebrew, right to left, in the Hebrew font:

   ```
   <span lang="he" dir="rtl" class="hebrew">מזל טוב</span>
   ```

   Your assistant can do this for every Hebrew phrase at once.

   **Paste this to your AI assistant:**

   ```
   Find every Hebrew phrase in content/pages. Wrap each one in a span
   with lang="he", dir="rtl" and the class hebrew, so screen readers
   pronounce it correctly and it uses the Hebrew font.
   ```

7. **Test on a phone.** Most guests will open your link on a phone. Open your own test invitation on a phone, reply, change your reply and read every page.

8. **Try a screen reader for five minutes.** A screen reader reads the screen out loud. It's built into every phone.
   - **iPhone:** **Settings**, then **Accessibility**, then **VoiceOver**. Swipe right to move to the next item. Double-tap to press it. Turn it off the same way.
   - **Android:** **Settings**, then **Accessibility**, then **TalkBack**. Swipe right to move. Double-tap to press.
   - **Mac:** press Command and F5 to turn VoiceOver on and off.

   Go through the RSVP page and reply, from start to finish. If you get stuck or hear something confusing, a guest will too.

**Paste this to your AI assistant:**

```
Review every page in content/pages and event.config.ts for accessibility.
Check that every photo has alt text that describes it, every link has
words that make sense on their own, headings go in order, and nothing
relies on color alone. List each problem with the file and the fix.
```

**Paste this to your AI assistant:**

```
Read the theme my event site uses in src/themes. Run npm run
check:contrast and tell me in plain words whether every text color is
easy to read on its background. Fix any color that fails without
changing the overall look.
```

## Checklist before you send invitations

- [ ] Every photo has alt text that says what's in it.
- [ ] Every link's words say where it goes.
- [ ] Each page uses `##` headings in order.
- [ ] Nothing depends on color alone.
- [ ] `npm run check:contrast` passes.
- [ ] You replied on a phone, start to finish.
- [ ] You zoomed the page to 200 percent and nothing got cut off.
- [ ] You replied on the RSVP page with only the Tab, Space and Enter keys.
- [ ] You tried the RSVP page with VoiceOver or TalkBack.
- [ ] Any Hebrew or other language is marked.

## If something goes wrong

- **The focus ring is hard to see.** The theme's `focus` color is too close to its background. Ask your assistant to make it stronger on that ground.
- **A screen reader reads a file name for a photo.** The alt text is empty. Add words in the square brackets.
- **Text is cut off when zoomed.** Tell your assistant which page and how far you zoomed. It's usually a fixed width in a new theme or page.
- **Hebrew sounds garbled.** The phrase isn't marked as Hebrew yet. Use the prompt in step 6.

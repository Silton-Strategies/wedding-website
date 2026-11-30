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
- **Clear form errors.** If a reply is missing an answer, the site says exactly what's missing, marks each open question in words, like "(needs an answer)", not by color alone, and moves to it. Screen readers announce the message out loud.
- **Readable sizes.** On the guest pages, reading text starts at about 17 pixels and small print never goes below about 15 pixels. Text grows when a guest zooms in or sets large text. The frames around the cards stop growing at their usual size, so large text keeps room on a phone, and the very large names on the sign-in page and the home page stop growing at the width of the screen, so each word has room on its line.
- **Real labels.** Every question has a label a screen reader can read, and each group of yes and no choices is named after the person and the event.
- **A contrast check** for every theme color. See [guide 4](04-design-and-themes.md).

## What you should do

1. **Describe every photo.** The words in the square brackets of a photo, like `![Grandma and Grandpa dancing at their fiftieth anniversary](/photos/dancing.jpg)`, are the alt text. Alt text is what a screen reader says in place of the picture. Say what's in the photo in one short sentence. Skip "photo of." See [guide 8](08-photos.md).

2. **Use link words that make sense alone.** Write `[Book a room at the Quillmere Inn](https://example.com)`, not "click here." Screen reader users often jump from link to link and hear only the link words.

3. **Use clear headings in your pages.** In a Markdown page, start each section with `## ` and a short heading, like `## Where to stay`. Use `### ` for a smaller part inside it. Never skip from `##` to `####`. Headings let guests scan and let screen readers jump between sections. See [guide 7](07-pages.md).

4. **Don't use color alone.** Never write "the events in green are for family only." Say it in words.

5. **Keep the text sizes.** Don't shrink fonts or make text paler in a new theme. If something feels too big, ask your assistant for more space around it instead.

6. **Mark other languages.** The site's own buttons, form questions, dates and times are always in US English, so keep the site's language as English: leave `lang` out of `event.config.ts`, or set it to `'en'`. Mark each phrase you write in another language inside a span instead, so screen readers read it in that language's voice. For Spanish, or any language written left to right, give its code:

   ```
   <span lang="es">¡Bienvenidos a todos!</span>
   ```

   For a language written right to left, like Hebrew, Yiddish, Arabic, Farsi or Urdu, add `dir="rtl"` too. Hebrew also has its own font in every theme, through the class `hebrew`:

   ```
   <span lang="he" dir="rtl" class="hebrew">מזל טוב</span>
   ```

   The rest of the page still runs left to right. Your assistant can mark every phrase at once.

   `dir="rtl"` and the class `hebrew` are only for words written in that language's own letters, like מזל טוב. Hebrew words spelled in English letters, like mazel tov, Shabbat, kippah or challah, stay as they are, with no span. Inside a right-to-left span, a colon or period at the edge jumps to the wrong side, so `**Mazel tov:**` would show as ":Mazel tov", and a screen reader would read English letters in a Hebrew voice. Words like these are part of the English around them, so they need no span at all.

   For a name under the big name on the home page, `event.config.ts` does the same with `hero.hebrewName` for Hebrew, or `hero.otherName` for any other script, which takes the name, its language code and, for a right-to-left language, its direction, like `otherName: { text: 'سارة', lang: 'ar', dir: 'rtl' }`. The language code is a short tag like `ko`, `zh-Hant`, `ar` or `hi`, not a word like `korean`, and the build stops on one it can't read.

   Give your assistant that name exactly as your family writes it, and check it with someone who reads that script before it goes live. A Hebrew name is often not the English name in Hebrew letters but the name the child is called to the Torah by, so take its spelling from your rabbi or tutor. A name in Chinese or Korean characters is one your family chose, and the same English spelling fits many. The build only checks that a Hebrew name is in Hebrew letters, never that it's the right name. The same goes for Hebrew words on your pages, a Torah portion and candle-lighting or Havdalah times: an assistant should never make them up or translate them, only copy what you give it.

   **Paste this to your AI assistant:**

   ```
   Find every phrase in content/pages that isn't in English. Wrap each
   one in a span with the right lang code. Add dir="rtl" only to words
   written in the letters of a right-to-left language, like Hebrew or
   Arabic letters, and give words in Hebrew letters the class hebrew
   too, so they use the Hebrew font. Leave Hebrew or Yiddish words
   spelled in English letters inside an English sentence, like mazel
   tov, Shabbat or challah, unmarked. Do mark a whole phrase in Spanish,
   Tagalog or any other language, even when it's written in English
   letters. Keep any bold label or punctuation outside the span. Tell me
   which languages you found.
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
- [ ] Every phrase in a language other than English is marked.

## If something goes wrong

- **The focus ring is hard to see.** The theme's `focus` color is too close to its background. Ask your assistant to make it stronger on that ground.
- **A screen reader reads a file name for a photo.** The alt text is empty. Add words in the square brackets.
- **Text is cut off when zoomed.** Tell your assistant which page and how far you zoomed. It's usually a fixed width in a new theme or page.
- **A phrase in another language sounds garbled.** It isn't marked with its language yet. Use the prompt in step 6.

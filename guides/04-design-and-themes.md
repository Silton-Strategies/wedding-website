---
name: event-site-design
description: Use when someone wants to change how their event website looks, pick one of the built-in themes, or make a new theme with their own colors and fonts from an invitation, palette or venue.
---

# Choose your look

This guide helps you pick one of the five built-in looks for your site, or make your own from your invitation or colors you love.

## The five built-in looks

A look is called a theme. Each one sets the colors, the two fonts and the small decorations.

| Theme name | Colors | Fonts | Feels like |
| --- | --- | --- | --- |
| `art-deco` | Onyx, champagne gold and ivory, with fine deco corners | Fraunces for names, Inter for reading | Glamorous and formal |
| `classic-garden` | Ivory, sage and deep green | Fraunces for names, Source Sans 3 for reading | Warm, romantic and outdoorsy |
| `modern-minimal` | Black and white, lots of space | Inter for everything | Simple and confident |
| `bold-celebration` | Deep plum, coral and cream | Bricolage Grotesque for names, Inter for reading | Fun and full of energy |
| `sea-glass` | Deep teal, sea glass and apricot, with a fine arch over each frame | Frank Ruhl Libre for names, Source Sans 3 for reading | Calm and warm |

## Pick a theme

1. Open `event.config.ts` and find the line that starts with `theme:`, like `theme: 'sea-glass',`.
2. Change the name between the quotes to another theme from the table, like `theme: 'classic-garden',`.
3. Save the change to GitHub and merge it into main. On Path A, your site changes once you publish, by merging main into `live`, a few minutes later. On Path B, run `npm run deploy`.

The theme names must match exactly. If one is misspelled, the deploy stops and lists the names you can use.

## How a theme is built

Each theme is one small file in `src/themes`. It has:

- **Three grounds.** A ground is a background with the colors that sit on it. `light` is the main page. `dark` is the big welcome area at the top, the menu bar and every other event card. `deep` is the footer at the bottom.
- **Nine color jobs on each ground,** besides the background itself. Reading text, titles, the small capital label above a heading, thin decorative lines, form borders and link underlines, the keyboard focus ring, buttons, button text, and the color of checkboxes.
- **Two fonts.** One for names and headings (the display font) and one for reading (the text font).
- **An ornament setting.** `deco` draws art deco corners, `arch` draws a thin double line with a rounded top, `simple` draws one thin line inside each frame, and `none` draws nothing.
- **A corner roundness**, and the color the browser bar turns on phones.

## Make your own theme

Your AI assistant can make a new theme from almost anything: a photo of your printed invitation, a color palette, a picture of the venue, or a few words from your Pinterest board, like "dusty blue, champagne, olive branches, candlelight."

1. **Gather your inspiration.** Take a clear photo of the invitation in daylight, or collect two or three pictures or color codes.
2. **Ask for the theme.**

   **Paste this to your AI assistant:**

   ```
   Make a new theme for my event site from this inspiration: [attach the
   photo, or describe it]. Copy src/themes/classic-garden.ts to a new file
   with a short name, change the colors, fonts and ornament to match, and
   add it to the list in src/themes/index.ts. Then set theme in
   event.config.ts to the new name. Write every color as a hex code, like
   #1F2A44. Run npm run check:contrast and fix anything it flags before
   you show me the result.
   ```

3. **Look at it on your phone and a computer.** Ask for changes in plain words, like "the titles feel too heavy" or "make the footer warmer."
4. **Save it to GitHub** when you like it.

## Fonts

- **Keep to two fonts.** One for names and headings, one for reading. More than two looks busy and makes pages slower.
- **Use Fontsource.** Fontsource packages free fonts so your site serves them itself. Almost every Google Font is on Fontsource under the same name. Your site's security rules block fonts loaded from other websites, so a Google Fonts link pasted into a page won't work. Ask your AI assistant to install the Fontsource version instead.
- **Choose a reading font that's easy on a phone**, with open letters and clear numbers. Source Sans 3 and Inter both come with the kit and are good choices.
- **Hebrew text** marked with the class `hebrew` uses Frank Ruhl Libre, whatever the theme. See step 6 of [guide 5](05-accessibility.md).

**Paste this to your AI assistant:**

```
I'd like to use the font Playfair Display for names and headings on my
event site. Install its Fontsource package with npm install, so that
package.json and package-lock.json change together, and save both. Load
it in src/styles/global.css the same way the other fonts are loaded, and
use it as the display font in my theme. Keep the reading font as it is.
If you can't run commands, stop and tell me, and don't edit package.json
by hand.
```

Installing a font changes `package.json` and `package-lock.json` together. If only `package.json` changes, Cloudflare's build stops with "package.json and package-lock.json are not in sync". So run `npm install` on a computer, or use an assistant that can run commands, like Claude Code or Codex. An assistant that can only edit files on GitHub can't do this step.

If your invitation uses a paid font, ask your assistant for the closest free match.

## The contrast rule

Contrast is how much a color stands out from the color behind it. Guests with low vision, older eyes or a phone in bright sun need strong contrast to read.

WCAG is the international guideline for accessible websites, and the kit holds every theme to its AA level, on all three grounds:

- **At least 4.5 to 1** for reading text, titles (their color also colors small text, like the current menu link), the small labels, and button text on its button.
- **At least 3 to 1** for form borders, the focus ring, checkboxes and buttons against the page.

Check it with this command, which your AI assistant can run for you:

```
npm run check:contrast
```

It lists any color pair that's too faint. Fix every one before you deploy. `npm run check` runs it too, along with the privacy check. Soft colors are fine for decorative lines, but never for words.

## If something goes wrong

- **"there is no theme called ..."** The name in `event.config.ts` doesn't match a theme in `src/themes/index.ts`. Check the spelling, or add the new theme to that list.
- **The font didn't change.** The font isn't installed or loaded, or the name in the theme file doesn't match the font's name exactly. Paste the theme file to your assistant and ask it to check.
- **The contrast check flags a pair.** Make the text darker on light grounds, or lighter on dark grounds, until the check passes.
- **The welcome area or footer looks wrong.** The `dark` and `deep` grounds need their own colors. Ask your assistant to show you all three side by side.

---
name: event-site-photos
description: Use when someone wants to add, shrink, replace or describe photos on their event website, or a deploy stopped because the photos are too big.
---

# Add photos

This guide helps you add a few photos to your pages, keep them small enough for the site, and describe each one for guests who can't see it.

## How photos work

- **Photos go in the folder `content/photos`.** Use a JPG, PNG, WebP, AVIF or GIF file. WebP and JPG keep the file smallest. Capital letters in the ending, like `.JPG`, are fine.
- **They show in a page with one line:** `![words about the photo](/photos/name.jpg)`. The words in square brackets are the alt text, described below.
- **They sit behind the sign-in.** Your photos are built into the Worker, the small program that runs your site, instead of being left out as plain files. So a stranger can't find them, and they open only for signed-in guests.
- **Every signed-in guest can open every photo.** Anyone who knows or guesses a file name can open it, even a photo you only use on an invite-only page. So put nothing in `content/photos` that you wouldn't show every guest.
- **Keep them under 1.5 MB in total.** MB means megabytes, a measure of file size. Because photos are built into the Worker, and a free Worker can only be so big, the site's check stops any deploy when the photos in `content/photos` add up to more than 1.5 MB. That's room for about six to ten photos, shrunk as below.

A phone photo is often 3 to 5 MB on its own, so every photo needs shrinking first.

## Steps

1. **Pick a few photos.** A handful of good ones does more than an album. For a big gallery, share a link to an album on a photo service instead.

2. **Shrink each photo.** Aim for about 150 KB each and never more than 200 KB, 1600 pixels across at most. KB is a kilobyte, a thousandth of a megabyte.
   - **Squoosh** is a free tool at squoosh.app that runs in your web browser. Drop in a photo, choose **MozJPEG** or **WebP**, set the width to 1600 under **Resize**, and lower the quality until the file is about 150 KB. Then download it.
   - **Or ask your AI assistant** to do it.

   **Paste this to your AI assistant:**

   ```
   Shrink every photo in content/photos so each one is at most 1600
   pixels wide and under 200 KB, saved as WebP or JPG, and the folder
   adds up to well under 1.5 MB. Convert any HEIC files to JPG. Tell me
   each file's size before and after.
   ```

3. **Give each file a simple name.** Use lowercase letters, numbers and hyphens, like `avery-cello.jpg` or `jamie-and-morgan-beach.jpg`. No spaces.

4. **Remove the placeholder.** The kit comes with `content/photos/placeholder.png`. Delete it once you have your own photos, and remove any line in your pages that shows it.

5. **Add the photo to a page.** In the page's file in `content/pages`, put the photo line where you want it, on a line of its own:

   ```
   ![Jamie and Morgan laughing on the dock at Lake Riverbend](/photos/jamie-and-morgan-beach.jpg)
   ```

   Each photo fills the width of the page and keeps its shape.

6. **Save it to GitHub** and check the page on your phone.

## Alt text

Alt text is a short description of a photo. A screen reader says it out loud in place of the picture, and it shows if the photo can't load.

- **Say what matters in the photo**, in one sentence. "Avery playing the cello at her spring concert" is better than "Avery."
- **Skip "photo of" or "image of."** The screen reader already says it's a picture.
- **Include any words that appear in the photo**, like a sign that says "Mazel tov."
- **Keep it under about 125 characters.**

**Paste this to your AI assistant:**

```
Read each page in content/pages that has a photo. For every photo, look
at the picture and suggest better alt text: one sentence that says what
matters in it, without "photo of." Show me the old and new lines.
```

## Things to know

- **Only photos in `content/photos` show.** Your site's security rules block pictures from other websites, so a link to a photo elsewhere shows nothing.
- **Don't put photos in the `public` folder.** Files there are open to anyone on the internet without signing in. The site's check stops the deploy if it finds one.
- **Think about who's in the photo.** Every signed-in guest can see it, whatever page it's on. Ask before you post a photo of someone else's child.

## If something goes wrong

- **The deploy stopped with "The photos in content/photos add up to 2.3 MB."** Shrink them more, or take some out, until the total is under 1.5 MB.
- **The deploy stopped with "... would be public without a sign-in. Move it to content/photos/."** A photo or file is in the `public` folder. Move it to `content/photos`.
- **The photo doesn't show.** Check that the name in the photo line matches the file exactly, including `.jpg` or `.png`, and that it starts with `/photos/`.
- **An iPhone photo won't show.** It's probably a HEIC file. Convert it to JPG first.
- **The photo is sideways.** Open it in your phone's photo app, rotate it, save it again, then shrink it.

---
name: event-site-photos
description: Use when someone wants to add, shrink, replace or describe photos on their event website, or a deploy stopped because the photos are too big.
---

# Add photos

This guide helps you add a few photos to your pages, keep them small enough for the site, and describe each one for guests who can't see it.

## How photos work

- **Photos go in the folder `content/photos`.** Use a JPG, PNG, WebP, AVIF or GIF file. WebP and JPG keep the file smallest. The ending can be all lowercase or all capitals, like `.jpg` or `.JPG`, but not mixed, like `.Jpg`.
- **They show in a page with one line:** `![words about the photo](/photos/name.jpg)`. The words in square brackets are the alt text, described below.
- **They sit behind the sign-in.** Your photos are built into the Worker, the small program that runs your site, instead of being left out as plain files. So a stranger can't find them, and they open only for signed-in guests.
- **Every signed-in guest can open every photo.** Any signed-in guest, of any kind, can open any photo by its address, even a photo you only use on an invite-only page. So put nothing in `content/photos` that only some households should see. A signed-in browser keeps each photo privately for about an hour, so pages load quickly. **Sign out** asks the browser to forget the photos. A session that ends another way (it runs out, **Sign everyone out**, **New link**, **Remove**) can't reach the browser, so photos it loaded may stay there for up to an hour.
- **Keep them under 1.5 MB in total.** MB means megabytes, a measure of file size. Photos are built into the Worker, and every copy of the Worker carries all of them, so a heavy Worker starts more slowly and makes pages slower for guests. To keep the site quick, the site's check stops any deploy when the photos in `content/photos` add up to more than 1.5 MB. That's room for about six to ten photos, shrunk as below.

A phone photo is often 3 to 5 MB on its own, so every photo needs shrinking first.

## Steps

1. **Pick a few photos.** A handful of good ones does more than an album. For a big gallery, share a link to an album on a photo service instead.

2. **Shrink each photo and remove its location data.** Aim for about 150 KB each and never more than 200 KB, 1600 pixels across at most. KB is a kilobyte, a thousandth of a megabyte. Phone photos often hold hidden details, called EXIF, like where the photo was taken and which camera took it. Editing apps add their own notes too. A photo saved again with Squoosh leaves those out. The privacy check stops a deploy when a photo in `content/photos` still holds any of them (EXIF, XMP, IPTC, PNG text notes or C2PA content credentials), and names the file.
   - **Squoosh** is a free tool at squoosh.app that runs in your web browser. Drop in a photo, choose **MozJPEG** or **WebP**, set the width to 1600 under **Resize**, and lower the quality until the file is about 150 KB. Then download it.
   - **Or ask your AI assistant** to do it.

   **Paste this to your AI assistant:**

   ```
   Shrink every photo in content/photos so each one is at most 1600
   pixels wide and under 200 KB, saved as WebP or JPG, and the folder
   adds up to well under 1.5 MB. Convert any HEIC files to JPG, and remove
   location data (EXIF) from every photo. Tell me each file's size before
   and after.
   ```

3. **Give each file a simple name.** Use lowercase letters, numbers and hyphens, like `avery-cello.jpg` or `jamie-and-morgan-beach.jpg`. No spaces.

4. **Remove the placeholder.** The kit comes with `content/photos/placeholder.png`. Delete it once you have your own photos, and remove any line in your pages that shows it.

5. **Add the photo to a page.** In the page's file in `content/pages`, put the photo line where you want it, on a line of its own:

   ```
   ![Jamie and Morgan laughing on the dock at Lake Quillmere](/photos/jamie-and-morgan-beach.jpg)
   ```

   Each photo fills the width of the page and keeps its shape.

6. **Save it to GitHub.** Your assistant can do this for you. To do it yourself on GitHub's website, open the `content/photos` folder in your copy, select **Add file**, then **Upload files**, and drop in the photo. If your copy has no `content/photos` folder, because its last photo was deleted, open the `content` folder instead, and drop in a folder named `photos` from your computer with the photo inside it. GitHub then makes `content/photos` for you. Either way, choose **Create a new branch** before you select **Commit changes**, and merge that branch into main.

7. **Check the page on your phone.** On Path A, the photo shows on your site once you publish, by merging main into `live`. On Path B, run `npm run deploy` first.

## Alt text

Alt text is a short description of a photo. A screen reader says it out loud in place of the picture, and it shows if the photo can't load.

- **Say what matters in the photo**, in one sentence. "Morgan playing the cello at a spring concert" is better than "Morgan."
- **Skip "photo of" or "image of."** The screen reader already says it's a picture.
- **Include any words that appear in the photo**, like a sign that says "Welcome" or "Mazel tov."
- **Keep it under about 125 characters.**

**Paste this to your AI assistant:**

```
Read each page in content/pages that has a photo. For every photo, look
at the picture and suggest better alt text: one sentence that says what
matters in it, without "photo of." Show me the old and new lines.
```

## Things to know

- **Only photos in `content/photos` show.** Your site's security rules block pictures from other websites, so a link to a photo elsewhere shows nothing.
- **Don't put photos in the `public` folder.** Files there are open to anyone on the internet without signing in. The site's check stops the deploy if it finds one. The same goes for a drawing with words in it, like a monogram or a drawn invitation, since its words could show names, a date or a place to strangers.
- **Think about who's in the photo.** Every signed-in guest can see it, whatever page it's on. Ask before you post a photo of someone else's child.

## If something goes wrong

- **The deploy stopped with "The photos in content/photos add up to 2.3 MB."** Shrink them more, or take some out, until the total is under 1.5 MB.
- **The deploy stopped with "... would be public without a sign-in. Move it to content/photos/."** A photo or file is in the `public` folder. Move it to `content/photos`.
- **The deploy stopped with "... has words written in it as text, and anyone can open the files in public/ without signing in".** A drawing in the `public` folder has words in it. If guests should see it, move it to `content/photos`. If it's an ornament whose words aren't private, turn the words into shapes in your drawing app, often with **Convert to outlines** or **Object to path**.
- **The deploy stopped with "... is named like a picture or a font, but it isn't one inside".** The file's ending says picture, but it holds something else, like a renamed list. Delete it, or open it and save it again as a picture.
- **The build stopped with "the photo line points to /photos/..., but content/photos has no photo with that name."** The message lists the photos that are there. Fix the spelling in the photo line, including the ending, or add the photo.
- **The build stopped with "the photo ... can't be shown, because the site shows only photos ending in .jpg, .jpeg, .png, .webp, .avif or .gif."** The ending has to be one of those, all lowercase or all capitals. An iPhone's HEIC photo is the usual cause. Save it again as a JPG, and change the photo line to the new name.
- **The photo doesn't show.** Check that the name in the photo line matches the file, including `.jpg` or `.png`, and that it starts with `/photos/`.
- **The photo is sideways.** Open it in your phone's photo app, rotate it, save it again, then shrink it.

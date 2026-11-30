/**
 * Fills a site in demo mode with the made-up guests in demo/guests.csv, so visitors can try every
 * door. It runs only when DEMO_MODE is "true", and only once per database.
 * Every name here is invented. Never put a real guest in this file.
 */
import guests from './guests.csv?raw';
import config from '../../event.config';
import { holdsSample, ownContent, SAMPLE_PHOTO } from '../../scripts/sample-check.mjs';
import { db, getSetting, setSetting, SiteSetupError } from '../lib/db';
import { openRsvpEvent, site } from '../lib/config';
import { importGuests, parseCsv } from '../lib/admin';
import { CONTACT_KEY } from '../lib/contact';

// The pages and photos the site shows, read the same way src/lib/pages.ts and src/pages/photos/[name].ts read
// them, so these are the very files a demo would serve.
const pageFiles = import.meta.glob<{ frontmatter?: { sample?: unknown } }>('../../content/pages/*.md', { eager: true });
const photoFiles = import.meta.glob<string>('../../content/photos/*.{jpg,jpeg,png,webp,avif,gif,JPG,JPEG,PNG,WEBP,AVIF,GIF}', { eager: true, query: '?inline', import: 'default' });
const siteContent = {
  pages: Object.fromEntries(Object.entries(pageFiles).map(([path, mod]) => [`content/pages/${path.split('/').pop()}`, mod?.frontmatter?.sample === true])),
  photos: Object.keys(photoFiles).map((path) => path.split('/').pop() ?? ''),
};

/**
 * Demo mode prints its passwords on the door for anyone, so it runs only on the kit's own sample. On a copy
 * that holds the hosts' own event, anyone who found the demo's address could read the real names, dates,
 * places, pages and photos. It runs only where event.config.ts is still the sample exactly, with the line
 * "sample: true" and the sample's own names, events, dates and places (holdsSample), every page has that
 * line too, and content/photos holds only the sample's photo.
 */
export function demoRefusal(c: { sample?: boolean } = config, content: { pages?: Record<string, boolean>; photos?: string[] } = siteContent): SiteSetupError | null {
  const visitors = 'This demo holds a real event, so it stopped before showing anything.';
  if (!holdsSample(c)) {
    return new SiteSetupError('DEMO_MODE is "true", but event.config.ts holds your own event: the line "sample: true" is gone, or the names, events, dates or places differ from the kit\'s sample. Demo mode prints its passwords on the door for anyone, so it runs only on the kit\'s untouched sample. Set DEMO_MODE to "false" to try your own site.', visitors);
  }
  const own = ownContent(content);
  if (!own.length) return null;
  return new SiteSetupError(`DEMO_MODE is "true", but content/ holds your own pages or photos: ${own.join(', ')}. Each page there without the line "sample: true", and each photo but the sample's ${SAMPLE_PHOTO}, would show next to the demo's published passwords. Demo mode runs only on the kit's untouched sample. Set DEMO_MODE to "false" to try your own site.`, visitors);
}

/** The demo's personal links are fixed and printed in the demo banner, so anyone can open them. */
export const demoCode = (householdId: string) => `demo-${householdId.toLowerCase()}`;

export async function seedDemo() {
  // db.ts has already checked that this database was made for the demo and nothing else.
  if (await getSetting('demo_seeded')) return;
  const added = await importGuests(guests, 'https://demo.invalid', { codeFor: demoCode });
  // The made-up guests are invited by the sample's event names. A copy with events of its own has none of
  // those columns, so nothing is added. Saying so in the terminal beats a demo whose links all fail, and
  // leaving demo_seeded unset tries again once the events match.
  if (added.blockers.length) {
    console.error(`Demo mode couldn’t add its made-up guests, because they’re written for the sample’s events and this site’s events are different. The demo’s personal links and replies won’t work until they match. The import said: ${added.blockers.join(' ')} To try your own site instead, set DEMO_MODE to "false" in .dev.vars.`);
    return;
  }
  const rows = parseCsv(guests);
  const d = db();
  const stmts: D1PreparedStatement[] = [];
  for (const r of rows) {
    const answer = (r.demo_reply ?? '').toLowerCase();
    if (answer !== 'yes' && answer !== 'no') continue;
    const id = r.person_id;
    stmts.push(d.prepare('INSERT OR IGNORE INTO replies (person_id, event, attending) SELECT person_id, event, ? FROM invitations WHERE person_id = ?').bind(answer === 'yes' ? 1 : 0, id));
    // A household replies from its personal link, so the Replies page shows that link opened before the reply.
    stmts.push(d.prepare("UPDATE households SET coming = ?, changed_by = ?, changed_at = datetime('now', '-3 days'), opened_at = datetime('now', '-4 days') WHERE id = ?").bind(answer === 'yes' ? 1 : 0, r.first, r.household_id));
  }
  // Shared-password replies only where an event takes them, so the demo's Replies page doesn't show a table
  // of replies that site could never get.
  if (openRsvpEvent) stmts.push(d.prepare(
    `INSERT OR IGNORE INTO open_replies (id, name, email, attending, adults, children, note) VALUES
      ('o-demo-1', 'Rory Example', 'rory@example.com', 1, 2, 0, 'So happy for you all.'),
      ('o-demo-2', 'Casey Sample', 'casey@example.com', 0, 0, 0, 'Sorry to miss it.')`,
  ));
  await d.batch(stmts);
  // A made-up street for each private event, so the demo shows what an invited household sees.
  for (const e of site.events.filter((x) => x.privateAddress)) await setSetting(`address:${e.slug}`, `12 Example Court\n${site.placeLine}`);
  // A made-up address, so the demo shows where guests are told how to reach the hosts.
  await setSetting(CONTACT_KEY, 'hosts@example.com');
  await setSetting('demo_seeded', '1');
}

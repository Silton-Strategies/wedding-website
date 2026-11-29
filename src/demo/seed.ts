/**
 * Fills a site in demo mode with the made-up guests in demo/guests.csv, so visitors can try every
 * door. It runs only when DEMO_MODE is "true", and only once per database.
 * Every name here is invented. Never put a real guest in this file.
 */
import guests from './guests.csv?raw';
import { db, getSetting, setSetting } from '../lib/db';
import { site } from '../lib/config';
import { importGuests, parseCsv } from '../lib/admin';
import { CONTACT_KEY } from '../lib/contact';

/** The demo's personal links are fixed and printed in the demo banner, so anyone can open them. */
export const demoCode = (householdId: string) => `demo-${householdId.toLowerCase()}`;

export async function seedDemo() {
  // db.ts has already checked that this database was made for the demo and nothing else.
  if (await getSetting('demo_seeded')) return;
  await importGuests(guests, 'https://demo.invalid', { codeFor: demoCode });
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
  stmts.push(d.prepare(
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

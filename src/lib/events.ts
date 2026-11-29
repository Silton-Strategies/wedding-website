import { site, publicEvents, type EventItem } from './config';
import type { Session } from './auth';
import { getSetting, loadHousehold, type Invitation, type Person } from './db';

/** Is this person invited to this event? Plus-ones follow the person who brought them. */
export function invitedTo(invitations: Invitation[], p: Person, slug: string): boolean {
  const id = p.plus_one_of ?? p.id;
  return invitations.some((i) => i.person_id === id && i.event === slug);
}

/** An event as one visitor sees it, with a private address filled in when they may see it. */
export interface ShownEvent extends EventItem { address: string[]; privateShown?: boolean }

/**
 * The events this visitor may see. The shared password opens only the public events.
 * A household sees each event at least one of its people is invited to. Anything else is
 * left out of the page entirely, not just hidden.
 */
export async function visibleEvents(session: Session) {
  const empty = { household: null, people: [] as Person[], invitations: [] as Invitation[], replies: [] as { person_id: string; event: string; attending: number }[] };
  if (session.r === 'admin') return { ...empty, events: await withAddresses(site.events, true) };
  if (session.r === 'guest' || !session.h) return { ...empty, events: await withAddresses(publicEvents, false) };
  const data = await loadHousehold(session.h);
  if (!data) return { ...empty, events: await withAddresses(publicEvents, false) };
  const shown = site.events.filter((e) => data.people.some((p) => invitedTo(data.invitations, p, e.slug)));
  return { ...data, events: await withAddresses(shown, true) };
}

/**
 * A private address is typed on the admin Settings page, so it never lives in the code, and is
 * only added for visitors who may already see that event.
 */
async function withAddresses(list: EventItem[], invited: boolean): Promise<ShownEvent[]> {
  return Promise.all(list.map(async (e) => {
    if (!e.privateAddress) return { ...e, address: e.address ?? [] };
    // The shared password never gets a private address, even if an event is set to both.
    if (!invited) return { ...e, address: [], privateShown: false };
    const typed = await getSetting(`address:${e.slug}`);
    const lines = (typed ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    return { ...e, address: lines, privateShown: lines.length > 0 };
  }));
}

/** Map links for an event: its own links, or a search for its address. None for a private address that isn't set. */
export function mapLinks(e: ShownEvent): { google?: string; apple?: string } | undefined {
  if (e.maps === false) return undefined;
  if (e.maps) return e.maps;
  if (!e.address.length) return undefined;
  // A private address goes with a label like "At our home", which would only confuse a map search.
  const q = encodeURIComponent((e.privateAddress ? e.address : [e.place, ...e.address]).join(', '));
  return { google: `https://www.google.com/maps/search/?api=1&query=${q}`, apple: `https://maps.apple.com/?q=${q}` };
}

/** The same answer for every part of one page, so the menu and the page ask the database once. */
export function visibleFor(locals: App.Locals) {
  locals.visible ??= visibleEvents(locals.session!);
  return locals.visible;
}

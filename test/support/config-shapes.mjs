// The site's own config, changed in one way a host may choose, so a test of that choice runs in every
// copy of the kit whatever its own sample or the host's own config picked. support/config-fixture.mjs
// hands one of these to the site's code in place of event.config.ts.

const byDate = (a, b) => a.date.localeCompare(b.date) || a.time.padStart(5, '0').localeCompare(b.time.padStart(5, '0'));

/**
 * The shared guest password takes replies for one public event. A site that already has one keeps it.
 * Otherwise its first public event takes them, or its first event in date order made public, the way
 * a host turns on public and openRsvp.
 */
export function withOpenRsvp(config) {
  const c = structuredClone(config);
  if (c.events.some((e) => e.public && e.openRsvp)) return c;
  for (const e of c.events) delete e.openRsvp;
  const sorted = [...c.events].sort(byDate);
  const e = sorted.find((x) => x.public) ?? sorted.find((x) => !x.privateAddress) ?? sorted[0];
  Object.assign(e, { public: true, openRsvp: true });
  // A private address goes only to invited households, so a public event can't keep one.
  delete e.privateAddress;
  return c;
}

/** No event takes replies from the shared guest password, so everyone replies with a personal link. */
export function withoutOpenRsvp(config) {
  const c = structuredClone(config);
  for (const e of c.events) delete e.openRsvp;
  return c;
}

/** Shared-password guests count their own children, and the host says who counts as one. */
export function withChildrenHint(config) {
  const c = withOpenRsvp(config);
  c.rsvp = { ...c.rsvp, askChildren: true, childrenHint: 'Under 13' };
  return c;
}

export const shapes = { 'open-rsvp': withOpenRsvp, 'no-open-rsvp': withoutOpenRsvp, 'children-hint': withChildrenHint };

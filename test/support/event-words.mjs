// A host's own event titles reach these tests, since the deploy runs them on the host's copy. A title may
// start with "The", hold a name with an apostrophe, or hold characters like & ( ) +, so a test builds what
// it expects the way the page does, never by pasting the raw title into a sentence or a pattern.
export { theEvent } from '../../src/components/event-title.ts';

/** Text matched as itself inside a RegExp, so a title like "Dinner (Friday)" isn't read as a pattern. */
export const literal = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Text as Astro writes it into a page or an attribute, so an & in a title reads &amp; in the HTML. */
export const asHtml = (s) => String(s).replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[c]);

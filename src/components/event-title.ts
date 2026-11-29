/**
 * An event's title inside a sentence, as in "Coming to the Kiddush?". Most titles need a "the" in front.
 * A title that already starts with "The" keeps its own, in lower case mid-sentence, and a title that says
 * whose event it is ("Avery’s Service", "Sam and Lee’s Party") reads right with none.
 * `start` is for the first word of a sentence.
 */
export function theEvent(title: string, start = false): string {
  const t = title.trim();
  const article = start ? 'The' : 'the';
  if (/^the\s/i.test(t)) return `${article} ${t.slice(3).trim()}`;
  if (/\p{L}['’](?:s\b|\s|$)/u.test(t)) return t;
  return `${article} ${t}`;
}

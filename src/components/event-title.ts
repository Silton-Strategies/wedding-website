/**
 * An event's title inside a sentence, as in "Coming to the Kiddush?". Most titles need a "the" in front.
 * A title that already starts with "The", "A", "Our" and the like keeps its own word, in lower case
 * mid-sentence, and a title that says whose event it is ("Avery’s Service", "Sam and Lee’s Party") reads
 * right with none. `start` is for the first word of a sentence.
 */

// A second article would give "the Our Wedding Ceremony" or "the A Shabbat Dinner".
const ENGLISH = /^(the|a|an|our|my|your|their)\s+/i;
// A family may name an event in another language, with that language's own article ("La Ceremonia",
// "Der Polterabend", "L’Apéro", "O Casamento", "De Bruiloft"). Those stay as the hosts wrote them, since the
// title is a name in that language. L’Chaim and Le Chaim are Hebrew for "to life", not French articles, so
// "the L’Chaim Kiddush" keeps its "the".
const OTHER = /^(?!l['’]\s?chaim\b|le\s?chaim\b)(?:(?:la|el|los|las|le|les|der|die|das|il|lo|gli|un|una|une|o|os|as|de|het)\s|l['’]\p{L})/iu;

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function theEvent(title: string, start = false): string {
  const t = title.trim();
  const own = t.match(ENGLISH);
  if (own) {
    const word = own[1].toLowerCase();
    return `${start ? upper(word) : word} ${t.slice(own[0].length)}`;
  }
  if (OTHER.test(t)) return start ? upper(t) : t;
  if (/\p{L}['’](?:s\b|\s|$)/u.test(t)) return t;
  return `${start ? 'The' : 'the'} ${t}`;
}

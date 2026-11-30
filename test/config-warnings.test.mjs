// A setting in event.config.ts that the site doesn't know, like openRSVP or a hebrewName outside hero, is
// read as missing and quietly does nothing, and a page whose for: list mixes a public event in with
// invite-only ones opens to everyone with the shared password. These fail if the check stops saying so.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import config from '../event.config.ts';
import { configWarnings } from '../src/lib/validate.ts';

const event = (more = {}) => ({ slug: 'dinner', title: 'Dinner', date: '2027-05-14', time: '18:30', place: 'Home', ...more });

test('the kit\'s own sample has no setting the site doesn\'t read', () => {
  assert.deepEqual(configWarnings(config, []), []);
});

test('a misspelled or misplaced setting is named, with the one it most likely means', () => {
  const said = configWarnings({ ...config, hebrewName: 'אביגיל', rsvp: { askchildren: true }, events: [event({ openRSVP: true, privateAdress: true, endtime: '21:00' })] }).join('\n');
  assert.match(said, /"hebrewName" isn't a setting the site reads, so it changes nothing\. It goes inside hero, like hero: \{ hebrewName: … \}\./);
  assert.match(said, /"askchildren" in rsvp isn't a setting the site reads, so it changes nothing\. Did you mean "askChildren"\?/);
  assert.match(said, /"openRSVP" in the event "dinner" isn't a setting the site reads, so it changes nothing\. Did you mean "openRsvp"\?/);
  assert.match(said, /"privateAdress" in the event "dinner" .* Did you mean "privateAddress"\?/);
  assert.match(said, /"endtime" in the event "dinner" .* Did you mean "endTime"\?/);
  assert.match(configWarnings({ ...config, openRsvp: true }).join('\n'), /"openRsvp" isn't a setting the site reads, so it changes nothing\. It goes inside one of the events\./);
});

test('a page for a public event and an invite-only one is pointed out, but a page for the public event alone is not', () => {
  const c = { ...config, events: [event({ slug: 'service', public: true }), event({ slug: 'party' })] };
  const mixed = configWarnings(c, [{ slug: 'details', for: ['service', 'party'] }]);
  assert.equal(mixed.length, 1);
  assert.match(mixed[0], /^content\/pages\/details\.md: for: names "service", which is public, so everyone with the shared guest password can read this page, not only the households invited to the other events listed\. To keep it to invited households, take "service" out of the list/);
  assert.deepEqual(configWarnings(c, [{ slug: 'guide', for: ['service'] }, { slug: 'evening', for: 'party' }, { slug: 'faq' }]), []);
});

test('an event at a home with its address typed here is pointed out, and a venue or a private address is not', () => {
  const address = ['12 Example Lane', 'Springfield'];
  for (const place of ['At our home', "Grandma's house", 'The Lees’ place', 'Our apartment']) {
    const [warning] = configWarnings({ events: [event({ place, address })] });
    assert.ok(warning?.includes(`the event "dinner" looks like it's at a home (place: '${place}'), and its address is typed here, so every household invited to it sees it, and it's in your code on GitHub.`), `${place}\n${warning}`);
    assert.match(warning, /add privateAddress: true and type the address in admin Settings/);
  }
  const [shared] = configWarnings({ events: [event({ place: 'At our home', address, public: true })] });
  assert.match(shared, /so everyone with the shared guest password sees it/);
  assert.match(shared, /add privateAddress: true, take out public: true and type/);
  for (const e of [event({ place: 'The Opera House', address }), event({ place: 'Homewood Hall', address }), event({ place: 'At our home' }), event({ place: 'At our home', privateAddress: true })]) {
    assert.ok(!configWarnings({ events: [e] }).some((w) => /looks like it's at a home/.test(w)), e.place);
  }
});

// An end time typed as 09:00 for 21:00 reads as the next morning, and guests' calendars hold the evening overnight.
test('an event that runs longer than about half a day is pointed out, and an ordinary evening or a late party is not', () => {
  const [typo] = configWarnings({ events: [event({ time: '18:30', endTime: '09:00' })] });
  assert.equal(typo, 'event.config.ts: the event "dinner" starts at 18:30 and ends at 09:00 the next day, so guests\' calendars show it lasting 14 hours 30 minutes. If that\'s a mistake, check the endTime, which uses a 24-hour clock, like 21:00 for 9 PM. If the event really runs that long, you can leave it.');
  assert.match(configWarnings({ events: [event({ time: '8:00', endTime: '22:00' })] }).join('\n'), /starts at 8:00 and ends at 22:00, so guests' calendars show it lasting 14 hours\./);
  for (const [time, endTime] of [['18:30', '21:00'], ['20:00', '01:00'], ['9:00', '21:00'], ['18:30', undefined]]) {
    assert.deepEqual(configWarnings({ events: [event({ time, endTime })] }), [], `${time} to ${endTime}`);
  }
});

test('a home address typed into a home event\'s note is pointed out, and an ordinary note is not', () => {
  const note = 'Come by 14 Laurel Lane any time after six. Park on the street.';
  for (const e of [event({ place: 'At our home', privateAddress: true, note }), event({ place: 'Our apartment', note: 'We\'re at 220B Baker Street, the blue door.' })]) {
    const said = configWarnings({ events: [e] }).join('\n');
    assert.match(said, /the note for the event "dinner" looks like it holds a street address\. The note is in your code on GitHub, and every household that can see the event reads it/, e.note);
    assert.doesNotMatch(said, /Laurel Lane|Baker Street/);
  }
  assert.match(configWarnings({ events: [event({ place: 'At our home', note })] }).join('\n'), /Take the address out of the note, add privateAddress: true to the event and type/);
  assert.doesNotMatch(configWarnings({ events: [event({ place: 'At our home', privateAddress: true, note })] }).join('\n'), /add privateAddress: true/);
  const ordinary = ['Please arrive 15 minutes early to find a seat.', 'A relaxed dinner for 12 Friends and family.', 'Dinner at 7, dancing until late. Cocktail attire.', 'Parking is on 5th Street behind the house.', 'Bring 2 chairs if you can.'];
  for (const n of ordinary) assert.deepEqual(configWarnings({ events: [event({ place: 'At our home', privateAddress: true, note: n })] }), [], n);
  // A venue's address in its note is its own business, and guests need it.
  assert.deepEqual(configWarnings({ events: [event({ place: 'The Quillmere Boathouse', note })] }), []);
});

// A start time like 00:30 typed with the wedding day's date is the start of that day, not the night after it.
test('an event in the first hours of a day that holds a later event is pointed out, with the next day\'s date', () => {
  const c = { events: [event({ slug: 'ceremony', date: '2027-09-18', time: '16:00' }), event({ slug: 'reception', date: '2027-09-18', time: '17:00' }), event({ slug: 'after-party', date: '2027-09-18', time: '00:30' })] };
  const said = configWarnings(c);
  assert.equal(said.length, 1, said.join('\n'));
  assert.match(said[0], /^event\.config\.ts: the event "after-party" starts at 00:30 on 2027-09-18, in the first hours of that day, before the event "reception" at 17:00 the same day\./);
  assert.match(said[0], /give it the next day's date, 2027-09-19\. If it really starts early on 2027-09-18, you can leave it\./);
  // The next day, at the end of a month too, and midnight itself.
  assert.match(configWarnings({ events: [event({ date: '2027-09-30', time: '0:00' }), event({ slug: 'party', date: '2027-09-30', time: '20:00' })] }).join('\n'), /2027-10-01/);
  // With the next day's date, on a day of its own, or from 05:00 on, nothing is said.
  assert.deepEqual(configWarnings({ events: [event({ slug: 'reception', date: '2027-09-18', time: '17:00' }), event({ slug: 'after-party', date: '2027-09-19', time: '00:30' })] }), []);
  assert.deepEqual(configWarnings({ events: [event({ slug: 'sunrise-walk', date: '2027-09-19', time: '04:30' })] }), []);
  assert.deepEqual(configWarnings({ events: [event({ slug: 'breakfast', date: '2027-09-19', time: '05:00' }), event({ slug: 'brunch', date: '2027-09-19', time: '11:00' })] }), []);
  // A date that doesn't exist is the build's own stop, and this says nothing more.
  assert.deepEqual(configWarnings({ events: [event({ date: '2027-02-30', time: '01:00' }), event({ slug: 'party', date: '2027-02-30', time: '20:00' })] }), []);
});

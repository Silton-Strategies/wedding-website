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

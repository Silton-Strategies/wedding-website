/**
 * Everything about your event lives in this one file: names, dates, places and the look.
 * Change the words between the quotes. Your AI assistant can do it for you: try
 * "Update event.config.ts for our wedding. Here are the details: ..."
 *
 * Every name, place and date below is made up.
 */
export default {
  // This file is still the kit's sample. Every deploy stops while this line is here. Once every
  // detail below, the notes and the wording included, is yours, delete the line.
  sample: true,
  kind: 'wedding',
  siteName: 'Jamie & Morgan',
  siteNameLines: ['Jamie', '& Morgan'],
  // Sample wording. Say it the way you two would, or leave "before" empty if your families aren't hosting.
  hero: { before: 'Together with their families', name: 'Jamie Park & Morgan Ellis', after: 'invite you to celebrate their wedding' },
  hosts: 'Jamie and Morgan',
  contact: 'Jamie or Morgan',
  placeLine: 'Quillmere',
  timeZone: 'America/Chicago',
  rsvpBy: '2027-08-01',

  events: [
    {
      slug: 'rehearsal-dinner',
      title: 'Rehearsal Dinner',
      label: 'Friday evening',
      date: '2027-09-17',
      time: '18:30',
      endTime: '21:30',
      place: 'Quillmere Orchard Hall',
      address: ['48 Quillmere Orchard Road', 'Quillmere'],
      maps: false,
      // A rehearsal dinner is a US custom: the evening before, after a run-through of the ceremony, the couple
      // or one of the families hosts the wedding party and close family. Guests from elsewhere may not know
      // it, so the note says what it is and who it's for. Rename it, or leave it out, to fit your own families.
      note: 'A dinner the night before the wedding, after a run-through of the ceremony, for family and the wedding party. Casual dress.',
    },
    {
      slug: 'ceremony',
      title: 'Ceremony',
      label: 'Saturday afternoon',
      // The sample dates were picked without checking every faith's calendar. This one is expected to fall
      // in Pitru Paksha, the fortnight for honoring ancestors when many Hindu families don't hold weddings,
      // and in Chaturmas, the months many Hindu families, above all in North India, keep free of weddings,
      // so a family that keeps them would check a panchang (Hindu calendar). It falls in Vassa too, the
      // rains retreat, when many Theravada Buddhist families don't hold weddings. It is also a Saturday, so
      // a Jewish ceremony would start after nightfall (guide 6). Check your dates against other
      // faiths' days, like weeks when some families don't hold weddings, with the interfaith calendar
      // guide 6 points to ("Your events").
      date: '2027-09-18',
      time: '16:00',
      endTime: '16:45',
      place: 'Quillmere Mill',
      address: ['1 Quillmere Mill Road', 'Quillmere'],
      public: true,
      // Set this to true once you have a livestream link, and change the online answer in
      // content/pages/faq.md to match.
      livestream: false,
      maps: false,
      // Sample promises: chairs for everyone, and a garden seat for anyone who comes early. Keep only what
      // your venue has confirmed, and say the same in content/pages/faq.md.
      // Guests invited to the ceremony alone leave as the reception begins. That reads best when the
      // reception is somewhere else or hours later. Here it follows at the same venue, and in many US
      // families those guests would feel sent away. There, invite them to both, or keep ceremony-only
      // invitations to a courtesy few, like coworkers. Ceremony-only invitations fit best where a whole
      // congregation is welcome at the service. In the UK, the usual split is the other way round: day
      // guests come to everything, and evening guests come only to the reception. For that, give evening
      // guests a Y for the reception alone in the guest list, as the demo's household D08 has.
      note: 'Outdoors in the garden, with chairs for everyone. Please arrive 15 minutes early to find a seat.',
    },
    {
      slug: 'reception',
      title: 'Reception',
      label: 'Saturday evening',
      date: '2027-09-18',
      time: '17:00',
      endTime: '23:00',
      place: 'Quillmere Mill',
      address: ['1 Quillmere Mill Road', 'Quillmere'],
      // Not public, so the shared guest password shows only the ceremony. Guests invited to the
      // ceremony alone, and anyone the password is passed on to, never see the reception. Guests invited to
      // the reception alone see it without the ceremony, so its label, this note and content/pages/schedule.md
      // never refer back to it.
      maps: false,
      note: 'Drinks on the lawn, then dinner and dancing in the mill barn.',
    },
    {
      slug: 'farewell-brunch',
      title: 'Farewell Brunch',
      label: 'Sunday morning',
      date: '2027-09-19',
      time: '10:00',
      endTime: '12:00',
      place: 'At the Ellis home',
      privateAddress: true,
      note: 'Bagels, coffee and one last goodbye before everyone heads home.',
    },
  ],

  rsvp: {
    noteLabel: 'A note for the couple (optional)',
    askChildren: false,
  },

  theme: 'classic-garden',
  doorLabel: 'Welcome',
  guide: {
    page: 'our-story',
    label: 'How we got here',
    title: 'Our story',
    text: 'How a borrowed umbrella turned into a wedding.',
    button: 'Read our story',
  },
  // To feature the guide to the ceremony instead, for guests new to its customs, use this block in place of
  // the one above. The band shows only to households who see the ceremony, so households invited only to the
  // reception won't see it.
  // guide: {
  //   page: 'ceremony-guide',
  //   label: 'New to a wedding like ours?',
  //   title: 'The ceremony',
  //   text: 'What happens, what to wear, and the customs you’ll see.',
  //   button: 'Read the guide',
  // },
};

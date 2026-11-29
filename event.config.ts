/**
 * Everything about your event lives in this one file: names, dates, places and the look.
 * Change the words between the quotes. Your AI assistant can do it for you: try
 * "Update event.config.ts for our wedding. Here are the details: ..."
 *
 * Every name, place and date below is made up.
 */
export default {
  kind: 'wedding',
  siteName: 'Jamie & Morgan',
  siteNameLines: ['Jamie', '& Morgan'],
  hero: { before: 'Together with their families', name: 'Jamie Park & Morgan Ellis', after: 'invite you to celebrate their wedding' },
  hosts: 'Jamie and Morgan',
  contact: 'Jamie or Morgan',
  placeLine: 'Riverbend',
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
      place: 'Orchard House',
      address: ['48 Orchard Road', 'Riverbend'],
      maps: false,
      note: 'For family and the wedding party. Casual dress.',
    },
    {
      slug: 'ceremony',
      title: 'Ceremony',
      label: 'Saturday afternoon',
      date: '2027-09-18',
      time: '16:00',
      endTime: '16:45',
      place: 'The Old Mill at Riverbend',
      address: ['1 Mill Race Way', 'Riverbend'],
      public: true,
      livestream: true,
      maps: false,
      note: 'Outdoors in the garden, with chairs for everyone. Please arrive by 3:45.',
    },
    {
      slug: 'reception',
      title: 'Reception',
      label: 'The celebration continues',
      date: '2027-09-18',
      time: '17:00',
      endTime: '23:00',
      place: 'The Old Mill at Riverbend',
      address: ['1 Mill Race Way', 'Riverbend'],
      public: true,
      maps: false,
      note: 'Cocktails, dinner and dancing in the mill barn.',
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
};

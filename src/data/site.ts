import { BOOKING_OPEN } from '../lib/launch';
// Central business data. Edit here (or via the CMS later) — every page reads from this file.
export const SITE = {
  name: 'Exotic Fish Cabo',
  url: 'https://fish-cabo.com',
  email: 'contact@fish-cabo.com',
  phone: '+52-624-122-3506',
  whatsapp: '+526241223506',
  marina: 'Puerto Los Cabos Marina, San José del Cabo, Baja California Sur, Mexico',
  gpsUrl:
    'https://www.google.com/maps/dir/?api=1&destination=23.060275%2C-109.670677&travelmode=driving',
  directionsUrl:
    'https://www.google.com/maps/dir/?api=1&destination=23.060275%2C-109.670677&travelmode=driving',
  bookUrl: BOOKING_OPEN ? '/book-now' : '/fishing-boats', // online booking after the launch switch (src/data/launch.json)
  // LAUNCH SWITCH (owner, 2026-11-09): the old direct-payment buttons (Stripe / PayPal / Wise) on the 10 boat pages stay
  // exactly as long as online booking is closed, and disappear in the same deploy that opens it (src/data/launch.json),
  // so there is never a moment with two payment systems, nor one with none.
  legacyPaymentButtons: !BOOKING_OPEN,
  gps: { lat: 23.060275, lng: -109.670677 },
  // GEO-004/SEO-009/SEO-010 (audit 2026-12-01): one business entity for the whole site. Address = the one already published
  // in the site's LocalBusiness JSON-LD; foundingDate = validated fact (in business since 2014). No phone/email added anywhere.
  id: 'https://fish-cabo.com/#business',
  websiteId: 'https://fish-cabo.com/#website',
  alternateName: ['Fish Cabo', 'Fish-Cabo'],
  foundingDate: '2014',
  address: {
    streetAddress: 'Bd Tiburón, La Playa',
    addressLocality: 'San José del Cabo',
    addressRegion: 'Baja California Sur',
    postalCode: '23403',
    addressCountry: 'MX',
  },
  departureMarina: 'Puerto Los Cabos Marina',
  googleReviews: 'https://g.page/r/CVkU9WoXqp_DEBM',
  googleLeaveReview: 'https://g.page/r/CVkU9WoXqp_DEBM/review',
  logo: 'ed1a80e6-474f-4efc-ad03-6795b1f1754b/logo+low-res+Fishing+San+Jose+del+Cabo.webp',
  sameAs: [
    'https://www.instagram.com/exoticfishcabo/',
    'https://www.youtube.com/@Exoticpechemexiquechannel',
    'https://www.facebook.com/pechemexique/',
    'https://www.tripadvisor.com/Attraction_Review-g152516-d9569970-Reviews-Exotic_Fish_Cabo_Sportfishing_Charter-San_Jose_del_Cabo_Los_Cabos_Baja_California.html',
    'https://x.com/pechemexique/',
    'https://www.yelp.com/biz/exotic-fish-cabo-san-jos%C3%A9-del-cabo-3',
    'https://www.threads.com/@exoticfishcabo',
  ],
};

// Main navigation — identical order and labels to the current Squarespace header.
export const NAV = [
  {
    label: 'Explore Fishing',
    children: [
      { label: 'Fishing Experience', href: '/fishing-experience' }, // home split 2026-12-19 (owner)
      { label: 'Fishing Calendar', href: '/fishing-calendar' },
      { label: 'Fishing Reports', href: '/fishing-reports' },
      { label: 'Family Charters', href: '/family-fishing-charters-san-jose-del-cabo' },
      { label: 'What to Bring', href: '/what-to-bring-fishing-cabo' },
      { label: 'Fish Species', href: '/fish-species' },
      { label: 'Tournaments', href: '/cabo-fishing-tournaments' },
      { label: 'Free guide', href: '/fishing-guide-for-newbies' },
      { label: 'Videos', href: '/cabo-fishing-videos' },
      { label: "FAQ's", href: '/cabo-fishing-faq' },
    ],
  },
  { label: 'Cabo Fishing', href: '/' },
  { label: 'Fishing Charters', href: '/fishing-charters' },
  { label: 'Fishing Boats', href: '/fishing-boats' },
  { label: 'Contact', href: '/contact' },
];

// FOOTER (2026-12-06, P0 duplicate clean-up): 4 link boxes, no keyword-directory look.
// Removed from the footer: "Tournaments" and "Videos" (already in the site-wide header menu), the "Explore our fishing boats"
// button (same target as "Fishing Boats"), the long description (repeated the departure box).
// Added: the 3 Dec 2026 guides and Puerto Los Cabos (they had 0-6 internal links). Two deep-sea pages kept: different intents
// (transactional charters page vs informational guide), labelled so they no longer read as duplicates.
export const FOOTER_NAV = [
  {
    title: 'CHARTERS & BOOKING',
    links: [
      ['Private Fishing Charters', '/fishing-charters'],
      ['Fishing Boats', '/fishing-boats'],
      ['Fishing Charter Cost', '/fishing-charter-cost-san-jose-del-cabo'],
      ['Family Fishing Charters', '/family-fishing-charters-san-jose-del-cabo'],
      ['Deep Sea Fishing Charters', '/deep-sea-fishing-charters'],
      ['Cabo San Lucas Charters', '/cabo-san-lucas-fishing-charters'],
      ['About Exotic Fish Cabo', '/about-exotic-fish-cabo'],
      ['The Exotic Fishing Experience', '/fishing-experience'], // home split 2026-12-19 (owner)
      ['Contact', '/contact'],
    ],
  },
  {
    title: 'FISHING SPECIES',
    links: [
      ['All Fish Species', '/fish-species'],
      ['Marlin Fishing', '/marlin-fishing-cabo'],
      ['Yellowfin Tuna', '/tuna-fishing-cabo'],
      ['Dorado / Mahi-Mahi', '/dorado-fishing-cabo'],
      ['Roosterfish Fishing', '/roosterfish-fishing-cabo'],
      ['Wahoo Fishing', '/wahoo-fishing-cabo'],
    ],
  },
  {
    title: 'FISHING GROUNDS',
    links: [
      ['Puerto Los Cabos Fishing', '/puerto-los-cabos-fishing'],
      ['Gordo Banks', '/gordo-banks-fishing'],
      ['Iman Bank', '/iman-bank-fishing-san-jose-del-cabo'],
      ['La Fortuna', '/la-fortuna-fishing-san-jose-del-cabo'],
      ['Vinorama', '/vinorama-fishing-san-jose-del-cabo'],
      ['El 25', '/el-25-fishing-san-jose-del-cabo'],
      ['San Luis', '/san-luis-fishing-san-jose-del-cabo'],
    ],
  },
  {
    title: 'PLAN YOUR TRIP',
    links: [
      ['Fishing Calendar', '/fishing-calendar'],
      ['Fishing Reports', '/fishing-reports'],
      ['Beginner Fishing Guide', '/fishing-guide-for-newbies'],
      ['Deep Sea Fishing Guide', '/deep-sea-fishing-cabo'],
      ['Inshore vs Offshore', '/inshore-vs-offshore-fishing-san-jose-del-cabo'],
      ['Fishing Techniques', '/cabo-fishing-techniques'],
      ['Licenses & Rules', '/fishing-license-catch-limits-cabo'],
      ['San José del Cabo vs Cabo San Lucas', '/san-jose-del-cabo-vs-cabo-san-lucas-fishing'],
      ['What to Bring', '/what-to-bring-fishing-cabo'],
      ['Fishing FAQ', '/cabo-fishing-faq'],
    ],
  },
];

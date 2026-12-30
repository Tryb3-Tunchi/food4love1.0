// Content for the cinematic homepage preview.
// Names, prices, messages and portraits are ILLUSTRATIVE (not registered members).
// Product facts are taken from the app: service types, cook verification (ID + face video,
// reviewed by the team), match-then-chat, cooks accept or decline. Fee and payout wording
// stays "to be confirmed" until the founders decide it.

export type DishKind = 'soup' | 'jollof' | 'suya' | 'puff' | 'pepper' | 'zobo'

// [large, small] widths of each photographed cutout in /public/homepage
export const DISH: Record<DishKind, [number, number]> = {
  soup: [484, 242],
  jollof: [486, 243],
  suya: [483, 242],
  puff: [485, 243],
  pepper: [490, 245],
  zobo: [401, 201],
}

export const AVATAR_GRADIENTS = [
  'linear-gradient(160deg,#ffb36b,#e8562a 55%,#6e2418)',
  'linear-gradient(160deg,#ffd36b,#ef8a24 55%,#7c3510)',
  'linear-gradient(160deg,#ff9a85,#d23d3d 55%,#561a28)',
  'linear-gradient(160deg,#a3d89a,#3f8f55 55%,#173b2a)',
  'linear-gradient(160deg,#f2a9a3,#b24a6c 55%,#391c39)',
]

// ---------- the approved story ----------
export const DECK = [
  {
    n: 'Tunde A.',
    loc: 'Surulere',
    price: '₦4,000+',
    chips: ['Yoruba', 'Grills', 'Suya'],
    k: 'suya' as DishKind,
  },
  {
    n: 'Adaeze O.',
    loc: 'Yaba',
    price: '₦6,500+',
    chips: ['Igbo', 'Soups', 'Swallow'],
    k: 'soup' as DishKind,
  },
  {
    n: 'Ifeoma N.',
    loc: 'Lekki',
    price: '₦3,500+',
    chips: ['Small chops', 'Pastries'],
    k: 'puff' as DishKind,
  },
]

export const CHAT = [
  { me: false, t: 'Hi Tobi! Thanks for the request.' },
  { me: true, t: 'Your ofe onugbu looks exactly like my grandmother’s.' },
  {
    me: false,
    t: 'Then you have to taste mine. I cook a fresh pot every Sunday.',
  },
  {
    me: true,
    t: 'I’m hosting five friends on Saturday. Could you cook for us?',
  },
  {
    me: false,
    t: 'Happily. Send me a booking request and tell me about any allergies.',
  },
]

export const DECO = [
  { k: 'jollof' as DishKind, s: 380, x: 76, y: 30, d: 1.2 },
  { k: 'puff' as DishKind, s: 170, x: 6, y: 86, d: 0.6 },
  { k: 'suya' as DishKind, s: 220, x: 96, y: 88, d: 0.9 },
  { k: 'zobo' as DishKind, s: 110, x: 46, y: 12, d: 0.4 },
  { k: 'pepper' as DishKind, s: 150, x: 54, y: 94, d: 1.5 },
]
export const LEAVES = [
  { c: '#2F6A43', x: 40, y: 80, d: 0.5 },
  { c: '#4B8B57', x: 37, y: 9, d: 0.8 },
]

export const GHOSTS = [
  { n: 'Kemi', t: 'Food lover · jollof', x: 54, y: 24, i: 2 },
  { n: 'Chidi', t: 'Home cook · pepper soup', x: 87, y: 64, i: 3 },
  { n: 'Bisi', t: 'Food lover · Yaba', x: 58, y: 76, i: 4 },
]

export const RINGS: Array<[number, number, number]> = [
  [12, 30, 520],
  [88, 70, 640],
  [70, 8, 300],
]

export const TABLE = [
  { k: 'soup' as DishKind, x: 50, y: 50, s: 46, hero: true },
  {
    k: 'jollof' as DishKind,
    x: 17,
    y: 26,
    s: 34,
    who: 'Kemi',
    what: 'jollof & dodo',
  },
  { k: 'suya' as DishKind, x: 84, y: 28, s: 30, who: 'Tunde', what: 'suya' },
  {
    k: 'puff' as DishKind,
    x: 13,
    y: 78,
    s: 26,
    who: 'Ifeoma',
    what: 'puff-puff',
  },
  {
    k: 'pepper' as DishKind,
    x: 86,
    y: 79,
    s: 30,
    who: 'Chidi',
    what: 'goat pepper soup',
  },
  { k: 'zobo' as DishKind, x: 33, y: 88, s: 13 },
  { k: 'zobo' as DishKind, x: 66, y: 12, s: 11 },
]

export const HEART_DOTS = 56
export const HEART_DISHES: DishKind[] = [
  'jollof',
  'soup',
  'suya',
  'puff',
  'pepper',
]
export const HEART_LETTERS = 'TAKICBFOEZ'

export const CHAPTERS: Array<[string, string]> = [
  ['hero', 'Start'],
  ['discover', 'Discover'],
  ['table', 'The table'],
  ['match', 'Match'],
  ['chat', 'Chat'],
  ['plan', 'Plan'],
  ['join', 'Join'],
]

// ---------- the people behind the plates ----------
export const PEOPLE = [
  {
    img: 'cook-soups',
    alt: 'Home cook beside a pot of soup and pounded yam',
    title: 'Soups and swallow',
    line: 'Ofe onugbu, egusi, pounded yam',
    role: 'Home cook',
    dish: 'soup' as DishKind,
  },
  {
    img: 'cook-suya',
    alt: 'Cook grilling suya over charcoal',
    title: 'Fire and suya',
    line: 'Weekend grills, yaji spice',
    role: 'Home cook',
    dish: 'suya' as DishKind,
  },
  {
    img: 'cook-jollof',
    alt: 'Home cook holding a tray of jollof rice and plantain',
    title: 'Party jollof',
    line: 'Jollof and dodo for celebrations',
    role: 'Home cook',
    dish: 'jollof' as DishKind,
  },
  {
    img: 'chef-private',
    alt: 'Private chef presenting a plated dish',
    title: 'Dinner at home',
    line: 'Plated menus for gatherings',
    role: 'Professional chef',
    dish: 'pepper' as DishKind,
  },
]

// ---------- food lovers ----------
export const LOVER_STEPS = [
  {
    tag: 'Discover',
    title: 'Find cooks through their food',
    copy: 'Browse home cooks and food lovers near you. Every profile leads with what they cook and love to eat.',
    dish: 'jollof' as DishKind,
  },
  {
    tag: 'Connect',
    title: 'Match, then chat',
    copy: 'Like a profile to send a match request. When they accept, the chat opens so you can talk dishes, dates and allergies.',
    dish: 'soup' as DishKind,
  },
  {
    tag: 'Book',
    title: 'Send a booking request',
    copy: 'Choose how you want it and how many guests are coming. You see the full price before you send.',
    dish: 'suya' as DishKind,
  },
  {
    tag: 'Enjoy',
    title: 'The cook confirms',
    copy: 'A verified cook accepts or declines your request. Keep chatting in the app as the day gets closer.',
    dish: 'pepper' as DishKind,
  },
]

// ---------- hero headlines (rotate every 5 s; the first is the static / screen-reader heading) ----------
export const HEADLINES = [
  'Find love over a real home-cooked meal.',
  'Love cooking? Turn your favourite dishes into income.',
  'Professional chef? Unlock more ways to earn through private bookings.',
  'Planning a birthday or dinner party? Hire a chef.',
  'Discover authentic home-cooked meals near you.',
  'Meet, match and connect with people who share your love for food.',
] as const

// The first sentence explains the platform on its own; small screens show only that one.
export const HERO_COPY = [
  'Food4Love connects food lovers with home cooks and professional chefs near you.',
  'Discover people through the food they love, match and chat, then book a meal cooked at your place, delivered or ready to collect.',
] as const

// Shown only while the site is in pre-launch.
export const PRELAUNCH_FAQ = {
  q: 'Is Food4Love open yet?',
  a: 'Not yet. We’re getting ready to launch. Join the waitlist on this page for launch news. Joining the list doesn’t create an account.',
}

// ---------- FAQ ----------
export const FAQ = [
  {
    q: 'What is Food4Love?',
    a: 'Food4Love connects food lovers with home cooks and professional chefs nearby. You discover people through the food they cook and love, match, chat, and then plan a meal together.',
  },
  {
    q: 'How do I book a cook?',
    a: 'Match with the cook and agree the details in chat. Then send a booking request with the date, number of guests, how you want the food and any allergies. The cook accepts or declines.',
  },
  {
    q: 'Can the cook come to my home?',
    a: 'Yes, if the cook offers it. Each booking is one of three options: the cook cooks at your place, the cook delivers (cooks arrange their own delivery), or you collect it.',
  },
  {
    q: 'How are cooks verified?',
    a: 'Before a cook can accept bookings, they submit a valid ID (NIN, BVN, passport or driver’s licence) and a short face video, which our team reviews. A Verified badge confirms identity. It does not mean we have inspected a kitchen or tested food.',
  },
  {
    q: 'Do I need culinary qualifications to cook on Food4Love?',
    a: 'No. Home cooks don’t need professional training: if people love your cooking, you can share it. Professional chefs can describe their training and experience on their profile. Food4Love verifies identity, not culinary qualifications, so never claim a certification you don’t hold.',
  },
  {
    q: 'Can professional chefs join?',
    a: 'Yes. Chefs join through the same cook sign-up and complete the same identity verification. They can then take booking requests for private dinners, celebrations and events.',
  },
  {
    q: 'How do cooks get paid?',
    a: 'Bookings are paid through Food4Love, and cooks earn from the bookings they accept and complete. Earnings depend on your prices and the requests you take on. The platform fee and payout timing will be published before launch.',
  },
  {
    q: 'What if something goes wrong?',
    a: 'Use the Report button on any profile, post or message, or contact support in the app. You can report someone without them knowing.',
  },
]

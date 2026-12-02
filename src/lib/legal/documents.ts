// FOOD4LOVE LEGAL DOCUMENTS. NOT LEGAL ADVICE.
//
// Written from what the application actually does (verified in the code on 2026-12-01),
// for an early-stage, invitation-only marketplace. Commercial terms that the founders have
// not fixed (fees, wallet, referral rewards, cancellation and refund rules) are described as
// they work today and are NOT promised as permanent policy.
//
// A document is shown publicly only when ALL of these are true (see effectiveLegalVisibility):
//   1. the founders approved its final wording: `approved: true` plus an `effective` date,
//      set in a reviewed commit (never by anyone else's say-so);
//   2. it contains no [BRACKETED PLACEHOLDER] (a missing fact keeps it held);
//   3. the deployment lists it in LEGAL_PAGES_PUBLISHED (a comma list of slugs, or "true" for all).
// Points that need qualified legal review are listed in each document's `decisions`; they are
// shown to reviewers on draft pages and never on a published page.
//
// No imports on purpose: unit-tested with `node --test`.

// The registered office is a director's home and this repository is public, so it is read from the
// deployment's environment (LEGAL_REGISTERED_ADDRESS) instead of being written here. While the variable
// is unset the placeholder below keeps every document that mentions it from being published.
const registeredAddress = (
  (typeof process !== 'undefined'
    ? process.env?.LEGAL_REGISTERED_ADDRESS
    : '') ?? ''
).trim()

// One shared mailbox for legal notices, privacy requests, safety reports, complaints and takedowns.
// It must be able to RECEIVE mail before any page goes live. food4love.app had no MX record on 2026-12-02,
// so contact@food4love.app could not receive mail; the founders' shared Gmail inbox is used for now.
// When contact@food4love.app can receive mail, set LEGAL_CONTACT_EMAIL=contact@food4love.app in the deployment.
const TEMPORARY_CONTACT_EMAIL = 'getfood4love@gmail.com'
const configuredContact = (
  (typeof process !== 'undefined' ? process.env?.LEGAL_CONTACT_EMAIL : '') ?? ''
).trim()
const CONTACT_EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(configuredContact)
  ? configuredContact
  : TEMPORARY_CONTACT_EMAIL

export const LEGAL = {
  product: 'Food4Love',
  // From the CAC Certificate of Incorporation (supplied by the founders).
  company: 'FOOD4LOVE TECHNOLOGIES LIMITED',
  tradingName: 'Food4Love',
  rcNumber: 'RC 9978467',
  website: 'www.food4love.app',
  address:
    registeredAddress ||
    '[REGISTERED OFFICE ADDRESS: SET LEGAL_REGISTERED_ADDRESS IN THE DEPLOYMENT]',
  legalEmail: CONTACT_EMAIL,
  privacyEmail: CONTACT_EMAIL,
  safetyEmail: CONTACT_EMAIL,
  jurisdiction: 'the laws of the Federal Republic of Nigeria',
  // Must equal MINIMUM_AGE in src/lib/ageGate.ts (a test checks this).
  minimumAge: 18,
} as const

export interface LegalSection {
  id: string
  heading: string
  // A line starting with "- " is a bullet; every other line is a paragraph.
  body: string[]
}

export interface LegalDocument {
  slug: string
  title: string
  summary: string
  sections: LegalSection[]
  // Points for the founders or qualified legal counsel. Shown on draft pages only.
  decisions: string[]
  // Document version shown to readers.
  version: string
  // The founders approved this exact wording. Never set without that approval.
  approved: boolean
  // Date the approved wording takes effect (YYYY-MM-DD). Empty until approved.
  effective: string
}

const L = LEGAL

const terms: LegalDocument = {
  slug: 'terms',
  title: 'Terms of Service',
  summary:
    'The rules for using Food4Love once accounts open, and what Food4Love is and is not responsible for.',
  version: '1.0',
  approved: false,
  effective: '',
  decisions: [
    'COUNSEL: the limits of liability in section 16 and whether a monetary cap should be added (none is stated), and whether the exclusions are enforceable against Nigerian consumers.',
    'COUNSEL: governing law and courts (section 19 says the laws and courts of Nigeria, as the founders intend) and any consumer rights that cannot be excluded.',
    'COUNSEL: whether Food4Love is purely an introducer or, because it takes payment, also a payment collection agent, and what that means for sales, tax and consumer rules.',
    'FOUNDERS (later): delivery and service fees, wallet and referral rules, cancellation and refund rules. Today these are described only as they work now, with no figures promised.',
    'FOUNDERS: whether to prohibit, rather than discourage, payments outside the app (section 10 currently discourages them).',
    'FOUNDERS: the appeal process for suspensions (section 13 promises a review, no timetable).',
    'GATE: the shared mailbox shown on this page must be able to receive mail (today the founders’ Gmail inbox, because contact@food4love.app has no mail-receiving record), and LEGAL_REGISTERED_ADDRESS must be set, before this page is published.',
  ],
  sections: [
    {
      id: 'about',
      heading: '1. About these terms',
      body: [
        `${L.product} is operated by ${L.company}, a private company limited by shares incorporated in Nigeria (${L.rcNumber}), whose registered office is ${L.address} (“we”, “us”). Website: ${L.website}.`,
        'Food4Love is in a pre-launch stage. Joining the public waitlist does not create a Food4Love account and does not make you a member. These terms apply to you once you create an account after launch. If you only join the waitlist, our Privacy Policy and Email Consent page apply to you.',
        'By creating an account you agree to these terms and confirm that you have read our Privacy Policy.',
      ],
    },
    {
      id: 'what',
      heading: '2. What Food4Love is',
      body: [
        'Food4Love is a digital marketplace where food lovers and independent home cooks, private chefs and professional chefs can discover each other, match, message, and arrange food preparation or related services.',
        'We introduce members to each other and provide tools for matching, messaging, bookings and payments. Cooks are independent: they are not our employees, agents or partners. Unless we say otherwise in writing, the agreement for food or a service is between the food lover and the cook, and we are not a party to it.',
        'Food4Love is currently being tested with a limited group of invited members. Features, fees and rules may change as we move towards a wider launch.',
        'We do not prepare food. We do not operate a delivery fleet. We do not guarantee the quality, safety, availability, timing or price of any food or service offered by a member, and we do not guarantee that a cook will accept a booking.',
        'Features described in the app may not all be available at the same time or in every city.',
      ],
    },
    {
      id: 'eligibility',
      heading: '3. Who can use Food4Love',
      body: [
        `You must be at least ${L.minimumAge} years old. Food4Love is for adults only. When you first use the app you are asked to confirm your age; we do not ask for your date of birth or an identity document for this.`,
        'You must give accurate information, keep one account only, and not use another person’s account or identity.',
        'We may refuse, suspend or close an account that breaks these terms or the Community Guidelines, or where we reasonably believe it is needed to keep members safe.',
      ],
    },
    {
      id: 'account',
      heading: '4. Your account',
      body: [
        'Keep your login details private. You are responsible for activity on your account. Tell us promptly if you think someone else has accessed it.',
        'You can change your profile and notification choices in Settings. To close your account or ask for your data to be deleted, contact us at the address in section 21 (self-service deletion is not available yet).',
      ],
    },
    {
      id: 'cooks',
      heading: '5. Cooks and chefs',
      body: [
        'If you offer food or services, you are responsible for:',
        '- preparing, storing, packaging and handling food safely and hygienically, and obtaining any licences, registrations or permits the law requires where you operate;',
        '- describing your food accurately, including ingredients and allergens;',
        '- honouring bookings you confirm, or cancelling in good time;',
        '- paying any tax that applies to your earnings.',
        'A “Verified” badge means a cook completed our identity-verification process (an identity document, an ID number and a short video, reviewed by our team). It does not mean that we have inspected a kitchen, tested food, checked qualifications or hygiene standards, or insured the cook. Not every cook is verified.',
      ],
    },
    {
      id: 'food-lovers',
      heading: '6. Food lovers',
      body: [
        'You are responsible for giving accurate information about your booking, including the address where a service is to take place, the number of guests, and any allergy or dietary needs.',
        'You must treat cooks and other members with respect and pay for confirmed services.',
      ],
    },
    {
      id: 'allergies',
      heading: '7. Food allergies and dietary needs',
      body: [
        'Tell the cook about every allergy and dietary need before you book, and ask how the food will be prepared. We do not check ingredients, kitchens or allergen controls, and we cannot promise that any food is free from an allergen.',
        'If you have a serious allergy, take your own medical advice and decide whether the food is safe for you. In an emergency, contact your local emergency services.',
      ],
    },
    {
      id: 'meeting',
      heading: '8. Matching, messaging and meeting in person',
      body: [
        'Members can like each other; when both like each other they match and can message. Other members can see the profile details you choose to share and, if you turn on discovery, an approximate area on the map.',
        'People you meet may not be who they say they are. Follow our User Safety and Reporting Guidelines. You are responsible for your own decisions about whom to talk to and meet.',
      ],
    },
    {
      id: 'bookings',
      heading: '9. Bookings, prices and payments',
      body: [
        'A cook sets prices and confirms a booking before payment is requested. The amount to pay is the agreed amount shown to you before you pay. Payments are made in Naira through our payment provider, Paystack, which processes your card or bank details. We do not store full card numbers.',
        'A delivery fee, a service fee or another charge may apply to a booking. Any charge is shown to you, in Naira, before you confirm and pay, and you are only charged the amount shown. We may change our fees or introduce new ones; a change applies to bookings made after it takes effect, not to a booking you have already confirmed.',
        'Cancellations and refunds are described in our Refunds, Cancellations and Subscriptions page. A refund is not always guaranteed, and nothing there limits rights you have under consumer-protection law.',
        'The app also includes a wallet and referral credit. How they work today is described in our Refunds, Cancellations and Subscriptions page; the rules for a particular top-up, credit or withdrawal are the ones shown when you use it. These features are still being tested and may be changed, paused or removed.',
      ],
    },
    {
      id: 'delivery',
      heading: '10. Delivery and private arrangements',
      body: [
        'Food4Love does not deliver food. Where delivery or collection is arranged, it is arranged between the members involved, and the member who arranges it is responsible for it.',
        'We discourage arranging or making payments outside Food4Love. If you pay or are paid outside the app, we cannot verify the payment, help you recover it or treat it as a payment for a booking, and you do so at your own risk. Members who agree something outside the app do so at their own risk.',
      ],
    },
    {
      id: 'content',
      heading: '11. Content you share',
      body: [
        'You keep ownership of the photos, videos, posts, stories and text you share. You give us a licence to store, display, adapt for display (for example resize) and share that content on Food4Love so that the service works, for as long as it is on the service.',
        'You must have the right to share what you post. Our Content Policy and Copyright and Takedown Policy explain what is allowed and how to report problems.',
      ],
    },
    {
      id: 'conduct',
      heading: '12. Acceptable use',
      body: [
        'Follow our Community Guidelines. Do not harass, threaten, defraud or impersonate anyone, post unlawful content, collect other members’ data, interfere with the service, or use it to send spam.',
      ],
    },
    {
      id: 'moderation',
      heading: '13. Reports, moderation and suspension',
      body: [
        'Members can report profiles, posts, stories, messages and specials. We review reports and may remove content, limit features, suspend or close accounts, and pass information to the authorities where the law requires or allows.',
        `If you think your account was suspended or your content was removed by mistake, email ${L.legalEmail} with your account name and an explanation. We will review what you send and tell you the outcome.`,
      ],
    },
    {
      id: 'ip',
      heading: '14. Our intellectual property',
      body: [
        'The Food4Love name, logo, design and software belong to us or our licensors. You may not copy or reuse them without permission.',
      ],
    },
    {
      id: 'third',
      heading: '15. Third-party services',
      body: [
        'Food4Love uses services from others, including payment processing, email delivery, map tiles and hosting. They have their own terms, and we are not responsible for them.',
      ],
    },
    {
      id: 'liability',
      heading: '16. Disclaimers and limits of liability',
      body: [
        'The service is provided “as is” and “as available” to the extent the law allows. Members, not Food4Love, are responsible for the food and services they provide and for what they do offline.',
        'To the extent the law allows, we are not liable for loss that was not reasonably foreseeable, for indirect or consequential loss, or for the acts or omissions of members, including the food or services a cook provides.',
        'Nothing in these terms excludes or limits liability that cannot lawfully be excluded or limited, including liability for death or personal injury caused by our negligence, for fraud, or any right you have as a consumer under the law that applies to you.',
      ],
    },
    {
      id: 'changes',
      heading: '17. Changes to these terms',
      body: [
        'We may update these terms. If a change is important we will tell you in the app or by email before it takes effect. If you keep using Food4Love after the change, you accept it.',
      ],
    },
    {
      id: 'ending',
      heading: '18. Ending your use',
      body: [
        'You can stop using Food4Love at any time and ask us to close your account. We may keep some information where the law requires or for safety and fraud prevention, as explained in the Privacy Policy.',
      ],
    },
    {
      id: 'law',
      heading: '19. Governing law and disputes',
      body: [
        `These terms, and any dispute about them or the service, are governed by ${L.jurisdiction}, and the courts of Nigeria have jurisdiction. This does not limit any right you have as a consumer to rely on mandatory rules of the law that applies to you.`,
      ],
    },
    {
      id: 'complaints',
      heading: '20. Complaints',
      body: [
        `Contact us first at ${L.legalEmail}. We will acknowledge your complaint, look into it and tell you the outcome.`,
        'If you are not satisfied, you may be able to complain to the Federal Competition and Consumer Protection Commission (FCCPC) about a consumer issue, or to the Nigeria Data Protection Commission (NDPC) about how your personal information is handled.',
      ],
    },
    {
      id: 'contact',
      heading: '21. Contact',
      body: [
        `${L.company} (${L.rcNumber}), ${L.address}. Email: ${L.legalEmail}.`,
      ],
    },
  ],
}

const privacy: LegalDocument = {
  slug: 'privacy',
  title: 'Privacy Policy',
  summary:
    'What personal information Food4Love collects, why, who sees it, how long we keep it, and your choices.',
  version: '1.0',
  // Approved by the founder on 2026-12-02, subject to the accuracy corrections that this commit contains.
  // Qualified legal review is still outstanding: see `decisions` below (shown on draft pages only).
  approved: true,
  effective: '2026-12-02',
  decisions: [
    'COUNSEL: registration with the Nigeria Data Protection Commission (NDPC) and any data-protection compliance filings or officer the NDPA requires for Food4Love’s size and data.',
    'COUNSEL: confirm the lawful basis stated for each purpose (section 3), the cross-border transfer safeguards (section 6), and that processing identity-document images, ID numbers and face videos is handled as the NDPA requires for sensitive data.',
    'FOUNDERS + COUNSEL: fixed retention periods for accounts, messages, bookings, payments, reports and verification files (section 7 says plainly that most have none yet) and whether ID numbers and face videos should be deleted after review.',
    'FOUNDERS: self-service account deletion does not exist; deletion is by email request (section 8).',
    'FOUNDERS + COUNSEL: the text says the software can use Google Gemini, Groq and xAI, in that order, whichever are switched on (verified in the code). Once the providers in use are confirmed, name only those, and check each provider’s retention and training terms.',
    'GATE: the 400-day deletion of analytics records stated in section 7 is only true once the analytics-only scheduled deletion is switched on (separate approval). It covers visit and page-activity records only; it does not touch presence, operational or email records, and section 7 says so. Do not publish before that.',
    'GATE: the shared mailbox shown on this page must be able to receive mail (today the founders’ Gmail inbox, because contact@food4love.app has no mail-receiving record), and LEGAL_REGISTERED_ADDRESS must be set, before this page is published.',
    'COUNSEL: whether UK/EU or US privacy laws apply, based on who actually uses the service (today the text is written for Nigeria).',
  ],
  sections: [
    {
      id: 'who',
      heading: '1. Who we are',
      body: [
        `${L.company} (${L.rcNumber}), trading as ${L.tradingName} (“Food4Love”, “we”), decides how your personal information is used (the “controller”). Registered office: ${L.address}. Privacy contact: ${L.privacyEmail}.`,
        'This policy follows the Nigeria Data Protection Act 2023 and is written for people in Nigeria. If you are in another country, the law there may give you additional rights.',
        'Food4Love is in a pre-launch stage and is being tested with a limited group of invited members. The public waitlist does not create an account. Features and practices described below may change as we move towards a wider launch, and we will update this policy when they do.',
      ],
    },
    {
      id: 'collect',
      heading: '2. What we collect',
      body: [
        'Waitlist: your email address, whether you are a food lover or a cook, whether you ticked the box for launch updates and when, and a private unsubscribe code. We send you one confirmation email.',
        'Account and profile: your name, email address, phone number if you give one, password (handled by our authentication service; we do not see it), role, profile photos, bio, location text you type, cuisines, prices, and the choices you set in Settings.',
        'Cook verification (cooks only): an identity document image or PDF, the ID type and number you enter (for example NIN, BVN, passport or driver’s licence), and a short video of your face. The files are stored in private storage and reviewed by our own authorised staff. We do not use an outside identity-verification service and we do not check these details against any government database.',
        'Activity: likes and passes, matches, messages, notifications, stories, posts, reviews, bookings, reports you make or receive, and support conversations.',
        'Payments: payment references, amounts and status. Card and bank details are entered with our payment provider, Paystack; we do not store full card numbers.',
        'Location: we do not collect your device location unless you turn on discovery. If you press “locate me” on the map, your device position is used on your device to centre the map, and the map then asks our server for the members inside the area on screen. We therefore receive that map area (centred on you) but we do not save it in our database. If you turn on discovery, your device sends its position once, over an encrypted connection, to a database function that rounds it to the centre of a square of about 2 km and saves only that rounded area. Our database does not save your exact position. A booking address is shared with the cook you book.',
        'Technical: sign-in cookies, notification settings if you turn on notifications (see section 12), and the visitor statistics described in section 11, which are collected only if you accept analytics. The visit statistics do not include your IP address. When you send a message through our contact form, we keep a scrambled (hashed) form of your connection address, only to limit repeated messages; it is cleared out automatically over time. Our hosting provider (Vercel) and our database and sign-in provider (Supabase) keep standard server and security logs, and their sign-in records include IP addresses, to run and protect the service.',
        'AI features: text you type into an AI feature, and the profile details that feature needs (for example your name, general location and cuisines for a bio suggestion, a taste description for matching, or your conversation with the Chef Chi assistant), is sent to an AI provider to produce the reply.',
      ],
    },
    {
      id: 'why',
      heading: '3. Why we use it',
      body: [
        '- to run your account, show your profile, match you with others and deliver messages (contract);',
        '- to take and confirm payments and handle refunds and disputes (contract and legal obligations);',
        '- to verify cooks, keep members safe, prevent fraud and enforce our rules (legitimate interests, legal obligations);',
        '- to send you the launch updates or product emails you chose to receive (consent), and service emails such as confirmations (contract);',
        '- to understand how the site is used, only if you accept analytics (consent);',
        '- to improve and secure the service (legitimate interests).',
        'These are the lawful bases recognised by the Nigeria Data Protection Act 2023: your consent, performing a contract with you, meeting a legal obligation, and our legitimate interests where they do not override your rights. Where we rely on consent you can withdraw it at any time.',
      ],
    },
    {
      id: 'map',
      heading: '4. The discovery map',
      body: [
        'Discovery is off for everyone until you switch it on in Settings. If you do, other adult members can see your photo, name, short bio, interests and general area on the map. The point shown is placed inside that rounded area of about 2 km, not at your exact position.',
        'You can switch it off at any time; the saved area is deleted straight away.',
      ],
    },
    {
      id: 'share',
      heading: '5. Who sees your information',
      body: [
        'Other members see the profile details you choose to share. Matched members can message you. Cooks see a booking’s details, including the service address.',
        'Our staff can access information where needed to run the service, answer support requests, review reports and safety concerns, and meet legal duties. We do not routinely read private messages.',
        'Service providers that process data for us: Supabase (database, sign-in and file storage), Vercel (hosting), Resend (email), Paystack (payments), OpenStreetMap (map tiles; your browser contacts their servers and they receive your IP address when you open the map), the push-notification services run by your browser or device maker (if you turn on notifications), and AI providers for AI features. Our software can use Google (Gemini), Groq and xAI; it tries them in that order, using only the ones we have switched on, and sends your text to the first that answers.',
        'On the discovery screen, sample food photos may be loaded from Unsplash when there are no member profiles to show; Unsplash then receives your IP address.',
        'We do not sell your personal information and we do not share it with advertisers. We may share information with the police or other authorities where the law requires or allows.',
      ],
    },
    {
      id: 'transfers',
      heading: '6. Sending data abroad',
      body: [
        'Our database, sign-in records and file storage are hosted by Supabase in Ireland. Our other providers (hosting, email, payments, AI, map tiles and push notifications) may process data in other countries, and we do not control exactly where. We choose providers that publish their own data-protection terms, but we have not independently audited them, and our arrangements for sending data abroad have not yet been reviewed by a lawyer. We will update this section when that review is done.',
      ],
    },
    {
      id: 'keep',
      heading: '7. How long we keep it',
      body: [
        'Analytics: visit, page-view and activity records are deleted after 400 days. Daily totals of visitors that contain no identifiers are kept as statistics.',
        'Stories: a story stops being shown to other members 24 hours after it is posted. It is not deleted automatically. The story entry stays in our database, and the photo or video file stays in our file storage, until it is deleted. A cook can delete a story entry, but doing so does not remove the uploaded file, so ask us to delete a file if you want it gone. Cooks can also save a story as a permanent post, which stays visible until it is deleted. We have not set a fixed deletion period for stories or their files.',
        'Not covered by the 400-day deletion: the “last active” record described in section 11 (one record per member, replaced each time you are active, and deleted when your account is deleted), technical error logs, and email delivery records (for example delivered or bounced). We have not set a fixed deletion period for these.',
        'Accounts, messages, bookings, payments, reports and verification records: we have not yet set a fixed period for each kind of record, and most are not deleted automatically. We keep them while your account is active and afterwards for as long as we need them for the purposes in this policy, for example to resolve disputes, prevent fraud and abuse, and meet legal, tax and accounting duties. We plan to set fixed periods as the service grows; when we do, we will update this policy.',
        'Verification files (identity document images, ID numbers and face videos) are kept in private storage, can be opened only by authorised staff reviewing verification, and are kept for as long as needed for verification, safety and fraud prevention. You can ask us to delete your information at any time (see section 8); we may keep what the law requires us to keep.',
      ],
    },
    {
      id: 'rights',
      heading: '8. Your rights',
      body: [
        'You can ask to see the information we hold about you, correct it, delete it, restrict or object to some uses, withdraw consent, and receive a copy in a common format. You can complain to the Nigeria Data Protection Commission.',
        `Email ${L.privacyEmail}. We will check who you are and reply as soon as we reasonably can, and in any event within the time the law requires. Self-service account deletion is not available yet, so deletion is handled by request.`,
        'You can unsubscribe from any marketing email using its link, and change email and notification choices in Settings.',
      ],
    },
    {
      id: 'security',
      heading: '9. Keeping information safe',
      body: [
        'We limit who can read each kind of data, keep verification files private with short-lived access links (about five minutes), and use encrypted connections. Profile photos, story photos and videos, and other pictures you upload to your profile are different: they are stored in public file storage, so anyone who has a file’s direct web address can open it, even after the app has stopped showing it, until the file is deleted. No system is perfectly secure, so we cannot promise absolute security.',
      ],
    },
    {
      id: 'children',
      heading: '10. Children',
      body: [
        `Food4Love is for adults aged ${L.minimumAge} and over. We do not knowingly accept accounts from children. If you think a child has an account, tell us at ${L.safetyEmail} and we will act.`,
      ],
    },
    {
      id: 'cookies',
      heading: '11. Cookies and visitor statistics (analytics)',
      body: [
        'Analytics are optional. No visit statistics are collected, and no analytics identifiers are stored on your device, until you press Accept on the banner. A browser “Global Privacy Control” signal is treated as a refusal. This does not mean the site stores nothing at all: sign-in cookies, your saved display choices and the technical logs described in section 2 are separate, and our Cookie Policy lists everything stored on your device.',
        'If you accept, we record how the site is used: a random visitor ID and a session ID kept in your browser (the visitor ID for up to about 13 months; a new session starts after 30 minutes of inactivity); the pages you view (the page path only, never the full web address with its query); the website or campaign that brought you; your device type (phone, tablet or desktop); an approximate country and region taken from your connection; and a few key actions, such as joining the waitlist, finishing sign-up or your profile, viewing a cook profile or a story, saving a story, or requesting a booking. While a page is open the app sends a short regular signal so that we can tell a visit is still active.',
        'If you are signed in, we link the visit to your account. Authorised staff see combined figures (for example visitors online now, unique visitors, visits, and new and returning visitors); only staff given the specific permission can see which signed-in members are active. For signed-in members who accept analytics we also keep one “last active” record, holding the time and the page path of your most recent activity; it is replaced each time you are active and is deleted if your account is deleted. We use this to understand, improve and secure Food4Love, not for advertising.',
        'You can change or withdraw your choice at any time using the control on the Cookie Policy page. Withdrawing stops collection and deletes the IDs on your device. Records already collected stay until they are deleted under section 7; if you were signed in, you can ask us to delete the records linked to your account.',
        'We also keep daily totals of unique visitors as plain numbers with no identifiers, so the overall visitor count stays accurate after older detailed records are deleted.',
      ],
    },
    {
      id: 'push',
      heading: '12. Notifications on your device',
      body: [
        'If you turn on notifications, your browser or device gives us a notification address and encryption keys for that device, and we store them with the type of device. We use them only to send you the notifications you chose. Notification messages are relayed by the push service run by your browser or device maker (for example Google, Apple, Mozilla or Microsoft), which can see that a notification was sent to your device. You can turn notifications off in Settings or in your browser.',
      ],
    },
    {
      id: 'ai',
      heading: '13. AI features',
      body: [
        'AI features give suggestions only. They do not decide who you match with or whether your account is suspended. What you type into an AI feature, and the profile details it needs, are sent to the AI provider described in section 5, so do not type sensitive information into them. Our staff may also use an AI provider to help summarise the details of a dispute; a person makes the decision. We have not confirmed how long each AI provider keeps what it receives; please see their own terms.',
      ],
    },
    {
      id: 'changes',
      heading: '14. Changes and contact',
      body: [
        `We will update this policy when our practices change and tell you about important changes. Contact: ${L.privacyEmail}.`,
      ],
    },
  ],
}

const cookies: LegalDocument = {
  slug: 'cookies',
  title: 'Cookie Policy',
  summary:
    'The small files and browser storage Food4Love uses, which are optional, and how to change your choice.',
  version: '1.0',
  // Approved by the founder on 2026-12-02, subject to the accuracy corrections that this commit contains.
  // Qualified legal review is still outstanding: see `decisions` below (shown on draft pages only).
  approved: true,
  effective: '2026-12-02',
  decisions: [
    'GATE: publish this policy and the Privacy Policy before analytics is switched on, and never the other way round.',
    'GATE: the 400-day period in the Privacy Policy is only true once the analytics-only scheduled deletion is switched on (separate approval).',
    'COUNSEL: whether a consent banner is needed for each storage item listed in sections 1 and 2, or whether strictly-necessary items are exempt.',
  ],
  sections: [
    {
      id: 'necessary',
      heading: '1. Needed to run the service',
      body: [
        'When you sign in, our authentication service stores sign-in cookies (names beginning “sb-”) so you stay signed in. These are needed for the service to work and do not need consent.',
      ],
    },
    {
      id: 'preferences',
      heading: '2. Your preferences on your device',
      body: [
        'Your device’s local storage keeps choices that make the app work the way you left it: your theme and display choices, which app tips and install suggestions you have dismissed, your progress through the welcome tour, and your saved conversation with the Chef Chi assistant. If you turn on notifications, it also keeps an identifier for that device and your notification settings. These stay on your device; they are not advertising identifiers.',
      ],
    },
    {
      id: 'analytics',
      heading: '3. Analytics (optional, off until you accept)',
      body: [
        'The first time you visit, a banner asks whether you accept analytics. No analytics identifiers are stored on your device and no visit statistics are sent until you press Accept. If you decline, we remember only your “no” on your device. The items in sections 1 and 2 are separate from analytics and are stored as described there.',
        'If you accept, we store a random visitor ID (kept for up to about 13 months) and a session ID (a new one starts after 30 minutes of inactivity) in your browser’s local storage. We use them to count page views and visits, which page or campaign brought you, your device type, an approximate country and region, and a few key actions such as finishing sign-up or requesting a booking. We send only the page path, never the full address with its query, and the visit statistics do not include your IP address. (Our hosting provider keeps its own server logs, which include IP addresses; see the Privacy Policy.) While a page is open it sends a short regular signal so that we can tell the visit is still active. If you are signed in, the visit is linked to your account so that authorised staff can see which signed-in members are active.',
        'If your browser sends a Global Privacy Control signal, we treat it as “no”. The Privacy Policy explains how long records are kept.',
      ],
    },
    {
      id: 'third',
      heading: '4. Other companies’ services',
      body: [
        'When you open the map, your browser requests map tiles from OpenStreetMap. When you pay, Paystack’s payment window loads from Paystack. When there are no member profiles to show, sample food photos on the discovery screen may load from Unsplash. If you turn on notifications, the push service of your browser or device maker relays them. Those companies receive your IP address and may use their own cookies.',
        'Food4Love does not use advertising cookies, tracking pixels, session-replay tools or social-media tracking, and the site’s fonts are served from our own servers.',
      ],
    },
    {
      id: 'choices',
      heading: '5. Your choices',
      body: [
        'You can change your analytics choice at any time using the control on this page (it can also turn analytics off and delete the IDs from your device), delete cookies and site data in your browser, or turn on Global Privacy Control. Deleting the sign-in cookie signs you out.',
      ],
    },
  ],
}

const community: LegalDocument = {
  slug: 'community-guidelines',
  title: 'Community Guidelines',
  summary: 'How we expect members to treat each other.',
  version: '1.0',
  approved: false,
  effective: '',
  decisions: [
    'FOUNDERS: the enforcement steps and any appeal process (the page says only that we decide what is proportionate, and the Terms promise a review of suspensions).',
  ],
  sections: [
    {
      id: 'respect',
      heading: '1. Be respectful',
      body: [
        'Treat everyone with courtesy. Do not harass, bully, threaten, stalk or demean anyone. Do not use hate speech or discriminate on the basis of ethnicity, religion, gender, sexual orientation, disability or similar characteristics.',
      ],
    },
    {
      id: 'honest',
      heading: '2. Be honest',
      body: [
        'Use your own name and photos. Do not impersonate others, invent credentials, or claim a certification you do not have. Describe your food, ingredients and allergens truthfully.',
      ],
    },
    {
      id: 'consent',
      heading: '3. Adults, consent and privacy',
      body: [
        `Food4Love is for adults aged ${L.minimumAge}+. Do not share other people’s private information, photos or messages without their permission. Do not pressure anyone for personal or financial details or to meet.`,
      ],
    },
    {
      id: 'safe',
      heading: '4. Keep it safe and legal',
      body: [
        'Do not offer or request anything illegal, dangerous or unsafe, including food you know to be unsafe. Do not use Food4Love to promote scams, send spam, or sell unrelated goods.',
      ],
    },
    {
      id: 'report',
      heading: '5. Report problems',
      body: [
        'Use the Report button on a profile, post, story, message or special. See the User Safety and Reporting Guidelines for what happens next.',
      ],
    },
    {
      id: 'enforce',
      heading: '6. What happens if rules are broken',
      body: [
        'We may remove content, give a warning, limit features, suspend or close accounts, and report serious matters to the authorities. We decide what is proportionate in each case.',
      ],
    },
  ],
}

const content: LegalDocument = {
  slug: 'content-policy',
  title: 'User-Generated Content Policy',
  summary: 'What you can post to Food4Love and how we handle content.',
  version: '1.0',
  approved: false,
  effective: '',
  decisions: [
    'FOUNDERS: moderation response times and the appeal process (none are promised in the text).',
    'COUNSEL + FOUNDERS: stories and their files are not deleted automatically and deleting a story does not delete its file (the text says so plainly). Decide a fixed period and a deletion mechanism, and how long reported content may be kept for safety and legal reasons.',
  ],
  sections: [
    {
      id: 'allowed',
      heading: '1. What you can post',
      body: [
        'Photos, videos, stories, posts, bios and messages that are yours to share, relate to Food4Love, and follow our Community Guidelines.',
      ],
    },
    {
      id: 'not-allowed',
      heading: '2. What you cannot post',
      body: [
        '- content that is unlawful, threatening, harassing, hateful or sexually explicit;',
        '- content showing or encouraging harm to people or animals;',
        '- any content that shows or involves a person under 18 in a sexual or romantic context, or that endangers a child;',
        '- other people’s private information, or images of someone without their permission;',
        '- content that infringes someone else’s copyright, trademark or other rights;',
        '- false or misleading claims about food safety, ingredients, credentials or reviews;',
        '- malware, spam or links designed to deceive.',
      ],
    },
    {
      id: 'licence',
      heading: '3. Your rights and our licence',
      body: [
        'You own your content. You allow Food4Love to store and display it as described in our Terms. You promise that you have the right to share it.',
      ],
    },
    {
      id: 'moderate',
      heading: '4. How we review content',
      body: [
        'We rely mainly on reports and may also review content ourselves. We may remove or restrict content that breaks these rules, usually without notice where a person’s safety is at risk. Stories stop being shown after 24 hours but are not deleted automatically; we may keep them, for example for safety and legal reasons, and we have not set a fixed period.',
      ],
    },
    {
      id: 'report',
      heading: '5. Reporting content',
      body: [
        `Use the Report button, or email ${L.safetyEmail}. For copyright complaints, see the Copyright and Takedown Policy.`,
      ],
    },
  ],
}

const copyright: LegalDocument = {
  slug: 'copyright',
  title: 'Copyright and Takedown Policy',
  summary: 'How to tell us that content on Food4Love infringes your copyright.',
  version: '1.0',
  approved: false,
  effective: '',
  decisions: [
    'COUNSEL: how the Nigerian Copyright Act 2022 applies to notices and counter-notices, and whether Food4Love needs a formal notice-and-takedown procedure with fixed time limits.',
    'COUNSEL: whether to register a designated agent under the US DMCA (only relevant if US users or US rights-holders make it necessary).',
    'FOUNDERS: a numeric repeat-infringer threshold (the text says only that repeat infringers may be suspended).',
  ],
  sections: [
    {
      id: 'respect',
      heading: '1. Respecting copyright',
      body: [
        'Only share photos, videos, text and other material that you created or have the right to use. Publishing this policy does not by itself protect any person from a claim.',
      ],
    },
    {
      id: 'notice',
      heading: '2. If you think your work has been copied',
      body: [
        `Send a notice to ${L.safetyEmail}, or use the Report button on the content and write “Copyright” at the start of your message. Include:`,
        '- your name and contact details, and the work you say was copied (with a link or description);',
        '- where the content appears on Food4Love (a link or the member’s name);',
        '- a statement that you believe in good faith that the use is not authorised by the owner, the owner’s agent or the law;',
        '- a statement that the information in your notice is accurate and that you are the owner or authorised to act for the owner;',
        '- your signature (typed is fine).',
        'We may remove or disable access to the content while we look into it, and we may tell the member who posted it.',
      ],
    },
    {
      id: 'counter',
      heading: '3. If your content was removed',
      body: [
        `If you believe your content was removed by mistake, contact ${L.safetyEmail} with the content, why you have the right to use it, and your contact details. We will review what you send, and we may restore the content if the complaint turns out to be unfounded or the person who complained does not follow it up.`,
      ],
    },
    {
      id: 'repeat',
      heading: '4. Repeat infringers',
      body: [
        'We may suspend or close the accounts of members who we reasonably believe repeatedly infringe copyright.',
      ],
    },
    {
      id: 'law',
      heading: '5. Applicable law',
      body: [
        'We handle notices in line with the copyright law of Nigeria. False claims can have legal consequences. This policy is not legal advice and does not limit any right you have under the law.',
      ],
    },
  ],
}

const refunds: LegalDocument = {
  slug: 'refunds',
  title: 'Refunds, Cancellations and Subscriptions',
  summary:
    'How cancellations and refunds work for bookings, and what we say about subscriptions.',
  version: '1.0',
  approved: false,
  effective: '',
  decisions: [
    'FOUNDERS (later, separate discussion): cancellation windows and charges, refund rules for each stage of a booking, how long refunds take, and who decides a refund in a dispute. Today the page states only how things work now and promises no figures, windows or timeframes.',
    'FOUNDERS (later): wallet top-up, withdrawal and refund rules, chef payout rules, and the referral reward amount and conditions. Today the page describes them as testing features shown in the app.',
    'COUNSEL: consumer-protection rights that cannot be excluded or limited, and whether the wording preserves them adequately.',
  ],
  sections: [
    {
      id: 'how',
      heading: '1. How a booking works',
      body: [
        'A food lover sends a request, the cook confirms it and the agreed price, and only then is payment requested. Payments are in Naira through Paystack. While we are testing, online payment may not be available; the app tells you when it is, and nothing is charged before then.',
      ],
    },
    {
      id: 'cancel',
      heading: '2. Cancelling a booking',
      body: [
        'Before a booking is paid, either member can cancel it in the app. A booking that has already been paid cannot be cancelled in the app: contact us at the email address at the end of this page and we will deal with it.',
        'We have not set fixed cancellation windows or cancellation charges yet. If a charge or rule applies to a particular booking, it is shown before you confirm and pay. You should cancel as early as you can and tell the other member.',
      ],
    },
    {
      id: 'refund',
      heading: '3. Refunds',
      body: [
        'A refund is not always guaranteed. If there is a problem with a paid booking, raise a dispute from the booking or contact us. We review the details and decide whether a full, partial or no refund is due.',
        'We have not set fixed refund rules or timeframes yet. Where a refund is approved, we tell you how it will be paid; where it goes back through the payment provider, timing depends on the provider and your bank.',
        'Nothing here limits any right you have under consumer-protection law.',
      ],
    },
    {
      id: 'wallet',
      heading: '4. Wallet credits and referral rewards',
      body: [
        'The wallet and referral credit are features we are still testing, and how they work may change. At present, when a new member signs up using your referral link and confirms their email address, Food4Love adds a referral credit to your wallet; the amount is shown in the app. Each new account can generate one referral reward, and you cannot refer yourself.',
        'The wallet shows your balance and the payment options available to your account; cook accounts keep earned credit until buyer ordering is available to them. Where the app lets you top up, use or withdraw wallet money, the rules for that action are shown when you use it. We have not yet set fixed rules for withdrawing or refunding wallet balances.',
      ],
    },
    {
      id: 'subs',
      heading: '5. Subscriptions',
      body: [
        'Food4Love does not currently offer subscriptions or automatic renewals, and does not charge your payment method on a recurring basis.',
        'If we ever offer one, we will show the price, how often it is charged, when it renews, and how to cancel before you pay, and we will ask for your clear agreement first.',
      ],
    },
    {
      id: 'contact',
      heading: '6. Contact',
      body: [
        `For cancellations, refunds and payment questions email ${L.legalEmail}. Please include your account name and the booking.`,
      ],
    },
  ],
}

const email: LegalDocument = {
  slug: 'email-consent',
  title: 'Marketing and Email Consent',
  summary:
    'Exactly what you are agreeing to when you join the waitlist or tick the updates box, and how to stop.',
  version: '1.0',
  approved: false,
  effective: '',
  decisions: [
    'FOUNDERS: the sender’s registered name and postal address shown in marketing emails (the app refuses to send a campaign until this is configured).',
    'FOUNDERS: whether to add a confirmation step before marketing starts (recommended: the form cannot prove who owns an address).',
  ],
  sections: [
    {
      id: 'waitlist',
      heading: '1. Joining the waitlist',
      body: [
        'Joining the waitlist adds your email address to our launch list. It does not create a Food4Love account.',
        'We send one confirmation email so you know your signup worked. That email is a service message, not marketing.',
      ],
    },
    {
      id: 'marketing',
      heading: '2. Launch updates and offers (optional)',
      body: [
        'We only send launch news, product updates or early-member offers if you tick the box asking for them. The box is never ticked for you. We do not subscribe anyone to marketing simply because they joined the waitlist.',
        'Every marketing email has an unsubscribe link, and your email app may show an unsubscribe button. Unsubscribing is one click and takes effect straight away.',
      ],
    },
    {
      id: 'stop',
      heading: '3. Stopping emails',
      body: [
        'Once you unsubscribe, we stop sending marketing to that address. Submitting the waitlist form again does not turn marketing back on. If an email to you bounces permanently or is reported as spam, we stop marketing to that address.',
      ],
    },
    {
      id: 'members',
      heading: '4. Members',
      body: [
        'After you have an account you can turn product updates on or off in Settings. Account and booking emails are service messages and are sent regardless.',
      ],
    },
    {
      id: 'data',
      heading: '5. What we keep',
      body: [
        'We keep your address, whether you agreed to updates and when, and whether you unsubscribed, so that we can honour your choice. See the Privacy Policy.',
        `Questions: ${L.privacyEmail}.`,
      ],
    },
  ],
}

const safety: LegalDocument = {
  slug: 'safety',
  title: 'User Safety and Reporting Guidelines',
  summary: 'How to stay safe, and how to report a problem.',
  version: '1.0',
  approved: false,
  effective: '',
  decisions: [
    'FOUNDERS: review times and escalation routes for reports (none are promised in the text).',
    'FOUNDERS: whether to publish national or local emergency numbers (only after they are verified).',
    'GATE: the shared mailbox shown on this page must be able to receive mail before any safety or takedown page is published.',
  ],
  sections: [
    {
      id: 'limits',
      heading: '1. What we can and cannot do',
      body: [
        'Food4Love is for adults. We review cook identity documents, but a “Verified” badge does not mean we have inspected a kitchen, tested food, or checked qualifications, and not every cook is verified. We cannot guarantee anyone’s identity, intentions or food.',
      ],
    },
    {
      id: 'meeting',
      heading: '2. Meeting in person',
      body: [
        '- Chat in the app first and keep conversations on Food4Love where we can help.',
        '- For a first meeting, choose a public place and tell someone you trust where you are going.',
        '- Do not share your bank details, passwords or one-time codes with anyone.',
        '- Be careful about sharing your home address until you are comfortable. If a cook will come to your home, tell someone and trust your instincts.',
        '- Pay through the app where possible. Be cautious of anyone asking you to pay outside it.',
      ],
    },
    {
      id: 'food',
      heading: '3. Food safety and allergies',
      body: [
        'Tell the cook about allergies before you book and ask how the food is prepared. Check that food is stored and served safely. If you feel unwell after eating, seek medical help and report it to us.',
      ],
    },
    {
      id: 'report',
      heading: '4. How to report',
      body: [
        `Use the Report button on a profile, post, story, message or special, or email ${L.safetyEmail}. Tell us what happened and where. You can report without the other member knowing.`,
        'We review reports and may remove content, suspend accounts and, where the law requires or allows, pass information to the authorities. We cannot always tell you the outcome.',
      ],
    },
    {
      id: 'emergency',
      heading: '5. Emergencies',
      body: [
        'If you or someone else is in danger, contact your local emergency services first. Food4Love is not an emergency service.',
      ],
    },
    {
      id: 'children',
      heading: '6. Children',
      body: [
        `Food4Love is only for people aged ${L.minimumAge} and over. If you believe a child is using it, or you see content that endangers a child, report it immediately at ${L.safetyEmail}.`,
      ],
    },
  ],
}

export const LEGAL_DOCUMENTS: LegalDocument[] = [
  terms,
  privacy,
  cookies,
  community,
  content,
  copyright,
  refunds,
  email,
  safety,
]

export function findLegalDocument(slug: string): LegalDocument | null {
  return LEGAL_DOCUMENTS.find((d) => d.slug === slug) ?? null
}

// Splits text so bracketed placeholders can be highlighted for reviewers.
export function splitPlaceholders(
  text: string,
): { text: string; placeholder: boolean }[] {
  const parts: { text: string; placeholder: boolean }[] = []
  const re = /\[[^\]]+\]/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (m.index > last)
      parts.push({ text: text.slice(last, m.index), placeholder: false })
    parts.push({ text: m[0], placeholder: true })
    last = m.index + m[0].length
  }
  if (last < text.length)
    parts.push({ text: text.slice(last), placeholder: false })
  return parts
}

// Who may see the pages. A merge to the main branch deploys the website, so the
// drafts are HELD on the live site until the owner explicitly publishes them.
//   published  the deployment's LEGAL_PAGES_PUBLISHED lists this document ("true" lists all of them,
//              or a comma list such as "privacy,cookies"), AND the founders approved its wording
//              (approved + effective date in this file), AND it has no [PLACEHOLDER]
//   draft      local development and preview deployments: reviewers see the drafts
//   held       the live site before approval: a neutral "being prepared" page
// Each document is decided on its own, so the Privacy and Cookie policies can go live before the
// Terms and the other pages are ready, without any of the unfinished ones being exposed.
export type LegalVisibility = 'published' | 'draft' | 'held'

export interface LegalEnv {
  LEGAL_PAGES_PUBLISHED?: string
  VERCEL_ENV?: string
}

// The switch is "on" for any value other than empty or "false".
export function legalVisibility(env: LegalEnv): LegalVisibility {
  const value = (env.LEGAL_PAGES_PUBLISHED ?? '').trim().toLowerCase()
  if (value !== '' && value !== 'false') return 'published'
  return env.VERCEL_ENV === 'production' ? 'held' : 'draft'
}

// "true" lists every document; otherwise a comma-separated list of slugs.
export function isListedForPublication(env: LegalEnv, slug: string): boolean {
  const value = (env.LEGAL_PAGES_PUBLISHED ?? '').trim().toLowerCase()
  if (value === 'true') return true
  return value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .includes(slug)
}

// A document that still contains a [PLACEHOLDER] can never be published, even if the
// owner sets LEGAL_PAGES_PUBLISHED=true: the missing facts must be filled in first.
export function documentHasPlaceholders(doc: LegalDocument): boolean {
  const text = [
    doc.title,
    doc.summary,
    ...doc.sections.flatMap((s) => [s.heading, ...s.body]),
  ].join('\n')
  return splitPlaceholders(text).some((part) => part.placeholder)
}

// A document can go live only when the founders approved its wording, it has an effective date, and no fact
// is missing. The deployment's switch alone is never enough.
export function isDocumentPublishable(doc: LegalDocument): boolean {
  return (
    doc.approved === true &&
    /^\d{4}-\d{2}-\d{2}$/.test(doc.effective) &&
    !documentHasPlaceholders(doc)
  )
}

export function effectiveLegalVisibility(
  env: LegalEnv,
  doc: LegalDocument,
): LegalVisibility {
  const mode = legalVisibility(env)
  if (mode !== 'published') return mode
  return isListedForPublication(env, doc.slug) && isDocumentPublishable(doc)
    ? 'published'
    : // In a preview a switch that lists a document which is not ready still shows the draft; on the live site it is held.
      env.VERCEL_ENV === 'production'
      ? 'held'
      : 'draft'
}

// What may be offered as a link or listed on the index: the documents a visitor is allowed to read.
export function readableLegalDocuments(
  env: LegalEnv,
  set: LegalDocument[] = LEGAL_DOCUMENTS,
): LegalDocument[] {
  return set.filter((doc) => effectiveLegalVisibility(env, doc) !== 'held')
}

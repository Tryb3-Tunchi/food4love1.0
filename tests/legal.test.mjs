// Run with: npm test   (Node's built-in test runner; no extra dependencies)
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  LEGAL,
  LEGAL_DOCUMENTS,
  findLegalDocument,
  legalVisibility,
  splitPlaceholders,
} from '../src/lib/legal/documents.ts'
import { MINIMUM_AGE } from '../src/lib/ageGate.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const allText = (doc) =>
  [
    doc.title,
    doc.summary,
    ...doc.sections.flatMap((s) => [s.heading, ...s.body]),
  ].join('\n')
const everything = LEGAL_DOCUMENTS.map(allText).join('\n')

test('all ten required documents are covered by nine pages plus the refunds page', () => {
  const slugs = LEGAL_DOCUMENTS.map((d) => d.slug).sort()
  assert.deepEqual(slugs, [
    'community-guidelines',
    'content-policy',
    'cookies',
    'copyright',
    'email-consent',
    'privacy',
    'refunds',
    'safety',
    'terms',
  ])
  // every document has a real page route that renders it
  for (const slug of slugs) {
    const file = join(root, 'src/app/(legal)', slug, 'page.tsx')
    assert.ok(existsSync(file), `${slug} has a page`)
    assert.match(readFileSync(file, 'utf8'), new RegExp(`'${slug}'|"${slug}"`))
  }
  assert.ok(existsSync(join(root, 'src/app/(legal)/legal/page.tsx')))
})

test('every document has unique sections and states what the owner must decide', () => {
  for (const doc of LEGAL_DOCUMENTS) {
    assert.ok(doc.title && doc.summary, doc.slug)
    assert.ok(doc.sections.length >= 4, `${doc.slug} has content`)
    const ids = doc.sections.map((s) => s.id)
    assert.equal(
      new Set(ids).size,
      ids.length,
      `${doc.slug} section ids are unique`,
    )
    assert.ok(doc.decisions.length >= 1, `${doc.slug} lists owner decisions`)
    for (const s of doc.sections)
      assert.ok(s.body.length >= 1 && s.heading, `${doc.slug}/${s.id}`)
  }
  assert.equal(findLegalDocument('nope'), null)
})

test('supplied company facts are used; the home address stays out of the public source; nothing private or invented appears', () => {
  // from the CAC Certificate of Incorporation, supplied by the founders
  assert.equal(LEGAL.company, 'FOOD4LOVE TECHNOLOGIES LIMITED')
  assert.equal(LEGAL.tradingName, 'Food4Love')
  assert.equal(LEGAL.rcNumber, 'RC 9978467')
  assert.equal(LEGAL.website, 'www.food4love.app')
  // the one shared mailbox the founders confirmed for legal, privacy, safety, complaints and takedowns
  // (contact@food4love.app has no mail-receiving record yet, so the founders' working Gmail inbox is the default)
  for (const value of [LEGAL.legalEmail, LEGAL.privacyEmail, LEGAL.safetyEmail])
    assert.equal(value, 'getfood4love@gmail.com')
  assert.equal(
    LEGAL.jurisdiction,
    'the laws of the Federal Republic of Nigeria',
  )
  // The registered office is a director's home and this repository is public: it is read from the deployment's
  // LEGAL_REGISTERED_ADDRESS, never written in the source. Unset, it is a placeholder that keeps pages from publishing.
  assert.match(
    LEGAL.address,
    /^\[REGISTERED OFFICE ADDRESS: SET LEGAL_REGISTERED_ADDRESS/,
  )
  const source = readFileSync(
    new URL('../src/lib/legal/documents.ts', import.meta.url),
    'utf8',
  )
  assert.ok(
    !/\bNo\.?\s*\d+\b|\bEstate\b|\bStreet\b/.test(source),
    'no street address (house number, Estate, Street) is in the source',
  )
  for (const forbidden of [
    /tax identification|\bTIN\b/i,
    /shareholding|shares? held/i,
    /\bsignature of\b/i,
  ])
    assert.ok(
      !forbidden.test(everything),
      `${forbidden} must not appear on a public page`,
    )
  assert.ok(
    everything.includes('FOOD4LOVE TECHNOLOGIES LIMITED') &&
      everything.includes('RC 9978467'),
  )
  const emails = everything.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? []
  assert.ok(emails.length > 0)
  assert.ok(
    emails.every((e) => e === 'getfood4love@gmail.com'),
    `only the company mailbox appears: ${[...new Set(emails)]}`,
  )
  assert.ok(!/https?:\/\//.test(everything), 'no invented links')
  assert.ok(
    !/\+?\d{3}[\s-]?\d{3}[\s-]?\d{4}/.test(everything),
    'no invented phone numbers',
  )
  const parts = splitPlaceholders('A [B] c [D]')
  assert.deepEqual(
    parts.map((p) => p.placeholder),
    [false, true, false, true],
  )
})

test('the documents make none of the promises the business cannot support', () => {
  const banned = [
    /we guarantee/i,
    /guaranteed (refund|quality|delivery)/i,
    /(?<!not )(every|all) (cook|cooks|chef|chefs) (is|are) (verified|vetted|trained|insured|certified)/i,
    /fully insured/i,
    /\bwe deliver\b/i,
    /our (delivery|riders|couriers|drivers)/i,
    /instant(ly)? (booking|confirmation)/i,
    /legally compliant|fully compliant/i,
  ]
  for (const re of banned) assert.ok(!re.test(everything), String(re))
  const terms = allText(findLegalDocument('terms'))
  assert.match(terms, /do not operate a delivery fleet/i)
  assert.match(terms, /do not guarantee the quality/i)
  assert.match(terms, /Not every cook is verified/i)
  assert.match(
    allText(findLegalDocument('safety')),
    /does not mean we have inspected a kitchen/i,
  )
})

test('pre-launch is stated accurately: the waitlist does not create an account', () => {
  for (const slug of ['terms', 'privacy', 'email-consent']) {
    assert.match(
      allText(findLegalDocument(slug)),
      /waitlist[\s\S]{0,60}does not create/i,
      slug,
    )
  }
})

test('the minimum age in the documents matches the one the app enforces', () => {
  assert.equal(LEGAL.minimumAge, MINIMUM_AGE)
  assert.match(
    allText(findLegalDocument('terms')),
    new RegExp(`at least ${MINIMUM_AGE} years`),
  )
  assert.match(
    allText(findLegalDocument('privacy')),
    new RegExp(`aged ${MINIMUM_AGE}`),
  )
})

test('subscriptions are described as not offered, and refunds are not promised', () => {
  const refunds = allText(findLegalDocument('refunds'))
  assert.match(refunds, /does not currently offer subscriptions/i)
  assert.match(refunds, /not always guaranteed/i)
})

test('the privacy policy names the real processors and the real data', () => {
  const privacy = allText(findLegalDocument('privacy'))
  for (const name of [
    'Supabase',
    'Vercel',
    'Resend',
    'Paystack',
    'OpenStreetMap',
    'Nigeria Data Protection',
  ]) {
    assert.ok(privacy.includes(name), name)
  }
  for (const phrase of [
    'identity document',
    'face',
    'rounded area',
    'does not create an account',
  ]) {
    assert.match(privacy, new RegExp(phrase, 'i'), phrase)
  }
  const cookies = allText(findLegalDocument('cookies'))
  assert.match(cookies, /Global Privacy Control/)
  assert.match(cookies, /does not use advertising cookies/i)
  const email = allText(findLegalDocument('email-consent'))
  assert.match(email, /never ticked for you/i)
  assert.match(email, /does not turn marketing back on/i)
})

test('drafts are held on the live site until the owner publishes them', () => {
  assert.equal(legalVisibility({ VERCEL_ENV: 'production' }), 'held')
  assert.equal(
    legalVisibility({
      VERCEL_ENV: 'production',
      LEGAL_PAGES_PUBLISHED: 'false',
    }),
    'held',
  )
  assert.equal(
    legalVisibility({
      VERCEL_ENV: 'production',
      LEGAL_PAGES_PUBLISHED: 'true',
    }),
    'published',
  )
  assert.equal(legalVisibility({ VERCEL_ENV: 'preview' }), 'draft')
  assert.equal(legalVisibility({}), 'draft')
  // a comma list of slugs also turns the switch on (so only some pages can go live)
  assert.equal(
    legalVisibility({
      VERCEL_ENV: 'production',
      LEGAL_PAGES_PUBLISHED: 'privacy,cookies',
    }),
    'published',
  )
  const env = readFileSync(join(root, '.env.example'), 'utf8')
  assert.match(env, /LEGAL_PAGES_PUBLISHED=false/)
  assert.match(
    env,
    /LEGAL_REGISTERED_ADDRESS=\s*$/m,
    'the address variable is documented with no value',
  )
})

test('legal pages are reachable from the places people agree or decide', () => {
  const read = (p) => readFileSync(join(root, p), 'utf8')
  assert.match(
    read('src/components/landing/WaitlistLanding.tsx'),
    /LegalFooter/,
  )
  // the waitlist form (used by /waitlist and the homepage) links the privacy policy
  assert.match(
    read('src/components/landing/WaitlistForm.tsx'),
    /href="\/privacy"/,
  )
  assert.match(
    read('src/components/analytics/AnalyticsProvider.tsx'),
    /href="\/cookies"/,
  )
  assert.match(read('src/app/(app)/settings/page.tsx'), /LegalFooter/)
  assert.match(read('src/components/account/AgeGate.tsx'), /href="\/terms"/)
  const footer = read('src/components/legal/LegalFooter.tsx')
  const footerLinks = [...footer.matchAll(/\['(\/[a-z-]+)',/g)].map((m) => m[1])
  for (const href of footerLinks) {
    assert.ok(
      LEGAL_DOCUMENTS.some((d) => `/${d.slug}` === href),
      href,
    )
  }
  // every one of the nine documents is linked from the footer
  assert.deepEqual(
    footerLinks.sort(),
    LEGAL_DOCUMENTS.map((d) => `/${d.slug}`).sort(),
  )
  // links where people agree, pay, post or decide
  assert.match(read('src/app/(auth)/signup/page.tsx'), /href="\/email-consent"/)
  assert.match(
    read('src/components/booking/BookingForm.tsx'),
    /href="\/refunds"/,
  )
  assert.match(
    read('src/components/profile/WalletRewardsCard.tsx'),
    /href="\/refunds#wallet"/,
  )
  assert.match(
    read('src/app/(app)/stories/new/page.tsx'),
    /href="\/content-policy"/,
  )
  assert.match(read('src/app/(app)/stories/new/page.tsx'), /href="\/safety"/)
  // drafts must never be indexed by search engines
  assert.match(
    read('src/components/legal/LegalDocumentView.tsx'),
    /index: false/,
  )
})

import {
  documentHasPlaceholders,
  effectiveLegalVisibility,
  isDocumentPublishable,
  isListedForPublication,
  readableLegalDocuments,
} from '../src/lib/legal/documents.ts'

const LIVE = { VERCEL_ENV: 'production' }
const finished = (slug, over = {}) => ({
  slug,
  title: 'X',
  summary: 'Y',
  decisions: [],
  version: '1.0',
  approved: true,
  effective: '2026-12-02',
  sections: [{ id: 'a', heading: 'A', body: ['All facts filled in.'] }],
  ...over,
})

test('a document is published only when approved, dated, complete AND listed by the deployment', () => {
  const ready = finished('privacy')
  const on = { ...LIVE, LEGAL_PAGES_PUBLISHED: 'privacy,cookies' }
  assert.equal(effectiveLegalVisibility(on, ready), 'published')
  // not approved
  assert.equal(
    effectiveLegalVisibility(on, finished('privacy', { approved: false })),
    'held',
  )
  // approved but no effective date, or a malformed one
  assert.equal(
    effectiveLegalVisibility(on, finished('privacy', { effective: '' })),
    'held',
  )
  assert.equal(
    effectiveLegalVisibility(
      on,
      finished('privacy', { effective: '2 Dec 2026' }),
    ),
    'held',
  )
  // approved but a fact is still missing
  const gap = finished('privacy', {
    sections: [
      { id: 'a', heading: 'A', body: ['Our office is [ADDRESS TO BE SET].'] },
    ],
  })
  assert.equal(documentHasPlaceholders(gap), true)
  assert.equal(effectiveLegalVisibility(on, gap), 'held')
  // approved and complete but the deployment does not list it
  assert.equal(effectiveLegalVisibility(on, finished('terms')), 'held')
  assert.equal(effectiveLegalVisibility(LIVE, ready), 'held')
  assert.equal(
    effectiveLegalVisibility(
      { ...LIVE, LEGAL_PAGES_PUBLISHED: 'false' },
      ready,
    ),
    'held',
  )
  // "true" lists everything that is itself ready
  assert.equal(
    effectiveLegalVisibility(
      { ...LIVE, LEGAL_PAGES_PUBLISHED: 'true' },
      finished('terms'),
    ),
    'published',
  )
  // slugs are matched exactly, case-insensitively, ignoring spaces
  assert.equal(
    isListedForPublication(
      { LEGAL_PAGES_PUBLISHED: ' Privacy , COOKIES' },
      'cookies',
    ),
    true,
  )
  assert.equal(
    isListedForPublication(
      { LEGAL_PAGES_PUBLISHED: 'privacy' },
      'privacy-extra',
    ),
    false,
  )
  // previews and local development still show drafts to reviewers
  assert.equal(
    effectiveLegalVisibility({ VERCEL_ENV: 'preview' }, ready),
    'draft',
  )
  assert.equal(effectiveLegalVisibility({}, ready), 'draft')
  assert.equal(isDocumentPublishable(ready), true)
})

test('nothing is published by default: no document is approved until the founders approve it', () => {
  // Setting `approved: true` and an effective date is a deliberate, reviewed commit. Until then the live site holds every page,
  // whatever the deployment switch says.
  for (const doc of LEGAL_DOCUMENTS) {
    if (!doc.approved) {
      assert.equal(
        effectiveLegalVisibility(
          { ...LIVE, LEGAL_PAGES_PUBLISHED: 'true' },
          doc,
        ),
        'held',
        `${doc.slug} is held`,
      )
    } else {
      assert.match(
        doc.effective,
        /^\d{4}-\d{2}-\d{2}$/,
        `${doc.slug} has an effective date`,
      )
    }
  }
  assert.deepEqual(
    readableLegalDocuments({ ...LIVE, LEGAL_PAGES_PUBLISHED: 'true' }, [
      finished('a', { approved: false }),
    ]),
    [],
  )
  assert.equal(
    readableLegalDocuments({ ...LIVE, LEGAL_PAGES_PUBLISHED: 'true' }, [
      finished('a'),
      finished('b', { approved: false }),
    ]).length,
    1,
  )
})

test('only the privacy and cookie policies are approved; the other seven stay held even when everything is listed', async () => {
  process.env.LEGAL_REGISTERED_ADDRESS = 'Test Office, Test Town, Nigeria'
  const configured = await import('../src/lib/legal/documents.ts?approved-set')
  delete process.env.LEGAL_REGISTERED_ADDRESS
  const slugsPublished = (docs, env) =>
    docs
      .filter(
        (d) => configured.effectiveLegalVisibility(env, d) === 'published',
      )
      .map((d) => d.slug)
      .sort()
  for (const list of ['true', 'privacy,cookies', 'privacy,cookies,terms']) {
    assert.deepEqual(
      slugsPublished(configured.LEGAL_DOCUMENTS, {
        ...LIVE,
        LEGAL_PAGES_PUBLISHED: list,
      }),
      ['cookies', 'privacy'],
      `listing "${list}" publishes exactly privacy and cookies`,
    )
  }
  // approved and dated, as the founder approved them
  for (const slug of ['privacy', 'cookies']) {
    const doc = configured.findLegalDocument(slug)
    assert.equal(doc.approved, true, slug)
    assert.match(doc.effective, /^\d{4}-\d{2}-\d{2}$/, slug)
  }
  // without the registered office configured, the Privacy Policy stays held (its address is a placeholder);
  // the Cookie Policy prints no address, so it is unaffected. Both must be live before analytics is switched on.
  assert.deepEqual(
    slugsPublished(LEGAL_DOCUMENTS, { ...LIVE, LEGAL_PAGES_PUBLISHED: 'true' }),
    ['cookies'],
  )
  // and with nothing listed, nothing is shown
  assert.deepEqual(slugsPublished(configured.LEGAL_DOCUMENTS, LIVE), [])
})

test('with the registered office configured, every document is free of placeholders and of reviewer notes', async () => {
  process.env.LEGAL_REGISTERED_ADDRESS = 'Test Office, Test Town, Nigeria'
  const configured = await import('../src/lib/legal/documents.ts?configured')
  delete process.env.LEGAL_REGISTERED_ADDRESS
  assert.equal(configured.LEGAL.address, 'Test Office, Test Town, Nigeria')
  const reviewerNote = /counsel|to be confirmed|owner to|founders? to|\[[A-Z]/i
  for (const doc of configured.LEGAL_DOCUMENTS) {
    assert.equal(
      configured.documentHasPlaceholders(doc),
      false,
      `${doc.slug} has no placeholder`,
    )
    assert.ok(
      !reviewerNote.test(allText(doc)),
      `${doc.slug}: no reviewer note leaks into the public text`,
    )
  }
  // the registered office appears where the company must be identified
  assert.match(
    allText(configured.findLegalDocument('terms')),
    /Test Office, Test Town, Nigeria/,
  )
  assert.match(
    allText(configured.findLegalDocument('privacy')),
    /Test Office, Test Town, Nigeria/,
  )
})

test('LEGAL_CONTACT_EMAIL switches the shared mailbox everywhere; a malformed value is ignored', async () => {
  process.env.LEGAL_CONTACT_EMAIL = 'contact@food4love.app'
  const switched = await import('../src/lib/legal/documents.ts?contact-ok')
  process.env.LEGAL_CONTACT_EMAIL = 'not an address'
  const ignored = await import('../src/lib/legal/documents.ts?contact-bad')
  delete process.env.LEGAL_CONTACT_EMAIL
  assert.equal(switched.LEGAL.privacyEmail, 'contact@food4love.app')
  assert.equal(switched.LEGAL.safetyEmail, 'contact@food4love.app')
  assert.equal(ignored.LEGAL.privacyEmail, 'getfood4love@gmail.com')
  const text = allText(switched.findLegalDocument('privacy'))
  assert.match(text, /contact@food4love\.app/)
  assert.ok(
    !/getfood4love@gmail\.com/.test(text),
    'the override replaces every use',
  )
})

test('the privacy policy states what the application actually does with stories, location, IP addresses and verification', () => {
  const privacy = allText(findLegalDocument('privacy'))
  // stories: hidden after 24 hours, not deleted automatically, deleting an entry leaves the file (verified in the code)
  assert.match(privacy, /not deleted automatically/)
  assert.match(privacy, /does not remove the uploaded file/)
  assert.ok(!/limited period/.test(privacy), 'no unsupported retention promise')
  // location: the database rounds it; the policy must not say exact positions are never sent or stored anywhere
  assert.match(privacy, /rounds it to the centre of a square of about 2 km/)
  assert.ok(!/never your exact position/.test(privacy))
  assert.ok(!/is not sent to us unless/.test(privacy))
  // IP addresses: stated per system, not as a blanket denial
  assert.ok(!/our application does not store your IP address/i.test(privacy))
  assert.match(privacy, /Supabase\) keep standard server and security logs/)
  // hosting region verified on 2026-12-02 (eu-west-1)
  assert.match(privacy, /hosted by Supabase in Ireland/)
  // identity verification: reviewed by our own staff, no outside service
  assert.match(privacy, /do not use an outside identity-verification service/)
  // consent wording is about optional analytics, not about the whole site
  assert.ok(!/Nothing is recorded until you press Accept/.test(privacy))
  assert.match(privacy, /does not mean the site stores nothing at all/)
  const cookies = allText(findLegalDocument('cookies'))
  assert.ok(!/Nothing is stored or sent until you press Accept/.test(cookies))
  assert.ok(!/our application does not store your IP address/i.test(cookies))
})

test('the privacy and cookie policies describe analytics exactly as the application behaves', () => {
  const privacy = allText(findLegalDocument('privacy'))
  const cookies = allText(findLegalDocument('cookies'))
  for (const [name, text] of [
    ['privacy', privacy],
    ['cookies', cookies],
  ]) {
    assert.match(text, /Global Privacy Control/, name)
    assert.match(text, /session ID/, name)
    assert.match(text, /30 minutes/, name)
    assert.match(text, /13 months/, name)
    assert.match(text, /page path|path/, name)
    assert.ok(
      !/switched off|currently off/i.test(text),
      `${name} must not say analytics are switched off`,
    )
  }
  assert.match(
    privacy,
    /until you press Accept|Nothing is recorded until you press Accept/,
  )
  assert.match(privacy, /withdraw/i)
  assert.match(privacy, /400 days/)
  assert.match(privacy, /no identifiers/)
  assert.match(privacy, /linked to your account|link the visit to your account/)
  assert.match(privacy, /only staff given the specific permission/)
  assert.match(cookies, /remember only your “no”/)
  assert.match(cookies, /delete the IDs/)
  // consent is required first; the browser keeps the consent key and the two ids named in the policy
  const client = readFileSync(join(root, 'src/lib/analytics/client.ts'), 'utf8')
  assert.match(client, /395 \* 24 \* 60 \* 60 \* 1000/, '13 months = 395 days')
  assert.match(client, /30 \* 60 \* 1000/, 'a new session after 30 minutes')
  // the retention the policy promises is the one the purge function implements by default
  const purge = readFileSync(
    join(root, 'supabase-migration-admin-intelligence.sql'),
    'utf8',
  )
  assert.match(
    purge,
    /purge_old_intelligence_data\(p_days integer default 400\)/,
  )
})

test('commercial terms the founders have not fixed are described, not promised', () => {
  const refunds = allText(findLegalDocument('refunds'))
  const terms = allText(findLegalDocument('terms'))
  // no invented amounts, percentages or time windows anywhere in the commercial pages
  for (const [name, text] of [
    ['refunds', refunds],
    ['terms', terms],
  ]) {
    assert.ok(
      !/₦\s?\d|NGN\s?\d|\d+\s?%|\d+\s?(hours?|days?) (before|after|of)/i.test(
        text,
      ),
      `${name}: no invented figure or window`,
    )
  }
  assert.match(refunds, /not set fixed cancellation windows/)
  assert.match(refunds, /not set fixed refund rules/)
  assert.match(refunds, /still testing/)
  assert.match(
    refunds,
    /Nothing here limits any right you have under consumer-protection law/,
  )
  assert.match(
    terms,
    /discourage arranging or making payments outside Food4Love/,
  )
  assert.match(terms, /may change our fees/)
  assert.match(
    terms,
    /rights you have under consumer-protection law|right you have as a consumer/,
  )
  assert.match(terms, /Federal Republic of Nigeria/)
  // no liability cap is invented
  assert.ok(!/total liability/i.test(terms))
})

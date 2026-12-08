# Food4Love launch readiness audit

**Branch:** `feat/food4love-launch-readiness-audit`  
**Base:** `origin/develop` at `e7a157e2a8aa11092c463c93975b1b0f38ac0532`  
**Review date:** 8 December 2026  
**Scope:** code, repository SQL/migrations, existing automated tests, and read-only production Supabase metadata/log/advisor checks. No database changes were applied.

## 1. Critical blockers

| Finding                                                         | Evidence                                                                                                                                                                                                                                                                                                                                     | Impact and recommended action                                                                                                                                                                                                                                                                                                               |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Password reset and invite delivery are not verified end to end. | `src/app/api/auth/recover/route.ts`, `src/lib/auth/recoveryServer.ts`, `src/lib/invitations/server.ts`, `src/lib/invitations/accept.ts`; staging preflight could not connect to Auth and has no Resend key.                                                                                                                                  | The app generates Supabase one-time links and sends branded messages through Resend. The reset path returns an account-independent response even when delivery fails. Confirm the production Resend sender/key and Auth URL settings, then test with controlled accounts. Existing fake-service tests are useful but do not prove delivery. |
| Current waitlist routing blocks the normal launch entry.        | `src/middleware.ts` redirected `/` and `/signup*` to `/waitlist`; the root page only rendered `WaitlistLanding`.                                                                                                                                                                                                                             | Before this change there was no one-setting transition to the real homepage/signup. A configurable mode is now implemented; keep it at `prelaunch` until launch approval, then change to `live` and redeploy.                                                                                                                               |
| Legal and privacy security warnings need owner follow-up.       | Read-only production advisor snapshot reported leaked-password protection disabled and authenticated execution on six SECURITY DEFINER functions: `discovery_profiles`, `food4love_matchable_ids`, `get_my_private_profile`, `mark_messages_read`, `my_interest_count`, `set_my_discovery`; `discovery_snap` also has a mutable search path. | Review function bodies, grants and intended client use, then prepare a separate reviewed migration and enable Supabase leaked-password protection. No policies or production functions were changed in this task.                                                                                                                           |

## 2. High-priority bugs and inconsistencies

| Finding                                                                                                               | Evidence                                                                                                                                                                                                                                                                 | Impact and recommended action                                                                                                                                                                                                                              |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Recovery UI said an email had been sent when the handler intentionally concealed provider failures.                   | `src/lib/auth/recovery.ts`, `src/app/(auth)/forgot-password/page.tsx`, `src/app/api/auth/recover/route.ts`.                                                                                                                                                              | Wording now explains delivery is conditional and gives a support fallback without revealing whether an address has an account.                                                                                                                             |
| A user awaiting adult confirmation could still fetch discovery candidates before the swipe endpoint rejected actions. | `src/hooks/useSwipeDeck.ts` previously enabled its query whenever `userId` existed; matching and writes separately enforce age via `src/app/api/swipes/route.ts` and `supabase-migration-marketplace-integrity.sql`.                                                     | The candidate request is now disabled when the profile has the enforced-but-unconfirmed state. The server and SQL rules remain the authority.                                                                                                              |
| Demo profiles were deliberately excluded from matching and were also absent from the visible deck.                    | `src/hooks/useSwipeDeck.ts`; `food4love_matchable_ids_for` in `supabase-migration-marketplace-integrity.sql`; swipes API. Production metadata showed four profiles explicitly marked `is_demo` (one buyer, three cooks); some cook demo records have verified KYC state. | Demo records stay excluded from swipe, match, message and booking. A new adult-gated preview returns at most three explicitly flagged demos, omits IDs, suppresses verification claims and labels them non-actionable. It is separate from real discovery. |
| Launch date request is ambiguous.                                                                                     | No launch date was present in the checked configuration; the request mentions both 20 days and approximately two weeks.                                                                                                                                                  | No date was invented. Set `FOOD4LOVE_LAUNCH_AT` to an approved absolute timestamp; blank means “Launch date will be announced.” The 20-day duration and two-week expectation must be reconciled by the owner.                                              |

## 3. UX/UI improvements

- The prelaunch page (`src/components/landing/WaitlistLanding.tsx`) already has an email form, audience choice, consent checkbox, honeypot, privacy links, success/error feedback and branded responsive layout. This review did not find evidence that the database schema should be changed.
- Its copy now mentions both home cooks and the separate professional-chef service for larger gatherings.
- Live mode now uses a concise, responsive homepage (`src/components/landing/LiveLanding.tsx`) that explains discover → match/chat → plan. It avoids fabricated activity, ratings or chef counts present in some older unused landing components.
- The waitlist countdown is responsive and uses a client-side tick after hydration, with cleanup and no fabricated fallback date.
- Full viewport-by-viewport browser review was not completed; do not treat mobile visual QA as complete until manual review at 320, 375, 390 and 430 px plus tablet/desktop.

## 4. Performance and quality

- The swipe query has an additional eligibility guard, avoiding profile reads while the required adult confirmation is outstanding.
- The demo preview is only requested when the normal deck is empty and no filters are active. It is limited to three rows and is not attached to realtime, swipe or matching flows.
- The project has scripts for type-check, lint, tests and build. It has a write-mode `format` script rather than a formatting check; use `prettier --check` on changed files.
- Existing unused marketing components include hard-coded chef cards/metrics. The new live homepage does not reuse those unsupported claims. Removing the older components is outside this focused change.

## 5. Security and privacy concerns

- Do not expose `SUPABASE_SERVICE_ROLE_KEY`; the new demo endpoint uses it only server-side after verifying the session, profile role, suspension/onboarding state and age gate. It returns a small explicit allowlist of profile fields and no database ID.
- The normal matcher continues to exclude demo accounts, underage-unconfirmed accounts, suspended accounts, incomplete profiles, same-role pairs and blocked pairs. No SQL/RLS change was made.
- Production RLS/security advisor concerns listed above need a focused follow-up. The `SECURITY DEFINER` warnings require review, not blanket revocation that may break discovery or messaging.
- Adult confirmation is a self-declaration stored as `age_confirmed_at`; it is not identity or age verification. Existing unconfirmed users are blocked from social actions where the migration is active. This change does not modify their records or bypass that requirement.
- Auth logs reviewed for the recent window did not include a corresponding recovery/invitation failure event. This cannot establish the cause of previously reported email failures.
- Confirm production Supabase Site URL and redirect allowlist include the actual application origin and `/auth/callback` for signup confirmation. Password recovery and invitation links are branded app URLs; SMTP configuration for signup confirmation remains a Supabase Dashboard concern.

## 6. Nice-to-have improvements (after blockers)

1. Add provider delivery/bounce monitoring and an owner-visible operational alert for password-reset/invitation failures without logging tokens or message contents.
2. Add browser-driven smoke tests for sign-up, recovery and invite acceptance using a reachable non-production environment.
3. Review and resolve the Supabase advisor findings with narrow SQL grants/search-path changes.
4. Complete hands-on responsive/accessibility review with keyboard, screen reader, reduced motion and mobile keyboard checks.
5. Remove or correct stale launch/runbook documentation and unreferenced marketing components after confirming they are unused.

## Customer/cook and route map checked

- Auth: `/signup`, `/login`, `/forgot-password`, `/reset-password`, `/auth/callback`, `/invite/accept` and API routes under `/api/auth` and `/api/invitations`.
- Onboarding: `/onboarding/role`, `/onboarding/setup`, `/onboarding/photos`, `/onboarding/kyc`.
- Shared social: `/swipe`, `/matches`, `/chat`, `/notifications`, `/profile`, `/settings`, `/stories`; role-specific labels and query branches are in those components/hooks.
- Booking and commerce: `/bookings`, `/bookings/new`, `/requests`, `/wallet`; route and component code keeps cooks as providers and buyers as booking customers. Payments were not executed.
- Admin: route group under `/admin`; admin authorization is server-side in `src/lib/admin/auth.ts` and route handlers, but a complete interactive admin action walkthrough was not performed.
- Waitlist: `/`, `/waitlist`, `/api/waitlist`; waitlist remains available in both launch modes.
- Shared discovery eligibility is enforced by the atomic SQL migration when present; pre-migration fallback checks remain in `src/app/api/swipes/route.ts` and `src/lib/marketplaceServer.ts`.

## Validation boundaries

- Automated auth tests use fake Supabase and Resend boundaries. They are not live email or production signup tests.
- Production Supabase checks were read-only. No SQL was executed to modify production or staging.
- Staging is configured to a different project, but its Auth service was unreachable during preflight and its `.env.staging.local` has no Resend key. End-to-end staging auth/email verification is blocked until those external conditions are corrected.

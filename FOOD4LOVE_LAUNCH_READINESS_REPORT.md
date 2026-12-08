# Food4Love launch readiness report

**Branch:** `feat/food4love-launch-readiness-audit` from `origin/develop` (`e7a157e2a8aa11092c463c93975b1b0f38ac0532`)  
**Date:** 8 December 2026  
**Release posture:** targeted code fixes prepared; external auth/email verification and some security follow-up remain open.

## A. What I found

- The existing customer/cook experience is built around shared auth, profile, discovery, matching, chat, booking, notification and settings flows, with role-specific UI/query behavior. The repo contains dedicated routes and hooks for each area; no replacement system was needed.
- Password recovery and invitation acceptance already use one-time Supabase tokens, custom Resend messages, same-origin checks, rate limits, generic recovery responses, password validation and one-time invitation claims. Existing tests simulate Supabase and Resend; they do not prove provider delivery.
- The forgot-password success copy overstated delivery because the API hides account-specific provider outcomes to prevent account enumeration.
- The root page was permanently a waitlist and middleware permanently redirected `/signup`; there was no post-launch switch.
- Demo records were purposefully excluded from normal matching. That is correct for safety, but it also left the swipe page without demo previews.
- Adult gating existed on write/query paths, but the discovery hook could request candidate profiles before the gate was completed.
- No launch date was configured. A 20-day countdown and an approximately two-week launch expectation conflict, so an actual date cannot safely be inferred.
- Read-only production advisor results include leaked-password protection disabled, six authenticated SECURITY DEFINER functions requiring review, and one mutable function search path. These require a separate security migration review.

## B. What changed

| File                                                                         | Change                                                                                                                                                                                         |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/launchMode.ts`                                                      | Added strict `prelaunch`/`live` mode parsing and validation of an owner-set ISO launch timestamp. Invalid/blank values fail safely.                                                            |
| `src/middleware.ts`                                                          | Keeps root and signup on the waitlist only in prelaunch mode; the existing production safety guard remains first and unchanged.                                                                |
| `src/app/(marketing)/page.tsx`                                               | Serves the waitlist before launch and a real product homepage in live mode.                                                                                                                    |
| `src/app/(marketing)/waitlist/page.tsx`                                      | Passes the optional configured date to the waitlist page.                                                                                                                                      |
| `src/components/landing/LiveLanding.tsx`                                     | Added a responsive product homepage with accurate home-cook, food-lover and professional-chef positioning, signup/login and waitlist links. It contains no fake metrics.                       |
| `src/components/landing/WaitlistLanding.tsx`                                 | Added optional countdown placement and explains the separate professional-chef service.                                                                                                        |
| `src/components/landing/LaunchCountdown.tsx`                                 | Added a hydration-safe four-unit countdown, timer cleanup and an announced-date fallback without inventing a launch date.                                                                      |
| `.env.example`, `.env.staging.example`                                       | Documented `FOOD4LOVE_LAUNCH_MODE` and optional `FOOD4LOVE_LAUNCH_AT`.                                                                                                                         |
| `src/lib/auth/recovery.ts`, `src/app/(auth)/forgot-password/page.tsx`        | Reworded generic success so it does not claim an email was delivered and still does not reveal whether the address has an account.                                                             |
| `src/hooks/useSwipeDeck.ts`                                                  | Pauses candidate-profile queries when adult confirmation is required. Existing matching/server checks remain unchanged.                                                                        |
| `src/app/api/discovery/examples/route.ts`                                    | Added authenticated, adult-gated read-only demo preview endpoint. Returns up to three explicitly flagged demos, a small public field allowlist and no profile IDs; suppresses verified status. |
| `src/components/swipe/DiscoveryExamples.tsx`, `src/app/(app)/swipe/page.tsx` | Shows clearly labeled, non-actionable examples only when the normal deck is empty and filters are clear. No match, chat, booking or swipe action exists for the preview.                       |
| `tests/launch-readiness.test.mjs`                                            | Added launch mode, countdown and live homepage regression coverage.                                                                                                                            |
| `tests/marketplace-integrity.test.mjs`                                       | Added age-gate query and demo-preview safeguards coverage.                                                                                                                                     |
| `tests/password-recovery.test.mjs`                                           | Added a regression check that recovery copy does not claim delivery.                                                                                                                           |
| `FOOD4LOVE_LAUNCH_READINESS_AUDIT.md`                                        | Added the detailed evidence-based audit and risks.                                                                                                                                             |
| `FOOD4LOVE_LAUNCH_READINESS_REPORT.md`                                       | Added this report and next steps.                                                                                                                                                              |

## C. What still needs your attention

1. **Set the launch mode in the deployment environment.** Keep `FOOD4LOVE_LAUNCH_MODE=prelaunch` for now. For launch, set it to `live` and redeploy. The waitlist remains available at `/waitlist`.
2. **Approve one actual launch timestamp.** Set `FOOD4LOVE_LAUNCH_AT` in ISO format with timezone, e.g. `2027-01-15T17:00:00Z`, only after the date is decided. The requested 20-day countdown conflicts with the roughly two-week estimate.
3. **Supabase Auth configuration:** confirm the production Site URL and allowed redirect URL for `https://food4love.app/auth/callback` (and any actual app domain/preview environment you intend to support).
4. **Signup confirmation email:** Supabase Auth SMTP and confirmation email template are configured in Supabase Dashboard. The code cannot verify inbox delivery from this checkout.
5. **Invitation and reset email:** ensure the production Resend key is set server-side, `food4love.app` is the verified sender domain, and the configured password/invitation sender addresses are active. Do not place the key in a `NEXT_PUBLIC_*` variable.
6. **Resolve staging test access:** current read-only preflight says the staging project differs from production and uses test payment mode, but its Auth endpoint could not be reached and no staging Resend key is present. Fix/re-enable staging or choose a controlled production test account only under your normal operational policy.
7. **Security follow-up:** review the six advisor-flagged functions and mutable search path with their current grants and client callers; enable leaked-password protection after assessing impact. This task intentionally did not change SQL or production settings.
8. **Existing age confirmations:** no existing record was changed. If the age-gate migration is active, a user with a null confirmation must confirm adulthood before social use; this remains a self-declaration rather than identity verification.

## D. Validation results

- `npm run type-check`: **passed** after the code changes.
- `npm run lint`: **passed**, no ESLint warnings or errors.
- Prettier check on changed TypeScript/TSX/test files: **passed**. `.env.example` files were not included because Prettier has no parser for them.
- Focused tests: an initial run exposed brittle source-format assertions; those assertions were corrected.
- Full `npm run test`: **passed**, 627 tests passed, 0 failed.
- Staging-isolated production build (`npm run dev:staging -- --prod`): **passed**; Next compiled and generated all 133 static pages, then served the built app locally. The staging launcher blanked 25 inherited variables and used project `pnqjzlzcvrtkpzhonjft`; it did not use production credentials. The local server was stopped after the build.
- Staging preflight: **failed safely** at `authentication service reachable: could not connect`; no database changes occurred.
- Production database: read-only metadata/advisor inspection only; **no SQL writes or migrations applied**.
- Browser/mobile visual testing: **not completed**. The local staging Auth endpoint is unreachable; the public screens still need a visual viewport walkthrough. Manual checklist is below.

## E. Launch readiness by area

| Area                      | Status                  | Reason                                                                                                     |
| ------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| Waitlist public entry     | **Needs testing**       | Preserved; responsive browser walkthrough still required.                                                  |
| Prelaunch/live transition | **Needs configuration** | Code defaults safely to prelaunch; live mode requires deployment env update and redeploy.                  |
| Launch countdown          | **Needs configuration** | Component ready; actual date deliberately unset.                                                           |
| Signup/login              | **Needs testing**       | UI/code paths exist; real Auth/email behavior not tested against reachable staging.                        |
| Password recovery         | **Needs testing**       | Code path and mocked tests cover token and failure handling; real email delivery remains unverified.       |
| Invitation acceptance     | **Needs testing**       | Token and password flow exists; live invite and onboarding journey not tested due staging unavailability.  |
| Discovery/matching        | **Needs testing**       | Normal eligibility preserved; demo preview separated from actions; full user-to-cook live journey not run. |
| Booking/payment           | **Needs testing**       | No payment or booking was executed during this audit.                                                      |
| Admin/protected routes    | **Needs testing**       | Server-side authorization exists; complete interactive role-by-role walkthrough not run.                   |
| Production database/RLS   | **Needs review**        | No migration applied; Supabase advisor warnings need focused owner review.                                 |
| Mobile/tablet polish      | **Needs testing**       | Code reviewed; requested viewport/browser checks not performed.                                            |

## Manual regression checklist

1. With prelaunch mode, confirm `/` and `/signup` reach the waitlist and `/waitlist` remains directly available.
2. Join the waitlist using a controlled address; confirm the database confirmation status and check the actual inbox.
3. Create a food-lover account and a cook account; complete the confirmation callback and each role's onboarding.
4. Request password recovery for a controlled confirmed account; open the email, set a new password, verify the token is single-use, then sign in.
5. Create an admin invitation, receive it, accept it, set a password, finish setup and verify the invited role/permissions.
6. Confirm that an unconfirmed-age profile does not load the discovery candidates; confirm after age acknowledgement and verify ordinary profiles are still actionable only under existing rules.
7. When a real deck is empty, verify example profiles are visibly labeled and have no swipe, match, chat or booking controls. Confirm the same demos remain excluded from normal SQL-backed matching.
8. Match buyer and cook test accounts; confirm both see the match and can open/send a message. Create a booking only with the buyer flow and check the cook request/status path.
9. Verify notification read/unread behavior and admin route access with authorized and unauthorized accounts.
10. At 320, 375, 390 and 430 px, plus tablet/desktop, inspect waitlist, signup, recovery, invitation, swipe, chat, booking and navigation for overflow, keyboard obstruction and accessible focus.
11. After an approved date is set, test countdown before, at and after launch. Then set launch mode to `live`, redeploy, verify `/` is the product homepage and `/signup` opens registration while `/waitlist` preserves existing entries.

## F. What to do next

**Must-have before inviting launch users:**

1. Restore staging Auth reachability and set test Resend credentials; run real signup, recovery and invitation journeys using controlled mailboxes.
2. Resolve production Auth/SMTP/Resend sender settings and verify inbox delivery, bounces and callback redirects.
3. Review the Supabase security advisor findings and leaked-password protection before broader account onboarding.
4. Complete the customer/cook booking, match and chat regression checklist, including authorized/unauthed admin routes.
5. Complete mobile viewport and accessibility checks, then decide launch timestamp and change launch mode only when ready.

**Can follow shortly after launch:** improve delivery alerts and admin observability, remove confirmed dead marketing components, and expand browser-level regression coverage.

No commit, push, merge, deploy or database migration was made.

# Foldwell • Front Desk handoff • December 16, 2026

## Release status

Review branch only. Production at the time of review was 8f2f5ff. Keep the active website, Avery demo and pilot appointments intact. Do not merge until the owner approves the specific release, the isolated sandbox passes and production rollback is ready.

Open https://front-desk-review.foldwell.pages.dev/frontdesk for a reset-on-refresh fictional demo. Preview hosts use a client-only adapter. No customer records are present. The demonstration account switch is never available on the production origin. Nothing on this page proves a successful real purchase or live call.

## Verified cloud rehearsal • December 16, 2026

Commit 9c60067 on front-desk-review. Production was excluded. The isolated sandbox is separate from both the fictional /frontdesk demo and the pending production /api/front integration.

- Stripe sandbox only. A separate Starter payment link uses $299 setup and $199 monthly, $498 due in test USD. Test cards and a fictional account only. No live charges, account upgrades, outgoing emails or phone provisioning.
- Cloudflare Pages Preview has a separate FRONT_TEST_DB binding to foldwell-front-sandbox and encrypted FRONT_TEST_SIGNING. The webhook is /api/sandbox/stripe on front-desk-review.foldwell.pages.dev only. Test subscription updates, cancellation, payment failure and checkout completion are registered. No live API key is needed. The sandbox destination and test payment link remain for repeat runs.
- A simulated decline left the gate closed. After the success case Stripe confirmed livemode false, paid status and the correct monthly price. Cloudflare verified the signed checkout and issued a sandbox-only session tied to the returned test checkout. The first test exposed a mismatch between the active status and the UI label. Fixed, deployed and verified on the same checkout.
- Submitted a fictional four-step profile. The backend generated the Starter draft, ran static checks and saved the Owner review stage. Confirmed persistence across tabs. Canceled that specific test subscription and confirmed loss of access. Workbench reported 200 OK for checkout.session.completed and customer.subscription.deleted.
- This rehearsal proves a test checkout can trigger cloud state without a local server. It does not test production email identity, full line-item retrieval, tax, real renewal, payment recovery, other packages, admin delivery, live Google OAuth or voice calls. No customer profile is saved in the sandbox. Only hashed references, state, expiry and a draft fingerprint persist. The test link is pinned by ID, amount and currency. Never use the test return token as production identity. Test blocks remain closed until another checkout.
- Repeat in Stripe sandbox using the Front Desk Starter test payment link, an example.com identity and Stripe test payment methods. Check mode before submitting. Never use a real card. Complete the returning /sandbox page within an hour, then cancel the matching sandbox subscription. The status expires after one day and expired rows are pruned by subsequent signed events. Preview data is disposable.
- Run node checks/sandbox.mjs in addition to the two suites below. Local rejection tests include invalid signatures, production origin, live events, unpaid, wrong amount, wrong payment link, invalid checkout token, replay, duplicate submission and revoked access.

## Additional local billing regression tests

Run node checks/billing.mjs. All three offers passed local tests with the catalog retrieved from Stripe. A one-cent invoice marked paid initially left a subscription active. The review branch now checks recurring price identities, amounts, quantities and intervals, the USD invoice reason, outstanding balance and the minimum first or renewal payment. Reduced payments and subscription updates outside regular billing go to review. Configure each sandbox plan with a recurring map from recurring price ID to monthly cents. Tests include missing line items, duplicate events, a normal renewal, a short payment, subscription changes and cancellation. Managed and Growth were tested with fixtures only. Signed Starter checkout on the isolated Cloudflare route remains a separate rehearsal.

## Design and decisions

- The website promotion remains $199 through December 31 Central, then $499. Care $49 per month. Front Desk Starter $299 setup plus $199 monthly for 250 minutes. Managed $499 plus $399 for 750 minutes. Growth $999 plus $899 for 750 minutes plus web and ads services. Local Ads $299 plus $499, client-funded media. Pilot scope and dates still require agreement.
- desk-code/core.mjs contains the approved Stripe catalog, five checks on payment context plus exact line items in the service, onboarding schema, deterministic phone and chat drafts, static checks, crypto and message templates. No OpenAI account or API spend is needed to assemble a draft. Chat selects public fields only. Manually review free text before any publication.
- functions/api/front/[action].js routes to desk-code/service.mjs. The Google pilot handler gains an import and one early return for a front_ OAuth state. All other pilot logic is unchanged. Setup lives at /frontdesk, with no new purchase links or homepage invitation. Keep sign-in separate from calendar consent. Google account email must be verified and match payment, with Gmail or Workspace authority. Review domain reassignment and recovery before launch. Owner access is limited to the verified Foldwell mailbox.
- Production requires CALENDAR_DB, GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. Use isolated D1 and OAuth credentials for staging. Tables prefixed fw_ are created lazily. Prefer a dedicated database before accepting client data. Set a separate high-entropy FRONT_KEY before first enrollment and plan migration before any rotation. Without it the Google secret is used for key derivation. AES-GCM protects submitted profiles and calendar refresh tokens with tenant context. Auth sessions are hashed and expire after one hour. Disconnect forgets local access and does not delete the calendar or revoke Google grants.
- Stripe route /api/front/stripe needs FRONT_STRIPE_SECRET (signing secret) and FRONT_STRIPE_READ (restricted read access to checkout line items, subscriptions, invoices and price information). No secret keys in source. Default to sandbox. FRONT_TEST_PLANS is a JSON object matching the plans structure keyed by sandbox payment link. Only FRONT_LIVE=yes enables the live catalog. Separate environments and databases. Never mix test and live data.
- Handle checkout.session.completed and checkout.session.async_payment_succeeded, invoice.paid, invoice.payment_failed, invoice.payment_action_required and customer.subscription updated, paused, resumed and deleted events. Raw body HMAC, a five-minute clock window, exact items and fetched current paid subscription are required. Webhook retries rely on Stripe redelivery on non-2xx. Reconcile missed or out-of-order events, partial refunds, disputes, expiry and price changes before enabling service. Recheck fresh entitlement immediately before any paid action. No paid operator exists on the server.
- D1 tracks setup, held welcome and reminder jobs at 24 and 72 hours, purchase and review notices, access holds and draft approvals. Owner dashboard totals use at most the latest 100 subscriptions and gross captured invoices. Costs are rough voice scenarios. No live call feed, actual P&L, payout reconciliation, call recording, or email sending. Pause stops new submissions and approval, not existing third-party calls. Never treat it as a carrier kill switch.
- desk-code/calendar.mjs implements token refresh, dedicated calendar availability, insert, move and cancel with readback. It is unconnected to Retell. Supply a verified caller, server-generated allowed UTC slots and a real tenant lock before use. Add time zone, holiday and business-hour rules, external busy time, recovery from ambiguous writes and revocation. Do not point customers at pilot_schedule.
- desk-code/provider.mjs builds Retell requests for an injected transport. Only the offline harness orchestrates them. Publication, tests, transfers and numbers are simulations. No real credentials, deployed trigger or budget enforcement. Never expose it as an HTTP handler. Confirm Tamsin ID, retention policy, verified callbacks, caller consent and customer-specific tool destinations. Keep automatic approval off. Add durable claims per stage, retry only safe operations with backoff, reconcile ambiguous provider writes and impose per-tenant and global spend caps.
- Draft QA is string and routing validation only. Require real voice tests, calendar conflict tests, transfer failure, voicemail, transcript authorization, emergency escalation, owner acceptance and customer sign-off. No autonomous email, external communication, number purchase, paid testing, trials, ads or other spend without explicit permission.
- Future Chad tasks should live in a private queue with tenant, purpose, allowed actions, maximum expense, approval, attempts and result. Default to read-only drafts with zero budget. No background agent has been deployed. Keep prospect records and suppression history out of the public repo.

## Evidence and next release

Run node checks/journey.mjs and node checks/calendar.mjs on Node 24. These use SQLite, generated signatures and mocked network calls. Both passed locally, including tenant isolation, replay, unauthorized approval, failed payment, recovery, cancellation, booking conflict, stale revisions and delivery gating. Local pilot tests cover landing and wrong-state redirect only. The fictional browser path was tested on Cloudflare at 390 × 844 through owner and client confirmation, stopping before provider testing. The later signed sandbox rehearsal above is separate from these local tests. No real Google, production D1, voice appointment or customer delivery test in this session.

1. Extend the isolated checkout rehearsal with a dedicated staging OAuth callback and restricted test read credentials for the full service. Preview hosts still reject /api/front by design. Test full signed payment, repeated/out-of-order events, revocation, subscriber changes, user identities and rollback. Review logs for sensitive values. Add request-size streaming limits and edge protection.
2. Add scheduled queue processing, deduplication, stale-job checks, provider reconciliation, fail-closed spending controls and a private owner event feed. Store an encrypted verified delivery address only after the privacy and retention review. Prove reminder suppression, failure alerts and approval boundaries with a mock mailbox.
3. Verify customer call actions and ingestion, test one fully authorized pilot, then seek production approval. For rollback revert only the reviewed changes, disable new webhook delivery and preserve D1 records. No destructive schema changes.

## Unit economics • estimates in USD

Avery showed $0.105/min in Retell. Allow a further $0.015/min for US Twilio telephony if separate, plus $2/month per local number. At full included usage this is $32 Starter and $92 Managed or Growth. Check the actual invoice for bundled components. Example US domestic card + Billing + applicable no-code Tax assumption of 2.9% + $0.30, 0.7% and 0.5% gives about $8.46, $16.66 and $37.16 on the three recurring prices before tax. Monthly remainder is approximately $158.54, $290.34 and $769.84 before labor, support, other services, recording, analysis, transfers, SMS, overages, refunds and other overhead. Apply actual account rates to setup charges too. These are not net profits.

Chat starts at $0.002 per AI message. 1,000 replies start at $2 before tools or model upgrades. Test a $49 monthly add-on with a 1,000-reply cap and stop at cap, subject to approval. No pricing changed. Cloudflare free allowances include 100,000 Workers requests/day and D1 5 million rows read and 100,000 written daily. Google Calendar standard tier has usage limits. Confirm actual quotas, alerts, email provider pricing and retention before scale. No paid API activation in this build.

Sources
- https://www.retellai.com/pricing
- https://www.retellai.com/
- https://docs.retellai.com/api-references/create-phone-number
- https://docs.stripe.com/webhooks
- https://stripe.com/pricing
- https://stripe.com/billing/pricing
- https://stripe.com/tax/pricing
- https://developers.cloudflare.com/d1/platform/pricing/
- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.google.com/workspace/calendar/api/guides/quota

## Notification and activity review pass

Run node checks/notifications.mjs and node checks/journey.mjs. The full-service owner view composes held messages from D1 jobs on demand. Welcome, 24-hour and 72-hour reminders have 24-hour eligibility windows. Completed onboarding suppresses remaining intake reminders. Customer messages pause for account holds, global pause or inactive billing. The owner may dismiss jobs. Alerts cover purchases, intake, draft check failures, billing review and confirmation for provider testing. A creation template exists but requires a future verified provider event. No mail provider, background scheduler or live Retell ingestion is connected. No messages have been sent.

In the browser-only /frontdesk preview use View as owner to step the test clock before submitting. Refresh resets state. Show fictional call history populates two sample transcripts, a missed call and an appointment for search and filtering. The separate Stripe sandbox path has no sample activity or role switch.

Cloudflare preview a42ce49 was browser-tested for reminder expiration at 24, 72 and 96 hours, all three activity filters and transcript keyword search. Counts use singular and plural labels in the follow-up patch.

## Offline fulfillment recovery

Run node checks/recovery.mjs on Node 24. The offline resumeSimulation helper in desk-code/recovery.mjs uses SQLite-compatible step claims keyed by subscription and operation. It checks the current billing and approval state before each step, resumes from saved identifiers, requires an explicit integer budget for simulated publication and number assignment, and blocks ambiguous writes for manual reconciliation. Only simulated QA retries automatically. Local tests covered concurrent attempts, a lost number response, changed configuration, cancellation, a pause after publication, missing budget and resumption. All six local suites passed. No network route or scheduler calls this helper. Before any production adaptation require a transactional spend reservation, encrypted number storage, a verified provider lookup for recovery, durable delivery deduplication and explicit owner authorization.

## Owner dashboard preview

Select View as owner at /frontdesk on the review host. Overview, Pipeline, Approvals, Activity, Messages and System use fictional browser state. Explore the monthly contribution slider, sample weekly chart, editable prospect stages and sample approval. No prospect details are persisted or sent. Pause affects the preview only. Run node checks/owner.mjs in addition to the other local tests.

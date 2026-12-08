# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2026-12-06 · 最终试听和 WAV 编码使用同一个含完整卷积尾音的缓冲，波形分别标记干声和尾音终点。 — why: 剪辑者需要知道镜头应留到哪里，仅核对文件比干声长不能证明尾段有声。 (from run_15bfa6b1-621-design)

## Open issues
- 2026-12-08 · QA keeps finding: semantic:route:pricing:cta:/api/pay/checkout/:CTA target /api/pay/checkout/ is not a configured route — why: it blocked 3 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 3×] (from run_3400ba2e-9e9-infra-qa)
- 2026-12-08 · QA keeps finding: commerce:site-payment-unwired:pro-year:/pricing/ — the pricing page sells the "pro-year" plan but has no checkout link for it: give that plan's call to action <a href="/api/pay/checkout?plan=pro-year" d — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_6a26ee1b-361-infra-qa)
- 2026-12-08 · QA keeps finding: site-outcome:checkout-sign-in-return: a signed-out visitor who presses buy is sent to sign in (a sign-in on /), but nothing on the way carries the checkout to go on to, so after signing in the buyer lan — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_6a26ee1b-361-infra-qa)
- 2026-12-08 · QA keeps finding: site-outcome:checkout-manage-missing: the site sells a subscription and its pricing page offers no way to manage or cancel it, on the page or in its menus (a control marked data-shipsite-billing-portal  — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_6a26ee1b-361-infra-qa)
- 2026-12-08 · QA keeps finding: site-outcome:checkout-plan-limits: GET /api/pay/plan gives a signed-out visitor limits null: it answers every caller with the limits of their own plan (the free one too), from the same numbers the Worke — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_6a26ee1b-361-infra-qa)
- 2026-12-07 · QA keeps finding: semantic:backend:sign-in-readiness:ready:/api/auth/google/start does not send a browser to Google's sign-in (HTTP 500) while /api/auth/config says sign_in_ready true: the two answers must agree — why: it blocked 3 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 3×] (from run_d951a4b6-892)
- 2026-12-07 · QA keeps finding: route-1:jtbd-e2e-failed:single-mix,batch-mix:single-mix:sample:hear-and-save:acceptance_failed:single-mix:hear-and-save: click "Pause original": nothing on the page matches it — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_9d36d38b-259-infra-qa)
- 2026-12-07 · QA keeps finding: semantic:backend:sign-in-readiness:not-ready-script:/api/auth/google/start answers a script's call with HTTP 303 while /api/auth/config says sign_in_ready false: expected 409 {"error":"google_auth_not_c — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_dca29c5d-ea4-infra-qa)

## Lessons
- 2026-12-08 · The sign-in "Sign-in could not be verified" (state_failed) had two causes, both fixed: (1) the remote D1 tables oauth_states/orders/plan_grants still had an early draft shape, so CREATE TABLE IF NOT EXISTS never repaired — why: The owner hit state_failed on every real sign-in (orq_r1vk29zz7h, blocked 3 QA rounds); the draft-schema cause is invisible in the Worker source and only shows in remote D1. (from run_e05129b7-061)
- 2026-12-08 · The header's [data-shipsite-google-login] label lives in components/AccountArea.tsx's ENGLISH constant, not lib/ui-strings.ts: SiteChrome renders <AccountArea /> with no labels prop, so changing ui-strings alone does not — why: QA replayed a proof that only changed ui-strings and the header still read "Sign in"; the ui-strings edit alone made the replay fail twice before AccountArea's fallback was found as the render root. (from run_e062145d-d81)
- 2026-12-08 · Stripe Managed Payments (on by default on this owner's account) rejects checkout sessions for products without a tax_code; all our products carry txcd_10103000 (SaaS personal use). A new product must set tax_code or chec — why: Signed-in checkout returned HTTP 500; the dev log showed nothing — a direct curl to the Stripe API revealed "Managed Payments requires tax_code". (from run_6a26ee1b-361)
- 2026-12-07 · The turn-4/5 tree wipe was recovered from the run-branch tarball, which was an older commit: re-applying edits from memory is not enough — diff lib/site-config.json against review_diff after any restore; the tarball vers — why: A restore-by-tarball reintroduced stale content that no check flagged because the build still passed; only review_diff against the run's start showed it. (from run_9d36d38b-259)
- 2026-12-07 · The free batch limit (free 1, Pro 10) is shown as a LimitCard at the batch control but must never refuse the free render: free files still process one at a time. — why: Slicing the batch to the free allowance broke the frozen acceptance sample batch-mix/two-wavs (expected 2 [data-wav]) and propose_sample_amendment is refused for file inputs; QA's gate hard-requires the old sample to pass. (from run_f0b3517f-3c5)
- 2026-12-07 · This sandbox cannot curl workers.dev hosts (DNS fails, exit 6/000): verify a Worker route with npx wrangler dev --env preview --local against a wiped .wrangler/state instead, and npx wrangler deploy --env preview --name  — why: Two repair runs hit "curl: exit 6" to the dev Worker; the local wrangler dev with real env bindings exercised the identical deployed code (200 + evt_ row on wiped state), and the deploy itself succeeded with no HTTP check possible. (from run_fca2a403-d4a)
- 2026-12-07 · The Worker must bootstrap its own D1 schema: the build check and a first boot start from an empty local D1, so any /api route that writes (even rate_limits) needs backend/api.mjs's idempotent CREATE TABLE IF NOT EXISTS b — why: The events route 500'd with "no such table: rate_limits" on the check's empty local D1 even after migrations were applied to both remote databases; adding SCHEMA + ensureSchema in backend/api.mjs cleared the tool-smoke line. (from run_fca2a403-d4a)
- 2026-12-07 · The token-cascade check pairs every stylesheet token ending in "-ink" (like --accent-ink) with the page ground --background and demands 4.5:1, even when the token is only painted on --accent surfaces; so light inks for a — why: After switching the site to a white background (orq_rve8wob17r), --accent-ink #fff6f7 — correct on the rose accent at ~5:1 — still failed the cascade pairing against white at 1.06:1 and blocked the build check. (from run_d21328fc-350)

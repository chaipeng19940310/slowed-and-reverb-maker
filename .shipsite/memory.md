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
- 2026-12-07 · QA keeps finding: semantic:backend:sign-in-readiness:not-ready-script:/api/auth/google/start answers a script's call with HTTP 303 while /api/auth/config says sign_in_ready false: expected 409 {"error":"google_auth_not_c — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_dca29c5d-ea4-infra-qa)

## Lessons
- 2026-12-07 · This sandbox cannot curl workers.dev hosts (DNS fails, exit 6/000): verify a Worker route with npx wrangler dev --env preview --local against a wiped .wrangler/state instead, and npx wrangler deploy --env preview --name  — why: Two repair runs hit "curl: exit 6" to the dev Worker; the local wrangler dev with real env bindings exercised the identical deployed code (200 + evt_ row on wiped state), and the deploy itself succeeded with no HTTP check possible. (from run_fca2a403-d4a)
- 2026-12-07 · The Worker must bootstrap its own D1 schema: the build check and a first boot start from an empty local D1, so any /api route that writes (even rate_limits) needs backend/api.mjs's idempotent CREATE TABLE IF NOT EXISTS b — why: The events route 500'd with "no such table: rate_limits" on the check's empty local D1 even after migrations were applied to both remote databases; adding SCHEMA + ensureSchema in backend/api.mjs cleared the tool-smoke line. (from run_fca2a403-d4a)
- 2026-12-07 · The token-cascade check pairs every stylesheet token ending in "-ink" (like --accent-ink) with the page ground --background and demands 4.5:1, even when the token is only painted on --accent surfaces; so light inks for a — why: After switching the site to a white background (orq_rve8wob17r), --accent-ink #fff6f7 — correct on the rose accent at ~5:1 — still failed the cascade pairing against white at 1.06:1 and blocked the build check. (from run_d21328fc-350)

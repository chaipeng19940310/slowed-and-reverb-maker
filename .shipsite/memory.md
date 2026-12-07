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
_(none yet)_

## Lessons
- 2026-12-07 · The token-cascade check pairs every stylesheet token ending in "-ink" (like --accent-ink) with the page ground --background and demands 4.5:1, even when the token is only painted on --accent surfaces; so light inks for a — why: After switching the site to a white background (orq_rve8wob17r), --accent-ink #fff6f7 — correct on the rose accent at ~5:1 — still failed the cascade pairing against white at 1.06:1 and blocked the build check. (from run_d21328fc-350)

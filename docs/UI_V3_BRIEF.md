# Pakka Bol — UI/UX V3 Brief

## What Makes the References Feel Premium
1. **Generous breathing room:** Clean canvas-to-surface contrast and 8px-grid spacing let numbers and labels stand out without clutter.
2. **Unmistakable hierarchy:** One hero focal point per screen (centred mic when speaking, clear stat tiles on dashboard), supported by three text sizes.
3. **Calm flat surfaces:** Whitespace and 1px hairlines separate sections instead of nested boxes or drop shadows.
4. **Crisp state feedback:** Explicit voice state labels, smooth transitions, and scannable status pills make every step obvious.

## Specific Weaknesses in Current Pakka Bol UI
1. **Nested cards:** `voice.js` places `pb-card` inside `pb-card` for read-back and missing-field prompts; `receiver.js` stacks multiple bordered cards.
2. **Inconsistent type scale:** Inline `font-size` overrides (`11px`, `13px`, `14px`, `18px`) break a 3-size typographic system.
3. **Abrupt loading & navigation:** Dashboard and Detail show `"Loading..."` text instead of fixed-height skeletons; list navigation lacks in-memory cache and scroll restore.
4. **In-flight & state gaps:** Buttons lack busy/disabled states during async submits, and the mic lacks an explicit state pill (`Ready` / `Listening` / `Processing` / `Check` / `Saved` / `Error`).

## 8 Rules for V3
1. **Navy Pakka Bol identity:** Keep `#1B3A6B`, speech-bubble-with-tick mark, ledger tables, and light theme only.
2. **Three text sizes + tabular numerals:** Title (`24px`), body (`16px`), meta/label (`13px`); `tabular-nums` for quantities, ₹ amounts, and challans.
3. **No card-inside-card:** Max one bordered container level; use hairlines and whitespace inside.
4. **Reuse all JS logic:** Zero changes to APIs, DB, voice state machine, timeouts, or echo guard.
5. **Explicit voice states:** Show text state labels (`Ready`, `Listening`, `Processing`, `Check`, `Saved`, `Error`) alongside the mic.
6. **Zero layout shift:** Fixed-height skeletons, in-memory list cache with background refresh, and scroll restore.
7. **Smoothness & safety:** `120–160ms` transitions, `prefers-reduced-motion` static ring, and busy button states to prevent double submits.
8. **Honesty & accessibility:** Keep all legal/privacy disclaimers, WCAG AA contrast (`4.5:1` / `3:1`), `44px` mobile targets, and zero horizontal scroll.

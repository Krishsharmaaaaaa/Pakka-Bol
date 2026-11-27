# Pakka Bol — Project State

- **Last Updated:** 2026-11-27 14:33 IST
- **Current Design System:** v2.1 (Navy B2B SaaS Identity + Stage 2 Readiness Polish on branch `ui-redesign`)
- **Current Checkpoint:** Stage 2 Readiness & Polish Pass Complete (`36/36` pytest passing)
- **Git Branch:** `ui-redesign`

## File Map
- `frontend/icons.svg` — 24x24 stroke icon sprite (14 symbols, referenced as `/static/icons.svg#...`)
- `frontend/style.css` — `--pb-*` tokens, `@font-face "PB Devanagari"`, responsive shell (232px sidebar / 72px rail / 64px mobile bottom tab bar)
- `frontend/index.html` — Supplier app shell, skip link, trust footer, native privacy `<dialog>`
- `frontend/ui.js` — Shared DOM-safe components (`button`, `iconButton`, `badge`, `chip`, `banner`, `statTile`, `emptyState`, `bindDialog`, `formatINR`, `formatIST`, `waitingText`, `statusMeta`)
- `frontend/app.js` — Hash router, Dashboard (launcher, 3 tiles, Needs attention, Recently confirmed, Empty state), Deliveries (7-col table + skeleton + retry), Delivery detail (statements, timeline, receiver link)
- `frontend/voice.js` — Speak/Check/Save stepper, 7fr/5fr layout, Web Speech state machine, sticky `<dl>` details
- `frontend/receiver.html` & `frontend/receiver.js` — 480px standalone `/r/<token>` receiver flow
- `frontend/styleguide.html` — Unlinked static design & voice state reference
- `tests/test_ui_static.py` & `tests/test_design_tokens.py` — Static asset/SVG/status checks & WCAG contrast verification
- `backend/*`, `tests/test_*.py` — Preserved intact

## Known Issues & UNVERIFIED Items
- Docker `docker compose up --build`: **BLOCKED / NOT VERIFIED** in sandbox (Docker Desktop pipe access denied; `docker-compose config -q` passed).
- Live browser typed E2E, responsive viewports (`1440x900`, `1024x768`, `768x1024`, `360x800`), screenshots, and live microphone speech runs: **UNVERIFIED** (no headless browser or microphone in sandbox).

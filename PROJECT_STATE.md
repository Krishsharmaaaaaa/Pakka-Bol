# Pakka Bol — Project State

- **Last Updated:** 2026-11-27 13:30 IST
- **Current Design System:** v2 (B2B SaaS Redesign on branch `ui-redesign`)
- **Current Checkpoint:** CP1 complete (Tokens, Devanagari font-face, SVG sprite, app shell)
- **Git Branch:** `ui-redesign`

## File Map
- `frontend/icons.svg` — 24x24 stroke icon sprite (14 symbols)
- `frontend/style.css` — `--pb-*` tokens, `@font-face "PB Devanagari"`, responsive shell (sidebar / tablet rail / mobile bottom bar)
- `frontend/index.html` — App shell, skip link, trust footer, native privacy `<dialog>`
- `frontend/ui.js` — Pending (CP2)
- `frontend/app.js` — Existing P0 implementation (to update in CP3 & CP5)
- `frontend/voice.js` — Existing P0 implementation (to update in CP4)
- `frontend/receiver.html`, `frontend/receiver.js` — Existing P0 implementation (to update in CP6)
- `backend/*`, `tests/*` — Preserved intact

## Verification Status
- `pytest -v`: Passing (30/30 on Stage 0; re-running at each CP)
- Docker `docker compose up --build`: **BLOCKED / NOT VERIFIED** in sandbox (Docker Desktop pipe access denied)
- Browser microphone & live speech: **UNVERIFIED** without microphone

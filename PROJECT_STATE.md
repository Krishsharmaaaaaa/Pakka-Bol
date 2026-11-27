# Pakka Bol — Project State

- **Last Updated:** 2026-11-27 13:33 IST
- **Current Design System:** v2 (B2B SaaS Redesign on branch `ui-redesign`)
- **Current Checkpoint:** CP7 complete (`frontend/styleguide.html`, `tests/test_ui_static.py`, `tests/test_design_tokens.py` — 35/35 pytest passing)
- **Git Branch:** `ui-redesign`

## File Map
- `frontend/icons.svg` — 24x24 stroke icon sprite (14 symbols)
- `frontend/style.css` — `--pb-*` tokens, `@font-face "PB Devanagari"`, responsive shell
- `frontend/index.html` — App shell, skip link, trust footer, native privacy `<dialog>`
- `frontend/ui.js` — Shared DOM-safe components (`button`, `iconButton`, `badge`, `chip`, `banner`, `statTile`, `emptyState`, `bindDialog`, `formatINR`, `formatIST`, `waitingText`, `statusMeta`)
- `frontend/app.js` — To update in CP3 & CP5
- `frontend/voice.js` — To update in CP4
- `frontend/receiver.html`, `frontend/receiver.js` — To update in CP6
- `backend/*`, `tests/*` — Preserved intact

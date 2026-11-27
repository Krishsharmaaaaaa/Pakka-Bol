# Pakka Bol — Project State

- **Last Updated:** 2026-11-27 13:33 IST
- **Current Design System:** v2 (B2B SaaS Redesign on branch `ui-redesign`)
- **Current Checkpoint:** CP2 complete (`frontend/ui.js` shared components, `statusMeta`, formatters, native `<dialog>` helper)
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

# Pakka Bol — Manual Voice & Browser Verification Checklist

Run these checks locally on a machine with **Docker Desktop**, **Google Chrome**, and a **working microphone** over `http://localhost:8000` (or HTTPS). Update each item's status (`PASS` / `FAIL` / `NOT RUN`) and add short notes before final submission.

| # | Check | How to Test | Expected Result | Status | Notes |
|---|---|---|---|---|---|
| 1 | Clean-clone Docker build & persistence | Clone repo to temp dir (no `.env`), run `docker compose up --build`, create 1 delivery, `docker compose down && docker compose up` | `/api/health` returns `200`; delivery remains in SQLite after restart | NOT RUN | |
| 2 | Quiet room live speech (10 trials) | On **New delivery**, tap mic and speak Hinglish delivery sentences in a quiet room | Raw speech appears under **Heard** with matched words highlighted; missing fields trigger spoken follow-up | NOT RUN | |
| 3 | Noisy room live speech (10 trials) | Repeat with ambient fan/street noise | App reads back structured summary; errors are caught before saving | NOT RUN | |
| 4 | Voice correction (`"Nahi, quantity 22 karo"`) | After read-back, speak `"Nahi, quantity 22 karo"` | Quantity updates, chip switches to `Edited` with `(was: <old>)`, read-back repeats with `22` | NOT RUN | |
| 5 | Similar-customer hint | Record a delivery for `Sharma Traders`, then start another with `Sharma Kirana` | `"Similar to existing: Sharma Traders"` appears with one-tap `"Use this name"` | NOT RUN | |
| 6 | Two unclear confirmations | On `Check before saving`, stay silent or say `"hmm"` twice | Large **`Haan, sahi hai`** / **`Nahi, badlo`** buttons remain visible and actionable | NOT RUN | |
| 7 | Mic permission denied | Block microphone permission in Chrome site settings and tap mic | Clear recovery banner opens; **`Type instead`** panel opens automatically | NOT RUN | |
| 8 | Unsupported browser fallback | Open `http://localhost:8000` in Firefox or Safari | Banner explains voice unavailability; typed input + **`Sample sentence`** (`Sample` badge) complete full flow | NOT RUN | |
| 9 | Two-window receiver flow (confirm + discrepancy) | Open supplier on `localhost:8000` Window 1; open receiver link in Window 2 and report `"20 mein se 18 aaye, 2 toote hue"` | Receiver sees `"Supplied 20 → You received 18 (-2)"`; second submit returns `409`; supplier detail shows both statements side-by-side | NOT RUN | |
| 10 | Responsive & keyboard accessibility | Test `1440×900` and `360×800`, `200%` zoom, Tab navigation | Zero horizontal scroll (`scrollWidth <= innerWidth`), clear focus rings, no clipped Devanagari | NOT RUN | |

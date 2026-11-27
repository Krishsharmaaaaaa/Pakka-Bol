# Pakka Bol

Voice-first delivery recording and receiver acknowledgement for small Indian suppliers.
Built for the Scaler x Wispr Flow India Runs on Voice hackathon (Round 2).

## What Pakka Bol Is (and Is Not)

**Product core:** Speak, Structure, Verify, Confirm, Preserve.

Pakka Bol lets a small supplier speak a delivery in Hindi or Hinglish (or use the typed/sample fallback), hear and see the structured read-back, correct any field by voice or tap, confirm to save, and share a one-time link where the receiving clerk or shopkeeper confirms receipt or reports a quantity/damage difference — storing both statements separately with IST timestamps.

**Non-goals (not built):**
- Not a ledger, accounting app, GST/invoicing tool, payment tracker, inventory system, route planner, or fleet-management tool.
- No WhatsApp Business API integration, user accounts, notifications, fake analytics, or blockchain.
- **Legal honesty:** Saved records are organised delivery records, **not** legal certificates or legally admissible evidence. A receiver link proves possession of the link, **not** the receiver's identity.

---

## Evidence Classification

We separate verified facts from untested assumptions, hypotheses, and future plans:

- **VERIFIED FACTS (with source type):**
  - The hackathon brief requires speech as the primary way to complete the main task (official Round 2 dashboard text).
  - Competitor context from public sources: Vyapar vendor pages list proof-of-delivery uploads and consignee confirmation before challan-to-invoice conversion (app not tested by us); Onfleet POD supports photo, barcode, signature, ID verification, and notes (vendor page); Tookan plans range from $49 to $299/month (comparison article); an OkCredit co-founder mentioned a "voice feature" (scope unknown).
  - MSME Samadhaan portal recorded 2,56,892 delayed-payment applications by micro and small enterprises up to Dec 2025 (Ministry reply reported in news). This is **indirect context** about payment disputes only; it does not measure delivery-quantity disputes and is not used as Pakka Bol's market size.
  - HCI / ASR research (abstract-level review): Medhi et al. (ACM ToCHI 18(1), 2011) found text interfaces unusable for first-time low-literacy users and faster spoken dialog use once understood; Suhm, Myers, Waibel (ACM ToCHI 8(1), 2001) showed switching modality speeds error correction; Javed et al. (LAHAJA, Interspeech 2024) showed Hindi ASR drops for regional accents and named entities; Bhogale et al. (Vistaar, Interspeech 2023) showed wide ASR variation across benchmarks/languages.
  - Browser speech recognition (`SpeechRecognition` / `webkitSpeechRecognition`) requires an internet connection, microphone permission, and HTTPS or `localhost`, working primarily in Chrome-based browsers.
- **ASSUMPTIONS (untested):**
  - Small suppliers deliver goods on credit; Hinglish recognition is accurate enough once paired with spoken read-back and voice/tap correction; receiving clerks will speak into a phone or laptop at handover.
- **HYPOTHESES (not proven):**
  - We hypothesise that two-sided spoken acknowledgement is underserved, could reduce delivery-quantity disputes, and that receivers will respond via a lightweight link. **No customer interviews, pilots, willingness-to-pay data, or market-size figures exist yet.**
- **FUTURE PLANS (P1 / P2):**
  - P1 (optional after P0): fuzzy customer suggestions, damaged-quantity extraction, aging highlights, void-with-reason, Hindi/English label toggle, printable view, `navigator.share` / `wa.me` share link, pitch/demo docs.
  - P2 (future): offline queue/PWA, more Indian languages, user accounts, OTP verification, hash chain, CSV/PDF export.

---

## Prerequisites & One-Command Start (Docker)

- **Prerequisite:** Docker Desktop (or Docker Engine + Compose).
- **No secret keys or `.env` file are required.**

Start with one command from the repository root:

```bash
docker compose up --build
```

Then open: **http://localhost:8000**

If port `8000` is already in use:

```bash
PORT=8001 docker compose up --build
```
Then open `http://localhost:8001`.

To stop:

```bash
docker compose down
```

### Local Python Run (Alternative without Docker)

```bash
pip install -r requirements.txt
uvicorn backend.main:app --host 0.0.0.0 --port 8000
```

---

## Environment Variables

All environment variables are optional (see `.env.example`):

| Variable | Default | Description |
|---|---|---|
| `DATA_DIR` | `/app/data` (in Docker) / `./data` (local) | Directory storing SQLite file `pakkabol.db` |
| `SUPPLIER_NAME` | `Demo Supplier` | Supplier name attached to new records |
| `SEED_DEMO_DATA` | `true` (in Docker) / `false` (local) | Seeds 3 demo records (`input_mode='seed'`) when DB is empty |
| `PORT` | `8000` | HTTP server port |

### Demo Data (`SEED_DEMO_DATA`)

`docker-compose.yml` sets `SEED_DEMO_DATA=true` by default so a first-time run starts with 3 clearly labelled **`Demo data`** records (`DEMO-101` awaiting receiver, `DEMO-102` confirmed, `DEMO-103` 18-of-20 difference). Real deliveries created later are counted together with demo rows on the dashboard and carry no demo label.

- **Turn demo data off:** run `SEED_DEMO_DATA=false docker compose up --build`.
- **Start with an empty database:** stop the container (`docker compose down`), remove `data/pakkabol.db`, and start with `SEED_DEMO_DATA=false docker compose up --build`.
- **API behaviour:** `GET /api/summary` excludes `input_mode='seed'` by default (`include_demo=false`); the dashboard passes `?include_demo=true` whenever demo rows are present so tiles, the Needs-attention table, and the Deliveries list always agree.

---

## How Voice Works & Its Limits

- Uses the browser's Web Speech API (`window.SpeechRecognition || window.webkitSpeechRecognition`) in `hi-IN` (with automatic `en-IN` fallback on `language-not-supported`) and `window.speechSynthesis` for Hinglish read-back.
- **Internet required:** Chrome sends audio to the browser vendor's speech recognition service.
- **Browser & origin rules:** Works best in Chrome-based browsers over `https://` or `http://localhost`. A second phone accessing a laptop over plain `http://<LAN-IP>:8000` will not be granted microphone access by Chrome; for the demo, use two browser windows on `localhost:8000` (or an HTTPS tunnel).
- **Echo & silence guards:** The mic opens 300 ms *after* read-back speech finishes (`onend` with an 8 s timeout guard). Silence for 6 seconds prompts `"Awaaz saaf nahi aayi, dobara boliye"`. Two failed voice steps automatically open typed fallback; two unclear confirmations show large `Haan` / `Nahi` buttons.
- **Typed & sample fallback:** Always available (`"Type instead"` and `"Use sample sentence"`), explicitly stored and displayed as `typed` or `sample` (never disguised as voice).

---

## Privacy & Security Notes

- **Privacy:** Audio is **never** recorded or stored by Pakka Bol. Only the text transcript is saved in SQLite. Browser speech recognition sends audio to your browser vendor's speech service.
- **Security implemented in P0:**
  - Server-side validation (Pydantic + range/length checks, max 1000-char transcripts, server-derived `status`).
  - Parameterised SQLite queries (`PRAGMA foreign_keys = ON`).
  - XSS-safe DOM rendering (`textContent` only; no `innerHTML` with user data).
  - Security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Content-Security-Policy`).
  - 128-bit `secrets.token_urlsafe(16)` receiver tokens, never exposed in list endpoints, single-response lock (`409 Conflict`), generic `404` for unknown tokens, minimum fields on `/api/receiver/{token}`.
  - Per-process in-memory rate limiting (`60` requests/minute per client IP) applied strictly to receiver token endpoints (`GET /api/receiver/{token}` and `POST /api/receiver/{token}/respond`). Supplier endpoints and `/api/parse` are not rate-limited.
- **Known limitations:**
  - Speech recognition errors on accents, background noise, and customer/brand names (mitigated by read-back + voice/tap correction).
  - No user accounts or authentication (single-supplier MVP).
  - Rate limit is per-process in-memory; multi-worker deployments track limits per worker.
  - Receiver link does not verify identity; records are not legally binding certificates.

---

## Project Structure

```text
.
├── backend/
│   ├── __init__.py
│   ├── db.py          # SQLite schema, UTC/IST helpers, serializers
│   ├── main.py        # FastAPI routes, security headers, static serving
│   ├── models.py      # Pydantic validation & structured errors
│   ├── parser.py      # Deterministic Hinglish/Hindi (Roman + Devanagari) parser
│   ├── replies.py     # Reply intent interpreter (confirm/reject/edit/receiver)
│   └── seed.py        # Optional SEED_DEMO_DATA=true demo seeder
├── frontend/
│   ├── icons.svg        # 24x24 stroke SVG icon sprite
│   ├── index.html       # Supplier app shell (sidebar / rail / bottom tab bar + privacy dialog)
│   ├── style.css        # Design system tokens (--pb-*), PB Devanagari font-face, responsive layout
│   ├── ui.js            # Reusable DOM-safe components, statusMeta, INR/IST formatters
│   ├── app.js           # Router, Dashboard, Deliveries list & detail
│   ├── voice.js         # Web Speech engine & New Delivery state machine
│   ├── receiver.html    # Standalone receiver acknowledgement page (/r/<token>)
│   ├── receiver.js      # Receiver voice + button confirm/discrepancy flow
│   └── styleguide.html  # Unlinked design reference (not part of product flow)
├── tests/
│   ├── test_api.py
│   ├── test_design_tokens.py
│   ├── test_parser.py
│   ├── test_receiver.py
│   ├── test_replies.py
│   └── test_ui_static.py
├── data/              # SQLite volume mount (git-ignored)
├── Dockerfile
├── docker-compose.yml
├── .env.example
├── .gitattributes
├── .gitignore
├── .dockerignore
├── requirements.txt
└── README.md
```

---

## 2-Minute Live Demo Script

1. **0:00 — Problem & Dashboard:** Open `http://localhost:8000` in Chrome. Point out the 1-line summary (`"Record a delivery by voice. The receiver confirms or reports a difference."`), the single voice launcher card, and the 3 honest status tiles.
2. **0:15 — Supplier Speaks:** Click **Record a delivery** → tap the mic and speak: `"Ramesh Traders ko 20 boxes deliver kiye, amount 12,000 rupees, challan number 104"`. Show the raw transcript under **Heard** with matched words highlighted, and the structured fields on the right.
3. **0:40 — Voice Edit:** When Pakka Bol reads back the summary and asks `"Kya ye sahi hai?"`, reply `"Nahi, quantity 22 karo"`. Show the `Edited` chip with `(was: 20)` and the updated spoken read-back.
4. **1:00 — Confirm & Share Link:** Say `"Haan"` to save. Copy the generated `/r/<token>` receiver link.
5. **1:20 — Receiver Reports Discrepancy:** Open the receiver link in a second Chrome window on `localhost:8000`. Speak `"22 mein se 18 boxes aaye, 2 toote hue"` (or use the discrepancy button). Point out the live math preview (`"Supplied 22 boxes → You received 18 (-4)"`), plain read-back, and single-response lock.
6. **1:45 — Two-Sided Record:** Switch back to the Supplier Dashboard and open the delivery detail page. Show the supplier's statement and receiver's statement side-by-side with IST timestamps, plus the `"identity not verified"` / `"not a legal certificate"` honesty labels.
7. **2:00 — Close:** Highlight zero external dependencies, local SQLite persistence, and full typed/sample fallback when speech is unavailable.

---

## Running Tests & Verification Results

Run the automated test suite:

```bash
python -m pytest -v
```

### Automated Test Results (Observed)

- **`python -m pytest -v`:** **36 passed** (`35` core + `1` receiver rate-limit test across `test_parser.py`, `test_replies.py`, `test_api.py`, `test_receiver.py`, `test_ui_static.py`, `test_design_tokens.py`) in `1.60s` (including persistence across app restarts, duplicate challan `409`, second receiver response `409`, unknown token `404`, receiver rate limiting `429`, `Referrer-Policy: no-referrer` and CSP headers, seed summary exclusion, zero external URLs in frontend, SVG icon coverage, WCAG AA token contrast ratios, and full demo end-to-end API flow).
- **Live `uvicorn` probe:** Started `backend.main:app` on `127.0.0.1:8021` and verified `200 OK` on `/api/health`, `/`, `/r/demo`, `/static/style.css`, `/static/icons.svg`, `/static/ui.js`, `/static/voice.js`, `/static/app.js`, `/static/receiver.js`, and `/static/styleguide.html`.
- **Docker (`docker compose up --build` & clean-clone Docker test):** **BLOCKED / NOT VERIFIED** in this sandbox (`permission denied while trying to connect to the docker API at npipe:////./pipe/docker_engine`); `docker-compose config -q` passed static validation.

See [docs/MANUAL_VOICE_CHECKLIST.md](docs/MANUAL_VOICE_CHECKLIST.md) for the full PASS / FAIL / NOT RUN manual browser & speech checklist.

---

## Built During the Hackathon

- **Timeline in git history:** First commit on `2026-11-27 11:51 IST` (`176bbce`), followed by iterative UI/UX, security, and submission-readiness commits on `2026-11-27`.
- **Implementation:** Built from scratch using FastAPI, SQLite, and vanilla HTML/CSS/JS with zero starter templates and zero external frontend frameworks or CDNs (7,410 lines across `backend/`, `frontend/`, and `tests/`).

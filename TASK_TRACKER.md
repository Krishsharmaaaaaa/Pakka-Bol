# Pakka Bol — P0 Task Tracker

- [x] **Stage 1:** Read-only workspace inspection & plan approval
- [x] **Stage 2a:** Initialize Git (`main`), `.gitattributes`, `.gitignore`, `.dockerignore`, `.env.example`, `requirements.txt`, `Dockerfile`, `docker-compose.yml`
- [x] **Stage 2b:** `backend/db.py` (SQLite schema, UTC/IST helpers, foreign keys ON)
- [x] **Stage 2c:** `backend/models.py` (Pydantic schemas & server-side validation)
- [x] **Stage 2d:** `backend/parser.py` (Hinglish/Hindi Roman + Devanagari extraction)
- [x] **Stage 2e:** `backend/replies.py` (confirm/reject/edit/restart/cancel/receiver intents)
- [x] **Stage 2f:** `backend/seed.py` & `backend/main.py` (FastAPI routes, security headers, static serving)
- [x] **Stage 2g:** Initial unit & integration tests (`test_parser.py`, `test_replies.py`, `test_api.py`, `test_receiver.py`)
- [x] **Stage 3:** Frontend shell, design system, Dashboard, Deliveries list & detail
- [x] **Stage 4:** Voice engine (`voice.js`) & New delivery flow + typed/sample fallback
- [x] **Stage 5:** Receiver page (`/r/<token>`) with voice + button confirm/discrepancy
- [x] **Stage 6:** Complete 30-test `pytest` suite & live `uvicorn` HTTP probe (Docker build/up BLOCKED in sandbox -> commands documented for host)
- [x] **Stage 7:** `README.md`, original code line count, Git commit on `main`, P0 verification checkpoint

"""FastAPI application and HTTP/JSON API for Pakka Bol."""

from __future__ import annotations

import os
import secrets
import sqlite3
import time
from collections import defaultdict
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from backend.db import (
    compute_timeline,
    get_connection,
    init_db,
    serialize_delivery,
    serialize_receiver_response,
    utc_now_iso,
)
from backend.models import (
    APIError,
    CreateDeliveryRequest,
    InterpretReplyRequest,
    ParseRequest,
    ReceiverRespondRequest,
)
from backend.parser import parse_delivery_text
from backend.replies import interpret_reply
from backend.seed import seed_demo_data_if_enabled

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"


def get_supplier_name() -> str:
    return os.environ.get("SUPPLIER_NAME", "Demo Supplier").strip() or "Demo Supplier"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    seed_demo_data_if_enabled()
    yield


app = FastAPI(title="Pakka Bol", version="0.1.0", lifespan=lifespan)

# In-memory per-IP sliding-window rate limiter for public receiver token routes.
# Note: This limit is per-process (in-memory); multi-worker deployments track
# counts independently per worker. Supplier routes (/api/parse, /api/deliveries)
# are intentionally not rate-limited.
RECEIVER_RATE_LIMIT = 60
RECEIVER_RATE_WINDOW = 60.0
_receiver_rate_history: dict[str, list[float]] = defaultdict(list)


def check_receiver_rate_limit(request: Request) -> None:
    """Enforce a generous per-process, per-IP limit on receiver token endpoints."""
    client_ip = request.client.host if request.client else "unknown"
    now = time.time()
    cutoff = now - RECEIVER_RATE_WINDOW
    history = [t for t in _receiver_rate_history[client_ip] if t > cutoff]
    if len(history) >= RECEIVER_RATE_LIMIT:
        _receiver_rate_history[client_ip] = history
        raise APIError(
            "Too many requests from this IP address. Please wait a minute and try again.",
            status_code=429,
            field="rate_limit",
        )
    history.append(now)
    _receiver_rate_history[client_ip] = history


def reset_receiver_rate_limiter() -> None:
    """Clear in-memory receiver rate-limit history (used by tests)."""
    _receiver_rate_history.clear()


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; "
        "script-src 'self'; "
        "style-src 'self'; "
        "img-src 'self' data:; "
        "connect-src 'self'; "
        "base-uri 'self'; "
        "form-action 'self'; "
        "frame-ancestors 'none'"
    )
    return response


@app.exception_handler(APIError)
async def api_error_handler(_request: Request, exc: APIError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": exc.message, "field": exc.field},
    )


@app.exception_handler(RequestValidationError)
async def validation_error_handler(
    _request: Request, exc: RequestValidationError
) -> JSONResponse:
    first = exc.errors()[0] if exc.errors() else {}
    loc = first.get("loc", ())
    field = str(loc[-1]) if loc else None
    msg = first.get("msg", "Invalid input.")
    return JSONResponse(
        status_code=422,
        content={"error": msg, "field": field},
    )


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "app": "Pakka Bol"}


@app.post("/api/parse")
def api_parse(payload: ParseRequest) -> dict:
    return parse_delivery_text(payload.text)


@app.post("/api/interpret-reply")
def api_interpret_reply(payload: InterpretReplyRequest) -> dict:
    return interpret_reply(payload.text, payload.fields, payload.context)


@app.post("/api/deliveries", status_code=201)
def api_create_delivery(payload: CreateDeliveryRequest) -> dict:
    f = payload.fields
    supplier_name = get_supplier_name()
    item = f.item or f.unit
    amount_paise = int(round(f.amount * 100))
    if amount_paise <= 0:
        raise APIError("amount must be greater than 0.", status_code=422, field="amount")

    token = secrets.token_urlsafe(16)
    created_at = utc_now_iso()

    conn = get_connection()
    try:
        cur = conn.execute(
            """
            INSERT INTO deliveries (
                token, supplier_name, customer, item, quantity, unit,
                amount_paise, challan_number, original_transcript,
                input_mode, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'awaiting_receiver', ?)
            """,
            (
                token,
                supplier_name,
                f.customer,
                item,
                f.quantity,
                f.unit,
                amount_paise,
                f.challan_number,
                payload.original_transcript,
                payload.input_mode,
                created_at,
            ),
        )
        conn.commit()
        delivery_id = cur.lastrowid
    except sqlite3.IntegrityError as exc:
        raise APIError(
            "A delivery with this challan number already exists for this customer.",
            status_code=409,
            field="challan_number",
        ) from exc
    finally:
        conn.close()

    return {
        "id": delivery_id,
        "token": token,
        "status": "awaiting_receiver",
        "receiver_path": f"/r/{token}",
    }


@app.get("/api/deliveries")
def api_list_deliveries(
    status: str | None = Query(default=None),
) -> list[dict]:
    allowed_statuses = {
        "awaiting_receiver",
        "receiver_confirmed",
        "discrepancy",
        "voided",
    }
    if status and status not in allowed_statuses:
        raise APIError("Invalid status filter.", status_code=422, field="status")

    conn = get_connection()
    try:
        if status:
            rows = conn.execute(
                "SELECT * FROM deliveries WHERE status = ? ORDER BY id DESC",
                (status,),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM deliveries ORDER BY id DESC").fetchall()

        results = []
        for row in rows:
            item = serialize_delivery(row)
            # Never expose raw tokens in list endpoints; detail view provides receiver_path.
            item.pop("token", None)
            item.pop("receiver_path", None)
            results.append(item)
        return results
    finally:
        conn.close()


@app.get("/api/deliveries/{delivery_id}")
def api_get_delivery(delivery_id: int) -> dict:
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT * FROM deliveries WHERE id = ?",
            (delivery_id,),
        ).fetchone()
        if row is None:
            raise APIError("Delivery not found.", status_code=404, field="id")

        resp_row = conn.execute(
            "SELECT * FROM receiver_responses WHERE delivery_id = ?",
            (delivery_id,),
        ).fetchone()
        delivery = serialize_delivery(row)
        response = serialize_receiver_response(resp_row) if resp_row else None
        delivery["receiver_response"] = response
        delivery["timeline"] = compute_timeline(delivery, response)
        return delivery
    finally:
        conn.close()


@app.get("/api/summary")
def api_summary(
    include_demo: bool = Query(default=False),
) -> dict[str, int]:
    conn = get_connection()
    try:
        if include_demo:
            rows = conn.execute(
                """
                SELECT status, COUNT(*) AS cnt
                FROM deliveries
                GROUP BY status
                """
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT status, COUNT(*) AS cnt
                FROM deliveries
                WHERE input_mode != 'seed'
                GROUP BY status
                """
            ).fetchall()
        counts = {
            "total": 0,
            "awaiting_receiver": 0,
            "receiver_confirmed": 0,
            "discrepancy": 0,
        }
        for row in rows:
            status = row["status"]
            cnt = int(row["cnt"])
            counts["total"] += cnt
            if status in counts:
                counts[status] = cnt
        return counts
    finally:
        conn.close()


@app.get("/api/receiver/{token}")
def api_get_receiver_delivery(token: str, request: Request) -> dict:
    check_receiver_rate_limit(request)
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT * FROM deliveries WHERE token = ?",
            (token,),
        ).fetchone()
        if row is None:
            raise APIError("Delivery link not found.", status_code=404, field="token")

        resp_row = conn.execute(
            "SELECT * FROM receiver_responses WHERE delivery_id = ?",
            (row["id"],),
        ).fetchone()
        serialized = serialize_delivery(row)
        return {
            "supplier_name": serialized["supplier_name"],
            "customer": serialized["customer"],
            "item": serialized["item"],
            "quantity": serialized["quantity"],
            "unit": serialized["unit"],
            "amount": serialized["amount"],
            "challan_number": serialized["challan_number"],
            "created_at": serialized["created_at"],
            "created_at_ist": serialized["created_at_ist"],
            "already_responded": resp_row is not None,
            "response": serialize_receiver_response(resp_row) if resp_row else None,
        }
    finally:
        conn.close()


@app.post("/api/receiver/{token}/respond", status_code=201)
def api_receiver_respond(token: str, payload: ReceiverRespondRequest, request: Request) -> dict:
    check_receiver_rate_limit(request)
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT * FROM deliveries WHERE token = ?",
            (token,),
        ).fetchone()
        if row is None:
            raise APIError("Delivery link not found.", status_code=404, field="token")

        existing = conn.execute(
            "SELECT 1 FROM receiver_responses WHERE delivery_id = ?",
            (row["id"],),
        ).fetchone()
        if existing is not None:
            raise APIError(
                "A response has already been recorded for this delivery.",
                status_code=409,
                field="token",
            )

        if payload.outcome == "confirmed" and payload.received_quantity != row["quantity"]:
            raise APIError(
                "Confirmed delivery must match the expected quantity, or report a discrepancy.",
                status_code=422,
                field="received_quantity",
            )

        if (
            payload.outcome == "discrepancy"
            and payload.received_quantity == row["quantity"]
            and not payload.note
        ):
            raise APIError(
                "Please provide a note describing the difference.",
                status_code=422,
                field="note",
            )

        responded_at = utc_now_iso()
        new_status = (
            "receiver_confirmed"
            if payload.outcome == "confirmed"
            else "discrepancy"
        )

        conn.execute(
            """
            INSERT INTO receiver_responses (
                delivery_id, outcome, received_quantity, damaged_quantity,
                note, transcript, input_mode, responded_at
            ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?)
            """,
            (
                row["id"],
                payload.outcome,
                payload.received_quantity,
                payload.note,
                payload.transcript,
                payload.input_mode,
                responded_at,
            ),
        )
        conn.execute(
            "UPDATE deliveries SET status = ? WHERE id = ?",
            (new_status, row["id"]),
        )
        conn.commit()
    finally:
        conn.close()

    return {
        "status": new_status,
        "outcome": payload.outcome,
        "received_quantity": payload.received_quantity,
        "note": payload.note,
    }


@app.get("/r/{token}")
def serve_receiver_page(token: str):
    receiver_html = FRONTEND_DIR / "receiver.html"
    if receiver_html.exists():
        return FileResponse(receiver_html)
    return JSONResponse(status_code=404, content={"error": "Receiver UI not built yet."})


@app.get("/")
def serve_index():
    index_html = FRONTEND_DIR / "index.html"
    if index_html.exists():
        return FileResponse(index_html)
    return JSONResponse(status_code=200, content={"status": "ok", "app": "Pakka Bol"})


if FRONTEND_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")

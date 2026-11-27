"""SQLite persistence and timestamp helpers for Pakka Bol."""

from __future__ import annotations

import os
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

try:
    IST_TZ = ZoneInfo("Asia/Kolkata")
except ZoneInfoNotFoundError:
    IST_TZ = timezone(timedelta(hours=5, minutes=30))

DEFAULT_DB_FILENAME = "pakkabol.db"

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS deliveries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token TEXT NOT NULL UNIQUE,
    supplier_name TEXT NOT NULL,
    customer TEXT NOT NULL,
    item TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK(quantity > 0),
    unit TEXT NOT NULL,
    amount_paise INTEGER NOT NULL CHECK(amount_paise > 0),
    challan_number TEXT NOT NULL,
    original_transcript TEXT NOT NULL,
    input_mode TEXT NOT NULL CHECK(input_mode IN ('voice','typed','sample','seed')),
    status TEXT NOT NULL DEFAULT 'awaiting_receiver'
        CHECK(status IN ('awaiting_receiver','receiver_confirmed','discrepancy','voided')),
    void_reason TEXT NULL,
    voided_at TEXT NULL,
    created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_deliveries_unique_challan
    ON deliveries(supplier_name, lower(customer), challan_number);

CREATE TABLE IF NOT EXISTS receiver_responses (
    delivery_id INTEGER PRIMARY KEY REFERENCES deliveries(id),
    outcome TEXT NOT NULL CHECK(outcome IN ('confirmed','discrepancy')),
    received_quantity INTEGER NOT NULL CHECK(received_quantity >= 0),
    damaged_quantity INTEGER NULL,
    note TEXT NULL,
    transcript TEXT NULL,
    input_mode TEXT NOT NULL CHECK(input_mode IN ('voice','typed','buttons')),
    responded_at TEXT NOT NULL
);
"""


def get_data_dir() -> Path:
    """Return configured data directory, defaulting to ./data locally or /app/data in Docker."""
    env_dir = os.environ.get("DATA_DIR", "").strip()
    if env_dir:
        return Path(env_dir)
    return Path(__file__).resolve().parent.parent / "data"


def get_db_path(db_path: str | Path | None = None) -> Path:
    """Resolve the SQLite file path and ensure its parent directory exists."""
    if db_path is not None:
        resolved = Path(db_path)
    else:
        resolved = get_data_dir() / DEFAULT_DB_FILENAME
    resolved.parent.mkdir(parents=True, exist_ok=True)
    return resolved


def get_connection(db_path: str | Path | None = None) -> sqlite3.Connection:
    """Open a SQLite connection with Row factory and foreign keys enabled."""
    resolved = get_db_path(db_path)
    conn = sqlite3.connect(str(resolved), timeout=10.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db(db_path: str | Path | None = None) -> Path:
    """Initialize SQLite tables and indexes if missing."""
    resolved = get_db_path(db_path)
    conn = get_connection(resolved)
    try:
        conn.executescript(SCHEMA_SQL)
        conn.commit()
    finally:
        conn.close()
    return resolved


def utc_now_iso() -> str:
    """Return current UTC timestamp in ISO 8601 format."""
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def parse_utc_iso(ts: str) -> datetime:
    """Parse an ISO 8601 timestamp string into a UTC-aware datetime."""
    dt = datetime.fromisoformat(ts)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def format_ist(ts: str) -> str:
    """Format a UTC ISO timestamp as readable IST (Asia/Kolkata) string."""
    dt_ist = parse_utc_iso(ts).astimezone(IST_TZ)
    return dt_ist.strftime("%d %b %Y, %I:%M %p IST")


def compute_days_waiting(created_at: str, now: datetime | None = None) -> int:
    """Compute whole days elapsed since delivery creation."""
    current = now or datetime.now(timezone.utc)
    created = parse_utc_iso(created_at)
    delta = current - created
    return max(0, delta.days)


def serialize_delivery(row: sqlite3.Row) -> dict[str, Any]:
    """Convert a deliveries row into the public API dictionary."""
    days_waiting = (
        compute_days_waiting(row["created_at"])
        if row["status"] == "awaiting_receiver"
        else None
    )
    return {
        "id": row["id"],
        "token": row["token"],
        "receiver_path": f"/r/{row['token']}",
        "supplier_name": row["supplier_name"],
        "customer": row["customer"],
        "item": row["item"],
        "quantity": row["quantity"],
        "unit": row["unit"],
        "amount": round(row["amount_paise"] / 100, 2)
        if row["amount_paise"] % 100
        else row["amount_paise"] // 100,
        "challan_number": row["challan_number"],
        "original_transcript": row["original_transcript"],
        "input_mode": row["input_mode"],
        "status": row["status"],
        "void_reason": row["void_reason"],
        "voided_at": row["voided_at"],
        "created_at": row["created_at"],
        "created_at_ist": format_ist(row["created_at"]),
        "days_waiting": days_waiting,
    }


def serialize_receiver_response(row: sqlite3.Row) -> dict[str, Any]:
    """Convert a receiver_responses row into an API dictionary."""
    return {
        "delivery_id": row["delivery_id"],
        "outcome": row["outcome"],
        "received_quantity": row["received_quantity"],
        "damaged_quantity": row["damaged_quantity"],
        "note": row["note"],
        "transcript": row["transcript"],
        "input_mode": row["input_mode"],
        "responded_at": row["responded_at"],
        "responded_at_ist": format_ist(row["responded_at"]),
    }


def compute_timeline(
    delivery: dict[str, Any], response: dict[str, Any] | None
) -> list[dict[str, str]]:
    """Compute chronological timeline events from delivery and response timestamps."""
    timeline = [
        {
            "event": "supplier_recorded",
            "label": "Supplier recorded delivery",
            "at": delivery["created_at"],
            "at_ist": delivery["created_at_ist"],
            "mode": delivery["input_mode"],
        }
    ]
    if response is not None:
        label = (
            "Receiver confirmed via link (identity not verified)"
            if response["outcome"] == "confirmed"
            else "Receiver reported a difference"
        )
        timeline.append(
            {
                "event": f"receiver_{response['outcome']}",
                "label": label,
                "at": response["responded_at"],
                "at_ist": response["responded_at_ist"],
                "mode": response["input_mode"],
            }
        )
    if delivery.get("voided_at"):
        timeline.append(
            {
                "event": "voided",
                "label": "Record voided",
                "at": delivery["voided_at"],
                "at_ist": format_ist(delivery["voided_at"]),
                "mode": "supplier",
            }
        )
    return timeline

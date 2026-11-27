"""Optional demo data seeder for Pakka Bol (gated behind SEED_DEMO_DATA=true)."""

from __future__ import annotations

import os
import secrets
from pathlib import Path

from backend.db import get_connection, utc_now_iso


def seed_demo_data_if_enabled(db_path: str | Path | None = None) -> int:
    """Insert clearly labelled demo rows only when SEED_DEMO_DATA=true and table is empty.

    Provides three representative states:
    1. Awaiting receiver (DEMO-101)
    2. Receiver confirmed (DEMO-102)
    3. Difference reported: supplied 20, received 18, 2 damaged (DEMO-103)
    """
    enabled = os.environ.get("SEED_DEMO_DATA", "false").strip().lower() == "true"
    if not enabled:
        return 0

    conn = get_connection(db_path)
    try:
        existing = conn.execute("SELECT COUNT(*) FROM deliveries").fetchone()[0]
        if existing > 0:
            return 0

        now = utc_now_iso()
        demo_rows = [
            {
                "token": secrets.token_urlsafe(16),
                "supplier_name": os.environ.get("SUPPLIER_NAME", "Demo Supplier"),
                "customer": "Demo Patel Kirana",
                "item": "boxes",
                "quantity": 15,
                "unit": "boxes",
                "amount_paise": 9000 * 100,
                "challan_number": "DEMO-101",
                "original_transcript": "Demo Patel Kirana ko 15 boxes deliver kiye, amount 9,000 rupees, challan number DEMO-101",
                "status": "awaiting_receiver",
            },
            {
                "token": secrets.token_urlsafe(16),
                "supplier_name": os.environ.get("SUPPLIER_NAME", "Demo Supplier"),
                "customer": "Demo Gupta Mart",
                "item": "cartons",
                "quantity": 25,
                "unit": "cartons",
                "amount_paise": 18500 * 100,
                "challan_number": "DEMO-102",
                "original_transcript": "Demo Gupta Mart ko 25 cartons deliver kiye, amount 18,500 rupees, challan number DEMO-102",
                "status": "receiver_confirmed",
            },
            {
                "token": secrets.token_urlsafe(16),
                "supplier_name": os.environ.get("SUPPLIER_NAME", "Demo Supplier"),
                "customer": "Demo Verma Sweets",
                "item": "boxes",
                "quantity": 20,
                "unit": "boxes",
                "amount_paise": 14000 * 100,
                "challan_number": "DEMO-103",
                "original_transcript": "Demo Verma Sweets ko 20 boxes deliver kiye, amount 14,000 rupees, challan number DEMO-103",
                "status": "discrepancy",
            },
        ]

        inserted = 0
        for row in demo_rows:
            cur = conn.execute(
                """
                INSERT INTO deliveries (
                    token, supplier_name, customer, item, quantity, unit,
                    amount_paise, challan_number, original_transcript,
                    input_mode, status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'seed', ?, ?)
                """,
                (
                    row["token"],
                    row["supplier_name"],
                    row["customer"],
                    row["item"],
                    row["quantity"],
                    row["unit"],
                    row["amount_paise"],
                    row["challan_number"],
                    row["original_transcript"],
                    row["status"],
                    now,
                ),
            )
            delivery_id = cur.lastrowid
            if row["status"] == "receiver_confirmed":
                conn.execute(
                    """
                    INSERT INTO receiver_responses (
                        delivery_id, outcome, received_quantity, damaged_quantity,
                        note, transcript, input_mode, responded_at
                    ) VALUES (?, 'confirmed', ?, NULL, NULL, 'Maal sahi mila', 'buttons', ?)
                    """,
                    (delivery_id, row["quantity"], now),
                )
            elif row["status"] == "discrepancy":
                conn.execute(
                    """
                    INSERT INTO receiver_responses (
                        delivery_id, outcome, received_quantity, damaged_quantity,
                        note, transcript, input_mode, responded_at
                    ) VALUES (?, 'discrepancy', 18, NULL, '2 boxes toote hue mile', '20 boxes mein se 18 aaye, 2 toote hue', 'voice', ?)
                    """,
                    (delivery_id, now),
                )
            inserted += 1
        conn.commit()
        return inserted
    finally:
        conn.close()

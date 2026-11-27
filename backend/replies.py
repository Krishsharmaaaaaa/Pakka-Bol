"""Deterministic reply interpreter for supplier confirmation and receiver responses."""

from __future__ import annotations

import copy
import re
from typing import Any

from backend.parser import (
    NUM_PHRASE_RE,
    UNIT_MAP,
    build_readback_text,
    normalise_text,
    parse_number_tokens,
)

CONFIRM_PHRASES = (
    "ji haan",
    "ji haa",
    "sahi hai",
    "theek hai",
    "thik hai",
    "bilkul",
    "maal mil gaya",
    "sab sahi mila",
    "sab sahi hai",
    "sahi mila",
    "mil gaya",
    "save karo",
    "जी हाँ",
    "जी हां",
    "सही है",
    "ठीक है",
    "बिल्कुल",
    "माल मिल गया",
    "सब सही मिला",
    "सब सही है",
    "haan",
    "haa",
    "han",
    "ji",
    "yes",
    "ok",
    "okay",
    "confirm",
    "हाँ",
    "हां",
    "जी",
)

REJECT_PHRASES = (
    "galat hai",
    "गलत है",
    "nahi",
    "nahin",
    "na",
    "galat",
    "wrong",
    "no",
    "नहीं",
    "गलत",
)

RESTART_PHRASES = (
    "phir se",
    "fir se",
    "start over",
    "shuru se",
    "dobara",
    "restart",
    "फिर से",
    "शुरू से",
    "दोबारा",
)

CANCEL_PHRASES = (
    "rehne do",
    "rahne do",
    "band karo",
    "chhod do",
    "cancel",
    "छोड़ दो",
    "बंद करो",
    "रद्द",
)

NO_DELIVERY_PHRASES = (
    "kuch nahi aaya",
    "kuch nahi mila",
    "maal nahi aaya",
    "maal nahi mila",
    "nahi mila",
    "nahi aaya",
    "nothing received",
    "not received",
    "कुछ नहीं आया",
    "कुछ नहीं मिला",
    "माल नहीं आया",
    "नहीं मिला",
    "नहीं आया",
)

FIELD_SYNONYMS: dict[str, str] = {
    "challan number": "challan_number",
    "challan no": "challan_number",
    "चालान नंबर": "challan_number",
    "challan": "challan_number",
    "चालान": "challan_number",
    "quantity": "quantity",
    "matra": "quantity",
    "qty": "quantity",
    "मात्रा": "quantity",
    "गिनती": "quantity",
    "amount": "amount",
    "rakam": "amount",
    "total": "amount",
    "रकम": "amount",
    "अमाउंट": "amount",
    "कुल": "amount",
    "customer": "customer",
    "party": "customer",
    "naam": "customer",
    "buyer": "customer",
    "ग्राहक": "customer",
    "पार्टी": "customer",
    "नाम": "customer",
    "item": "item",
    "maal": "item",
    "saman": "item",
    "saaman": "item",
    "सामान": "item",
    "माल": "item",
    "unit": "unit",
    "इकाई": "unit",
}

EDIT_VERBS_RE = r"(?:karo|kar\s+do|badlo|badal\s+do|kijiye|set\s+karo|update\s+karo|change\s+karo|करो|कर\s+दो|बदलो|कीजिए)"


def _contains_phrase(lower_text: str, phrases: tuple[str, ...]) -> bool:
    for p in phrases:
        if re.search(rf"(?<![a-z0-9\u0900-\u097f]){re.escape(p)}(?![a-z0-9\u0900-\u097f])", lower_text):
            return True
    return False


def _try_parse_edit(norm: str, current_fields: dict[str, Any]) -> tuple[str | None, Any]:
    """Detect and parse '<field> <value> [karo|...]' edits. Returns (field_name, new_value)."""
    field_keys = sorted(FIELD_SYNONYMS.keys(), key=len, reverse=True)
    field_alt = "|".join(re.escape(k) for k in field_keys)

    # Allow optional leading reject/connector like "nahi, quantity 22 karo"
    pat = re.compile(
        rf"(?i)(?<![a-z\u0900-\u097f])({field_alt})\s*(?:ko|is|hai|=|:)?\s+(.+?)(?:\s+{EDIT_VERBS_RE})?$"
    )
    m = pat.search(norm)
    if not m:
        return None, None

    raw_field = m.group(1).lower()
    canonical = FIELD_SYNONYMS.get(raw_field)
    raw_val = m.group(2).strip(" ,.!?")
    raw_val = re.sub(rf"(?i)\s+{EDIT_VERBS_RE}$", "", raw_val).strip(" ,.!?")

    # If the user did not use an edit verb and just said "amount galat hai" -> that's reject/unclear, not an edit value.
    has_edit_verb = bool(
        re.search(rf"(?i)(?<![a-z0-9\u0900-\u097f]){EDIT_VERBS_RE}$", norm)
    )
    if not raw_val:
        return None, None

    if canonical in ("quantity", "amount"):
        # Strip trailing rupee or unit words for numeric edit
        cleaned_num = re.sub(
            r"(?i)\b(?:rupees|rupee|rupaye|rupaya|rs|inr|boxes|box|cartons|carton|peti|bags|bag|kg|dozen|pieces|packets)\b",
            "",
            raw_val,
        ).strip()
        num_m = re.fullmatch(NUM_PHRASE_RE, cleaned_num, flags=re.IGNORECASE)
        if not num_m:
            return None, None
        val, is_dec = parse_number_tokens(cleaned_num.split())
        if val is None or is_dec or int(val) <= 0:
            return None, None
        return canonical, int(val)

    if canonical == "challan_number":
        # Strip filler like "number"
        cleaned = re.sub(r"(?i)^(?:number|no\.?|नंबर)\s+", "", raw_val).strip()
        if not cleaned or len(cleaned) > 60:
            return None, None
        if not has_edit_verb and cleaned.lower() in {"galat", "wrong", "sahi", "nahi", "गलत"}:
            return None, None
        return "challan_number", cleaned

    if canonical == "unit":
        u = UNIT_MAP.get(raw_val.lower(), raw_val.lower())
        if not u or len(u) > 40:
            return None, None
        return "unit", u

    if canonical in ("customer", "item"):
        if not has_edit_verb:
            return None, None
        if len(raw_val) > 120:
            return None, None
        return canonical, raw_val

    return None, None


def _parse_receiver_discrepancy(norm: str, current_fields: dict[str, Any]) -> dict[str, Any] | None:
    """Parse receiver spoken statements like '22 boxes mein se 20 aaye, 2 toote hue' or 'nahi mila'."""
    lower = norm.lower()

    if _contains_phrase(lower, NO_DELIVERY_PHRASES):
        return {
            "received_quantity": 0,
            "note": norm,
        }

    # Pattern 1: "<total> ... mein se <N> [unit] aaye/mile"
    mein_se = re.search(
        rf"(?i)\bmein\s+se\s+({NUM_PHRASE_RE})\b",
        norm,
    )
    if mein_se:
        val, is_dec = parse_number_tokens(mein_se.group(1).split())
        if val is not None and not is_dec and int(val) >= 0:
            return {
                "received_quantity": int(val),
                "note": norm,
            }

    # Pattern 2: "<N> [unit] aaye/mile/received"
    arrived_m = re.search(
        rf"(?i)(?<![a-z0-9\u0900-\u097f])({NUM_PHRASE_RE})\s+(?:[a-z\u0900-\u097f]+\s+)?(?:aaye|aaya|mile|mila|received|आए|आया|मिले|मिला)\b",
        norm,
    )
    if arrived_m:
        val, is_dec = parse_number_tokens(arrived_m.group(1).split())
        if val is not None and not is_dec and int(val) >= 0:
            return {
                "received_quantity": int(val),
                "note": norm,
            }

    # Pattern 3 in explicit receiver_discrepancy context: leading number or standalone number
    lead_m = re.search(rf"(?i)^({NUM_PHRASE_RE})\b", norm)
    if lead_m:
        val, is_dec = parse_number_tokens(lead_m.group(1).split())
        if val is not None and not is_dec and int(val) >= 0:
            return {
                "received_quantity": int(val),
                "note": norm,
            }

    return None


def interpret_reply(
    text: str,
    fields: dict[str, Any] | None,
    context: str,
) -> dict[str, Any]:
    """Interpret a spoken or typed reply in supplier or receiver context."""
    updated_fields = copy.deepcopy(fields or {})
    norm = normalise_text(text)
    if not norm:
        return {
            "intent": "unknown",
            "fields": updated_fields,
            "changed_field": None,
            "readback_text": None,
        }

    lower = norm.lower()

    # 1. EDIT beats REJECT when both appear (e.g. "nahi, quantity 22 karo")
    changed_field, new_val = _try_parse_edit(norm, updated_fields)
    if changed_field is not None:
        updated_fields[changed_field] = new_val
        readback = (
            build_readback_text(updated_fields)
            if context == "supplier_confirm"
            else f"{updated_fields.get('received_quantity', new_val)} {updated_fields.get('unit', '')}. Kya ye sahi hai?".strip()
        )
        return {
            "intent": "edit",
            "fields": updated_fields,
            "changed_field": changed_field,
            "readback_text": readback,
        }

    # 2. RESTART / CANCEL
    if _contains_phrase(lower, RESTART_PHRASES):
        return {
            "intent": "restart",
            "fields": updated_fields,
            "changed_field": None,
            "readback_text": None,
        }

    if _contains_phrase(lower, CANCEL_PHRASES):
        return {
            "intent": "cancel",
            "fields": updated_fields,
            "changed_field": None,
            "readback_text": None,
        }

    # 3. RECEIVER CONTEXT DISCREPANCY PHRASES (check before generic reject because "nahi mila" contains "nahi")
    if context in ("receiver_confirm", "receiver_discrepancy"):
        disc = _parse_receiver_discrepancy(norm, updated_fields)
        if disc is not None:
            updated_fields["outcome"] = "discrepancy"
            updated_fields["received_quantity"] = disc["received_quantity"]
            updated_fields["note"] = disc["note"]
            unit = updated_fields.get("unit") or "units"
            qty = disc["received_quantity"]
            note = disc["note"]
            readback = (
                f"Kuch nahi mila, 0 {unit} record karein. Kya ye sahi hai?"
                if qty == 0
                else f"{qty} {unit} mile ({note}). Kya ye sahi hai?"
            )
            return {
                "intent": "discrepancy",
                "fields": updated_fields,
                "changed_field": "received_quantity",
                "readback_text": readback,
            }

    # 4. CONFIRM
    if _contains_phrase(lower, CONFIRM_PHRASES):
        if context == "receiver_confirm":
            updated_fields["outcome"] = "confirmed"
            if updated_fields.get("quantity") is not None:
                updated_fields["received_quantity"] = updated_fields["quantity"]
        return {
            "intent": "confirm",
            "fields": updated_fields,
            "changed_field": None,
            "readback_text": None,
        }

    # 5. REJECT
    if _contains_phrase(lower, REJECT_PHRASES):
        return {
            "intent": "reject",
            "fields": updated_fields,
            "changed_field": None,
            "readback_text": None,
        }

    return {
        "intent": "unknown",
        "fields": updated_fields,
        "changed_field": None,
        "readback_text": None,
    }

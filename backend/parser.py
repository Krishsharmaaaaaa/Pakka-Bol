"""Deterministic Hinglish / Hindi (Roman + Devanagari) delivery parser."""

from __future__ import annotations

import re
import unicodedata
from typing import Any

DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")

# Unit aliases mapped to canonical display labels.
UNIT_MAP: dict[str, str] = {
    "box": "boxes",
    "boxes": "boxes",
    "dabba": "boxes",
    "dabbe": "boxes",
    "dibba": "boxes",
    "dibbe": "boxes",
    "बॉक्स": "boxes",
    "डब्बा": "boxes",
    "डब्बे": "boxes",
    "डिब्बा": "boxes",
    "डिब्बे": "boxes",
    "carton": "cartons",
    "cartons": "cartons",
    "कार्टन": "cartons",
    "peti": "peti",
    "petis": "peti",
    "पेटी": "peti",
    "पेटियां": "peti",
    "पेटियाँ": "peti",
    "bag": "bags",
    "bags": "bags",
    "bori": "bags",
    "bora": "bags",
    "बैग": "bags",
    "बोरी": "bags",
    "बोरा": "bags",
    "kg": "kg",
    "kgs": "kg",
    "kilo": "kg",
    "kilogram": "kg",
    "kilograms": "kg",
    "किलो": "kg",
    "किग्रा": "kg",
    "dozen": "dozen",
    "dozens": "dozen",
    "darjan": "dozen",
    "दर्जन": "dozen",
    "piece": "pieces",
    "pieces": "pieces",
    "pcs": "pieces",
    "pc": "pieces",
    "nag": "pieces",
    "पीस": "pieces",
    "नग": "pieces",
    "packet": "packets",
    "packets": "packets",
    "pkt": "packets",
    "pkts": "packets",
    "pack": "packets",
    "पैकेट": "packets",
}

NUMBER_WORDS: dict[str, int] = {
    "zero": 0,
    "shunya": 0,
    "शून्य": 0,
    "ek": 1,
    "ik": 1,
    "one": 1,
    "एक": 1,
    "do": 2,
    "two": 2,
    "दो": 2,
    "teen": 3,
    "tin": 3,
    "three": 3,
    "तीन": 3,
    "char": 4,
    "chaar": 4,
    "four": 4,
    "चार": 4,
    "paanch": 5,
    "panch": 5,
    "five": 5,
    "पांच": 5,
    "पाँच": 5,
    "chhe": 6,
    "che": 6,
    "chhah": 6,
    "six": 6,
    "छह": 6,
    "छे": 6,
    "saat": 7,
    "sat": 7,
    "seven": 7,
    "सात": 7,
    "aath": 8,
    "ath": 8,
    "eight": 8,
    "आठ": 8,
    "nau": 9,
    "nine": 9,
    "नौ": 9,
    "das": 10,
    "ten": 10,
    "दस": 10,
    "gyarah": 11,
    "eleven": 11,
    "ग्यारह": 11,
    "barah": 12,
    "twelve": 12,
    "बारह": 12,
    "terah": 13,
    "thirteen": 13,
    "तेरह": 13,
    "chaudah": 14,
    "fourteen": 14,
    "चौदह": 14,
    "pandrah": 15,
    "fifteen": 15,
    "पंद्रह": 15,
    "solah": 16,
    "sixteen": 16,
    "सोलह": 16,
    "satrah": 17,
    "seventeen": 17,
    "सत्रह": 17,
    "atharah": 18,
    "eighteen": 18,
    "अठारह": 18,
    "unnis": 19,
    "nineteen": 19,
    "उन्नीस": 19,
    "bees": 20,
    "bis": 20,
    "twenty": 20,
    "बीस": 20,
    "ikkees": 21,
    "इक्कीस": 21,
    "baees": 22,
    "बाईस": 22,
    "pachchees": 25,
    "pachis": 25,
    "पच्चीस": 25,
    "tees": 30,
    "thirty": 30,
    "तीस": 30,
    "chalis": 40,
    "chaalis": 40,
    "forty": 40,
    "चालीस": 40,
    "pachas": 50,
    "pachaas": 50,
    "fifty": 50,
    "पचास": 50,
    "saath": 60,
    "sixty": 60,
    "साठ": 60,
    "sattar": 70,
    "seventy": 70,
    "सत्तर": 70,
    "assi": 80,
    "eighty": 80,
    "अस्सी": 80,
    "nabbe": 90,
    "ninety": 90,
    "नब्बे": 90,
}

MULTIPLIERS: dict[str, int] = {
    "sau": 100,
    "hundred": 100,
    "सौ": 100,
    "hazaar": 1000,
    "hazar": 1000,
    "thousand": 1000,
    "हज़ार": 1000,
    "हजार": 1000,
    "lakh": 100_000,
    "lac": 100_000,
    "lakhs": 100_000,
    "लाख": 100_000,
    "crore": 10_000_000,
    "karod": 10_000_000,
    "करोड़": 10_000_000,
}

RUPEE_WORDS = (
    "rupees",
    "rupee",
    "rupaye",
    "rupaya",
    "rupya",
    "rs",
    "inr",
    "₹",
    "रुपये",
    "रुपए",
    "रुपया",
    "रु",
)

AMOUNT_TRIGGERS = (
    "amount",
    "total",
    "rakam",
    "bill",
    "rs",
    "inr",
    "₹",
    "कुल",
    "रकम",
    "अमाउंट",
    "रु",
)

FILLER_PREFIX_WORDS = {
    "aaj",
    "today",
    "kal",
    "abhi",
    "maine",
    "humne",
    "hamne",
    "mein",
    "main",
    "आज",
    "कल",
    "अभी",
    "मैंने",
    "हमने",
}

ITEM_STOPWORDS = {
    "deliver",
    "delivered",
    "kiye",
    "kiya",
    "karna",
    "kariye",
    "bheje",
    "bheja",
    "diye",
    "diya",
    "maal",
    "saman",
    "saaman",
    "aur",
    "and",
    "ka",
    "ke",
    "ki",
    "ko",
    "se",
    "to",
    "for",
    "is",
    "hai",
    "the",
    "डिलीवर",
    "किए",
    "किया",
    "भेजे",
    "भेजा",
    "दिए",
    "दिया",
    "का",
    "के",
    "की",
    "और",
    "है",
}


def normalise_text(text: str) -> str:
    """Apply Unicode NFC, Devanagari digit mapping, comma removal inside digits, and whitespace cleanup."""
    if not text:
        return ""
    s = unicodedata.normalize("NFC", text)
    s = s.translate(DEVANAGARI_DIGITS)
    s = re.sub(r"(?<=\d),(?=\d)", "", s)
    s = s.replace("₹", " ₹ ")
    s = re.sub(r"\s+", " ", s).strip()
    return s


def parse_number_tokens(tokens: list[str]) -> tuple[int | float | None, bool]:
    """Parse a list of numeric/number-word tokens into an int or float.

    Returns (value, is_decimal). Returns (None, False) if not a valid number phrase.
    """
    if not tokens:
        return None, False

    total = 0
    current = 0
    saw_token = False

    for tok in tokens:
        t = tok.lower().strip(".,:")
        if not t:
            continue
        if re.fullmatch(r"\d+\.\d+", t):
            if len(tokens) == 1:
                return float(t), True
            return None, True
        if re.fullmatch(r"\d+", t):
            current += int(t)
            saw_token = True
        elif t in NUMBER_WORDS:
            current += NUMBER_WORDS[t]
            saw_token = True
        elif t in MULTIPLIERS:
            mult = MULTIPLIERS[t]
            if current == 0:
                current = 1
            if mult >= 1000:
                total += current * mult
                current = 0
            else:
                current *= mult
            saw_token = True
        else:
            return None, False

    if not saw_token:
        return None, False
    return total + current, False


def _number_token_pattern() -> str:
    words = sorted(set(NUMBER_WORDS.keys()) | set(MULTIPLIERS.keys()), key=len, reverse=True)
    escaped = "|".join(re.escape(w) for w in words)
    return rf"(?:\d+(?:\.\d+)?|{escaped})"


NUM_TOKEN_RE = _number_token_pattern()
NUM_PHRASE_RE = rf"(?:{NUM_TOKEN_RE}(?:\s+{NUM_TOKEN_RE})*)"


def _mask_span(text: str, start: int, end: int) -> str:
    return text[:start] + (" " * (end - start)) + text[end:]


def format_indian_number(n: int | float) -> str:
    """Format an integer amount with commas (e.g. 12000 -> 12,000, 120000 -> 1,20,000)."""
    if isinstance(n, float) and not n.is_integer():
        return f"{n:,.2f}"
    num = int(n)
    s = str(abs(num))
    if len(s) <= 3:
        formatted = s
    else:
        last3 = s[-3:]
        rest = s[:-3]
        groups = []
        while len(rest) > 2:
            groups.insert(0, rest[-2:])
            rest = rest[:-2]
        if rest:
            groups.insert(0, rest)
        formatted = ",".join(groups) + "," + last3
    return f"-{formatted}" if num < 0 else formatted


def build_readback_text(fields: dict[str, Any]) -> str:
    """Construct the Hinglish read-back prompt from extracted fields."""
    customer = fields.get("customer")
    quantity = fields.get("quantity")
    unit = fields.get("unit")
    amount = fields.get("amount")
    challan = fields.get("challan_number")

    parts: list[str] = []
    if customer:
        parts.append(str(customer))
    if quantity is not None and unit:
        parts.append(f"{quantity} {unit}")
    elif quantity is not None:
        parts.append(str(quantity))
    if amount is not None:
        parts.append(f"{format_indian_number(amount)} rupees")
    if challan:
        parts.append(f"challan number {challan}")

    if not parts:
        return "Delivery ki jaankari samajh nahi aayi. Dobara boliye ya type karein."

    missing = [
        k for k in ("customer", "quantity", "amount", "challan_number") if not fields.get(k)
    ]
    summary = ", ".join(parts)
    if missing:
        return f"Abhi tak mila: {summary}. Baaki jaankari batayein."
    return f"{summary}. Kya ye sahi hai?"


def parse_delivery_text(raw_text: str) -> dict[str, Any]:
    """Parse a supplier delivery transcript into structured fields, missing list, needs_check, and readback."""
    norm = normalise_text(raw_text)
    if not norm:
        fields = {
            "customer": None,
            "item": None,
            "quantity": None,
            "unit": None,
            "amount": None,
            "challan_number": None,
        }
        return {
            "fields": fields,
            "missing": ["customer", "quantity", "amount", "challan_number"],
            "needs_check": [],
            "readback_text": build_readback_text(fields),
        }

    # Bound overly long input defensively without crashing.
    if len(norm) > 2000:
        norm = norm[:2000]

    working = norm
    needs_check: list[str] = []

    def flag_check(field_name: str) -> None:
        if field_name not in needs_check:
            needs_check.append(field_name)

    # 1. CHALLAN NUMBER
    challan_number: str | None = None
    challan_pattern = re.compile(
        r"(?i)(?:challan\s*(?:number|no\.?|num|#)?|चालान\s*(?:नंबर|संख्या|नं\.?)?)\s*[:#\-]?\s*([a-z0-9][a-z0-9\-/]{0,30})?"
    )
    challan_matches = list(challan_pattern.finditer(working))
    valid_challans: list[tuple[str, int, int]] = []
    for m in challan_matches:
        token = (m.group(1) or "").strip(".,;:")
        if token and token.lower() not in {"hai", "is", "number", "no", "नंबर", "missing", "nahi"}:
            if any(ch.isdigit() for ch in token):
                valid_challans.append((token, m.start(), m.end()))
        working = _mask_span(working, m.start(), m.end())

    if valid_challans:
        challan_number = valid_challans[0][0]
        if len(valid_challans) > 1:
            flag_check("challan_number")

    # 2. AMOUNT
    amount: int | None = None
    rupee_alt = "|".join(re.escape(w) for w in sorted(RUPEE_WORDS, key=len, reverse=True))
    trigger_alt = "|".join(re.escape(w) for w in sorted(AMOUNT_TRIGGERS, key=len, reverse=True))

    # Pattern A: trigger + number + optional trailing rupee word
    amt_pat_a = re.compile(
        rf"(?i)(?<![a-z\u0900-\u097f])(?:{trigger_alt})\.?\s*(?:is|hai|=|:)?\s*({NUM_PHRASE_RE})(?:\s*(?:{rupee_alt})\.?)?(?![a-z\u0900-\u097f])"
    )
    # Pattern B: number + rupee word
    amt_pat_b = re.compile(
        rf"(?i)(?<![a-z0-9\u0900-\u097f])({NUM_PHRASE_RE})\s*(?:{rupee_alt})\.?(?![a-z\u0900-\u097f])"
    )

    amt_candidates: list[tuple[int, int, int]] = []
    for pat in (amt_pat_a, amt_pat_b):
        for m in pat.finditer(working):
            phrase = m.group(1).strip()
            val, is_dec = parse_number_tokens(phrase.split())
            if val is not None and val > 0:
                if is_dec:
                    flag_check("amount")
                    amt_candidates.append((int(round(val)), m.start(), m.end()))
                else:
                    amt_candidates.append((int(val), m.start(), m.end()))
            working = _mask_span(working, m.start(), m.end())

    if amt_candidates:
        amount = amt_candidates[0][0]
        if len(amt_candidates) > 1:
            flag_check("amount")

    # 3. QUANTITY & UNIT
    unit_keys = sorted(UNIT_MAP.keys(), key=len, reverse=True)
    unit_alt = "|".join(re.escape(u) for u in unit_keys)

    qty_pat = re.compile(
        rf"(?i)(?<![a-z0-9\u0900-\u097f])({NUM_PHRASE_RE})\s+({unit_alt})(?![a-z\u0900-\u097f])"
    )
    qty_matches: list[tuple[int | None, str, bool, int, int]] = []
    for m in qty_pat.finditer(working):
        phrase = m.group(1).strip()
        raw_unit = m.group(2).lower()
        canonical_unit = UNIT_MAP.get(raw_unit, raw_unit)
        val, is_dec = parse_number_tokens(phrase.split())
        if is_dec:
            qty_matches.append((None, canonical_unit, True, m.start(), m.end()))
            flag_check("quantity")
        elif val is not None and int(val) > 0:
            qty_matches.append((int(val), canonical_unit, False, m.start(), m.end()))
        working = _mask_span(working, m.start(), m.end())

    quantity: int | None = None
    unit: str | None = None
    if qty_matches:
        # Prefer first integer match if any, else keep decimal flag
        first_int = next((q for q in qty_matches if q[0] is not None), None)
        if first_int is not None:
            quantity = first_int[0]
            unit = first_int[1]
        else:
            unit = qty_matches[0][1]
        if len(qty_matches) > 1:
            flag_check("quantity")
    else:
        # Check bare unit without number
        bare_unit_pat = re.compile(
            rf"(?i)(?<![a-z\u0900-\u097f])({unit_alt})(?![a-z\u0900-\u097f])"
        )
        bare_m = bare_unit_pat.search(working)
        if bare_m:
            unit = UNIT_MAP.get(bare_m.group(1).lower(), bare_m.group(1).lower())
            flag_check("quantity")

    # Check leftover unattached numbers (potential ambiguity)
    leftover_nums = re.findall(r"(?<![a-z0-9])\d+(?:\.\d+)?(?![a-z0-9])", working)
    if leftover_nums:
        if amount is None:
            flag_check("amount")
        elif quantity is None:
            flag_check("quantity")

    # Implausible amount sanity check compared with quantity
    if amount is not None and quantity is not None and quantity > 0:
        per_unit = amount / quantity
        if per_unit < 1 or per_unit > 500_000:
            flag_check("amount")

    # 4. CUSTOMER & ITEM
    customer: str | None = None
    item: str | None = None

    # Use normalised text with challan & amount spans replaced by commas to preserve clause boundaries
    clause_src = norm
    for m in challan_pattern.finditer(clause_src):
        if m.group(1) and any(ch.isdigit() for ch in m.group(1)):
            clause_src = clause_src[: m.start()] + "," + (" " * (m.end() - m.start() - 1)) + clause_src[m.end() :]
    for pat in (amt_pat_a, amt_pat_b):
        for m in pat.finditer(clause_src):
            clause_src = clause_src[: m.start()] + "," + (" " * (m.end() - m.start() - 1)) + clause_src[m.end() :]

    delim_pat = re.compile(
        r"(?i)\s+(?:ko\s+deliver|ko|ke\s+liye|को\s+डिलीवर|को|के\s+लिए)(?![a-z0-9\u0900-\u097f])"
    )
    delim_m = delim_pat.search(clause_src)
    if delim_m:
        before_delim = clause_src[: delim_m.start()]
        # Take the last comma/semicolon-separated segment immediately before 'ko'
        segment = re.split(r"[,;.|]+", before_delim)[-1].strip()
        words = segment.split()
        while words and words[0].lower().strip(",.") in FILLER_PREFIX_WORDS:
            words.pop(0)
        cand_customer = " ".join(words).strip(" ,.-:")
        if cand_customer and not re.fullmatch(r"\d+", cand_customer):
            customer = cand_customer
            flag_check("customer")

        # Try extracting descriptive item between delimiter and quantity/unit or comma
        after_delim = clause_src[delim_m.end() :]
        after_clause = re.split(r"[,;.|]+", after_delim)[0]
        # Strip quantity+unit from after_clause
        after_clause = qty_pat.sub(" ", after_clause)
        item_words = [
            w.strip(".,:-")
            for w in after_clause.split()
            if w.strip(".,:-")
            and w.lower().strip(".,:-") not in ITEM_STOPWORDS
            and w.lower().strip(".,:-") not in UNIT_MAP
            and not re.fullmatch(r"\d+(?:\.\d+)?", w.strip(".,:-"))
        ]
        if item_words:
            item = " ".join(item_words)

    if not item and unit:
        item = unit

    fields = {
        "customer": customer,
        "item": item,
        "quantity": quantity,
        "unit": unit,
        "amount": amount,
        "challan_number": challan_number,
    }
    missing = [
        req for req in ("customer", "quantity", "amount", "challan_number") if not fields.get(req)
    ]

    return {
        "fields": fields,
        "missing": missing,
        "needs_check": needs_check,
        "readback_text": build_readback_text(fields),
    }

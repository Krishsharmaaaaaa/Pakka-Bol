"""Unit tests for the deterministic reply interpreter."""

from backend.replies import interpret_reply

BASE_FIELDS = {
    "customer": "Ramesh Traders",
    "item": "boxes",
    "quantity": 20,
    "unit": "boxes",
    "amount": 12000,
    "challan_number": "104",
}


def test_confirm_roman_and_devanagari():
    for phrase in ("haan", "ji haan", "sahi hai", "theek hai", "yes", "ok", "हाँ", "ठीक है", "सही है"):
        res = interpret_reply(phrase, BASE_FIELDS, "supplier_confirm")
        assert res["intent"] == "confirm", f"Failed on {phrase}"


def test_reject_roman_and_devanagari():
    for phrase in ("nahi", "galat hai", "no", "नहीं", "गलत"):
        res = interpret_reply(phrase, BASE_FIELDS, "supplier_confirm")
        assert res["intent"] == "reject", f"Failed on {phrase}"


def test_restart_and_cancel():
    assert interpret_reply("dobara", BASE_FIELDS, "supplier_confirm")["intent"] == "restart"
    assert interpret_reply("शुरू से", BASE_FIELDS, "supplier_confirm")["intent"] == "restart"
    assert interpret_reply("rehne do", BASE_FIELDS, "supplier_confirm")["intent"] == "cancel"
    assert interpret_reply("छोड़ दो", BASE_FIELDS, "supplier_confirm")["intent"] == "cancel"


def test_edit_beats_reject():
    res = interpret_reply("nahi, quantity 22 karo", BASE_FIELDS, "supplier_confirm")
    assert res["intent"] == "edit"
    assert res["changed_field"] == "quantity"
    assert res["fields"]["quantity"] == 22
    assert res["fields"]["amount"] == 12000
    assert "22 boxes" in res["readback_text"]


def test_edit_other_fields_and_devanagari():
    res_amt = interpret_reply("amount 15,000 karo", BASE_FIELDS, "supplier_confirm")
    assert res_amt["intent"] == "edit"
    assert res_amt["changed_field"] == "amount"
    assert res_amt["fields"]["amount"] == 15000

    res_cust = interpret_reply("customer Sharma Traders karo", BASE_FIELDS, "supplier_confirm")
    assert res_cust["intent"] == "edit"
    assert res_cust["changed_field"] == "customer"
    assert res_cust["fields"]["customer"] == "Sharma Traders"

    res_chal = interpret_reply("challan 105 karo", BASE_FIELDS, "supplier_confirm")
    assert res_chal["intent"] == "edit"
    assert res_chal["changed_field"] == "challan_number"
    assert res_chal["fields"]["challan_number"] == "105"

    res_hi = interpret_reply("मात्रा २५ करो", BASE_FIELDS, "supplier_confirm")
    assert res_hi["intent"] == "edit"
    assert res_hi["changed_field"] == "quantity"
    assert res_hi["fields"]["quantity"] == 25


def test_invalid_edit_returns_unknown():
    res = interpret_reply("quantity abc karo", BASE_FIELDS, "supplier_confirm")
    assert res["intent"] == "unknown"
    assert res["fields"]["quantity"] == 20


def test_receiver_contexts():
    res_ok = interpret_reply("maal mil gaya", BASE_FIELDS, "receiver_confirm")
    assert res_ok["intent"] == "confirm"
    assert res_ok["fields"]["received_quantity"] == 20

    res_disc = interpret_reply(
        "22 boxes mein se 20 aaye, 2 toote hue",
        {**BASE_FIELDS, "quantity": 22},
        "receiver_confirm",
    )
    assert res_disc["intent"] == "discrepancy"
    assert res_disc["fields"]["received_quantity"] == 20
    assert "2 toote hue" in res_disc["fields"]["note"]

    res_none = interpret_reply("nahi mila", BASE_FIELDS, "receiver_confirm")
    assert res_none["intent"] == "discrepancy"
    assert res_none["fields"]["received_quantity"] == 0

"""Unit tests for the deterministic Hinglish/Hindi delivery parser."""

from backend.parser import parse_delivery_text


def test_required_standard_hinglish_sentence():
    res = parse_delivery_text(
        "Ramesh Traders ko 20 boxes deliver kiye, amount 12,000 rupees, challan number 104"
    )
    f = res["fields"]
    assert f["customer"] == "Ramesh Traders"
    assert f["quantity"] == 20
    assert f["unit"] == "boxes"
    assert f["item"] == "boxes"
    assert f["amount"] == 12000
    assert f["challan_number"] == "104"
    assert res["missing"] == []
    assert "customer" in res["needs_check"]
    assert (
        res["readback_text"]
        == "Ramesh Traders, 20 boxes, 12,000 rupees, challan number 104. Kya ye sahi hai?"
    )


def test_aaj_and_different_word_order():
    res = parse_delivery_text(
        "Aaj challan number 104, amount 12,000 rupees, Ramesh Traders ko 20 boxes deliver kiye"
    )
    f = res["fields"]
    assert f["customer"] == "Ramesh Traders"
    assert f["quantity"] == 20
    assert f["unit"] == "boxes"
    assert f["amount"] == 12000
    assert f["challan_number"] == "104"
    assert res["missing"] == []


def test_sharma_traders_hazaar():
    res = parse_delivery_text(
        "Sharma Traders ko 200 carton, 86 hazaar rupaye, challan 114"
    )
    f = res["fields"]
    assert f["customer"] == "Sharma Traders"
    assert f["quantity"] == 200
    assert f["unit"] == "cartons"
    assert f["amount"] == 86000
    assert f["challan_number"] == "114"
    assert res["missing"] == []


def test_missing_amount():
    res = parse_delivery_text(
        "Ramesh Traders ko 20 boxes deliver kiye, challan number 104"
    )
    assert res["fields"]["amount"] is None
    assert "amount" in res["missing"]


def test_missing_challan():
    res = parse_delivery_text(
        "Ramesh Traders ko 20 boxes deliver kiye, amount 12,000 rupees"
    )
    assert res["fields"]["challan_number"] is None
    assert "challan_number" in res["missing"]


def test_two_numbers_next_to_units_flags_quantity():
    res = parse_delivery_text(
        "Ramesh Traders ko 20 boxes aur 10 carton deliver kiye, amount 12,000 rupees, challan 104"
    )
    assert "quantity" in res["needs_check"]


def test_devanagari_equivalent():
    res = parse_delivery_text(
        "रमेश ट्रेडर्स को २० डिब्बे डिलीवर किए, रकम १२,००० रुपये, चालान नंबर १०४"
    )
    f = res["fields"]
    assert f["customer"] == "रमेश ट्रेडर्स"
    assert f["quantity"] == 20
    assert f["unit"] == "boxes"
    assert f["amount"] == 12000
    assert f["challan_number"] == "104"
    assert res["missing"] == []


def test_spoken_number_word_amounts_and_compounds():
    res = parse_delivery_text(
        "Ramesh Traders ko bees boxes deliver kiye, bees hazaar rupaye, challan 104"
    )
    assert res["fields"]["quantity"] == 20
    assert res["fields"]["amount"] == 20000

    res2 = parse_delivery_text(
        "Ramesh Traders ko 5 peti deliver kiye, amount do hazaar paanch sau rupees, challan 105"
    )
    assert res2["fields"]["amount"] == 2500


def test_lakh_amounts():
    res = parse_delivery_text(
        "Ramesh Traders ko 50 boxes deliver kiye, 2 lakh rupaye, challan 104"
    )
    assert res["fields"]["amount"] == 200000

    res2 = parse_delivery_text(
        "Ramesh Traders ko 50 boxes deliver kiye, ek lakh bees hazaar rupaye, challan 104"
    )
    assert res2["fields"]["amount"] == 120000


def test_decimal_quantity_flagged_and_unit_without_number():
    res_dec = parse_delivery_text(
        "Ramesh Traders ko 2.5 kg deliver kiye, amount 500 rupees, challan 104"
    )
    assert "quantity" in res_dec["needs_check"]
    assert res_dec["fields"]["quantity"] is None

    res_bare = parse_delivery_text(
        "Ramesh Traders ko boxes deliver kiye, amount 12,000 rupees, challan 104"
    )
    assert "quantity" in res_bare["needs_check"]
    assert "quantity" in res_bare["missing"]


def test_implausible_amount_flagged():
    res = parse_delivery_text(
        "Ramesh Traders ko 100 boxes deliver kiye, amount 5 rupees, challan 104"
    )
    assert "amount" in res["needs_check"]


def test_empty_gibberish_long_and_no_customer():
    res_empty = parse_delivery_text("")
    assert set(res_empty["missing"]) == {"customer", "quantity", "amount", "challan_number"}

    res_gib = parse_delivery_text("asdf qwer zxcv ### ???")
    assert set(res_gib["missing"]) == {"customer", "quantity", "amount", "challan_number"}

    res_long = parse_delivery_text("hello " * 600)
    assert isinstance(res_long["readback_text"], str)

    res_no_cust = parse_delivery_text("20 boxes deliver kiye, amount 12000 rupees, challan 104")
    assert res_no_cust["fields"]["customer"] is None
    assert "customer" in res_no_cust["missing"]


def test_item_noun_extraction_when_present():
    res = parse_delivery_text(
        "Ramesh Traders ko 20 boxes biscuits deliver kiye, amount 12,000 rupees, challan 104"
    )
    assert res["fields"]["item"] == "biscuits"

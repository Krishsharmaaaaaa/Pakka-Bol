"""API integration tests for Pakka Bol receiver acknowledgement and discrepancy flows."""

import pytest
from fastapi.testclient import TestClient

from backend.main import app


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    monkeypatch.setenv("SUPPLIER_NAME", "Test Supplier")
    monkeypatch.setenv("SEED_DEMO_DATA", "false")
    with TestClient(app) as c:
        yield c


def _create_sample(client, challan="104"):
    resp = client.post(
        "/api/deliveries",
        json={
            "fields": {
                "customer": "Ramesh Traders",
                "item": "boxes",
                "quantity": 22,
                "unit": "boxes",
                "amount": 12000,
                "challan_number": challan,
            },
            "original_transcript": "Ramesh Traders ko 22 boxes deliver kiye, amount 12,000 rupees, challan number 104",
            "input_mode": "voice",
        },
    )
    assert resp.status_code == 201
    return resp.json()


def test_receiver_confirm_and_second_response_409(client):
    created = _create_sample(client, "104")
    token = created["token"]

    get_r = client.get(f"/api/receiver/{token}")
    assert get_r.status_code == 200
    body = get_r.json()
    assert body["already_responded"] is False
    assert body["quantity"] == 22
    assert "original_transcript" not in body  # Minimum fields only

    resp = client.post(
        f"/api/receiver/{token}/respond",
        json={
            "outcome": "confirmed",
            "received_quantity": 22,
            "note": None,
            "transcript": "Maal mil gaya",
            "input_mode": "voice",
        },
    )
    assert resp.status_code == 201
    assert resp.json()["status"] == "receiver_confirmed"

    # Second response must be rejected with 409
    second = client.post(
        f"/api/receiver/{token}/respond",
        json={
            "outcome": "confirmed",
            "received_quantity": 22,
            "note": None,
            "transcript": "Maal mil gaya",
            "input_mode": "buttons",
        },
    )
    assert second.status_code == 409

    # Supplier detail & summary updated
    detail = client.get(f"/api/deliveries/{created['id']}").json()
    assert detail["status"] == "receiver_confirmed"
    assert len(detail["timeline"]) == 2
    assert client.get("/api/summary").json()["receiver_confirmed"] == 1


def test_receiver_discrepancy_and_validation(client):
    created = _create_sample(client, "105")
    token = created["token"]

    # Confirming with mismatched quantity must fail 422
    bad_confirm = client.post(
        f"/api/receiver/{token}/respond",
        json={
            "outcome": "confirmed",
            "received_quantity": 20,
            "note": None,
            "transcript": None,
            "input_mode": "buttons",
        },
    )
    assert bad_confirm.status_code == 422

    # Discrepancy with same quantity and no note must fail 422
    bad_disc = client.post(
        f"/api/receiver/{token}/respond",
        json={
            "outcome": "discrepancy",
            "received_quantity": 22,
            "note": "",
            "transcript": None,
            "input_mode": "buttons",
        },
    )
    assert bad_disc.status_code == 422

    # Valid discrepancy
    good_disc = client.post(
        f"/api/receiver/{token}/respond",
        json={
            "outcome": "discrepancy",
            "received_quantity": 20,
            "note": "22 boxes mein se 20 aaye, 2 toote hue",
            "transcript": "22 boxes mein se 20 aaye, 2 toote hue",
            "input_mode": "voice",
        },
    )
    assert good_disc.status_code == 201
    assert good_disc.json()["status"] == "discrepancy"

    summary = client.get("/api/summary").json()
    assert summary["discrepancy"] == 1
    assert summary["awaiting_receiver"] == 0


def test_unknown_token_returns_404(client):
    assert client.get("/api/receiver/does-not-exist-token").status_code == 404
    assert (
        client.post(
            "/api/receiver/does-not-exist-token/respond",
            json={
                "outcome": "confirmed",
                "received_quantity": 1,
                "note": None,
                "transcript": None,
                "input_mode": "buttons",
            },
        ).status_code
        == 404
    )


def test_full_demo_end_to_end_flow(client):
    # 1. Supplier speaks initial delivery
    parsed = client.post(
        "/api/parse",
        json={
            "text": "Ramesh Traders ko 20 boxes deliver kiye, amount 12,000 rupees, challan number 104"
        },
    ).json()
    assert parsed["fields"]["quantity"] == 20
    assert parsed["missing"] == []

    # 2. Supplier edits quantity by voice
    edited = client.post(
        "/api/interpret-reply",
        json={
            "text": "Nahi, quantity 22 karo",
            "fields": parsed["fields"],
            "context": "supplier_confirm",
        },
    ).json()
    assert edited["intent"] == "edit"
    assert edited["fields"]["quantity"] == 22

    # 3. Supplier confirms by voice
    confirmed = client.post(
        "/api/interpret-reply",
        json={
            "text": "haan",
            "fields": edited["fields"],
            "context": "supplier_confirm",
        },
    ).json()
    assert confirmed["intent"] == "confirm"

    # 4. Save delivery
    created = client.post(
        "/api/deliveries",
        json={
            "fields": edited["fields"],
            "original_transcript": "Ramesh Traders ko 20 boxes deliver kiye, amount 12,000 rupees, challan number 104",
            "input_mode": "voice",
        },
    )
    assert created.status_code == 201
    delivery_id = created.json()["id"]
    token = created.json()["token"]

    # 5. Receiver opens link and reports discrepancy by voice
    rec_view = client.get(f"/api/receiver/{token}").json()
    assert rec_view["quantity"] == 22

    rec_reply = client.post(
        "/api/interpret-reply",
        json={
            "text": "22 boxes mein se 20 aaye, 2 toote hue",
            "fields": rec_view,
            "context": "receiver_confirm",
        },
    ).json()
    assert rec_reply["intent"] == "discrepancy"
    assert rec_reply["fields"]["received_quantity"] == 20

    # 6. Receiver confirms their statement
    rec_confirm = client.post(
        "/api/interpret-reply",
        json={
            "text": "haan",
            "fields": rec_reply["fields"],
            "context": "receiver_discrepancy",
        },
    ).json()
    assert rec_confirm["intent"] == "confirm"

    # 7. Submit receiver response
    rec_submit = client.post(
        f"/api/receiver/{token}/respond",
        json={
            "outcome": "discrepancy",
            "received_quantity": rec_reply["fields"]["received_quantity"],
            "note": rec_reply["fields"]["note"],
            "transcript": "22 boxes mein se 20 aaye, 2 toote hue",
            "input_mode": "voice",
        },
    )
    assert rec_submit.status_code == 201

    # 8. Supplier sees updated status and both statements
    detail = client.get(f"/api/deliveries/{delivery_id}").json()
    assert detail["status"] == "discrepancy"
    assert detail["receiver_response"]["received_quantity"] == 20
    assert len(detail["timeline"]) == 2
    assert client.get("/api/summary").json() == {
        "total": 1,
        "awaiting_receiver": 0,
        "receiver_confirmed": 0,
        "discrepancy": 1,
    }


def test_receiver_rate_limiting_only_applies_to_receiver_endpoints(client):
    from backend.main import RECEIVER_RATE_LIMIT, reset_receiver_rate_limiter

    reset_receiver_rate_limiter()
    try:
        token = _create_sample(client, "901")["token"]
        for _ in range(RECEIVER_RATE_LIMIT):
            r = client.get(f"/api/receiver/{token}")
            assert r.status_code == 200

        # 61st request on GET receiver endpoint is rate-limited
        limited_get = client.get(f"/api/receiver/{token}")
        assert limited_get.status_code == 429
        assert limited_get.json()["field"] == "rate_limit"

        # POST respond on receiver endpoint shares the receiver limiter -> 429
        limited_post = client.post(
            f"/api/receiver/{token}/respond",
            json={
                "outcome": "confirmed",
                "received_quantity": 22,
                "note": None,
                "transcript": None,
                "input_mode": "typed",
            },
        )
        assert limited_post.status_code == 429

        # Supplier / parser endpoints are NOT rate-limited
        assert client.post("/api/parse", json={"text": "Ramesh ko 10 boxes"}).status_code == 200
        assert client.get("/api/deliveries").status_code == 200
    finally:
        reset_receiver_rate_limiter()



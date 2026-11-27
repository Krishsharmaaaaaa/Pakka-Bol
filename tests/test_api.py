"""API integration tests for Pakka Bol supplier endpoints and persistence."""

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


def _sample_payload(challan="104", customer="Ramesh Traders"):
    return {
        "fields": {
            "customer": customer,
            "item": "boxes",
            "quantity": 22,
            "unit": "boxes",
            "amount": 12000,
            "challan_number": challan,
        },
        "original_transcript": "Ramesh Traders ko 22 boxes deliver kiye, amount 12,000 rupees, challan number 104",
        "input_mode": "voice",
    }


def test_health_endpoint(client):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "app": "Pakka Bol"}


def test_create_delivery_and_summary_and_list_hides_token(client):
    create_resp = client.post("/api/deliveries", json=_sample_payload())
    assert create_resp.status_code == 201
    data = create_resp.json()
    assert data["status"] == "awaiting_receiver"
    assert data["receiver_path"].startswith("/r/")
    delivery_id = data["id"]

    # Summary equals real rows
    summary = client.get("/api/summary").json()
    assert summary == {
        "total": 1,
        "awaiting_receiver": 1,
        "receiver_confirmed": 0,
        "discrepancy": 0,
    }

    # List endpoint must NOT expose tokens
    listed = client.get("/api/deliveries").json()
    assert len(listed) == 1
    assert "token" not in listed[0]
    assert "receiver_path" not in listed[0]
    assert listed[0]["days_waiting"] == 0

    # Detail view includes receiver_path and timeline
    detail = client.get(f"/api/deliveries/{delivery_id}").json()
    assert detail["receiver_path"] == data["receiver_path"]
    assert detail["receiver_response"] is None
    assert len(detail["timeline"]) == 1


def test_validation_errors_and_duplicate_challan_409(client):
    bad_qty = _sample_payload()
    bad_qty["fields"]["quantity"] = 0
    r1 = client.post("/api/deliveries", json=bad_qty)
    assert r1.status_code == 422
    assert r1.json()["field"] == "quantity"

    bad_amt = _sample_payload()
    bad_amt["fields"]["amount"] = -10
    r2 = client.post("/api/deliveries", json=bad_amt)
    assert r2.status_code == 422
    assert r2.json()["field"] == "amount"

    missing_challan = _sample_payload()
    missing_challan["fields"]["challan_number"] = "   "
    r3 = client.post("/api/deliveries", json=missing_challan)
    assert r3.status_code == 422
    assert r3.json()["field"] == "challan_number"

    assert client.post("/api/deliveries", json=_sample_payload("104", "Ramesh Traders")).status_code == 201
    # Duplicate challan for same customer (case-insensitive) -> 409
    dup = client.post("/api/deliveries", json=_sample_payload("104", "ramesh traders"))
    assert dup.status_code == 409
    assert dup.json()["field"] == "challan_number"


def test_persistence_across_app_restart(tmp_path, monkeypatch):
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    monkeypatch.setenv("SUPPLIER_NAME", "Restart Supplier")
    monkeypatch.setenv("SEED_DEMO_DATA", "false")

    with TestClient(app) as c1:
        r = c1.post("/api/deliveries", json=_sample_payload("201", "Sharma Traders"))
        assert r.status_code == 201
        created_id = r.json()["id"]

    # Simulate app restart with a fresh TestClient lifecycle against same DATA_DIR
    with TestClient(app) as c2:
        listed = c2.get("/api/deliveries").json()
        assert len(listed) == 1
        assert listed[0]["id"] == created_id
        assert listed[0]["customer"] == "Sharma Traders"
        assert c2.get("/api/summary").json()["total"] == 1


def test_frontend_routes_and_security_headers(client):
    r_index = client.get("/")
    assert r_index.status_code == 200
    assert "Pakka Bol" in r_index.text
    assert r_index.headers.get("X-Content-Type-Options") == "nosniff"
    assert r_index.headers.get("Referrer-Policy") == "no-referrer"
    assert "default-src 'self'" in r_index.headers.get("Content-Security-Policy", "")

    for asset in ("/static/style.css", "/static/app.js", "/static/voice.js", "/static/receiver.js"):
        r_asset = client.get(asset)
        assert r_asset.status_code == 200, f"Asset failed: {asset}"

    r_recv = client.get("/r/some-token")
    assert r_recv.status_code == 200
    assert "Delivery Acknowledgement" in r_recv.text


def test_seed_demo_data_excluded_from_summary(tmp_path, monkeypatch):
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    monkeypatch.setenv("SUPPLIER_NAME", "Demo Supplier")
    monkeypatch.setenv("SEED_DEMO_DATA", "true")

    with TestClient(app) as c:
        listed = c.get("/api/deliveries").json()
        assert len(listed) == 3
        assert all(d["input_mode"] == "seed" for d in listed)
        # By default summary counts real rows only (zeros)
        assert c.get("/api/summary").json() == {
            "total": 0,
            "awaiting_receiver": 0,
            "receiver_confirmed": 0,
            "discrepancy": 0,
        }
        # With include_demo=true, counts reflect the 3 demo records
        assert c.get("/api/summary?include_demo=true").json() == {
            "total": 3,
            "awaiting_receiver": 1,
            "receiver_confirmed": 1,
            "discrepancy": 1,
        }


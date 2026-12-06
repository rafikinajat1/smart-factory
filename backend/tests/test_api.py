"""Tests de l'API FastAPI (authentification, RBAC, endpoints et export CSV Power BI)."""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from backend.app.api.main import create_app
from backend.app.services.ingestion import IngestionService


def _login(client: TestClient, username: str, password: str) -> str:
    resp = client.post("/api/auth/login", json={"username": username, "password": password})
    assert resp.status_code == 200
    return resp.json()["access_token"]


def test_api_endpoints_auth_rbac_and_powerbi_csv(test_settings, repo):
    app = create_app(test_settings, repo=repo, run_migrations=False)
    client = TestClient(app)

    # Santé publique
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["database"] == "ok"

    # Sans jeton -> 401
    assert client.get("/api/machines").status_code == 401

    viewer_token = _login(client, "viewer", test_settings.api_viewer_password)
    operator_token = _login(client, "operator", test_settings.api_operator_password)

    # Injecte une mesure normale puis une critique
    ingestion = IngestionService(test_settings, repo)
    t0 = datetime.now(timezone.utc) - timedelta(seconds=10)
    t1 = datetime.now(timezone.utc) - timedelta(seconds=5)
    ingestion.handle_mqtt_message(
        "usine/mp01/capteurs",
        json.dumps(
            {
                "measurement_id": "api-m-1",
                "machine_id": "MP-01",
                "timestamp": t0.strftime("%Y-%m-%dT%H:%M:%SZ"),
                "temperature_c": 45.0,
                "vibration_rms_g": 0.10,
                "simulated": True,
            }
        ),
        now=t0,
    )
    out2 = ingestion.handle_mqtt_message(
        "usine/mp01/capteurs",
        json.dumps(
            {
                "measurement_id": "api-m-2",
                "machine_id": "MP-01",
                "timestamp": t1.strftime("%Y-%m-%dT%H:%M:%SZ"),
                "temperature_c": 75.0,
                "vibration_rms_g": 0.10,
                "simulated": True,
            }
        ),
        now=t1,
    )
    alert_id = out2.opened_alert["alert_id"]

    # GET /api/machines & /latest
    machines_resp = client.get("/api/machines", headers={"Authorization": f"Bearer {viewer_token}"})
    assert machines_resp.status_code == 200
    assert machines_resp.json()[0]["machine_id"] == "MP-01"
    assert machines_resp.json()[0]["status"] == "critical"

    latest_resp = client.get("/api/machines/MP-01/latest", headers={"Authorization": f"Bearer {viewer_token}"})
    assert latest_resp.status_code == 200
    assert latest_resp.json()["latest_measurement"]["measurement_id"] == "api-m-2"

    # GET /api/machines/MP-01/measurements?from=...&to=...
    from_iso = (t0 - timedelta(seconds=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
    to_iso = (t1 + timedelta(seconds=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
    hist_resp = client.get(
        f"/api/machines/MP-01/measurements?from={from_iso}&to={to_iso}",
        headers={"Authorization": f"Bearer {viewer_token}"},
    )
    assert hist_resp.status_code == 200
    assert hist_resp.json()["total"] == 2

    # GET /api/alerts?machine_id=MP-01
    alerts_resp = client.get(
        "/api/alerts?machine_id=MP-01",
        headers={"Authorization": f"Bearer {viewer_token}"},
    )
    assert alerts_resp.status_code == 200
    assert alerts_resp.json()["total"] == 1

    # PATCH /api/alerts/{id}/ack : interdit pour viewer (403), autorisé pour operator (200)
    ack_forbidden = client.patch(
        f"/api/alerts/{alert_id}/ack",
        headers={"Authorization": f"Bearer {viewer_token}"},
    )
    assert ack_forbidden.status_code == 403

    ack_ok = client.patch(
        f"/api/alerts/{alert_id}/ack",
        json={"note": "Intervention planifiée"},
        headers={"Authorization": f"Bearer {operator_token}"},
    )
    assert ack_ok.status_code == 200
    assert ack_ok.json()["ack_status"] == "acknowledged"
    assert ack_ok.json()["condition_status"] == "active"

    # Export Power BI CSV via X-API-Key
    csv_resp = client.get(
        "/api/export/powerbi.csv?machine_id=MP-01",
        headers={"X-API-Key": test_settings.powerbi_api_key},
    )
    assert csv_resp.status_code == 200
    assert "text/csv" in csv_resp.headers["content-type"]
    lines = csv_resp.text.strip().splitlines()
    assert len(lines) == 3  # header + 2 measurements
    assert "measured_at_utc" in lines[0]
    assert "api-m-2" in lines[1]

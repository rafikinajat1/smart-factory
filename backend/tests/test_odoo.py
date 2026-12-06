"""Tests d'intégration Odoo 17 (inspection, idempotence et file de relance sur panne réseau)."""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

from backend.app.services.ingestion import IngestionService
from backend.app.services.odoo_sync import OdooSyncService
from odoo.connector import OdooConfig, OdooConnector


class FakeCommonProxy:
    def version(self):
        return {"server_version": "17.0"}

    def authenticate(self, db, username, api_key, env):
        return 42


class FakeModelsProxy:
    def __init__(self) -> None:
        self.fail_next_create = False
        self.created_requests: list[dict] = []
        self.equipments = [{"id": 7, "name": "Machine X (MP-01)", "serial_no": "MP-01"}]
        self._next_req_id = 100

    def execute_kw(self, db, uid, api_key, model, method, args, kwargs=None):
        kwargs = kwargs or {}
        if model == "maintenance.equipment":
            if method == "check_access_rights":
                return True
            if method == "fields_get":
                return {"name": {"type": "char", "required": True}, "serial_no": {"type": "char", "required": False}}
            if method == "search":
                return [7]
        if model == "maintenance.request":
            if method == "check_access_rights":
                return True
            if method == "fields_get":
                return {
                    "name": {"type": "char", "required": True},
                    "equipment_id": {"type": "many2one", "required": False},
                    "maintenance_type": {
                        "type": "selection",
                        "required": False,
                        "selection": [("corrective", "Corrective"), ("preventive", "Preventive")],
                    },
                    "request_date": {"type": "date", "required": False},
                    "priority": {"type": "selection", "required": False, "selection": [("0", "0"), ("3", "3")]},
                    "description": {"type": "html", "required": False},
                }
            if method == "search":
                domain = args[0]
                marker = domain[1][2]
                for req in self.created_requests:
                    if marker in req.get("description", "") or marker in req.get("name", ""):
                        return [req["id"]]
                return []
            if method == "create":
                if self.fail_next_create:
                    self.fail_next_create = False
                    raise ConnectionError("Odoo temporairement injoignable")
                vals = dict(args[0])
                self._next_req_id += 1
                vals["id"] = self._next_req_id
                self.created_requests.append(vals)
                return vals["id"]
        raise AssertionError(f"Appel inattendu : {model}.{method}")


def test_odoo_inspection_and_idempotent_creation():
    models = FakeModelsProxy()
    connector = OdooConnector(
        OdooConfig(url="http://localhost:8069", db="odoo_sf", username="bot", api_key="key"),
        common_proxy=FakeCommonProxy(),
        models_proxy=models,
    )
    info = connector.inspect_instance()
    assert info["version"]["server_version"] == "17.0"
    assert info["rights"]["request_create"] is True

    now = datetime(2026, 12, 6, 12, 0, 0, tzinfo=timezone.utc)
    req_id_1 = connector.create_or_get_corrective_request(
        alert_id="alert-abc-123",
        machine_id="MP-01",
        machine_name="Motopompe MP-01 (Machine X)",
        level="critical",
        started_at=now,
        temperature_c=75.0,
        vibration_rms_g=0.10,
        simulated=True,
        reason="Température critique",
    )
    req_id_2 = connector.create_or_get_corrective_request(
        alert_id="alert-abc-123",
        machine_id="MP-01",
        machine_name="Motopompe MP-01 (Machine X)",
        level="critical",
        started_at=now,
        temperature_c=75.0,
        vibration_rms_g=0.10,
        simulated=True,
        reason="Température critique",
    )
    assert req_id_1 == req_id_2
    assert len(models.created_requests) == 1
    assert models.created_requests[0]["equipment_id"] == 7
    assert models.created_requests[0]["maintenance_type"] == "corrective"


def test_odoo_outbox_retries_after_network_failure_without_duplicates(test_settings, repo):
    models = FakeModelsProxy()
    models.fail_next_create = True
    connector = OdooConnector(
        OdooConfig(url="http://localhost:8069", db="odoo_sf", username="bot", api_key="key"),
        common_proxy=FakeCommonProxy(),
        models_proxy=models,
    )
    ingestion = IngestionService(test_settings, repo)
    sync = OdooSyncService(test_settings, repo, connector)

    t0 = datetime(2026, 12, 6, 12, 0, 0, tzinfo=timezone.utc)
    payload = json.dumps(
        {
            "measurement_id": "m-crit-1",
            "machine_id": "MP-01",
            "timestamp": t0.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "temperature_c": 76.0,
            "vibration_rms_g": 0.10,
            "simulated": True,
        }
    )
    outcome = ingestion.handle_mqtt_message("usine/mp01/capteurs", payload, now=t0)
    alert_id = outcome.opened_alert["alert_id"]

    # 1ère tentative : échoue réseau -> reste en attente dans odoo_outbox
    res1 = sync.process_pending_outbox(now=t0)
    assert res1 == {"processed": 1, "sent": 0, "failed": 1}
    assert repo.get_alert(alert_id)["odoo_request_id"] is None

    # 2e tentative après délai de backoff -> réussit et enregistre odoo_request_id
    t_retry = t0 + timedelta(seconds=test_settings.odoo_retry_base_seconds + 1)
    res2 = sync.process_pending_outbox(now=t_retry)
    assert res2 == {"processed": 1, "sent": 1, "failed": 0}
    assert repo.get_alert(alert_id)["odoo_request_id"] == 101
    assert len(models.created_requests) == 1

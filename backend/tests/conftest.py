"""Fixtures partagées et dépôt en mémoire fidèle à PostgresRepository pour tests rapides."""
from __future__ import annotations

import copy
import uuid
from datetime import datetime, timezone

import pytest

from backend.app.config import Settings
from backend.app.db.repository import IngestionOutcome
from backend.app.services.rules import Thresholds, evaluate_measurement_status
from backend.app.services.validator import ValidatedMeasurement


class InMemoryRepository:
    """Simule PostgresRepository avec les mêmes règles transactionnelles et contraintes d'unicité."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        now = datetime.now(timezone.utc)
        self.machines: dict[str, dict] = {
            "MP-01": {
                "machine_id": "MP-01",
                "name": "Motopompe MP-01 (Machine X)",
                "location": "Maquette Smart Factory",
                "status": "offline",
                "data_quality": "unknown",
                "status_reason": "En attente de première mesure valide",
                "temp_warning_threshold": settings.temp_warning_threshold,
                "temp_critical_threshold": settings.temp_critical_threshold,
                "vib_warning_threshold": settings.vib_warning_threshold,
                "vib_critical_threshold": settings.vib_critical_threshold,
                "offline_timeout_seconds": settings.offline_timeout_seconds,
                "odoo_equipment_id": 7,
                "last_measurement_id": None,
                "last_measured_at": None,
                "last_received_at": None,
                "last_temperature_c": None,
                "last_vibration_rms_g": None,
                "last_simulated": None,
                "last_error_at": None,
                "last_error_reason": None,
                "created_at": now,
                "updated_at": now,
            }
        }
        self.measurements: dict[str, dict] = {}
        self.alerts: dict[str, dict] = {}
        self.odoo_outbox: dict[str, dict] = {}  # keyed by alert_id (UNIQUE)
        self.ingestion_errors: list[dict] = []
        self._outbox_seq = 1
        self._error_seq = 1

    def get_known_machine_ids(self) -> list[str]:
        return sorted(self.machines.keys())

    def list_machines(self) -> list[dict]:
        res = []
        for m_id in sorted(self.machines):
            row = copy.deepcopy(self.machines[m_id])
            row["active_alerts_count"] = sum(
                1 for a in self.alerts.values() if a["machine_id"] == m_id and a["condition_status"] == "active"
            )
            res.append(row)
        return res

    def get_machine(self, machine_id: str) -> dict | None:
        if machine_id not in self.machines:
            return None
        row = copy.deepcopy(self.machines[machine_id])
        row["active_alerts_count"] = sum(
            1 for a in self.alerts.values() if a["machine_id"] == machine_id and a["condition_status"] == "active"
        )
        return row

    def record_ingestion_error(
        self,
        *,
        topic: str,
        payload_preview: str,
        error_code: str,
        error_detail: str,
        machine_id: str | None = None,
        measurement_id: str | None = None,
        received_at: datetime | None = None,
    ) -> None:
        ts = (received_at or datetime.now(timezone.utc)).astimezone(timezone.utc)
        self.ingestion_errors.append(
            {
                "error_id": self._error_seq,
                "received_at": ts,
                "topic": topic,
                "payload_preview": payload_preview[:500],
                "error_code": error_code,
                "error_detail": error_detail[:1000],
                "machine_id": machine_id,
                "measurement_id": measurement_id,
            }
        )
        self._error_seq += 1

    def mark_machine_invalid_message(
        self,
        *,
        machine_id: str,
        error_reason: str,
        received_at: datetime,
    ) -> None:
        if machine_id in self.machines:
            m = self.machines[machine_id]
            m["data_quality"] = "invalid"
            m["last_error_at"] = received_at
            m["last_error_reason"] = error_reason[:500]
            m["updated_at"] = received_at

    def process_valid_measurement(
        self,
        measurement: ValidatedMeasurement,
        *,
        received_at: datetime,
    ) -> IngestionOutcome:
        if measurement.machine_id not in self.machines:
            raise ValueError(f"Machine inconnue : {measurement.machine_id}")
        machine = self.machines[measurement.machine_id]

        thresholds = Thresholds(
            temp_warning=float(machine["temp_warning_threshold"]),
            temp_critical=float(machine["temp_critical_threshold"]),
            vib_warning=float(machine["vib_warning_threshold"]),
            vib_critical=float(machine["vib_critical_threshold"]),
            hysteresis_temp=self.settings.hysteresis_temp_c,
            hysteresis_vib=self.settings.hysteresis_vib_g,
        )
        evaluation = evaluate_measurement_status(
            measurement.temperature_c,
            measurement.vibration_rms_g,
            thresholds,
            previous_status=machine["status"],
        )

        if measurement.measurement_id in self.measurements:
            return IngestionOutcome(
                duplicate=True,
                machine_id=measurement.machine_id,
                measurement_id=measurement.measurement_id,
                computed_status=evaluation.status,
            )

        self.measurements[measurement.measurement_id] = {
            "measurement_id": measurement.measurement_id,
            "machine_id": measurement.machine_id,
            "measured_at": measurement.measured_at,
            "received_at": received_at,
            "temperature_c": measurement.temperature_c,
            "temperature_unit": measurement.temperature_unit,
            "vibration_rms_g": measurement.vibration_rms_g,
            "vibration_unit": measurement.vibration_unit,
            "vibration_method": measurement.vibration_method,
            "simulated": measurement.simulated,
            "computed_status": evaluation.status,
        }

        if machine["last_measured_at"] is not None and measurement.measured_at < machine["last_measured_at"]:
            machine["last_received_at"] = received_at
            machine["updated_at"] = received_at
            return IngestionOutcome(
                duplicate=False,
                machine_id=measurement.machine_id,
                measurement_id=measurement.measurement_id,
                computed_status=evaluation.status,
            )

        active_alerts = [
            a
            for a in self.alerts.values()
            if a["machine_id"] == measurement.machine_id and a["condition_status"] == "active"
        ]
        resolved_ids: list[str] = []
        opened_alert: dict | None = None
        queued_odoo_alert_id: str | None = None

        def _resolve(alert_id: str, reason: str) -> None:
            a = self.alerts[alert_id]
            a["condition_status"] = "resolved"
            a["resolved_at"] = measurement.measured_at
            a["resolution_reason"] = reason
            a["updated_at"] = received_at
            resolved_ids.append(alert_id)

        for a in active_alerts:
            if a["level"] == "offline":
                _resolve(a["alert_id"], "Reprise de communication MQTT")

        active_warning = [a for a in active_alerts if a["level"] == "warning"]
        active_critical = [a for a in active_alerts if a["level"] == "critical"]

        if evaluation.status == "normal":
            for a in active_warning + active_critical:
                _resolve(a["alert_id"], "Retour à une mesure normale sous les seuils")
        elif evaluation.status == "warning":
            for a in active_critical:
                _resolve(a["alert_id"], "Niveau redescendu vers avertissement")
            if not active_warning:
                opened_alert = self._insert_alert(measurement, "warning", evaluation.reason, received_at)
        elif evaluation.status == "critical":
            for a in active_warning:
                _resolve(a["alert_id"], "Escaladée vers une alerte critique")
            if not active_critical:
                opened_alert = self._insert_alert(measurement, "critical", evaluation.reason, received_at)
                alert_id = opened_alert["alert_id"]
                if alert_id not in self.odoo_outbox:
                    outbox_status = "pending" if self.settings.odoo_enabled else "disabled"
                    self.odoo_outbox[alert_id] = {
                        "outbox_id": self._outbox_seq,
                        "alert_id": alert_id,
                        "machine_id": measurement.machine_id,
                        "status": outbox_status,
                        "attempts": 0,
                        "next_retry_at": received_at,
                        "last_error": None,
                        "odoo_request_id": None,
                        "created_at": received_at,
                        "updated_at": received_at,
                    }
                    self._outbox_seq += 1
                    if self.settings.odoo_enabled:
                        queued_odoo_alert_id = alert_id

        machine.update(
            {
                "status": evaluation.status,
                "data_quality": "ok",
                "status_reason": evaluation.reason,
                "last_measurement_id": measurement.measurement_id,
                "last_measured_at": measurement.measured_at,
                "last_received_at": received_at,
                "last_temperature_c": measurement.temperature_c,
                "last_vibration_rms_g": measurement.vibration_rms_g,
                "last_simulated": measurement.simulated,
                "updated_at": received_at,
            }
        )

        return IngestionOutcome(
            duplicate=False,
            machine_id=measurement.machine_id,
            measurement_id=measurement.measurement_id,
            computed_status=evaluation.status,
            opened_alert=copy.deepcopy(opened_alert) if opened_alert else None,
            resolved_alert_ids=tuple(resolved_ids),
            queued_odoo_alert_id=queued_odoo_alert_id,
        )

    def _insert_alert(
        self,
        measurement: ValidatedMeasurement,
        level: str,
        reason: str,
        received_at: datetime,
    ) -> dict:
        alert_id = str(uuid.uuid4())
        alert = {
            "alert_id": alert_id,
            "machine_id": measurement.machine_id,
            "level": level,
            "reason": reason,
            "started_at": measurement.measured_at,
            "resolved_at": None,
            "resolution_reason": None,
            "condition_status": "active",
            "ack_status": "unacknowledged",
            "acknowledged_by": None,
            "acknowledged_at": None,
            "ack_note": None,
            "trigger_measurement_id": measurement.measurement_id,
            "trigger_temperature_c": measurement.temperature_c,
            "trigger_vibration_rms_g": measurement.vibration_rms_g,
            "trigger_simulated": measurement.simulated,
            "odoo_request_id": None,
            "created_at": received_at,
            "updated_at": received_at,
        }
        self.alerts[alert_id] = alert
        return alert

    def check_offline_machines(self, *, now: datetime) -> list[dict]:
        ref_now = now.astimezone(timezone.utc)
        transitioned: list[dict] = []
        for m in self.machines.values():
            if m["status"] == "offline" or m["last_measured_at"] is None:
                continue
            elapsed = (ref_now - m["last_measured_at"]).total_seconds()
            if elapsed > m["offline_timeout_seconds"]:
                reason = (
                    f"Aucune mesure valide reçue depuis plus de {m['offline_timeout_seconds']} s "
                    "(données périmées)"
                )
                m["status"] = "offline"
                m["data_quality"] = "stale"
                m["status_reason"] = reason
                m["updated_at"] = ref_now

                has_active_offline = any(
                    a["machine_id"] == m["machine_id"]
                    and a["level"] == "offline"
                    and a["condition_status"] == "active"
                    for a in self.alerts.values()
                )
                if not has_active_offline:
                    alert_id = str(uuid.uuid4())
                    self.alerts[alert_id] = {
                        "alert_id": alert_id,
                        "machine_id": m["machine_id"],
                        "level": "offline",
                        "reason": reason,
                        "started_at": ref_now,
                        "resolved_at": None,
                        "resolution_reason": None,
                        "condition_status": "active",
                        "ack_status": "unacknowledged",
                        "acknowledged_by": None,
                        "acknowledged_at": None,
                        "ack_note": None,
                        "trigger_measurement_id": None,
                        "trigger_temperature_c": None,
                        "trigger_vibration_rms_g": None,
                        "trigger_simulated": None,
                        "odoo_request_id": None,
                        "created_at": ref_now,
                        "updated_at": ref_now,
                    }
                transitioned.append(
                    {
                        "machine_id": m["machine_id"],
                        "last_measured_at": m["last_measured_at"],
                        "reason": reason,
                    }
                )
        return transitioned

    def get_latest_measurement(self, machine_id: str) -> dict | None:
        items = [m for m in self.measurements.values() if m["machine_id"] == machine_id]
        if not items:
            return None
        items.sort(key=lambda r: (r["measured_at"], r["received_at"]), reverse=True)
        return copy.deepcopy(items[0])

    def list_measurements(
        self,
        machine_id: str,
        *,
        from_dt: datetime | None = None,
        to_dt: datetime | None = None,
        simulated: bool | None = None,
        limit: int = 100,
        offset: int = 0,
    ) -> tuple[list[dict], int]:
        items = [m for m in self.measurements.values() if m["machine_id"] == machine_id]
        if from_dt is not None:
            items = [m for m in items if m["measured_at"] >= from_dt]
        if to_dt is not None:
            items = [m for m in items if m["measured_at"] <= to_dt]
        if simulated is not None:
            items = [m for m in items if m["simulated"] is simulated]
        items.sort(key=lambda r: (r["measured_at"], r["received_at"]), reverse=True)
        total = len(items)
        return [copy.deepcopy(r) for r in items[offset : offset + limit]], total

    def list_alerts(
        self,
        *,
        machine_id: str | None = None,
        level: str | None = None,
        condition_status: str | None = None,
        ack_status: str | None = None,
        limit: int = 100,
        offset: int = 0,
    ) -> tuple[list[dict], int]:
        items = list(self.alerts.values())
        if machine_id is not None:
            items = [a for a in items if a["machine_id"] == machine_id]
        if level is not None:
            items = [a for a in items if a["level"] == level]
        if condition_status is not None:
            items = [a for a in items if a["condition_status"] == condition_status]
        if ack_status is not None:
            items = [a for a in items if a["ack_status"] == ack_status]
        items.sort(key=lambda r: (r["started_at"], r["created_at"]), reverse=True)
        total = len(items)
        return [copy.deepcopy(r) for r in items[offset : offset + limit]], total

    def get_alert(self, alert_id: str) -> dict | None:
        row = self.alerts.get(alert_id)
        return copy.deepcopy(row) if row else None

    def acknowledge_alert(
        self,
        alert_id: str,
        *,
        username: str,
        note: str | None,
        now: datetime,
    ) -> dict | None:
        alert = self.alerts.get(alert_id)
        if alert is None:
            return None
        ref_now = now.astimezone(timezone.utc)
        alert["ack_status"] = "acknowledged"
        alert["acknowledged_by"] = alert["acknowledged_by"] or username
        alert["acknowledged_at"] = alert["acknowledged_at"] or ref_now
        if note is not None:
            alert["ack_note"] = note
        alert["updated_at"] = ref_now
        return copy.deepcopy(alert)

    def list_due_odoo_outbox(self, *, now: datetime, limit: int = 10) -> list[dict]:
        ref_now = now.astimezone(timezone.utc)
        items = []
        for item in self.odoo_outbox.values():
            if item["status"] == "pending" and item["next_retry_at"] <= ref_now:
                alert = self.alerts[item["alert_id"]]
                machine = self.machines[item["machine_id"]]
                merged = copy.deepcopy(item)
                merged.update(
                    {
                        "level": alert["level"],
                        "reason": alert["reason"],
                        "started_at": alert["started_at"],
                        "trigger_temperature_c": alert["trigger_temperature_c"],
                        "trigger_vibration_rms_g": alert["trigger_vibration_rms_g"],
                        "trigger_simulated": alert["trigger_simulated"],
                        "trigger_measurement_id": alert["trigger_measurement_id"],
                        "alert_odoo_request_id": alert["odoo_request_id"],
                        "machine_name": machine["name"],
                        "odoo_equipment_id": machine["odoo_equipment_id"],
                    }
                )
                items.append(merged)
        items.sort(key=lambda r: r["created_at"])
        return items[:limit]

    def mark_odoo_outbox_sent(
        self,
        *,
        outbox_id: int,
        alert_id: str,
        odoo_request_id: int,
        now: datetime,
    ) -> None:
        ref_now = now.astimezone(timezone.utc)
        item = self.odoo_outbox[alert_id]
        item["status"] = "sent"
        item["odoo_request_id"] = odoo_request_id
        item["attempts"] += 1
        item["last_error"] = None
        item["updated_at"] = ref_now
        self.alerts[alert_id]["odoo_request_id"] = odoo_request_id
        self.alerts[alert_id]["updated_at"] = ref_now

    def mark_odoo_outbox_failed(
        self,
        *,
        outbox_id: int,
        error_msg: str,
        next_retry_at: datetime,
        now: datetime,
    ) -> None:
        ref_now = now.astimezone(timezone.utc)
        for item in self.odoo_outbox.values():
            if item["outbox_id"] == outbox_id:
                item["attempts"] += 1
                item["last_error"] = error_msg[:1000]
                item["next_retry_at"] = next_retry_at
                item["updated_at"] = ref_now
                break

    def reset_odoo_outbox_for_retry(self, *, now: datetime) -> int:
        ref_now = now.astimezone(timezone.utc)
        count = 0
        for item in self.odoo_outbox.values():
            if item["status"] in {"pending", "failed"}:
                item["status"] = "pending"
                item["next_retry_at"] = ref_now
                item["updated_at"] = ref_now
                count += 1
        return count

    def count_pending_odoo_outbox(self) -> int:
        return sum(1 for item in self.odoo_outbox.values() if item["status"] == "pending")

    def list_ingestion_errors(self, *, limit: int = 50) -> list[dict]:
        items = list(reversed(self.ingestion_errors))
        return copy.deepcopy(items[:limit])

    def export_powerbi_rows(
        self,
        *,
        machine_id: str | None = None,
        from_dt: datetime | None = None,
        to_dt: datetime | None = None,
    ) -> list[dict]:
        rows = []
        for m in self.measurements.values():
            if machine_id and m["machine_id"] != machine_id:
                continue
            if from_dt and m["measured_at"] < from_dt:
                continue
            if to_dt and m["measured_at"] > to_dt:
                continue
            mach = self.machines[m["machine_id"]]
            matching_alert = None
            for a in self.alerts.values():
                if a["machine_id"] == m["machine_id"] and a["level"] in {"warning", "critical"}:
                    if a["trigger_measurement_id"] == m["measurement_id"] or (
                        a["started_at"] <= m["measured_at"]
                        and (a["resolved_at"] is None or m["measured_at"] < a["resolved_at"])
                    ):
                        matching_alert = a
                        break
            rows.append(
                {
                    "measurement_id": m["measurement_id"],
                    "machine_id": m["machine_id"],
                    "machine_name": mach["name"],
                    "measured_at_utc": m["measured_at"],
                    "received_at_utc": m["received_at"],
                    "temperature_c": m["temperature_c"],
                    "temperature_unit": m["temperature_unit"],
                    "vibration_rms_g": m["vibration_rms_g"],
                    "vibration_unit": m["vibration_unit"],
                    "vibration_method": m["vibration_method"],
                    "status": m["computed_status"],
                    "simulated": m["simulated"],
                    "origin_label": "simulee" if m["simulated"] else "reelle",
                    "alert_id": matching_alert["alert_id"] if matching_alert else None,
                    "alert_level": matching_alert["level"] if matching_alert else None,
                    "alert_condition_status": matching_alert["condition_status"] if matching_alert else None,
                    "alert_ack_status": matching_alert["ack_status"] if matching_alert else None,
                    "alert_reason": matching_alert["reason"] if matching_alert else None,
                    "odoo_request_id": matching_alert["odoo_request_id"] if matching_alert else None,
                }
            )
        rows.sort(key=lambda r: r["measured_at_utc"], reverse=True)
        return rows


@pytest.fixture()
def test_settings() -> Settings:
    return Settings(
        app_env="test",
        postgres_password="test-password",
        api_jwt_secret="test-jwt-secret-key-for-unit-tests-only",
        api_viewer_password="viewer-test-password",
        api_operator_password="operator-test-password",
        api_admin_password="admin-test-password",
        powerbi_api_key="powerbi-test-key",
        odoo_enabled=True,
        odoo_username="integration@test.local",
        odoo_api_key="odoo-test-key",
    )


@pytest.fixture()
def repo(test_settings: Settings) -> InMemoryRepository:
    return InMemoryRepository(test_settings)

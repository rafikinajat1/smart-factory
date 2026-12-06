"""Couche d'accès PostgreSQL transactionnelle pour machines, mesures, alertes et outbox Odoo."""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Protocol

from backend.app.config import Settings
from backend.app.db.connection import get_connection
from backend.app.services.rules import Thresholds, evaluate_measurement_status
from backend.app.services.validator import ValidatedMeasurement


@dataclass(frozen=True)
class IngestionOutcome:
    duplicate: bool
    machine_id: str
    measurement_id: str
    computed_status: str
    opened_alert: dict | None = None
    resolved_alert_ids: tuple[str, ...] = ()
    queued_odoo_alert_id: str | None = None


class BackendRepository(Protocol):
    def get_known_machine_ids(self) -> list[str]: ...
    def list_machines(self) -> list[dict]: ...
    def get_machine(self, machine_id: str) -> dict | None: ...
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
    ) -> None: ...
    def mark_machine_invalid_message(
        self,
        *,
        machine_id: str,
        error_reason: str,
        received_at: datetime,
    ) -> None: ...
    def process_valid_measurement(
        self,
        measurement: ValidatedMeasurement,
        *,
        received_at: datetime,
    ) -> IngestionOutcome: ...
    def check_offline_machines(self, *, now: datetime) -> list[dict]: ...
    def get_latest_measurement(self, machine_id: str) -> dict | None: ...
    def list_measurements(
        self,
        machine_id: str,
        *,
        from_dt: datetime | None = None,
        to_dt: datetime | None = None,
        simulated: bool | None = None,
        limit: int = 100,
        offset: int = 0,
    ) -> tuple[list[dict], int]: ...
    def list_alerts(
        self,
        *,
        machine_id: str | None = None,
        level: str | None = None,
        condition_status: str | None = None,
        ack_status: str | None = None,
        limit: int = 100,
        offset: int = 0,
    ) -> tuple[list[dict], int]: ...
    def get_alert(self, alert_id: str) -> dict | None: ...
    def acknowledge_alert(
        self,
        alert_id: str,
        *,
        username: str,
        note: str | None,
        now: datetime,
    ) -> dict | None: ...
    def list_due_odoo_outbox(self, *, now: datetime, limit: int = 10) -> list[dict]: ...
    def mark_odoo_outbox_sent(
        self,
        *,
        outbox_id: int,
        alert_id: str,
        odoo_request_id: int,
        now: datetime,
    ) -> None: ...
    def mark_odoo_outbox_failed(
        self,
        *,
        outbox_id: int,
        error_msg: str,
        next_retry_at: datetime,
        now: datetime,
    ) -> None: ...
    def reset_odoo_outbox_for_retry(self, *, now: datetime) -> int: ...
    def count_pending_odoo_outbox(self) -> int: ...
    def list_ingestion_errors(self, *, limit: int = 50) -> list[dict]: ...
    def export_powerbi_rows(
        self,
        *,
        machine_id: str | None = None,
        from_dt: datetime | None = None,
        to_dt: datetime | None = None,
    ) -> list[dict]: ...


class PostgresRepository:
    """Implémentation PostgreSQL de la persistance Smart Factory."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def get_known_machine_ids(self) -> list[str]:
        with get_connection(self.settings) as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT machine_id FROM machines ORDER BY machine_id")
                return [row["machine_id"] for row in cur.fetchall()]

    def list_machines(self) -> list[dict]:
        with get_connection(self.settings) as conn:
            with conn.cursor() as cur:
                cur.execute("""
                    SELECT m.*,
                           (
                               SELECT COUNT(*)
                               FROM alerts a
                               WHERE a.machine_id = m.machine_id AND a.condition_status = 'active'
                           ) AS active_alerts_count
                    FROM machines m
                    ORDER BY m.machine_id
                """)
                return list(cur.fetchall())

    def get_machine(self, machine_id: str) -> dict | None:
        with get_connection(self.settings) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT m.*,
                           (
                               SELECT COUNT(*)
                               FROM alerts a
                               WHERE a.machine_id = m.machine_id AND a.condition_status = 'active'
                           ) AS active_alerts_count
                    FROM machines m
                    WHERE m.machine_id = %s
                    """,
                    (machine_id,),
                )
                return cur.fetchone()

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
        with get_connection(self.settings) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO ingestion_errors (
                        received_at, topic, payload_preview, error_code,
                        error_detail, machine_id, measurement_id
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    """,
                    (
                        ts,
                        topic,
                        payload_preview[:500],
                        error_code,
                        error_detail[:1000],
                        machine_id,
                        measurement_id,
                    ),
                )
            conn.commit()

    def mark_machine_invalid_message(
        self,
        *,
        machine_id: str,
        error_reason: str,
        received_at: datetime,
    ) -> None:
        with get_connection(self.settings) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE machines
                    SET data_quality = 'invalid',
                        last_error_at = %s,
                        last_error_reason = %s,
                        updated_at = %s
                    WHERE machine_id = %s
                    """,
                    (received_at, error_reason[:500], received_at, machine_id),
                )
            conn.commit()

    def process_valid_measurement(
        self,
        measurement: ValidatedMeasurement,
        *,
        received_at: datetime,
    ) -> IngestionOutcome:
        with get_connection(self.settings) as conn:
            with conn.transaction():
                with conn.cursor() as cur:
                    cur.execute(
                        "SELECT * FROM machines WHERE machine_id = %s FOR UPDATE",
                        (measurement.machine_id,),
                    )
                    machine = cur.fetchone()
                    if machine is None:
                        raise ValueError(f"Machine inconnue : {measurement.machine_id}")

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

                    cur.execute(
                        """
                        INSERT INTO measurements (
                            measurement_id, machine_id, measured_at, received_at,
                            temperature_c, temperature_unit, vibration_rms_g,
                            vibration_unit, vibration_method, simulated, computed_status
                        )
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                        ON CONFLICT (measurement_id) DO NOTHING
                        """,
                        (
                            measurement.measurement_id,
                            measurement.machine_id,
                            measurement.measured_at,
                            received_at,
                            measurement.temperature_c,
                            measurement.temperature_unit,
                            measurement.vibration_rms_g,
                            measurement.vibration_unit,
                            measurement.vibration_method,
                            measurement.simulated,
                            evaluation.status,
                        ),
                    )
                    if cur.rowcount == 0:
                        return IngestionOutcome(
                            duplicate=True,
                            machine_id=measurement.machine_id,
                            measurement_id=measurement.measurement_id,
                            computed_status=evaluation.status,
                        )

                    last_measured_at = machine["last_measured_at"]
                    if last_measured_at is not None and measurement.measured_at < last_measured_at:
                        cur.execute(
                            "UPDATE machines SET last_received_at = %s, updated_at = %s WHERE machine_id = %s",
                            (received_at, received_at, measurement.machine_id),
                        )
                        return IngestionOutcome(
                            duplicate=False,
                            machine_id=measurement.machine_id,
                            measurement_id=measurement.measurement_id,
                            computed_status=evaluation.status,
                        )

                    cur.execute(
                        """
                        SELECT * FROM alerts
                        WHERE machine_id = %s AND condition_status = 'active'
                        ORDER BY started_at DESC
                        FOR UPDATE
                        """,
                        (measurement.machine_id,),
                    )
                    active_alerts = list(cur.fetchall())

                    resolved_ids: list[str] = []
                    opened_alert: dict | None = None
                    queued_odoo_alert_id: str | None = None

                    def _resolve_alert(alert_id: str, reason: str) -> None:
                        cur.execute(
                            """
                            UPDATE alerts
                            SET condition_status = 'resolved',
                                resolved_at = %s,
                                resolution_reason = %s,
                                updated_at = %s
                            WHERE alert_id = %s
                            """,
                            (measurement.measured_at, reason, received_at, alert_id),
                        )
                        resolved_ids.append(alert_id)

                    for alert in active_alerts:
                        if alert["level"] == "offline":
                            _resolve_alert(alert["alert_id"], "Reprise de communication MQTT")

                    active_warning = [a for a in active_alerts if a["level"] == "warning"]
                    active_critical = [a for a in active_alerts if a["level"] == "critical"]

                    if evaluation.status == "normal":
                        for alert in active_warning + active_critical:
                            _resolve_alert(alert["alert_id"], "Retour à une mesure normale sous les seuils")
                    elif evaluation.status == "warning":
                        for alert in active_critical:
                            _resolve_alert(alert["alert_id"], "Niveau redescendu vers avertissement")
                        if not active_warning:
                            opened_alert = self._insert_alert(
                                cur,
                                measurement=measurement,
                                level="warning",
                                reason=evaluation.reason,
                                received_at=received_at,
                            )
                    elif evaluation.status == "critical":
                        for alert in active_warning:
                            _resolve_alert(alert["alert_id"], "Escaladée vers une alerte critique")
                        if not active_critical:
                            opened_alert = self._insert_alert(
                                cur,
                                measurement=measurement,
                                level="critical",
                                reason=evaluation.reason,
                                received_at=received_at,
                            )
                            outbox_status = "pending" if self.settings.odoo_enabled else "disabled"
                            cur.execute(
                                """
                                INSERT INTO odoo_outbox (
                                    alert_id, machine_id, status, next_retry_at, created_at, updated_at
                                )
                                VALUES (%s, %s, %s, %s, %s, %s)
                                ON CONFLICT (alert_id) DO NOTHING
                                """,
                                (
                                    opened_alert["alert_id"],
                                    measurement.machine_id,
                                    outbox_status,
                                    received_at,
                                    received_at,
                                    received_at,
                                ),
                            )
                            if self.settings.odoo_enabled:
                                queued_odoo_alert_id = opened_alert["alert_id"]

                    cur.execute(
                        """
                        UPDATE machines
                        SET status = %s,
                            data_quality = 'ok',
                            status_reason = %s,
                            last_measurement_id = %s,
                            last_measured_at = %s,
                            last_received_at = %s,
                            last_temperature_c = %s,
                            last_vibration_rms_g = %s,
                            last_simulated = %s,
                            updated_at = %s
                        WHERE machine_id = %s
                        """,
                        (
                            evaluation.status,
                            evaluation.reason,
                            measurement.measurement_id,
                            measurement.measured_at,
                            received_at,
                            measurement.temperature_c,
                            measurement.vibration_rms_g,
                            measurement.simulated,
                            received_at,
                            measurement.machine_id,
                        ),
                    )

                    return IngestionOutcome(
                        duplicate=False,
                        machine_id=measurement.machine_id,
                        measurement_id=measurement.measurement_id,
                        computed_status=evaluation.status,
                        opened_alert=opened_alert,
                        resolved_alert_ids=tuple(resolved_ids),
                        queued_odoo_alert_id=queued_odoo_alert_id,
                    )

    @staticmethod
    def _insert_alert(
        cur,
        *,
        measurement: ValidatedMeasurement,
        level: str,
        reason: str,
        received_at: datetime,
    ) -> dict:
        alert_id = str(uuid.uuid4())
        cur.execute(
            """
            INSERT INTO alerts (
                alert_id, machine_id, level, reason, started_at,
                condition_status, ack_status,
                trigger_measurement_id, trigger_temperature_c,
                trigger_vibration_rms_g, trigger_simulated,
                created_at, updated_at
            )
            VALUES (%s, %s, %s, %s, %s, 'active', 'unacknowledged', %s, %s, %s, %s, %s, %s)
            RETURNING *
            """,
            (
                alert_id,
                measurement.machine_id,
                level,
                reason,
                measurement.measured_at,
                measurement.measurement_id,
                measurement.temperature_c,
                measurement.vibration_rms_g,
                measurement.simulated,
                received_at,
                received_at,
            ),
        )
        return dict(cur.fetchone())

    def check_offline_machines(self, *, now: datetime) -> list[dict]:
        ref_now = now.astimezone(timezone.utc)
        transitioned: list[dict] = []
        with get_connection(self.settings) as conn:
            with conn.transaction():
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        SELECT * FROM machines
                        WHERE status <> 'offline'
                          AND last_measured_at IS NOT NULL
                          AND last_measured_at < (%s - make_interval(secs => offline_timeout_seconds))
                        FOR UPDATE
                        """,
                        (ref_now,),
                    )
                    stale_machines = list(cur.fetchall())
                    for mach in stale_machines:
                        timeout_s = int(mach["offline_timeout_seconds"])
                        reason = f"Aucune mesure valide reçue depuis plus de {timeout_s} s (données périmées)"
                        cur.execute(
                            """
                            UPDATE machines
                            SET status = 'offline',
                                data_quality = 'stale',
                                status_reason = %s,
                                updated_at = %s
                            WHERE machine_id = %s
                            """,
                            (reason, ref_now, mach["machine_id"]),
                        )
                        cur.execute(
                            """
                            SELECT alert_id FROM alerts
                            WHERE machine_id = %s AND level = 'offline' AND condition_status = 'active'
                            LIMIT 1
                            """,
                            (mach["machine_id"],),
                        )
                        if cur.fetchone() is None:
                            cur.execute(
                                """
                                INSERT INTO alerts (
                                    alert_id, machine_id, level, reason, started_at,
                                    condition_status, ack_status, created_at, updated_at
                                )
                                VALUES (%s, %s, 'offline', %s, %s, 'active', 'unacknowledged', %s, %s)
                                """,
                                (str(uuid.uuid4()), mach["machine_id"], reason, ref_now, ref_now, ref_now),
                            )
                        transitioned.append(
                            {
                                "machine_id": mach["machine_id"],
                                "last_measured_at": mach["last_measured_at"],
                                "reason": reason,
                            }
                        )
        return transitioned

    def get_latest_measurement(self, machine_id: str) -> dict | None:
        with get_connection(self.settings) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT * FROM measurements
                    WHERE machine_id = %s
                    ORDER BY measured_at DESC, received_at DESC
                    LIMIT 1
                    """,
                    (machine_id,),
                )
                return cur.fetchone()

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
        clauses = ["machine_id = %s"]
        params: list[object] = [machine_id]
        if from_dt is not None:
            clauses.append("measured_at >= %s")
            params.append(from_dt)
        if to_dt is not None:
            clauses.append("measured_at <= %s")
            params.append(to_dt)
        if simulated is not None:
            clauses.append("simulated = %s")
            params.append(simulated)

        where_sql = " AND ".join(clauses)
        with get_connection(self.settings) as conn:
            with conn.cursor() as cur:
                cur.execute(f"SELECT COUNT(*) AS total FROM measurements WHERE {where_sql}", params)
                total = int(cur.fetchone()["total"])
                cur.execute(
                    f"""
                    SELECT * FROM measurements
                    WHERE {where_sql}
                    ORDER BY measured_at DESC, received_at DESC
                    LIMIT %s OFFSET %s
                    """,
                    [*params, limit, offset],
                )
                return list(cur.fetchall()), total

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
        clauses: list[str] = []
        params: list[object] = []
        if machine_id is not None:
            clauses.append("machine_id = %s")
            params.append(machine_id)
        if level is not None:
            clauses.append("level = %s")
            params.append(level)
        if condition_status is not None:
            clauses.append("condition_status = %s")
            params.append(condition_status)
        if ack_status is not None:
            clauses.append("ack_status = %s")
            params.append(ack_status)

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        with get_connection(self.settings) as conn:
            with conn.cursor() as cur:
                cur.execute(f"SELECT COUNT(*) AS total FROM alerts {where_sql}", params)
                total = int(cur.fetchone()["total"])
                cur.execute(
                    f"""
                    SELECT * FROM alerts
                    {where_sql}
                    ORDER BY started_at DESC, created_at DESC
                    LIMIT %s OFFSET %s
                    """,
                    [*params, limit, offset],
                )
                return list(cur.fetchall()), total

    def get_alert(self, alert_id: str) -> dict | None:
        with get_connection(self.settings) as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM alerts WHERE alert_id = %s", (alert_id,))
                return cur.fetchone()

    def acknowledge_alert(
        self,
        alert_id: str,
        *,
        username: str,
        note: str | None,
        now: datetime,
    ) -> dict | None:
        ref_now = now.astimezone(timezone.utc)
        with get_connection(self.settings) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE alerts
                    SET ack_status = 'acknowledged',
                        acknowledged_by = COALESCE(acknowledged_by, %s),
                        acknowledged_at = COALESCE(acknowledged_at, %s),
                        ack_note = COALESCE(%s, ack_note),
                        updated_at = %s
                    WHERE alert_id = %s
                    RETURNING *
                    """,
                    (username, ref_now, note, ref_now, alert_id),
                )
                row = cur.fetchone()
            conn.commit()
            return row

    def list_due_odoo_outbox(self, *, now: datetime, limit: int = 10) -> list[dict]:
        ref_now = now.astimezone(timezone.utc)
        with get_connection(self.settings) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT o.*, a.level, a.reason, a.started_at, a.trigger_temperature_c,
                           a.trigger_vibration_rms_g, a.trigger_simulated, a.trigger_measurement_id,
                           a.odoo_request_id AS alert_odoo_request_id,
                           m.name AS machine_name, m.odoo_equipment_id
                    FROM odoo_outbox o
                    JOIN alerts a ON a.alert_id = o.alert_id
                    JOIN machines m ON m.machine_id = o.machine_id
                    WHERE o.status = 'pending'
                      AND o.next_retry_at <= %s
                    ORDER BY o.created_at ASC
                    LIMIT %s
                    """,
                    (ref_now, limit),
                )
                return list(cur.fetchall())

    def mark_odoo_outbox_sent(
        self,
        *,
        outbox_id: int,
        alert_id: str,
        odoo_request_id: int,
        now: datetime,
    ) -> None:
        ref_now = now.astimezone(timezone.utc)
        with get_connection(self.settings) as conn:
            with conn.transaction():
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        UPDATE odoo_outbox
                        SET status = 'sent',
                            odoo_request_id = %s,
                            attempts = attempts + 1,
                            last_error = NULL,
                            updated_at = %s
                        WHERE outbox_id = %s
                        """,
                        (odoo_request_id, ref_now, outbox_id),
                    )
                    cur.execute(
                        """
                        UPDATE alerts
                        SET odoo_request_id = %s,
                            updated_at = %s
                        WHERE alert_id = %s
                        """,
                        (odoo_request_id, ref_now, alert_id),
                    )

    def mark_odoo_outbox_failed(
        self,
        *,
        outbox_id: int,
        error_msg: str,
        next_retry_at: datetime,
        now: datetime,
    ) -> None:
        ref_now = now.astimezone(timezone.utc)
        with get_connection(self.settings) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE odoo_outbox
                    SET attempts = attempts + 1,
                        last_error = %s,
                        next_retry_at = %s,
                        updated_at = %s
                    WHERE outbox_id = %s
                    """,
                    (error_msg[:1000], next_retry_at, ref_now, outbox_id),
                )
            conn.commit()

    def reset_odoo_outbox_for_retry(self, *, now: datetime) -> int:
        ref_now = now.astimezone(timezone.utc)
        with get_connection(self.settings) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE odoo_outbox
                    SET status = 'pending',
                        next_retry_at = %s,
                        updated_at = %s
                    WHERE status IN ('pending', 'failed')
                    """,
                    (ref_now, ref_now),
                )
                count = cur.rowcount
            conn.commit()
            return int(count)

    def count_pending_odoo_outbox(self) -> int:
        with get_connection(self.settings) as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT COUNT(*) AS total FROM odoo_outbox WHERE status = 'pending'")
                return int(cur.fetchone()["total"])

    def list_ingestion_errors(self, *, limit: int = 50) -> list[dict]:
        with get_connection(self.settings) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT * FROM ingestion_errors
                    ORDER BY received_at DESC, error_id DESC
                    LIMIT %s
                    """,
                    (limit,),
                )
                return list(cur.fetchall())

    def export_powerbi_rows(
        self,
        *,
        machine_id: str | None = None,
        from_dt: datetime | None = None,
        to_dt: datetime | None = None,
    ) -> list[dict]:
        clauses: list[str] = []
        params: list[object] = []
        if machine_id is not None:
            clauses.append("machine_id = %s")
            params.append(machine_id)
        if from_dt is not None:
            clauses.append("measured_at_utc >= (%s AT TIME ZONE 'UTC')")
            params.append(from_dt)
        if to_dt is not None:
            clauses.append("measured_at_utc <= (%s AT TIME ZONE 'UTC')")
            params.append(to_dt)
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        with get_connection(self.settings) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    f"""
                    SELECT * FROM powerbi_measurements_view
                    {where_sql}
                    ORDER BY measured_at_utc DESC
                    """,
                    params,
                )
                return list(cur.fetchall())

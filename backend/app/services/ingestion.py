"""Orchestration de l'ingestion d'un message MQTT (validation -> persistance -> règles -> file Odoo)."""
from __future__ import annotations

import logging
from datetime import datetime, timezone

from backend.app.config import Settings
from backend.app.db.repository import BackendRepository, IngestionOutcome
from backend.app.services.validator import ValidationError, validate_mqtt_payload

logger = logging.getLogger(__name__)


def _safe_preview(raw_payload: bytes | str, limit: int = 500) -> str:
    if isinstance(raw_payload, bytes):
        return raw_payload[:limit].decode("utf-8", errors="replace")
    return raw_payload[:limit]


class IngestionService:
    def __init__(self, settings: Settings, repo: BackendRepository) -> None:
        self.settings = settings
        self.repo = repo

    def handle_mqtt_message(
        self,
        topic: str,
        raw_payload: bytes | str,
        *,
        now: datetime | None = None,
    ) -> IngestionOutcome | None:
        """Traite un message MQTT sans lever d'exception fatale pour le consommateur."""
        received_at = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
        known_machines = self.repo.get_known_machine_ids()

        try:
            validated = validate_mqtt_payload(
                raw_payload,
                self.settings,
                known_machines=known_machines,
                now=received_at,
            )
        except ValidationError as exc:
            logger.warning(
                "Message MQTT rejeté [%s] sur %s : %s",
                exc.code,
                topic,
                exc.message,
            )
            self.repo.record_ingestion_error(
                topic=topic,
                payload_preview=_safe_preview(raw_payload),
                error_code=exc.code,
                error_detail=exc.message,
                machine_id=exc.machine_id,
                measurement_id=exc.measurement_id,
                received_at=received_at,
            )
            if exc.machine_id and exc.machine_id in known_machines:
                self.repo.mark_machine_invalid_message(
                    machine_id=exc.machine_id,
                    error_reason=f"[{exc.code}] {exc.message}",
                    received_at=received_at,
                )
            return None

        outcome = self.repo.process_valid_measurement(validated, received_at=received_at)
        if outcome.duplicate:
            logger.info(
                "Doublon MQTT ignoré : measurement_id=%s machine=%s",
                outcome.measurement_id,
                outcome.machine_id,
            )
            return outcome

        logger.info(
            "Mesure enregistrée : machine=%s id=%s T=%.2f°C V=%.3fg simulated=%s status=%s",
            validated.machine_id,
            validated.measurement_id,
            validated.temperature_c,
            validated.vibration_rms_g,
            validated.simulated,
            outcome.computed_status,
        )
        if outcome.opened_alert:
            logger.warning(
                "Nouvelle alerte ouverte : id=%s machine=%s level=%s reason=%s",
                outcome.opened_alert["alert_id"],
                validated.machine_id,
                outcome.opened_alert["level"],
                outcome.opened_alert["reason"],
            )
        if outcome.resolved_alert_ids:
            logger.info(
                "Alertes clôturées (retour normal / changement d'état) : %s",
                ", ".join(outcome.resolved_alert_ids),
            )
        return outcome

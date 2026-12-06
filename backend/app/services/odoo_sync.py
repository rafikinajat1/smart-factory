"""Synchronisation asynchrone et idempotente des alertes critiques vers Odoo 17."""
from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Protocol

from backend.app.config import Settings
from backend.app.db.repository import BackendRepository

logger = logging.getLogger(__name__)


class OdooClientProtocol(Protocol):
    def create_or_get_corrective_request(
        self,
        *,
        alert_id: str,
        machine_id: str,
        machine_name: str,
        level: str,
        started_at: datetime,
        temperature_c: float | None,
        vibration_rms_g: float | None,
        simulated: bool | None,
        reason: str,
        equipment_id: int | None = None,
    ) -> int: ...


class OdooSyncService:
    def __init__(
        self,
        settings: Settings,
        repo: BackendRepository,
        odoo_client: OdooClientProtocol,
    ) -> None:
        self.settings = settings
        self.repo = repo
        self.odoo_client = odoo_client

    def process_pending_outbox(self, *, now: datetime | None = None, limit: int = 10) -> dict[str, int]:
        """Traite les envois Odoo en attente avec relance exponentielle en cas d'échec."""
        if not self.settings.odoo_enabled:
            return {"processed": 0, "sent": 0, "failed": 0}

        ref_now = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
        due_items = self.repo.list_due_odoo_outbox(now=ref_now, limit=limit)
        sent = 0
        failed = 0

        for item in due_items:
            existing_req_id = item.get("alert_odoo_request_id") or item.get("odoo_request_id")
            if existing_req_id is not None:
                self.repo.mark_odoo_outbox_sent(
                    outbox_id=int(item["outbox_id"]),
                    alert_id=str(item["alert_id"]),
                    odoo_request_id=int(existing_req_id),
                    now=ref_now,
                )
                sent += 1
                continue

            try:
                req_id = self.odoo_client.create_or_get_corrective_request(
                    alert_id=str(item["alert_id"]),
                    machine_id=str(item["machine_id"]),
                    machine_name=str(item.get("machine_name") or item["machine_id"]),
                    level=str(item["level"]),
                    started_at=item["started_at"],
                    temperature_c=item.get("trigger_temperature_c"),
                    vibration_rms_g=item.get("trigger_vibration_rms_g"),
                    simulated=item.get("trigger_simulated"),
                    reason=str(item["reason"]),
                    equipment_id=item.get("odoo_equipment_id"),
                )
                self.repo.mark_odoo_outbox_sent(
                    outbox_id=int(item["outbox_id"]),
                    alert_id=str(item["alert_id"]),
                    odoo_request_id=int(req_id),
                    now=ref_now,
                )
                logger.info(
                    "Demande Odoo créée/liée : odoo_request_id=%s alert_id=%s machine=%s",
                    req_id,
                    item["alert_id"],
                    item["machine_id"],
                )
                sent += 1
            except Exception as exc:
                attempts = int(item.get("attempts", 0)) + 1
                delay = min(
                    self.settings.odoo_retry_base_seconds * (2 ** min(attempts - 1, 5)),
                    self.settings.odoo_max_retry_seconds,
                )
                next_retry = ref_now + timedelta(seconds=delay)
                self.repo.mark_odoo_outbox_failed(
                    outbox_id=int(item["outbox_id"]),
                    error_msg=str(exc),
                    next_retry_at=next_retry,
                    now=ref_now,
                )
                logger.error(
                    "Échec envoi Odoo (tentative %s, prochaine relance %s) : %s",
                    attempts,
                    next_retry.isoformat(),
                    exc,
                )
                failed += 1

        return {"processed": len(due_items), "sent": sent, "failed": failed}

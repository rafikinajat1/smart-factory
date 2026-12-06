"""Connecteur Odoo 17 via XML-RPC pour maintenance.equipment et maintenance.request.

Règles strictes :
- Ne jamais écrire directement dans la base de données d'Odoo.
- Inspecter les champs et droits disponibles via l'API avant d'écrire.
- Garantir l'idempotence via le marqueur [ALERT:<alert_id>].
"""
from __future__ import annotations

import http.client
import logging
import xmlrpc.client
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from backend.app.config import Settings

logger = logging.getLogger(__name__)


class OdooConnectorError(RuntimeError):
    """Erreur réseau, d'authentification ou d'API Odoo."""


class _TimeoutTransport(xmlrpc.client.Transport):
    def __init__(self, timeout: int = 10) -> None:
        super().__init__()
        self.timeout = timeout

    def make_connection(self, host: str) -> http.client.HTTPConnection:
        return http.client.HTTPConnection(host, timeout=self.timeout)


class _TimeoutSafeTransport(xmlrpc.client.SafeTransport):
    def __init__(self, timeout: int = 10) -> None:
        super().__init__()
        self.timeout = timeout

    def make_connection(self, host: str) -> http.client.HTTPSConnection:
        return http.client.HTTPSConnection(host, timeout=self.timeout)


@dataclass(frozen=True)
class OdooConfig:
    url: str
    db: str
    username: str
    api_key: str
    equipment_name: str = "Machine X (MP-01)"
    equipment_serial: str = "MP-01"
    timeout_seconds: int = 10


class OdooConnector:
    """Client XML-RPC Odoo 17 pour équipements et demandes de maintenance corrective."""

    def __init__(
        self,
        config: OdooConfig,
        *,
        common_proxy: Any | None = None,
        models_proxy: Any | None = None,
    ) -> None:
        self.config = config
        self._common = common_proxy
        self._models = models_proxy
        self._uid: int | None = None
        self._request_fields_cache: dict[str, dict[str, Any]] | None = None

    @classmethod
    def from_settings(cls, settings: Settings) -> OdooConnector:
        return cls(
            OdooConfig(
                url=settings.odoo_url,
                db=settings.odoo_db,
                username=settings.odoo_username,
                api_key=settings.odoo_api_key,
                equipment_name=settings.odoo_equipment_name,
                equipment_serial=settings.odoo_equipment_serial,
                timeout_seconds=settings.odoo_timeout_seconds,
            )
        )

    def _get_transport(self) -> xmlrpc.client.Transport:
        if self.config.url.startswith("https://"):
            return _TimeoutSafeTransport(timeout=self.config.timeout_seconds)
        return _TimeoutTransport(timeout=self.config.timeout_seconds)

    def _common_proxy(self) -> Any:
        if self._common is None:
            self._common = xmlrpc.client.ServerProxy(
                f"{self.config.url}/xmlrpc/2/common",
                transport=self._get_transport(),
                allow_none=True,
            )
        return self._common

    def _models_proxy(self) -> Any:
        if self._models is None:
            self._models = xmlrpc.client.ServerProxy(
                f"{self.config.url}/xmlrpc/2/object",
                transport=self._get_transport(),
                allow_none=True,
            )
        return self._models

    def authenticate(self, *, force: bool = False) -> int:
        if self._uid is not None and not force:
            return self._uid
        if not self.config.username or not self.config.api_key:
            raise OdooConnectorError("Identifiants Odoo (ODOO_USERNAME / ODOO_API_KEY) non configurés.")
        try:
            uid = self._common_proxy().authenticate(
                self.config.db,
                self.config.username,
                self.config.api_key,
                {},
            )
        except Exception as exc:
            raise OdooConnectorError(f"Impossible de joindre Odoo ({self.config.url}) : {exc}") from exc

        if not uid:
            raise OdooConnectorError(
                "Authentification Odoo refusée : vérifier base, utilisateur et clé API."
            )
        self._uid = int(uid)
        return self._uid

    def execute_kw(self, model: str, method: str, args: list[Any], kwargs: dict[str, Any] | None = None) -> Any:
        uid = self.authenticate()
        try:
            return self._models_proxy().execute_kw(
                self.config.db,
                uid,
                self.config.api_key,
                model,
                method,
                args,
                kwargs or {},
            )
        except Exception as exc:
            raise OdooConnectorError(f"Erreur RPC Odoo ({model}.{method}) : {exc}") from exc

    def inspect_instance(self) -> dict[str, Any]:
        """Inspecte version, module Maintenance, droits d'accès et champs obligatoires."""
        try:
            version_info = self._common_proxy().version()
        except Exception as exc:
            raise OdooConnectorError(f"Impossible de lire la version Odoo : {exc}") from exc

        uid = self.authenticate()
        rights = {
            "equipment_read": bool(
                self.execute_kw("maintenance.equipment", "check_access_rights", ["read"], {"raise_exception": False})
            ),
            "equipment_create": bool(
                self.execute_kw("maintenance.equipment", "check_access_rights", ["create"], {"raise_exception": False})
            ),
            "request_read": bool(
                self.execute_kw("maintenance.request", "check_access_rights", ["read"], {"raise_exception": False})
            ),
            "request_create": bool(
                self.execute_kw("maintenance.request", "check_access_rights", ["create"], {"raise_exception": False})
            ),
        }

        equipment_fields = self.execute_kw(
            "maintenance.equipment",
            "fields_get",
            [],
            {"attributes": ["string", "type", "required", "selection"]},
        )
        request_fields = self.execute_kw(
            "maintenance.request",
            "fields_get",
            [],
            {"attributes": ["string", "type", "required", "selection"]},
        )
        self._request_fields_cache = request_fields

        return {
            "version": version_info,
            "uid": uid,
            "rights": rights,
            "equipment_required_fields": [
                name for name, meta in equipment_fields.items() if meta.get("required")
            ],
            "request_required_fields": [
                name for name, meta in request_fields.items() if meta.get("required")
            ],
            "request_fields": request_fields,
        }

    def get_request_fields(self) -> dict[str, dict[str, Any]]:
        if self._request_fields_cache is None:
            self._request_fields_cache = self.execute_kw(
                "maintenance.request",
                "fields_get",
                [],
                {"attributes": ["string", "type", "required", "selection"]},
            )
        return self._request_fields_cache

    def find_equipment_id(
        self,
        *,
        serial_no: str | None = None,
        name: str | None = None,
    ) -> int | None:
        target_serial = serial_no or self.config.equipment_serial
        target_name = name or self.config.equipment_name

        if target_serial:
            ids = self.execute_kw(
                "maintenance.equipment",
                "search",
                [[["serial_no", "=", target_serial]]],
                {"limit": 1},
            )
            if ids:
                return int(ids[0])

        ids = self.execute_kw(
            "maintenance.equipment",
            "search",
            [[["name", "ilike", target_name]]],
            {"limit": 1},
        )
        return int(ids[0]) if ids else None

    def ensure_equipment(
        self,
        *,
        name: str | None = None,
        serial_no: str | None = None,
        note: str | None = None,
    ) -> int:
        existing_id = self.find_equipment_id(serial_no=serial_no, name=name)
        if existing_id is not None:
            return existing_id

        vals: dict[str, Any] = {
            "name": name or self.config.equipment_name,
            "serial_no": serial_no or self.config.equipment_serial,
        }
        if note:
            vals["note"] = note
        created_id = self.execute_kw("maintenance.equipment", "create", [vals])
        return int(created_id)

    def find_existing_request_by_alert_id(self, alert_id: str) -> int | None:
        marker = f"[ALERT:{alert_id}]"
        ids = self.execute_kw(
            "maintenance.request",
            "search",
            [["|", ["description", "ilike", marker], ["name", "ilike", marker]]],
            {"limit": 1},
        )
        return int(ids[0]) if ids else None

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
    ) -> int:
        """Crée une demande corrective idempotente dans Odoo et retourne son ID."""
        existing_id = self.find_existing_request_by_alert_id(alert_id)
        if existing_id is not None:
            logger.info("Demande Odoo déjà existante pour alert_id=%s -> id=%s", alert_id, existing_id)
            return existing_id

        resolved_equipment_id = equipment_id or self.find_equipment_id(
            serial_no=machine_id,
            name=machine_name,
        )
        request_fields = self.get_request_fields()

        started_utc = started_at.astimezone(timezone.utc)
        origin_text = "simulée" if simulated else "réelle"
        temp_text = f"{temperature_c:.2f} °C" if temperature_c is not None else "N/A"
        vib_text = f"{vibration_rms_g:.3f} g RMS" if vibration_rms_g is not None else "N/A"

        description_lines = [
            f"Alerte Smart Factory — Machine : {machine_name} ({machine_id})",
            f"Niveau : {level.upper()}",
            f"Date déclenchement (UTC) : {started_utc.strftime('%Y-%m-%dT%H:%M:%SZ')}",
            f"Température : {temp_text}",
            f"Vibration : {vib_text}",
            f"Origine des données : {origin_text}",
            f"Raison : {reason}",
            f"Identifiant d'alerte : {alert_id}",
            f"Référence idempotence : [ALERT:{alert_id}]",
            "Note sécurité : aucune commande d'arrêt physique n'a été envoyée automatiquement.",
        ]

        vals: dict[str, Any] = {
            "name": f"[CRITIQUE] {machine_id} — {reason[:80]} [ALERT:{alert_id}]",
        }

        if resolved_equipment_id is not None and "equipment_id" in request_fields:
            vals["equipment_id"] = resolved_equipment_id
        if "maintenance_type" in request_fields:
            selection = dict(request_fields["maintenance_type"].get("selection") or [])
            if not selection or "corrective" in selection:
                vals["maintenance_type"] = "corrective"
        if "request_date" in request_fields:
            vals["request_date"] = started_utc.strftime("%Y-%m-%d")
        if "priority" in request_fields:
            selection = dict(request_fields["priority"].get("selection") or [])
            if not selection or "3" in selection:
                vals["priority"] = "3"
        if "description" in request_fields:
            vals["description"] = "\n".join(description_lines)

        created_id = self.execute_kw("maintenance.request", "create", [vals])
        return int(created_id)

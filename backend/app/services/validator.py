"""Validation stricte des messages MQTT entrants."""
from __future__ import annotations

import json
import math
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Iterable

from backend.app.config import Settings

REQUIRED_FIELDS = (
    "measurement_id",
    "machine_id",
    "timestamp",
    "temperature_c",
    "vibration_rms_g",
    "simulated",
)


class ValidationError(ValueError):
    """Erreur de validation métier d'un message MQTT."""

    def __init__(
        self,
        code: str,
        message: str,
        *,
        machine_id: str | None = None,
        measurement_id: str | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.machine_id = machine_id
        self.measurement_id = measurement_id


@dataclass(frozen=True)
class ValidatedMeasurement:
    measurement_id: str
    machine_id: str
    measured_at: datetime
    temperature_c: float
    vibration_rms_g: float
    simulated: bool
    temperature_unit: str = "C"
    vibration_unit: str = "g"
    vibration_method: str = "rms"


def _parse_iso8601_utc(raw_ts: object) -> datetime:
    if not isinstance(raw_ts, str) or not raw_ts.strip():
        raise ValidationError("invalid_timestamp", "Le champ timestamp doit être une chaîne ISO 8601 non vide.")

    normalized = raw_ts.strip()
    if normalized.endswith("z"):
        normalized = normalized[:-1] + "+00:00"
    elif normalized.endswith("Z"):
        normalized = normalized[:-1] + "+00:00"

    try:
        parsed = datetime.fromisoformat(normalized)
    except ValueError as exc:
        raise ValidationError("invalid_timestamp", f"Format ISO 8601 invalide : {raw_ts}") from exc

    if parsed.tzinfo is None or parsed.utcoffset() is None:
        raise ValidationError("naive_timestamp", "La date doit préciser un fuseau horaire (UTC recommandé).")

    return parsed.astimezone(timezone.utc)


def _validate_number(value: object, field_name: str, min_val: float, max_val: float) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValidationError("invalid_number", f"Le champ {field_name} doit être un nombre valide.")
    numeric = float(value)
    if not math.isfinite(numeric):
        raise ValidationError("non_finite_number", f"Le champ {field_name} doit être fini (pas NaN/Inf).")
    if numeric < min_val or numeric > max_val:
        raise ValidationError(
            "implausible_value",
            f"Valeur impossible pour {field_name} ({numeric}) : plage attendue [{min_val}, {max_val}].",
        )
    return numeric


def validate_mqtt_payload(
    raw_payload: bytes | str,
    settings: Settings,
    *,
    known_machines: Iterable[str] | None = None,
    now: datetime | None = None,
) -> ValidatedMeasurement:
    """Valide un message MQTT brut et retourne une mesure normalisée en UTC."""
    if isinstance(raw_payload, str):
        raw_bytes = raw_payload.encode("utf-8")
        text = raw_payload
    else:
        raw_bytes = raw_payload
        if len(raw_bytes) > settings.max_mqtt_payload_bytes:
            raise ValidationError(
                "payload_too_large",
                f"Taille du message ({len(raw_bytes)} o) > limite ({settings.max_mqtt_payload_bytes} o).",
            )
        try:
            text = raw_bytes.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise ValidationError("invalid_encoding", "Encodage UTF-8 invalide.") from exc

    if len(raw_bytes) == 0:
        raise ValidationError("empty_payload", "Message MQTT vide.")
    if len(raw_bytes) > settings.max_mqtt_payload_bytes:
        raise ValidationError(
            "payload_too_large",
            f"Taille du message ({len(raw_bytes)} o) > limite ({settings.max_mqtt_payload_bytes} o).",
        )

    try:
        data = json.loads(text)
    except json.JSONDecodeError as exc:
        raise ValidationError("invalid_json", f"JSON malformé : {exc.msg}") from exc

    if not isinstance(data, dict):
        raise ValidationError("invalid_json_type", "Le message JSON doit être un objet.")

    raw_machine = data.get("machine_id") if isinstance(data.get("machine_id"), str) else None
    raw_meas_id = data.get("measurement_id") if isinstance(data.get("measurement_id"), str) else None

    missing = [field for field in REQUIRED_FIELDS if field not in data or data[field] is None]
    if missing:
        raise ValidationError(
            "missing_fields",
            f"Champs obligatoires manquants : {', '.join(missing)}.",
            machine_id=raw_machine,
            measurement_id=raw_meas_id,
        )

    measurement_id = data["measurement_id"]
    if not isinstance(measurement_id, str) or not measurement_id.strip() or len(measurement_id) > 128:
        raise ValidationError(
            "invalid_measurement_id",
            "measurement_id doit être une chaîne non vide (<= 128 caractères).",
            machine_id=raw_machine,
        )
    measurement_id = measurement_id.strip()

    machine_id = data["machine_id"]
    if not isinstance(machine_id, str) or not machine_id.strip():
        raise ValidationError(
            "invalid_machine_id",
            "machine_id doit être une chaîne non vide.",
            measurement_id=measurement_id,
        )
    machine_id = machine_id.strip()

    if known_machines is not None and machine_id not in set(known_machines):
        raise ValidationError(
            "unknown_machine",
            f"Machine inconnue : {machine_id}.",
            machine_id=machine_id,
            measurement_id=measurement_id,
        )

    try:
        measured_at = _parse_iso8601_utc(data["timestamp"])
    except ValidationError as exc:
        raise ValidationError(
            exc.code,
            exc.message,
            machine_id=machine_id,
            measurement_id=measurement_id,
        ) from exc

    reference_now = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    if settings.max_measurement_age_seconds > 0:
        oldest_allowed = reference_now - timedelta(seconds=settings.max_measurement_age_seconds)
        if measured_at < oldest_allowed:
            raise ValidationError(
                "stale_measurement",
                f"Mesure trop ancienne ({measured_at.isoformat()} < {oldest_allowed.isoformat()}).",
                machine_id=machine_id,
                measurement_id=measurement_id,
            )

    if settings.max_future_skew_seconds >= 0:
        newest_allowed = reference_now + timedelta(seconds=settings.max_future_skew_seconds)
        if measured_at > newest_allowed:
            raise ValidationError(
                "future_timestamp",
                f"Date de mesure trop dans le futur ({measured_at.isoformat()}).",
                machine_id=machine_id,
                measurement_id=measurement_id,
            )

    try:
        temperature_c = _validate_number(
            data["temperature_c"],
            "temperature_c",
            settings.min_plausible_temp_c,
            settings.max_plausible_temp_c,
        )
        vibration_rms_g = _validate_number(
            data["vibration_rms_g"],
            "vibration_rms_g",
            settings.min_plausible_vib_g,
            settings.max_plausible_vib_g,
        )
    except ValidationError as exc:
        raise ValidationError(
            exc.code,
            exc.message,
            machine_id=machine_id,
            measurement_id=measurement_id,
        ) from exc

    simulated = data["simulated"]
    if not isinstance(simulated, bool):
        raise ValidationError(
            "invalid_simulated_flag",
            "Le champ simulated doit être un booléen (true/false).",
            machine_id=machine_id,
            measurement_id=measurement_id,
        )

    temp_unit_raw = data.get("temperature_unit", "C")
    if not isinstance(temp_unit_raw, str) or temp_unit_raw.strip() not in {"C", "°C", "c", "°c"}:
        raise ValidationError(
            "incompatible_unit",
            f"Unité de température non conforme : {temp_unit_raw!r} (attendu : °C / C).",
            machine_id=machine_id,
            measurement_id=measurement_id,
        )

    vib_unit_raw = data.get("vibration_unit", "g")
    if not isinstance(vib_unit_raw, str) or vib_unit_raw.strip().lower() != "g":
        raise ValidationError(
            "incompatible_unit",
            f"Unité de vibration non conforme : {vib_unit_raw!r} (attendu : g RMS, pas mm/s).",
            machine_id=machine_id,
            measurement_id=measurement_id,
        )

    vib_method_raw = data.get("vibration_method", "rms")
    if not isinstance(vib_method_raw, str) or vib_method_raw.strip().lower() != "rms":
        raise ValidationError(
            "incompatible_method",
            f"Méthode de vibration non conforme : {vib_method_raw!r} (attendu : rms).",
            machine_id=machine_id,
            measurement_id=measurement_id,
        )

    return ValidatedMeasurement(
        measurement_id=measurement_id,
        machine_id=machine_id,
        measured_at=measured_at,
        temperature_c=temperature_c,
        vibration_rms_g=vibration_rms_g,
        simulated=simulated,
        temperature_unit="C",
        vibration_unit="g",
        vibration_method="rms",
    )

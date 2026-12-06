"""Règles métier de calcul d'état et de transition des alertes (backend unique décideur)."""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Thresholds:
    temp_warning: float = 60.0
    temp_critical: float = 70.0
    vib_warning: float = 0.30
    vib_critical: float = 0.50
    hysteresis_temp: float = 0.0
    hysteresis_vib: float = 0.0


@dataclass(frozen=True)
class StatusEvaluation:
    status: str  # 'normal' | 'warning' | 'critical'
    reason: str
    triggers: tuple[str, ...]


def evaluate_measurement_status(
    temperature_c: float,
    vibration_rms_g: float,
    thresholds: Thresholds,
    *,
    previous_status: str | None = None,
) -> StatusEvaluation:
    """Calcule l'état instantané à partir d'une mesure valide.

    Le niveau critique prime toujours sur l'avertissement.
    L'hystérésis (si > 0) évite les oscillations lorsqu'une valeur redescend juste sous un seuil.
    """
    crit_triggers: list[str] = []
    warn_triggers: list[str] = []

    if temperature_c >= thresholds.temp_critical:
        crit_triggers.append(
            f"Température critique ({temperature_c:.2f} °C >= {thresholds.temp_critical:.2f} °C)"
        )
    if vibration_rms_g >= thresholds.vib_critical:
        crit_triggers.append(
            f"Vibration critique ({vibration_rms_g:.3f} g >= {thresholds.vib_critical:.3f} g)"
        )

    if crit_triggers:
        return StatusEvaluation(
            status="critical",
            reason=" ; ".join(crit_triggers),
            triggers=tuple(crit_triggers),
        )

    # Hystérésis pour le maintien d'un état critique si configurée (> 0)
    if previous_status == "critical" and (thresholds.hysteresis_temp > 0 or thresholds.hysteresis_vib > 0):
        still_crit_temp = temperature_c >= (thresholds.temp_critical - thresholds.hysteresis_temp)
        still_crit_vib = vibration_rms_g >= (thresholds.vib_critical - thresholds.hysteresis_vib)
        if still_crit_temp or still_crit_vib:
            return StatusEvaluation(
                status="critical",
                reason="Maintien critique (zone d'hystérésis)",
                triggers=("hysteresis_critical",),
            )

    if temperature_c >= thresholds.temp_warning:
        warn_triggers.append(
            f"Température élevée ({temperature_c:.2f} °C >= {thresholds.temp_warning:.2f} °C)"
        )
    if vibration_rms_g >= thresholds.vib_warning:
        warn_triggers.append(
            f"Vibration élevée ({vibration_rms_g:.3f} g >= {thresholds.vib_warning:.3f} g)"
        )

    if warn_triggers:
        return StatusEvaluation(
            status="warning",
            reason=" ; ".join(warn_triggers),
            triggers=tuple(warn_triggers),
        )

    if previous_status in {"warning", "critical"} and (
        thresholds.hysteresis_temp > 0 or thresholds.hysteresis_vib > 0
    ):
        still_warn_temp = temperature_c >= (thresholds.temp_warning - thresholds.hysteresis_temp)
        still_warn_vib = vibration_rms_g >= (thresholds.vib_warning - thresholds.hysteresis_vib)
        if still_warn_temp or still_warn_vib:
            return StatusEvaluation(
                status="warning",
                reason="Maintien avertissement (zone d'hystérésis)",
                triggers=("hysteresis_warning",),
            )

    return StatusEvaluation(
        status="normal",
        reason="Mesure valide sous tous les seuils",
        triggers=(),
    )

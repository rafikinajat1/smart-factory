"""Tests de validation stricte des messages MQTT entrants."""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

import pytest

from backend.app.services.validator import ValidationError, validate_mqtt_payload


def _make_payload(now: datetime, **overrides) -> str:
    base = {
        "measurement_id": "m-0001",
        "machine_id": "MP-01",
        "timestamp": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "temperature_c": 45.0,
        "vibration_rms_g": 0.10,
        "simulated": True,
    }
    base.update(overrides)
    return json.dumps(base)


def test_valid_payload_is_normalized_to_utc(test_settings):
    now = datetime(2026, 12, 6, 10, 0, 0, tzinfo=timezone.utc)
    payload = _make_payload(now, timestamp="2026-12-06T11:00:00+01:00", simulated=False)
    result = validate_mqtt_payload(payload, test_settings, known_machines=["MP-01"], now=now)
    assert result.machine_id == "MP-01"
    assert result.measured_at == now
    assert result.simulated is False
    assert result.temperature_unit == "C"
    assert result.vibration_unit == "g"
    assert result.vibration_method == "rms"


def test_rejects_oversized_and_malformed_json(test_settings):
    now = datetime(2026, 12, 6, 10, 0, 0, tzinfo=timezone.utc)
    with pytest.raises(ValidationError) as exc_size:
        validate_mqtt_payload(b"x" * 5000, test_settings, known_machines=["MP-01"], now=now)
    assert exc_size.value.code == "payload_too_large"

    with pytest.raises(ValidationError) as exc_json:
        validate_mqtt_payload(b"{not-valid-json", test_settings, known_machines=["MP-01"], now=now)
    assert exc_json.value.code == "invalid_json"


@pytest.mark.parametrize(
    ("overrides", "expected_code"),
    [
        ({"machine_id": "UNKNOWN-99"}, "unknown_machine"),
        ({"timestamp": "2026-12-06T10:00:00"}, "naive_timestamp"),
        ({"temperature_c": True}, "invalid_number"),
        ({"temperature_c": 999.0}, "implausible_value"),
        ({"vibration_rms_g": -0.05}, "implausible_value"),
        ({"simulated": "true"}, "invalid_simulated_flag"),
        ({"vibration_unit": "mm/s"}, "incompatible_unit"),
        ({"temperature_unit": "F"}, "incompatible_unit"),
        ({"vibration_method": "peak"}, "incompatible_method"),
    ],
)
def test_rejects_invalid_fields_units_and_bounds(test_settings, overrides, expected_code):
    now = datetime(2026, 12, 6, 10, 0, 0, tzinfo=timezone.utc)
    payload = _make_payload(now, **overrides)
    with pytest.raises(ValidationError) as exc:
        validate_mqtt_payload(payload, test_settings, known_machines=["MP-01"], now=now)
    assert exc.value.code == expected_code


def test_rejects_too_old_or_future_timestamps(test_settings):
    now = datetime(2026, 12, 6, 10, 0, 0, tzinfo=timezone.utc)
    too_old = (now - timedelta(seconds=test_settings.max_measurement_age_seconds + 10)).strftime("%Y-%m-%dT%H:%M:%SZ")
    with pytest.raises(ValidationError) as exc_old:
        validate_mqtt_payload(_make_payload(now, timestamp=too_old), test_settings, known_machines=["MP-01"], now=now)
    assert exc_old.value.code == "stale_measurement"

    too_future = (now + timedelta(seconds=test_settings.max_future_skew_seconds + 30)).strftime("%Y-%m-%dT%H:%M:%SZ")
    with pytest.raises(ValidationError) as exc_fut:
        validate_mqtt_payload(_make_payload(now, timestamp=too_future), test_settings, known_machines=["MP-01"], now=now)
    assert exc_fut.value.code == "future_timestamp"

"""Schémas Pydantic exposés par l'API FastAPI (documentation OpenAPI)."""
from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, examples=["operator"])
    password: str = Field(..., min_length=1, examples=["changez_moi_operator"])


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in_minutes: int
    username: str
    role: Literal["viewer", "operator", "admin"]


class UserInfoResponse(BaseModel):
    username: str
    role: str


class MachineThresholdsSchema(BaseModel):
    temp_warning_c: float
    temp_critical_c: float
    vib_warning_g: float
    vib_critical_g: float
    offline_timeout_seconds: int


class MachineSummaryResponse(BaseModel):
    machine_id: str
    name: str
    location: str
    status: Literal["normal", "warning", "critical", "offline"]
    data_quality: Literal["ok", "stale", "invalid", "unknown"]
    status_reason: str
    is_stale: bool
    seconds_since_last_measurement: float | None = None
    last_measurement_id: str | None = None
    last_measured_at: datetime | None = None
    last_received_at: datetime | None = None
    last_temperature_c: float | None = None
    last_vibration_rms_g: float | None = None
    last_simulated: bool | None = None
    last_error_at: datetime | None = None
    last_error_reason: str | None = None
    active_alerts_count: int = 0
    odoo_equipment_id: int | None = None
    thresholds: MachineThresholdsSchema


class MeasurementResponse(BaseModel):
    measurement_id: str
    machine_id: str
    measured_at: datetime
    received_at: datetime
    temperature_c: float
    temperature_unit: str
    vibration_rms_g: float
    vibration_unit: str
    vibration_method: str
    simulated: bool
    computed_status: Literal["normal", "warning", "critical"]


class MachineLatestResponse(BaseModel):
    machine: MachineSummaryResponse
    latest_measurement: MeasurementResponse | None = None


class MeasurementsPageResponse(BaseModel):
    machine_id: str
    total: int
    limit: int
    offset: int
    items: list[MeasurementResponse]


class AlertResponse(BaseModel):
    alert_id: str
    machine_id: str
    level: Literal["warning", "critical", "offline"]
    reason: str
    started_at: datetime
    resolved_at: datetime | None = None
    resolution_reason: str | None = None
    condition_status: Literal["active", "resolved"]
    ack_status: Literal["unacknowledged", "acknowledged"]
    acknowledged_by: str | None = None
    acknowledged_at: datetime | None = None
    ack_note: str | None = None
    trigger_measurement_id: str | None = None
    trigger_temperature_c: float | None = None
    trigger_vibration_rms_g: float | None = None
    trigger_simulated: bool | None = None
    odoo_request_id: int | None = None


class AlertsPageResponse(BaseModel):
    total: int
    limit: int
    offset: int
    items: list[AlertResponse]


class AcknowledgeAlertRequest(BaseModel):
    note: str | None = Field(default=None, max_length=500, examples=["Alerte prise en compte par l'opérateur"])


class IngestionErrorResponse(BaseModel):
    error_id: int
    received_at: datetime
    topic: str
    payload_preview: str | None = None
    error_code: str
    error_detail: str
    machine_id: str | None = None
    measurement_id: str | None = None


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    database: Literal["ok", "error"]
    mqtt_connected: bool | None = None
    mqtt_last_message_at: datetime | None = None
    odoo_enabled: bool
    odoo_pending_outbox: int
    timestamp_utc: datetime

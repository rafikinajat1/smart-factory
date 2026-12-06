"""Routes REST FastAPI exposées à l'application web, mobile et à Power BI."""
from __future__ import annotations

import csv
import io
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status

from backend.app.api.auth import (
    AuthenticatedUser,
    authenticate_user,
    create_access_token,
    get_current_user,
    require_role,
)
from backend.app.api.schemas import (
    AcknowledgeAlertRequest,
    AlertResponse,
    AlertsPageResponse,
    HealthResponse,
    IngestionErrorResponse,
    LoginRequest,
    LoginResponse,
    MachineLatestResponse,
    MachineSummaryResponse,
    MachineThresholdsSchema,
    MeasurementResponse,
    MeasurementsPageResponse,
    UserInfoResponse,
)
from backend.app.db.repository import BackendRepository

router = APIRouter(prefix="/api")


def _get_repo(request: Request) -> BackendRepository:
    return request.app.state.repo


def _to_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _format_machine_summary(row: dict, now: datetime) -> MachineSummaryResponse:
    last_measured_at = _to_utc(row.get("last_measured_at"))
    timeout_s = int(row.get("offline_timeout_seconds", 30))
    seconds_since: float | None = None
    is_stale = True
    if last_measured_at is not None:
        seconds_since = max(0.0, round((now - last_measured_at).total_seconds(), 2))
        is_stale = seconds_since > timeout_s

    return MachineSummaryResponse(
        machine_id=row["machine_id"],
        name=row["name"],
        location=row.get("location") or "",
        status=row["status"],
        data_quality=row["data_quality"],
        status_reason=row.get("status_reason") or "",
        is_stale=is_stale,
        seconds_since_last_measurement=seconds_since,
        last_measurement_id=row.get("last_measurement_id"),
        last_measured_at=last_measured_at,
        last_received_at=_to_utc(row.get("last_received_at")),
        last_temperature_c=row.get("last_temperature_c"),
        last_vibration_rms_g=row.get("last_vibration_rms_g"),
        last_simulated=row.get("last_simulated"),
        last_error_at=_to_utc(row.get("last_error_at")),
        last_error_reason=row.get("last_error_reason"),
        active_alerts_count=int(row.get("active_alerts_count", 0)),
        odoo_equipment_id=row.get("odoo_equipment_id"),
        thresholds=MachineThresholdsSchema(
            temp_warning_c=float(row["temp_warning_threshold"]),
            temp_critical_c=float(row["temp_critical_threshold"]),
            vib_warning_g=float(row["vib_warning_threshold"]),
            vib_critical_g=float(row["vib_critical_threshold"]),
            offline_timeout_seconds=timeout_s,
        ),
    )


def _format_measurement(row: dict) -> MeasurementResponse:
    return MeasurementResponse(
        measurement_id=row["measurement_id"],
        machine_id=row["machine_id"],
        measured_at=_to_utc(row["measured_at"]),
        received_at=_to_utc(row["received_at"]),
        temperature_c=float(row["temperature_c"]),
        temperature_unit=row.get("temperature_unit", "C"),
        vibration_rms_g=float(row["vibration_rms_g"]),
        vibration_unit=row.get("vibration_unit", "g"),
        vibration_method=row.get("vibration_method", "rms"),
        simulated=bool(row["simulated"]),
        computed_status=row["computed_status"],
    )


def _format_alert(row: dict) -> AlertResponse:
    return AlertResponse(
        alert_id=str(row["alert_id"]),
        machine_id=row["machine_id"],
        level=row["level"],
        reason=row["reason"],
        started_at=_to_utc(row["started_at"]),
        resolved_at=_to_utc(row.get("resolved_at")),
        resolution_reason=row.get("resolution_reason"),
        condition_status=row["condition_status"],
        ack_status=row["ack_status"],
        acknowledged_by=row.get("acknowledged_by"),
        acknowledged_at=_to_utc(row.get("acknowledged_at")),
        ack_note=row.get("ack_note"),
        trigger_measurement_id=row.get("trigger_measurement_id"),
        trigger_temperature_c=row.get("trigger_temperature_c"),
        trigger_vibration_rms_g=row.get("trigger_vibration_rms_g"),
        trigger_simulated=row.get("trigger_simulated"),
        odoo_request_id=row.get("odoo_request_id"),
    )


@router.get("/health", response_model=HealthResponse, tags=["Système"])
def healthcheck(request: Request, repo: BackendRepository = Depends(_get_repo)) -> HealthResponse:
    settings = request.app.state.settings
    mqtt_runner = getattr(request.app.state, "mqtt_runner", None)
    now = datetime.now(timezone.utc)
    db_status = "ok"
    pending_odoo = 0
    try:
        repo.get_known_machine_ids()
        pending_odoo = repo.count_pending_odoo_outbox()
    except Exception:
        db_status = "error"

    return HealthResponse(
        status="ok" if db_status == "ok" else "degraded",
        database=db_status,
        mqtt_connected=getattr(mqtt_runner, "connected", None) if mqtt_runner else None,
        mqtt_last_message_at=_to_utc(getattr(mqtt_runner, "last_message_at", None)) if mqtt_runner else None,
        odoo_enabled=settings.odoo_enabled,
        odoo_pending_outbox=pending_odoo,
        timestamp_utc=now,
    )


@router.post("/auth/login", response_model=LoginResponse, tags=["Authentification"])
def login(payload: LoginRequest, request: Request) -> LoginResponse:
    settings = request.app.state.settings
    user = authenticate_user(payload.username, payload.password, settings)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Identifiants invalides.",
        )
    token = create_access_token(user.username, user.role, settings)
    return LoginResponse(
        access_token=token,
        expires_in_minutes=settings.api_token_ttl_minutes,
        username=user.username,
        role=user.role,  # type: ignore[arg-type]
    )


@router.get("/auth/me", response_model=UserInfoResponse, tags=["Authentification"])
def get_me(user: AuthenticatedUser = Depends(get_current_user)) -> UserInfoResponse:
    return UserInfoResponse(username=user.username, role=user.role)


@router.get("/machines", response_model=list[MachineSummaryResponse], tags=["Machines"])
def list_machines(
    _user: AuthenticatedUser = Depends(require_role("viewer")),
    repo: BackendRepository = Depends(_get_repo),
) -> list[MachineSummaryResponse]:
    now = datetime.now(timezone.utc)
    repo.check_offline_machines(now=now)
    rows = repo.list_machines()
    return [_format_machine_summary(row, now) for row in rows]


@router.get("/machines/{machine_id}/latest", response_model=MachineLatestResponse, tags=["Machines"])
def get_machine_latest(
    machine_id: str,
    _user: AuthenticatedUser = Depends(require_role("viewer")),
    repo: BackendRepository = Depends(_get_repo),
) -> MachineLatestResponse:
    now = datetime.now(timezone.utc)
    repo.check_offline_machines(now=now)
    machine = repo.get_machine(machine_id)
    if machine is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Machine introuvable : {machine_id}")
    latest = repo.get_latest_measurement(machine_id)
    return MachineLatestResponse(
        machine=_format_machine_summary(machine, now),
        latest_measurement=_format_measurement(latest) if latest else None,
    )


@router.get("/machines/{machine_id}/measurements", response_model=MeasurementsPageResponse, tags=["Mesures"])
def get_machine_measurements(
    machine_id: str,
    from_dt: datetime | None = Query(default=None, alias="from", description="Début ISO 8601 UTC"),
    to_dt: datetime | None = Query(default=None, alias="to", description="Fin ISO 8601 UTC"),
    simulated: bool | None = Query(default=None, description="Filtrer par origine simulée/réelle"),
    limit: int = Query(default=100, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    _user: AuthenticatedUser = Depends(require_role("viewer")),
    repo: BackendRepository = Depends(_get_repo),
) -> MeasurementsPageResponse:
    machine = repo.get_machine(machine_id)
    if machine is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Machine introuvable : {machine_id}")

    from_utc = _to_utc(from_dt)
    to_utc = _to_utc(to_dt)
    if from_utc and to_utc and from_utc > to_utc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Le paramètre 'from' doit être antérieur ou égal à 'to'.",
        )

    items, total = repo.list_measurements(
        machine_id,
        from_dt=from_utc,
        to_dt=to_utc,
        simulated=simulated,
        limit=limit,
        offset=offset,
    )
    return MeasurementsPageResponse(
        machine_id=machine_id,
        total=total,
        limit=limit,
        offset=offset,
        items=[_format_measurement(row) for row in items],
    )


@router.get("/alerts", response_model=AlertsPageResponse, tags=["Alertes"])
def get_alerts(
    machine_id: str | None = Query(default=None),
    level: str | None = Query(default=None, pattern="^(warning|critical|offline)$"),
    condition_status: str | None = Query(default=None, pattern="^(active|resolved)$"),
    ack_status: str | None = Query(default=None, pattern="^(unacknowledged|acknowledged)$"),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    _user: AuthenticatedUser = Depends(require_role("viewer")),
    repo: BackendRepository = Depends(_get_repo),
) -> AlertsPageResponse:
    items, total = repo.list_alerts(
        machine_id=machine_id,
        level=level,
        condition_status=condition_status,
        ack_status=ack_status,
        limit=limit,
        offset=offset,
    )
    return AlertsPageResponse(
        total=total,
        limit=limit,
        offset=offset,
        items=[_format_alert(row) for row in items],
    )


@router.patch("/alerts/{alert_id}/ack", response_model=AlertResponse, tags=["Alertes"])
def acknowledge_alert(
    alert_id: str,
    body: AcknowledgeAlertRequest | None = None,
    user: AuthenticatedUser = Depends(require_role("operator")),
    repo: BackendRepository = Depends(_get_repo),
) -> AlertResponse:
    """Marque l'alerte comme vue/acquittée sans résoudre la condition mesurée."""
    now = datetime.now(timezone.utc)
    updated = repo.acknowledge_alert(
        alert_id,
        username=user.username,
        note=body.note if body else None,
        now=now,
    )
    if updated is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Alerte introuvable : {alert_id}")
    return _format_alert(updated)


@router.get("/export/powerbi.csv", tags=["Power BI"])
def export_powerbi_csv(
    machine_id: str | None = Query(default=None),
    from_dt: datetime | None = Query(default=None, alias="from"),
    to_dt: datetime | None = Query(default=None, alias="to"),
    _user: AuthenticatedUser = Depends(require_role("viewer")),
    repo: BackendRepository = Depends(_get_repo),
) -> Response:
    rows = repo.export_powerbi_rows(
        machine_id=machine_id,
        from_dt=_to_utc(from_dt),
        to_dt=_to_utc(to_dt),
    )
    buffer = io.StringIO()
    fieldnames = [
        "measurement_id",
        "machine_id",
        "machine_name",
        "measured_at_utc",
        "received_at_utc",
        "temperature_c",
        "temperature_unit",
        "vibration_rms_g",
        "vibration_unit",
        "vibration_method",
        "status",
        "simulated",
        "origin_label",
        "alert_id",
        "alert_level",
        "alert_condition_status",
        "alert_ack_status",
        "alert_reason",
        "odoo_request_id",
    ]
    writer = csv.DictWriter(buffer, fieldnames=fieldnames)
    writer.writeheader()
    for row in rows:
        measured_at = _to_utc(row.get("measured_at_utc"))
        received_at = _to_utc(row.get("received_at_utc"))
        writer.writerow(
            {
                "measurement_id": row["measurement_id"],
                "machine_id": row["machine_id"],
                "machine_name": row.get("machine_name", ""),
                "measured_at_utc": measured_at.strftime("%Y-%m-%dT%H:%M:%SZ") if measured_at else "",
                "received_at_utc": received_at.strftime("%Y-%m-%dT%H:%M:%SZ") if received_at else "",
                "temperature_c": row["temperature_c"],
                "temperature_unit": row.get("temperature_unit", "C"),
                "vibration_rms_g": row["vibration_rms_g"],
                "vibration_unit": row.get("vibration_unit", "g"),
                "vibration_method": row.get("vibration_method", "rms"),
                "status": row["status"],
                "simulated": str(bool(row["simulated"])).lower(),
                "origin_label": row.get("origin_label", "simulee" if row["simulated"] else "reelle"),
                "alert_id": row.get("alert_id") or "",
                "alert_level": row.get("alert_level") or "",
                "alert_condition_status": row.get("alert_condition_status") or "",
                "alert_ack_status": row.get("alert_ack_status") or "",
                "alert_reason": row.get("alert_reason") or "",
                "odoo_request_id": row["odoo_request_id"] if row.get("odoo_request_id") is not None else "",
            }
        )

    return Response(
        content=buffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="powerbi_export.csv"'},
    )


@router.get("/ingestion-errors", response_model=list[IngestionErrorResponse], tags=["Diagnostic"])
def list_ingestion_errors(
    limit: int = Query(default=50, ge=1, le=200),
    _user: AuthenticatedUser = Depends(require_role("operator")),
    repo: BackendRepository = Depends(_get_repo),
) -> list[IngestionErrorResponse]:
    rows = repo.list_ingestion_errors(limit=limit)
    return [
        IngestionErrorResponse(
            error_id=int(row["error_id"]),
            received_at=_to_utc(row["received_at"]),
            topic=row["topic"],
            payload_preview=row.get("payload_preview"),
            error_code=row["error_code"],
            error_detail=row["error_detail"],
            machine_id=row.get("machine_id"),
            measurement_id=row.get("measurement_id"),
        )
        for row in rows
    ]


@router.post("/odoo/retry", tags=["Odoo"])
def trigger_odoo_retry(
    request: Request,
    _user: AuthenticatedUser = Depends(require_role("admin")),
    repo: BackendRepository = Depends(_get_repo),
) -> dict[str, int]:
    now = datetime.now(timezone.utc)
    reset_count = repo.reset_odoo_outbox_for_retry(now=now)
    odoo_sync = getattr(request.app.state, "odoo_sync", None)
    result = {"reset": reset_count, "processed": 0, "sent": 0, "failed": 0}
    if odoo_sync is not None:
        sync_res = odoo_sync.process_pending_outbox(now=now, limit=20)
        result.update(sync_res)
    return result

-- Migration 001 : Schéma initial Smart Factory (machines, measurements, alerts, odoo_outbox, ingestion_errors)

CREATE TABLE IF NOT EXISTS machines (
    machine_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    location TEXT NOT NULL DEFAULT 'Atelier - Ligne 1',
    status TEXT NOT NULL DEFAULT 'offline'
        CHECK (status IN ('normal', 'warning', 'critical', 'offline')),
    data_quality TEXT NOT NULL DEFAULT 'unknown'
        CHECK (data_quality IN ('ok', 'stale', 'invalid', 'unknown')),
    status_reason TEXT NOT NULL DEFAULT 'En attente de première mesure valide',
    temp_warning_threshold DOUBLE PRECISION NOT NULL DEFAULT 60.0,
    temp_critical_threshold DOUBLE PRECISION NOT NULL DEFAULT 70.0,
    vib_warning_threshold DOUBLE PRECISION NOT NULL DEFAULT 0.30,
    vib_critical_threshold DOUBLE PRECISION NOT NULL DEFAULT 0.50,
    offline_timeout_seconds INTEGER NOT NULL DEFAULT 30,
    odoo_equipment_id INTEGER,
    last_measurement_id TEXT,
    last_measured_at TIMESTAMPTZ,
    last_received_at TIMESTAMPTZ,
    last_temperature_c DOUBLE PRECISION,
    last_vibration_rms_g DOUBLE PRECISION,
    last_simulated BOOLEAN,
    last_error_at TIMESTAMPTZ,
    last_error_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table measurements compatible avec un éventuel historique créé par l'ancien subscriber.py
CREATE TABLE IF NOT EXISTS measurements (
    measurement_id TEXT PRIMARY KEY,
    machine_id TEXT NOT NULL,
    measured_at TIMESTAMPTZ NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    temperature_c DOUBLE PRECISION NOT NULL,
    temperature_unit TEXT NOT NULL DEFAULT 'C',
    vibration_rms_g DOUBLE PRECISION NOT NULL,
    vibration_unit TEXT NOT NULL DEFAULT 'g',
    vibration_method TEXT NOT NULL DEFAULT 'rms',
    simulated BOOLEAN NOT NULL,
    computed_status TEXT NOT NULL DEFAULT 'normal'
        CHECK (computed_status IN ('normal', 'warning', 'critical'))
);

ALTER TABLE measurements ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE measurements ADD COLUMN IF NOT EXISTS temperature_unit TEXT NOT NULL DEFAULT 'C';
ALTER TABLE measurements ADD COLUMN IF NOT EXISTS vibration_unit TEXT NOT NULL DEFAULT 'g';
ALTER TABLE measurements ADD COLUMN IF NOT EXISTS vibration_method TEXT NOT NULL DEFAULT 'rms';
ALTER TABLE measurements ADD COLUMN IF NOT EXISTS computed_status TEXT NOT NULL DEFAULT 'normal';

CREATE INDEX IF NOT EXISTS idx_measurements_machine_time
    ON measurements (machine_id, measured_at DESC);

CREATE TABLE IF NOT EXISTS alerts (
    alert_id TEXT PRIMARY KEY,
    machine_id TEXT NOT NULL REFERENCES machines(machine_id) ON DELETE CASCADE,
    level TEXT NOT NULL CHECK (level IN ('warning', 'critical', 'offline')),
    reason TEXT NOT NULL,
    started_at TIMESTAMPTZ NOT NULL,
    resolved_at TIMESTAMPTZ,
    resolution_reason TEXT,
    condition_status TEXT NOT NULL DEFAULT 'active'
        CHECK (condition_status IN ('active', 'resolved')),
    ack_status TEXT NOT NULL DEFAULT 'unacknowledged'
        CHECK (ack_status IN ('unacknowledged', 'acknowledged')),
    acknowledged_by TEXT,
    acknowledged_at TIMESTAMPTZ,
    ack_note TEXT,
    trigger_measurement_id TEXT,
    trigger_temperature_c DOUBLE PRECISION,
    trigger_vibration_rms_g DOUBLE PRECISION,
    trigger_simulated BOOLEAN,
    odoo_request_id INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alerts_machine_started
    ON alerts (machine_id, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_alerts_condition_status
    ON alerts (machine_id, condition_status, level);

-- File d'attente / relance Odoo : UNIQUE(alert_id) garantit l'idempotence côté base
CREATE TABLE IF NOT EXISTS odoo_outbox (
    outbox_id BIGSERIAL PRIMARY KEY,
    alert_id TEXT NOT NULL UNIQUE REFERENCES alerts(alert_id) ON DELETE CASCADE,
    machine_id TEXT NOT NULL REFERENCES machines(machine_id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'sent', 'failed', 'disabled')),
    attempts INTEGER NOT NULL DEFAULT 0,
    next_retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_error TEXT,
    odoo_request_id INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_odoo_outbox_pending
    ON odoo_outbox (status, next_retry_at);

CREATE TABLE IF NOT EXISTS ingestion_errors (
    error_id BIGSERIAL PRIMARY KEY,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    topic TEXT NOT NULL,
    payload_preview TEXT,
    error_code TEXT NOT NULL,
    error_detail TEXT NOT NULL,
    machine_id TEXT,
    measurement_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_ingestion_errors_time
    ON ingestion_errors (received_at DESC);

-- Donnée de référence initiale pour Machine X (MP-01)
INSERT INTO machines (
    machine_id, name, location, status, data_quality, status_reason
)
VALUES (
    'MP-01',
    'Motopompe MP-01 (Machine X)',
    'Maquette Smart Factory',
    'offline',
    'unknown',
    'En attente de première mesure valide'
)
ON CONFLICT (machine_id) DO NOTHING;

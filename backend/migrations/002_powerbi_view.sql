-- Migration 002 : Vue SQL en lecture seule pour Power BI

CREATE OR REPLACE VIEW powerbi_measurements_view AS
SELECT
    m.measurement_id,
    m.machine_id,
    mach.name AS machine_name,
    m.measured_at AT TIME ZONE 'UTC' AS measured_at_utc,
    m.received_at AT TIME ZONE 'UTC' AS received_at_utc,
    m.temperature_c,
    m.temperature_unit,
    m.vibration_rms_g,
    m.vibration_unit,
    m.vibration_method,
    m.computed_status AS status,
    m.simulated,
    CASE WHEN m.simulated THEN 'simulee' ELSE 'reelle' END AS origin_label,
    a.alert_id,
    a.level AS alert_level,
    a.condition_status AS alert_condition_status,
    a.ack_status AS alert_ack_status,
    a.reason AS alert_reason,
    a.odoo_request_id
FROM measurements m
JOIN machines mach ON mach.machine_id = m.machine_id
LEFT JOIN LATERAL (
    SELECT al.*
    FROM alerts al
    WHERE al.machine_id = m.machine_id
      AND al.level IN ('warning', 'critical')
      AND (
          al.trigger_measurement_id = m.measurement_id
          OR (
              al.started_at <= m.measured_at
              AND (al.resolved_at IS NULL OR m.measured_at < al.resolved_at)
          )
      )
    ORDER BY
      CASE WHEN al.trigger_measurement_id = m.measurement_id THEN 0 ELSE 1 END,
      al.started_at DESC
    LIMIT 1
) a ON TRUE;

-- Requête type côté Power BI (PostgreSQL) ou utilisateur lecture seule :
-- SELECT * FROM powerbi_measurements_view ORDER BY measured_at_utc DESC;

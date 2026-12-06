# Documentation API — Smart Factory (Personne 2)

L'API FastAPI fournit également une documentation OpenAPI interactive sur `/docs` et `/redoc`.

## 1. Authentification et rôles

L'API utilise des jetons Bearer (JWT signé HMAC-SHA256) obtenus via `/api/auth/login`, ainsi qu'une clé `X-API-Key` en lecture seule pour Power BI.

| Rôle | Droits |
| --- | --- |
| `viewer` | Lecture des machines, dernières mesures, historique, alertes et export Power BI CSV. |
| `operator` | Droits `viewer` + acquittement des alertes (`PATCH /api/alerts/{alert_id}/ack`) + lecture des erreurs d'ingestion. |
| `admin` | Droits `operator` + relance manuelle Odoo (`POST /api/odoo/retry`). |

### `POST /api/auth/login`

Requête :
```json
{
  "username": "operator",
  "password": "<mot_de_passe_configure_dans_env>"
}
```

Réponse `200 OK` :
```json
{
  "access_token": "eyJ...",
  "token_type": "bearer",
  "expires_in_minutes": 480,
  "username": "operator",
  "role": "operator"
}
```

Codes d'erreur : `401 Unauthorized` si identifiants invalides.

## 2. Endpoints métier

Toutes les routes ci-dessous requièrent `Authorization: Bearer <token>` (ou `X-API-Key` sur `/api/export/powerbi.csv` / routes `viewer`).

### `GET /api/machines`

Liste les machines supervisées avec leur état courant (`normal`, `warning`, `critical`, `offline`), qualité des données (`ok`, `stale`, `invalid`, `unknown`), dernière mesure et seuils.

### `GET /api/machines/{machine_id}/latest`

Exemple : `GET /api/machines/MP-01/latest`

Réponse `200 OK` :
```json
{
  "machine": {
    "machine_id": "MP-01",
    "name": "Motopompe MP-01 (Machine X)",
    "location": "Maquette Smart Factory",
    "status": "critical",
    "data_quality": "ok",
    "status_reason": "Température critique (75.00 °C >= 70.00 °C)",
    "is_stale": false,
    "seconds_since_last_measurement": 2.1,
    "last_measurement_id": "m-0001",
    "last_measured_at": "2026-12-06T12:00:10Z",
    "last_received_at": "2026-12-06T12:00:10Z",
    "last_temperature_c": 75.0,
    "last_vibration_rms_g": 0.1,
    "last_simulated": true,
    "active_alerts_count": 1,
    "odoo_equipment_id": 7,
    "thresholds": {
      "temp_warning_c": 60.0,
      "temp_critical_c": 70.0,
      "vib_warning_g": 0.3,
      "vib_critical_g": 0.5,
      "offline_timeout_seconds": 30
    }
  },
  "latest_measurement": {
    "measurement_id": "m-0001",
    "machine_id": "MP-01",
    "measured_at": "2026-12-06T12:00:10Z",
    "received_at": "2026-12-06T12:00:10Z",
    "temperature_c": 75.0,
    "temperature_unit": "C",
    "vibration_rms_g": 0.1,
    "vibration_unit": "g",
    "vibration_method": "rms",
    "simulated": true,
    "computed_status": "critical"
  }
}
```

Erreurs : `404 Not Found` si `machine_id` inconnu.

### `GET /api/machines/{machine_id}/measurements`

Paramètres de requête :
- `from` (optionnel) : borne de début ISO 8601 UTC (ex. `2026-12-06T10:00:00Z`)
- `to` (optionnel) : borne de fin ISO 8601 UTC
- `simulated` (optionnel) : `true` ou `false`
- `limit` (défaut `100`, max `1000`)
- `offset` (défaut `0`)

Erreurs : `400 Bad Request` si `from > to`, `404 Not Found` si machine inconnue.

### `GET /api/alerts`

Paramètres de requête optionnels :
- `machine_id` (ex. `MP-01`)
- `level` (`warning`, `critical`, `offline`)
- `condition_status` (`active`, `resolved`)
- `ack_status` (`unacknowledged`, `acknowledged`)
- `limit` (défaut `100`, max `500`), `offset` (défaut `0`)

Champs par alerte : `alert_id`, `machine_id`, `level`, `reason`, `started_at`, `resolved_at`, `resolution_reason`, `condition_status`, `ack_status`, `acknowledged_by`, `acknowledged_at`, `ack_note`, `trigger_measurement_id`, `trigger_temperature_c`, `trigger_vibration_rms_g`, `trigger_simulated`, `odoo_request_id`.

### `PATCH /api/alerts/{alert_id}/ack`

Rôle minimum requis : `operator` (`403 Forbidden` pour `viewer`).

Corps optionnel :
```json
{
  "note": "Prise en charge par technicien"
}
```

Passe `ack_status` à `"acknowledged"` sans modifier `condition_status` ni `machines.status`.

### `GET /api/export/powerbi.csv`

Retourne un export CSV UTF-8 (`powerbi_export.csv`) basé sur `powerbi_measurements_view`. Paramètres optionnels : `machine_id`, `from`, `to`.

### `GET /api/health`

Endpoint public retournant l'état de la base PostgreSQL, de la connexion MQTT et le nombre d'éléments en attente dans `odoo_outbox`.

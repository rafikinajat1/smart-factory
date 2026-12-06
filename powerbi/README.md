# Power BI — Source de données fournie par P2 (utilisée par P1)

Deux options de lecture sans secrets exposés :

## Option A — Export CSV via l'API ou le script CLI

1. Via l'API HTTP (avec jeton Bearer ou en-tête `X-API-Key: <POWERBI_API_KEY>`) :
   ```text
   GET http://localhost:8000/api/export/powerbi.csv?machine_id=MP-01
   ```
2. Ou en ligne de commande sur le poste backend :
   ```powershell
   python -m backend.app.scripts.export_powerbi --machine-id MP-01 --output powerbi/export_measurements.csv
   ```
3. Un fichier d'exemple (données fictives sans secrets) est disponible dans `powerbi/sample_powerbi_export.csv`.

## Option B — Vue PostgreSQL en lecture seule

La migration `002_powerbi_view.sql` crée la vue `powerbi_measurements_view` avec les colonnes :
- `measurement_id`, `machine_id`, `machine_name`
- `measured_at_utc`, `received_at_utc`
- `temperature_c`, `temperature_unit`
- `vibration_rms_g`, `vibration_unit`, `vibration_method`
- `status` (`normal`, `warning`, `critical`)
- `simulated` (`true`/`false`), `origin_label` (`simulee`/`reelle`)
- `alert_id`, `alert_level`, `alert_condition_status`, `alert_ack_status`, `alert_reason`, `odoo_request_id`

Requête Power BI Desktop recommandée :
```sql
SELECT * FROM powerbi_measurements_view ORDER BY measured_at_utc DESC;
```

Pour créer un compte PostgreSQL strictement en lecture seule pour Power BI :
```sql
CREATE USER powerbi_reader WITH PASSWORD 'mot_de_passe_dedie';
GRANT CONNECT ON DATABASE smartfactory TO powerbi_reader;
GRANT USAGE ON SCHEMA public TO powerbi_reader;
GRANT SELECT ON powerbi_measurements_view TO powerbi_reader;
```

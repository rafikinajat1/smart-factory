# Architecture Backend & Intégration Odoo — Personne 2

## Vue d'ensemble

```mermaid
flowchart LR
    P1["P1 : Simulateur / ESP32"] -->|"MQTT QoS 1 (usine/mp01/capteurs)"| Mosquitto["Broker Mosquitto"]
    Mosquitto --> Consumer["Consommateur MQTT (paho-mqtt)"]
    Consumer --> Validator["Validation stricte JSON / unités / date / bornes"]
    Validator -->|"Invalide"| ErrLog["Logs + table ingestion_errors"]
    Validator -->|"Valide"| Repo["Transaction PostgreSQL (machines, measurements, alerts)"]
    Watchdog["Watchdog hors-ligne (30 s)"] --> Repo
    Repo -->|"Transition critical"| Outbox["Table odoo_outbox (UNIQUE alert_id)"]
    Outbox -->|"XML-RPC + backoff"| Odoo["Odoo 17 Maintenance (port 8069)"]
    Repo --> API["API FastAPI + Auth RBAC"]
    API --> P3["P3 : Application Web & Mobile"]
    Repo -->|"Vue powerbi_measurements_view / CSV"| P1BI["P1 : Power BI Desktop"]
```

## Principes de conception

1. **Décideur unique** : seul le backend évalue les seuils (`evaluate_measurement_status`) et gère les transitions d'épisodes.
2. **Déduplication & idempotence** :
   - `measurements.measurement_id` (`PRIMARY KEY`, `ON CONFLICT DO NOTHING`) bloque les doublons MQTT QoS 1.
   - `odoo_outbox.alert_id` (`UNIQUE`) + recherche préalable `[ALERT:<alert_id>]` dans Odoo empêchent la création de demandes Odoo dupliquées.
3. **Séparation état machine / traitement d'alerte** :
   - `condition_status` (`active` / `resolved`) reflète l'état physique mesuré.
   - `ack_status` (`unacknowledged` / `acknowledged`) reflète la prise en compte humaine.
4. **Sécurité prototype** :
   - Aucun ordre d'arrêt physique ni commande actionneur n'est émis.
   - Les secrets restent exclusivement dans `.env` (hors Git).

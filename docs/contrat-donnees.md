# Contrat commun des données — Smart Factory (MP-01)

Document de référence partagé entre Personne 1 (IoT / Power BI), Personne 2 (Backend / BDD / Odoo) et Personne 3 (Web / Mobile).

## 1. Topic et transport MQTT

- **Topic** : `usine/mp01/capteurs` (configurable via `MQTT_TOPIC`)
- **QoS** : `1` (au moins une livraison ; déduplication assurée par le backend via `measurement_id`)
- **Fréquence cible** : 1 mesure toutes les `5` secondes (`--interval 5`)
- **Taille maximale acceptée** : `4096` octets (`MAX_MQTT_PAYLOAD_BYTES`)

## 2. Format JSON attendu

```json
{
  "measurement_id": "e7d3510d-4d92-476d-890a-8685df74b099",
  "machine_id": "MP-01",
  "timestamp": "2026-01-15T10:30:00Z",
  "temperature_c": 45.2,
  "vibration_rms_g": 0.12,
  "simulated": true
}
```

### Contrôles effectués par le backend

| Champ | Règle |
| --- | --- |
| `measurement_id` | Chaîne non vide, unique (`<= 128` car.). Les doublons QoS 1 sont ignorés sans erreur. |
| `machine_id` | Chaîne non vide correspondant à une machine connue en base (`MP-01`). |
| `timestamp` | Date ISO 8601 avec fuseau horaire (`Z` ou décalage explicite), convertie en UTC. Rejetée si trop ancienne (`> MAX_MEASUREMENT_AGE_SECONDS`, défaut `300 s`) ou dans le futur (`> 60 s`). |
| `temperature_c` | Nombre fini (`-40.0` à `300.0` °C). Unité optionnelle `temperature_unit` doit être `C` ou `°C`. |
| `vibration_rms_g` | Nombre fini (`0.0` à `100.0` g). Unité optionnelle `vibration_unit` doit être `g` (pas `mm/s`), méthode `vibration_method` = `rms`. |
| `simulated` | Booléen strict (`true` pour simulateur, `false` pour capteur réel). |

Tout message invalide est journalisé dans les logs et dans la table `ingestion_errors` sans interrompre le service, et ne bascule jamais la machine à `normal`.

## 3. États, seuils pédagogiques et règles (décision unique côté backend)

Le backend est l'unique endroit qui calcule l'état de la machine et les alertes :

| État (`status`) | Condition | Comportement alerte & Odoo |
| --- | --- | --- |
| `normal` | Mesure valide `< 60.0 °C` et `< 0.30 g` | Clôture les alertes actives (`condition_status = resolved`) en conservant l'historique. |
| `warning` | `temperature_c >= 60.0` ou `vibration_rms_g >= 0.30` (et sous seuils critiques) | Ouvre une alerte `warning` uniquement à l'entrée dans l'épisode. |
| `critical` | `temperature_c >= 70.0` ou `vibration_rms_g >= 0.50` (prioritaire sur `warning`) | Clôture un éventuel `warning` actif, ouvre une alerte `critical` unique par épisode et crée 1 demande corrective Odoo. |
| `offline` | Aucune mesure valide reçue depuis `> 30 s` (`OFFLINE_TIMEOUT_SECONDS`) | Signale la perte de communication (`data_quality = stale`) et ouvre une alerte `offline` sans conclure que la machine va bien. |

> **Important** : l'acquittement (`ack_status = acknowledged`) indique qu'un opérateur a vu l'alerte, mais ne clôture pas `condition_status` et ne modifie pas `machines.status`. Aucune commande d'arrêt physique n'est envoyée par ce prototype.

## 4. API REST exposée (résumé)

Voir la documentation complète dans [api.md](api.md) et la documentation interactive Swagger sur `/docs` :

- `POST /api/auth/login` et `GET /api/auth/me`
- `GET /api/machines`
- `GET /api/machines/MP-01/latest`
- `GET /api/machines/MP-01/measurements?from=...&to=...`
- `GET /api/alerts?machine_id=MP-01`
- `PATCH /api/alerts/{alert_id}/ack`
- `GET /api/export/powerbi.csv`
- `GET /api/health`

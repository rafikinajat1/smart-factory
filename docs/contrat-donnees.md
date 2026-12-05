# Contrat commun des données — proposition

À relire et valider ensemble avant l'intégration. Toute modification doit être communiquée aux trois membres.

## Message MQTT

Topic : `usine/mp01/capteurs` ; QoS 1 ; fréquence cible : un message toutes les 5 secondes.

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

`measurement_id` est unique ; date ISO 8601 en UTC ; température en °C ; accélération vibratoire RMS en g ; `simulated` indique l'origine. La procédure de mesure RMS réelle reste à définir ; le simulateur envoie simplement des valeurs fictives. Le backend devra valider chaque champ et ignorer les doublons QoS 1.

## États proposés

Le backend seul calcule les états : `normal`, `warning`, `critical` et `offline`. Critique prime sur avertissement ; hors ligne signifie absence de mesure valide depuis 30 s. Seuils de démonstration dans `decisions.md`. L'acquittement d'une alerte ne signifie pas sa résolution. Éviter une demande Odoo répétée pour chaque mesure d'un même épisode critique.

## API cible à définir par P2 et P3

- `GET /api/machines/MP-01/latest` : dernière mesure et état.
- `GET /api/machines/MP-01/measurements` : historique.
- `GET /api/alerts` : alertes ; `PATCH /api/alerts/{id}/ack` : acquittement.

Ces routes sont des **propositions non implémentées** : définir schémas, pagination et sécurité avant développement. Pour Power BI, prévoir un export CSV ou un accès contrôlé à une vue des données.

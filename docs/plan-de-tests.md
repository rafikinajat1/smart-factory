# Plan de tests de bout en bout — Smart Factory (MP-01)

Ce plan couvre les **10 scénarios obligatoires** validés côté backend par la suite automatisée (`pytest backend/tests`) et à consigner lors de la démonstration complète avec P1 (simulateur + Power BI), P3 (web + mobile) et Odoo 17.

## Matrice des 10 scénarios

| # | Scénario | Donnée / action | Résultat attendu | Couverture automatisée |
| --- | --- | --- | --- | --- |
| 1 | Normal | `45 °C ; 0,10 g` | Valeurs visibles ; état `normal` ; aucune alerte ; aucune demande Odoo | `test_rules.py::test_full_e2e_scenarios_1_to_10` |
| 2 | Avertissement | `65 °C ; 0,10 g` | État `warning` ; 1 alerte `warning` active ; aucune demande Odoo | `test_rules.py::test_full_e2e_scenarios_1_to_10` |
| 3 | Critique | `75 °C ; 0,10 g` | État `critical` ; alerte `warning` clôturée ; 1 alerte `critical` + 1 demande Odoo liée à `MP-01` | `test_rules.py`, `test_odoo.py` |
| 4 | Répétition | Envoyer plusieurs mesures critiques (`78 °C ; 0,12 g`) + doublon `measurement_id` | Pas de nouvelle alerte ni de nouvelle demande Odoo pour le même épisode | `test_rules.py`, `test_odoo.py` |
| 5 | Retour normal | `45 °C ; 0,10 g` | État `normal` ; alerte passée à `resolved` ; historique conservé | `test_rules.py::test_full_e2e_scenarios_1_to_10` |
| 6 | Vibration | `45 °C ; 0,55 g` | État `critical` (vibration) ; nouvelle alerte + nouvelle demande Odoo pour ce nouvel épisode | `test_rules.py::test_full_e2e_scenarios_1_to_10` |
| 7 | Perte de données | Arrêter le simulateur `> 30 s` | État `offline` (`data_quality = stale`), jamais `normal` ; reprise à l'arrivée d'une mesure valide | `test_rules.py::test_full_e2e_scenarios_1_to_10` |
| 8 | Erreur JSON | Publier un JSON malformé puis une mesure valide | Erreur enregistrée dans `ingestion_errors` et logs ; le service ne plante pas et traite le message valide | `test_validator.py`, `test_rules.py` |
| 9 | Acquittement | `PATCH /api/alerts/{alert_id}/ack` par rôle `operator` | `ack_status = acknowledged`, sans passer `condition_status` à `resolved` ni la machine à `normal` | `test_rules.py`, `test_api.py` |
| 10 | Power BI | Consulter `powerbi_measurements_view` ou `/api/export/powerbi.csv` | Mesures (UTC, unités, `simulated`) et alertes/Odoo visibles après actualisation | `test_rules.py`, `test_api.py` |

## Journal d'exécution d'intégration (à compléter lors de la séance équipe)

| # | Date / Heure (UTC) | Entrée / Commande | Résultat obtenu | Capture / Preuve | Responsable |
| --- | --- | --- | --- | --- | --- |
| 1 | _À compléter_ | `--mode normal` | _À compléter_ | _À compléter_ | P1 / P2 / P3 |
| 2 | _À compléter_ | `--mode warning` | _À compléter_ | _À compléter_ | P1 / P2 / P3 |
| 3 | _À compléter_ | `--mode critical` | _À compléter_ | _À compléter_ | P1 / P2 / P3 |
| 4 | _À compléter_ | Répétition critique | _À compléter_ | _À compléter_ | P1 / P2 |
| 5 | _À compléter_ | `--mode normal` | _À compléter_ | _À compléter_ | P1 / P2 / P3 |
| 6 | _À compléter_ | `--mode vibration` | _À compléter_ | _À compléter_ | P1 / P2 / P3 |
| 7 | _À compléter_ | Arrêt simulateur `> 30 s` | _À compléter_ | _À compléter_ | P1 / P2 / P3 |
| 8 | _À compléter_ | JSON malformé + valide | _À compléter_ | _À compléter_ | P1 / P2 |
| 9 | _À compléter_ | Acquittement UI / API | _À compléter_ | _À compléter_ | P2 / P3 |
| 10 | _À compléter_ | Actualisation Power BI | _À compléter_ | _À compléter_ | P1 / P2 |

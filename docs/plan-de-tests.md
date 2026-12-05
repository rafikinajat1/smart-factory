# Plan de tests — à réaliser pendant le développement

Les résultats ci-dessous sont attendus, pas encore vérifiés pour les composants non développés.

| Scénario | Action | Résultat attendu |
| --- | --- | --- |
| MQTT | Simulateur `--mode normal` | JSON visible sur le topic convenu |
| Normal | 45 °C / 0,10 g | État normal, aucune demande |
| Attention | 65 °C / 0,10 g | Alerte warning |
| Critique | 75 °C / 0,10 g | Alerte critique, une demande Odoo si l'intégration est configurée |
| Répétition | Plusieurs valeurs critiques | Pas de demandes dupliquées pour le même épisode |
| Vibration | 45 °C / 0,55 g | Alerte critique vibration |
| Hors ligne | Arrêter les mesures plus de 30 s | État offline |
| Donnée invalide | Publier un JSON incorrect | Rejet et journalisation sans arrêt du service |
| Interfaces | Envoyer une mesure et une alerte | Affichage cohérent sur web et mobile |
| Power BI | Actualiser le rapport | Données historiques visibles |

Consigner date, personne, résultat réel et corrections pour chaque test. Ces seuils sont uniquement pédagogiques.

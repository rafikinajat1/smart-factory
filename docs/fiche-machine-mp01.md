# Fiche équipement — Machine X (MP-01)

Fiche de référence pour la configuration de l'équipement dans Odoo 17 Maintenance et sa correspondance avec le backend.

| Champ | Valeur de référence |
| --- | --- |
| Identifiant technique backend (`machine_id`) | `MP-01` |
| Nom dans Odoo (`name`) | `Machine X (MP-01)` |
| Numéro de série / référence (`serial_no`) | `MP-01` |
| Type de machine | Motopompe (maquette basse tension 12 V CC) |
| Emplacement | `Maquette Smart Factory` |
| Équipe de maintenance Odoo | Équipe Maintenance Smart Factory (à associer dans Odoo) |
| Responsable / Technicien | Responsable Maintenance désigné dans Odoo |
| Compte d'intégration API Odoo | Utilisateur dédié (ex. `integration_smartfactory@...`) avec droits Maintenance minimaux |
| Grandeurs surveillées | Température (`temperature_c`, °C) et accélération vibratoire RMS (`vibration_rms_g`, g) |
| Seuils pédagogiques | Avertissement : `>= 60 °C` ou `>= 0.30 g` ; Critique : `>= 70 °C` ou `>= 0.50 g` |
| Délai hors ligne | `30 s` sans mesure valide |

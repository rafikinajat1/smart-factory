# Intégration Odoo 17 — Personne 2

## Précautions importantes

1. **Port 8069 existant** : si une instance Odoo 17 tourne déjà sur `8069`, **ne la supprimez pas** et ne lancez jamais `docker compose down -v`. Réutilisez une base de test dédiée (ex. `odoo_smartfactory`) ou un autre port configuré dans `.env` (`ODOO_URL`, `ODOO_DB`).
2. **Ne jamais écrire directement dans la base PostgreSQL d'Odoo** : toute communication passe par l'API XML-RPC (`/xmlrpc/2/common` et `/xmlrpc/2/object`).

## Préparation dans Odoo 17

1. Vérifier que l'application **Maintenance** (`maintenance`) est installée dans Odoo 17.
2. Activer le **mode développeur** (Paramètres → Activer le mode développeur) pour inspecter les modèles `maintenance.equipment` et `maintenance.request`.
3. Créer un **compte d'intégration dédié** (ex. `integration_smartfactory@example.local`) :
   - Groupe minimal : **Maintenance / Utilisateur** (et lecture sur Équipements si besoin), sans droits Administrateur système.
   - Générer une **clé API Odoo** dans *Mon profil → Sécurité du compte → Clés API* et la placer uniquement dans `.env` (`ODOO_API_KEY`).
4. Créer l'équipement **Machine X (MP-01)** :
   - Nom : `Machine X (MP-01)`
   - Numéro de série / référence : `MP-01`
   - Renseigner l'équipe de maintenance et le responsable.
   - Alternative : exécuter `python odoo/setup_equipment.py` si le compte dispose du droit `create` sur `maintenance.equipment`.

## Vérification avant activation (`ODOO_ENABLED=true`)

```powershell
python odoo/inspect_odoo.py
```

Ce script vérifie :
- la version du serveur Odoo,
- l'authentification du compte d'intégration,
- les droits `read` / `create` sur `maintenance.equipment` et `maintenance.request`,
- les champs obligatoires réels de l'instance.

## Fonctionnement et idempotence

- Lors d'une **transition vers `critical`**, le backend enregistre une alerte critique et ajoute une tâche dans la table `odoo_outbox` (`UNIQUE(alert_id)`).
- `odoo/connector.py` vérifie d'abord si une demande contenant `[ALERT:<alert_id>]` existe déjà dans Odoo avant d'appeler `create`.
- L'`odoo_request_id` retourné est sauvegardé dans `alerts.odoo_request_id` et `odoo_outbox.odoo_request_id`.
- En cas de panne réseau temporaire d'Odoo, la tâche reste `pending` dans `odoo_outbox` et est relancée automatiquement avec backoff exponentiel sans jamais créer de doublon.

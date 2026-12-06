# Backend Smart Factory — Personne 2

Service central Python + FastAPI + `paho-mqtt` + PostgreSQL + connecteur Odoo 17.

## 1. Installation locale (Windows PowerShell)

```powershell
# 1. Copier la configuration d'exemple et renseigner les mots de passe locaux
Copy-Item .env.example .env

# 2. Démarrer Mosquitto et PostgreSQL (sans jamais lancer `docker compose down -v`)
docker compose up -d mosquitto db

# 3. Créer un environnement Python et installer les dépendances
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
```

## 2. Migrations de base de données

Les migrations SQL (`backend/migrations/001_initial_schema.sql` et `002_powerbi_view.sql`) s'appliquent automatiquement au démarrage, ou manuellement via :

```powershell
python -m backend.app.db.migrations
```

## 3. Démarrage du backend

### Option A — Tout-en-un (consommateur MQTT + watchdog hors-ligne + relance Odoo + API FastAPI)

```powershell
python -m backend.app.scripts.run_all
```

L'API est disponible sur `http://127.0.0.1:8000` et la documentation interactive Swagger sur `http://127.0.0.1:8000/docs`.

### Option B — Processus séparés

Terminal 1 (consommateur MQTT + watchdog + relance Odoo) :
```powershell
python backend/subscriber.py
```

Terminal 2 (API FastAPI) :
```powershell
uvicorn backend.app.api.main:app --host 0.0.0.0 --port 8000
```

### Option C — Conteneur Docker backend (optionnel)

```powershell
docker compose --profile backend up -d --build
```

Arrêt sans perte de données : `docker compose stop`.

## 4. Intégration Odoo 17 et Power BI

- Inspecter Odoo avant activation : `python odoo/inspect_odoo.py`
- Créer/vérifier Machine X (`MP-01`) dans Odoo : `python odoo/setup_equipment.py`
- Exporter le CSV Power BI : `python -m backend.app.scripts.export_powerbi --machine-id MP-01`
- Voir [odoo/README.md](../odoo/README.md) et [powerbi/README.md](../powerbi/README.md).

## 5. Tests automatisés

```powershell
pytest backend/tests -v
```

# Smart Factory — maintenance connectée de MP-01

Projet d'équipe : surveiller la température et les vibrations d'une motopompe représentée par une maquette. Ce dépôt est **une base de départ**, pas le projet final.

## Architecture cible

Simulateur ou ESP32 → MQTT / Mosquitto → backend + base PostgreSQL → Odoo Maintenance, applications web et mobile, Power BI.

Les seuils proposés sont pédagogiques et doivent être validés par l'encadrant. Comparer des seuils ne constitue pas à lui seul une prédiction de panne.

## Répartition proposée

| Membre | Dossiers | Travail |
| --- | --- | --- |
| P1 | `simulator/`, `esp32/`, `powerbi/` | Simulation et capteurs, puis tableau de bord Power BI |
| P2 | `backend/`, `odoo/` | Réception MQTT, stockage, règles, API et liaison Odoo |
| P3 | `web/`, `mobile/` | Interfaces et notifications |
| Tous | `docs/` | Décisions, contrat, intégration et tests |

## Contenu réellement disponible

- Configuration Docker Compose pour Mosquitto et PostgreSQL ; simulateur Python MQTT.
- Documents de cadrage, contrat de données, matériel et tests.
- Les autres dossiers décrivent le travail à faire : **ils ne contiennent pas encore les applications ou intégrations fonctionnelles**. Odoo n'est pas installé par ce dépôt.

## Démarrage sur un ordinateur

Prérequis : Docker Desktop avec Compose, Python 3.11+, Git et, pour visualiser les messages, MQTT Explorer. La première installation des images et dépendances demande Internet.

1. Ouvrir un terminal dans le dossier du projet. Copier `.env.example` en `.env` et modifier le mot de passe de développement :
   - Windows PowerShell : `Copy-Item .env.example .env`
   - macOS/Linux : `cp .env.example .env`
2. Lancer les services : `docker compose up -d`
3. Dans un second terminal, installer la dépendance : `python -m pip install -r simulator/requirements.txt`
4. Lancer le simulateur : `python simulator/simulator.py --mode cycle`
5. Dans MQTT Explorer, se connecter à `localhost:1883` et consulter `usine/mp01/capteurs`. Arrêter le simulateur avec Ctrl+C.

Modes : `normal`, `warning`, `critical`, `vibration`, `cycle`. Options : `--host`, `--port`, `--interval` et `--topic`. Consulter `python simulator/simulator.py --help`.

Le broker est **sans authentification, réservé aux essais sur la machine locale**. Ne pas l'exposer sur Internet ou sur un réseau non fiable. Docker publie les ports sur localhost. Pour un accès depuis d'autres postes, faire adapter la configuration et sécuriser les accès avec l'encadrant.

Arrêt : `docker compose stop`. Ne pas utiliser `docker compose down -v` sans vouloir supprimer les données PostgreSQL. Vérifier les ports 1883 et 5433 si le démarrage échoue. L'instance Odoo existante n'est pas modifiée.

## GitHub

1. Créer un dépôt vide sur GitHub, sans README généré.
2. Dans le dossier : `git init`, `git add .`, `git commit -m "Initialiser le projet Smart Factory"`.
3. Sur GitHub, copier l'URL du dépôt, puis `git remote add origin URL_DU_DEPOT`, `git branch -M main`, `git push -u origin main`.
4. Inviter les deux autres membres. Créer les branches `p1-iot`, `p2-backend`, `p3-apps`, puis fusionner après vérification.

Ne jamais publier `.env`, mots de passe ou clés API. Les valeurs de `.env.example` sont des exemples, pas des secrets.

## Documentation

- [Décisions à valider](docs/decisions.md)
- [Contrat de données](docs/contrat-donnees.md)
- [Matériel et sécurité](docs/materiel.md)
- [Checklist initiale](docs/tache-1-cadrage.md)
- [Plan de tests](docs/plan-de-tests.md)

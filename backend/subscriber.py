"""Point d'entrée autonome du consommateur MQTT Smart Factory (Personne 2)."""
from __future__ import annotations

import logging
import sys
from pathlib import Path

# Assure l'import depuis la racine du dépôt même si lancé depuis backend/
PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.config import load_settings
from backend.app.db.migrations import apply_migrations
from backend.app.db.repository import PostgresRepository
from backend.app.services.ingestion import IngestionService
from backend.app.services.mqtt_consumer import MqttConsumerRunner
from backend.app.services.odoo_sync import OdooSyncService
from odoo.connector import OdooConnector


def main() -> None:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )
    settings = load_settings()
    if not settings.postgres_password:
        raise SystemExit("POSTGRES_PASSWORD absent du fichier .env.")

    apply_migrations(settings)
    repo = PostgresRepository(settings)
    ingestion = IngestionService(settings, repo)
    odoo_client = OdooConnector.from_settings(settings)
    odoo_sync = OdooSyncService(settings, repo, odoo_client)

    runner = MqttConsumerRunner(settings, repo, ingestion, odoo_sync)
    runner.run_forever()


if __name__ == "__main__":
    main()

"""Lance en un seul processus : migrations SQL + consommateur MQTT + watchdog + API FastAPI."""
from __future__ import annotations

import logging
import sys
from pathlib import Path

import uvicorn

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.api.main import create_app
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
    mqtt_runner = MqttConsumerRunner(settings, repo, ingestion, odoo_sync)
    app = create_app(
        settings,
        repo=repo,
        odoo_sync=odoo_sync,
        mqtt_runner=mqtt_runner,
        run_migrations=False,
    )

    mqtt_runner.start()
    try:
        uvicorn.run(app, host=settings.api_host, port=settings.api_port, log_level="info")
    finally:
        mqtt_runner.stop()


if __name__ == "__main__":
    main()

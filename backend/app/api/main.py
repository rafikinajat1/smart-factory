"""Application FastAPI principale pour Smart Factory (Personne 2)."""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.app.api.routes import router
from backend.app.config import Settings, load_settings
from backend.app.db.migrations import apply_migrations
from backend.app.db.repository import BackendRepository, PostgresRepository
from backend.app.services.odoo_sync import OdooSyncService
from odoo.connector import OdooConnector


def create_app(
    settings: Settings | None = None,
    *,
    repo: BackendRepository | None = None,
    odoo_sync: OdooSyncService | None = None,
    mqtt_runner: object | None = None,
    run_migrations: bool = False,
) -> FastAPI:
    cfg = settings or load_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if run_migrations and isinstance(app.state.repo, PostgresRepository):
            apply_migrations(cfg)
        yield

    app = FastAPI(
        title="Smart Factory API — MP-01",
        description=(
            "API centrale de maintenance conditionnelle (Personne 2) : "
            "mesures IoT MQTT, règles d'état, alertes, intégration Odoo 17 et export Power BI."
        ),
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    resolved_repo = repo or PostgresRepository(cfg)
    resolved_odoo_sync = odoo_sync
    if resolved_odoo_sync is None:
        resolved_odoo_sync = OdooSyncService(cfg, resolved_repo, OdooConnector.from_settings(cfg))

    app.state.settings = cfg
    app.state.repo = resolved_repo
    app.state.odoo_sync = resolved_odoo_sync
    app.state.mqtt_runner = mqtt_runner

    app.include_router(router)
    return app


app = create_app(run_migrations=True)

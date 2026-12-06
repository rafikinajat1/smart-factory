"""Exécuteur idempotent de migrations SQL."""
from __future__ import annotations

import logging
from pathlib import Path

from backend.app.config import Settings
from backend.app.db.connection import get_connection

logger = logging.getLogger(__name__)
MIGRATIONS_DIR = Path(__file__).resolve().parent.parent.parent / "migrations"


def apply_migrations(settings: Settings, migrations_dir: Path | None = None) -> list[str]:
    """Applique les fichiers .sql non encore exécutés et retourne leurs noms."""
    target_dir = migrations_dir or MIGRATIONS_DIR
    sql_files = sorted(target_dir.glob("*.sql"))
    applied: list[str] = []

    with get_connection(settings) as conn:
        with conn.cursor() as cur:
            cur.execute("""
                CREATE TABLE IF NOT EXISTS schema_migrations (
                    version TEXT PRIMARY KEY,
                    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
            """)
            cur.execute("SELECT version FROM schema_migrations")
            existing = {row["version"] for row in cur.fetchall()}

            for sql_file in sql_files:
                version = sql_file.name
                if version in existing:
                    continue
                sql = sql_file.read_text(encoding="utf-8")
                logger.info("Application de la migration %s...", version)
                cur.execute(sql)
                cur.execute(
                    "INSERT INTO schema_migrations (version) VALUES (%s)",
                    (version,),
                )
                applied.append(version)

        conn.commit()
    return applied


if __name__ == "__main__":
    from backend.app.config import load_settings

    logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
    cfg = load_settings()
    ran = apply_migrations(cfg)
    print(f"Migrations appliquées : {ran or 'aucune (déjà à jour)'}")

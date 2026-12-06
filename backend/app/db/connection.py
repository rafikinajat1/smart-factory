"""Gestion des connexions PostgreSQL via psycopg."""
from __future__ import annotations

from contextlib import contextmanager
from typing import Iterator

import psycopg
from psycopg.rows import dict_row

from backend.app.config import Settings


@contextmanager
def get_connection(settings: Settings) -> Iterator[psycopg.Connection]:
    if not settings.postgres_password:
        raise RuntimeError("POSTGRES_PASSWORD absent de la configuration (.env).")
    with psycopg.connect(**settings.db_kwargs(), row_factory=dict_row) as conn:
        yield conn

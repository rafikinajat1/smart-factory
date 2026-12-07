"""Configuration centralisée chargée depuis .env et variables d'environnement.

Chacun de ces services nécessite des paramètres de configuration.

Au lieu de disperser ces paramètres dans plusieurs fichiers Python, tu les regroupes dans un seul endroit.

C'est le principe de la configuration centralisée."""
from __future__ import annotations

import logging
import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
logger = logging.getLogger(__name__)


def _parse_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on", "oui"}


def _parse_csv_list(value: str | None, default: list[str]) -> list[str]:
    if not value:
        return list(default)
    items = [item.strip() for item in value.split(",") if item.strip()]
    return items or list(default)


@dataclass(frozen=True)
class Settings:
    app_env: str = "development"

    # PostgreSQL
    postgres_host: str = "127.0.0.1"
    postgres_port: int = 5433
    postgres_db: str = "smartfactory"
    postgres_user: str = "smartfactory"
    postgres_password: str = ""

    # MQTT
    mqtt_host: str = "127.0.0.1"
    mqtt_port: int = 1883
    mqtt_topic: str = "usine/mp01/capteurs"
    mqtt_client_id: str = "smartfactory-backend"
    mqtt_keepalive: int = 60

    # Validation & règles
    max_mqtt_payload_bytes: int = 4096
    max_measurement_age_seconds: int = 300
    max_future_skew_seconds: int = 60
    offline_timeout_seconds: int = 30
    temp_warning_threshold: float = 60.0
    temp_critical_threshold: float = 70.0
    vib_warning_threshold: float = 0.30
    vib_critical_threshold: float = 0.50
    hysteresis_temp_c: float = 0.0
    hysteresis_vib_g: float = 0.0

    # Bornes physiques plausibles (rejet des valeurs impossibles)
    min_plausible_temp_c: float = -40.0
    max_plausible_temp_c: float = 300.0
    min_plausible_vib_g: float = 0.0
    max_plausible_vib_g: float = 100.0

    # API & sécurité
    api_host: str = "0.0.0.0"
    api_port: int = 8000
    cors_origins: list[str] = field(
        default_factory=lambda: [
            "http://localhost:3000",
            "http://localhost:5173",
            "http://localhost:8081",
        ]
    )
    api_jwt_secret: str = "dev-only-insecure-secret-change-in-env"
    api_token_ttl_minutes: int = 480
    api_viewer_user: str = "viewer"
    api_viewer_password: str = "viewer-dev-change-me"
    api_operator_user: str = "operator"
    api_operator_password: str = "operator-dev-change-me"
    api_admin_user: str = "admin"
    api_admin_password: str = "admin-dev-change-me"
    powerbi_api_key: str = ""

    # Odoo 17
    odoo_enabled: bool = False
    odoo_url: str = "http://127.0.0.1:8069"
    odoo_db: str = "odoo_smartfactory"
    odoo_username: str = ""
    odoo_api_key: str = ""
    odoo_equipment_name: str = "Machine X (MP-01)"
    odoo_equipment_serial: str = "MP-01"
    odoo_timeout_seconds: int = 10
    odoo_retry_base_seconds: int = 15
    odoo_max_retry_seconds: int = 300

    @property
    def dsn(self) -> str:
        return (
            f"host={self.postgres_host} port={self.postgres_port} "
            f"dbname={self.postgres_db} user={self.postgres_user} "
            f"password={self.postgres_password} connect_timeout=5"
        )

    def db_kwargs(self) -> dict[str, object]:
        return {
            "host": self.postgres_host,
            "port": self.postgres_port,
            "dbname": self.postgres_db,
            "user": self.postgres_user,
            "password": self.postgres_password,
            "connect_timeout": 5,
        }


def load_settings(env_file: Path | None = None) -> Settings:
    target_env = env_file or (PROJECT_ROOT / ".env")
    if target_env.exists():
        load_dotenv(target_env, override=False)

    app_env = os.getenv("APP_ENV", "development").strip().lower()
    jwt_secret = os.getenv("API_JWT_SECRET", "")
    if not jwt_secret:
        if app_env == "production":
            raise RuntimeError("API_JWT_SECRET doit être configuré en production.")
        jwt_secret = "dev-only-insecure-secret-change-in-env"
        logger.warning("API_JWT_SECRET absent : utilisation d'un secret de développement uniquement.")

    return Settings(
        app_env=app_env,
        postgres_host=os.getenv("POSTGRES_HOST", "127.0.0.1"),
        postgres_port=int(os.getenv("POSTGRES_PORT", "5433")),
        postgres_db=os.getenv("POSTGRES_DB", "smartfactory"),
        postgres_user=os.getenv("POSTGRES_USER", "smartfactory"),
        postgres_password=os.getenv("POSTGRES_PASSWORD", ""),
        mqtt_host=os.getenv("MQTT_HOST", "127.0.0.1"),
        mqtt_port=int(os.getenv("MQTT_PORT", "1883")),
        mqtt_topic=os.getenv("MQTT_TOPIC", "usine/mp01/capteurs"),
        mqtt_client_id=os.getenv("MQTT_CLIENT_ID", "smartfactory-backend"),
        mqtt_keepalive=int(os.getenv("MQTT_KEEPALIVE", "60")),
        max_mqtt_payload_bytes=int(os.getenv("MAX_MQTT_PAYLOAD_BYTES", "4096")),
        max_measurement_age_seconds=int(os.getenv("MAX_MEASUREMENT_AGE_SECONDS", "300")),
        max_future_skew_seconds=int(os.getenv("MAX_FUTURE_SKEW_SECONDS", "60")),
        offline_timeout_seconds=int(os.getenv("OFFLINE_TIMEOUT_SECONDS", "30")),
        temp_warning_threshold=float(os.getenv("TEMP_WARNING_THRESHOLD", "60.0")),
        temp_critical_threshold=float(os.getenv("TEMP_CRITICAL_THRESHOLD", "70.0")),
        vib_warning_threshold=float(os.getenv("VIB_WARNING_THRESHOLD", "0.30")),
        vib_critical_threshold=float(os.getenv("VIB_CRITICAL_THRESHOLD", "0.50")),
        hysteresis_temp_c=float(os.getenv("HYSTERESIS_TEMP_C", "0.0")),
        hysteresis_vib_g=float(os.getenv("HYSTERESIS_VIB_G", "0.0")),
        min_plausible_temp_c=float(os.getenv("MIN_PLAUSIBLE_TEMP_C", "-40.0")),
        max_plausible_temp_c=float(os.getenv("MAX_PLAUSIBLE_TEMP_C", "300.0")),
        min_plausible_vib_g=float(os.getenv("MIN_PLAUSIBLE_VIB_G", "0.0")),
        max_plausible_vib_g=float(os.getenv("MAX_PLAUSIBLE_VIB_G", "100.0")),
        api_host=os.getenv("API_HOST", "0.0.0.0"),
        api_port=int(os.getenv("API_PORT", "8000")),
        cors_origins=_parse_csv_list(
            os.getenv("CORS_ORIGINS"),
            ["http://localhost:3000", "http://localhost:5173", "http://localhost:8081"],
        ),
        api_jwt_secret=jwt_secret,
        api_token_ttl_minutes=int(os.getenv("API_TOKEN_TTL_MINUTES", "480")),
        api_viewer_user=os.getenv("API_VIEWER_USER", "viewer"),
        api_viewer_password=os.getenv("API_VIEWER_PASSWORD", "viewer-dev-change-me"),
        api_operator_user=os.getenv("API_OPERATOR_USER", "operator"),
        api_operator_password=os.getenv("API_OPERATOR_PASSWORD", "operator-dev-change-me"),
        api_admin_user=os.getenv("API_ADMIN_USER", "admin"),
        api_admin_password=os.getenv("API_ADMIN_PASSWORD", "admin-dev-change-me"),
        powerbi_api_key=os.getenv("POWERBI_API_KEY", ""),
        odoo_enabled=_parse_bool(os.getenv("ODOO_ENABLED"), default=False),
        odoo_url=os.getenv("ODOO_URL", "http://127.0.0.1:8069").rstrip("/"),
        odoo_db=os.getenv("ODOO_DB", "odoo_smartfactory"),
        odoo_username=os.getenv("ODOO_USERNAME", ""),
        odoo_api_key=os.getenv("ODOO_API_KEY", ""),
        odoo_equipment_name=os.getenv("ODOO_EQUIPMENT_NAME", "Machine X (MP-01)"),
        odoo_equipment_serial=os.getenv("ODOO_EQUIPMENT_SERIAL", "MP-01"),
        odoo_timeout_seconds=int(os.getenv("ODOO_TIMEOUT_SECONDS", "10")),
        odoo_retry_base_seconds=int(os.getenv("ODOO_RETRY_BASE_SECONDS", "15")),
        odoo_max_retry_seconds=int(os.getenv("ODOO_MAX_RETRY_SECONDS", "300")),
    )

"""Script d'inspection Odoo 17 (version, droits du compte d'intégration et champs obligatoires)."""
from __future__ import annotations

import json
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.config import load_settings
from odoo.connector import OdooConnector, OdooConnectorError


def main() -> None:
    settings = load_settings()
    connector = OdooConnector.from_settings(settings)
    try:
        info = connector.inspect_instance()
    except OdooConnectorError as exc:
        print(f"Erreur Odoo : {exc}")
        raise SystemExit(1) from exc

    summary = {
        "server_version": info["version"].get("server_version"),
        "uid": info["uid"],
        "rights": info["rights"],
        "equipment_required_fields": info["equipment_required_fields"],
        "request_required_fields": info["request_required_fields"],
        "request_key_fields": {
            k: info["request_fields"][k]
            for k in ("name", "equipment_id", "maintenance_type", "request_date", "priority", "description", "maintenance_team_id", "user_id")
            if k in info["request_fields"]
        },
    }
    print(json.dumps(summary, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()

"""Vérifie ou crée l'équipement Machine X (MP-01) dans Odoo 17 via l'API XML-RPC."""
from __future__ import annotations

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
        equipment_id = connector.ensure_equipment(
            name=settings.odoo_equipment_name,
            serial_no=settings.odoo_equipment_serial,
            note="Motopompe MP-01 (Machine X) — maquette Smart Factory suivie via backend MQTT/FastAPI.",
        )
    except OdooConnectorError as exc:
        print(f"Erreur Odoo : {exc}")
        raise SystemExit(1) from exc

    print(
        f"Équipement prêt dans Odoo : name='{settings.odoo_equipment_name}', "
        f"serial='{settings.odoo_equipment_serial}', id={equipment_id}"
    )


if __name__ == "__main__":
    main()

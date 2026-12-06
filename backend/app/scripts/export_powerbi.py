"""Exporte les données de powerbi_measurements_view vers un fichier CSV sans secrets."""
from __future__ import annotations

import argparse
import csv
import sys
from datetime import timezone
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.config import load_settings
from backend.app.db.repository import PostgresRepository


def main() -> None:
    parser = argparse.ArgumentParser(description="Export CSV pour Power BI (Personne 1)")
    parser.add_argument("--machine-id", default=None, help="Filtrer sur une machine (ex: MP-01)")
    parser.add_argument(
        "--output",
        default=str(PROJECT_ROOT / "powerbi" / "export_measurements.csv"),
        help="Chemin du fichier CSV généré",
    )
    args = parser.parse_args()

    settings = load_settings()
    repo = PostgresRepository(settings)
    rows = repo.export_powerbi_rows(machine_id=args.machine_id)

    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = [
        "measurement_id",
        "machine_id",
        "machine_name",
        "measured_at_utc",
        "received_at_utc",
        "temperature_c",
        "temperature_unit",
        "vibration_rms_g",
        "vibration_unit",
        "vibration_method",
        "status",
        "simulated",
        "origin_label",
        "alert_id",
        "alert_level",
        "alert_condition_status",
        "alert_ack_status",
        "alert_reason",
        "odoo_request_id",
    ]
    with out_path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        for row in rows:
            measured_at = row.get("measured_at_utc")
            received_at = row.get("received_at_utc")
            if measured_at and measured_at.tzinfo is not None:
                measured_at = measured_at.astimezone(timezone.utc)
            if received_at and received_at.tzinfo is not None:
                received_at = received_at.astimezone(timezone.utc)
            writer.writerow(
                {
                    "measurement_id": row["measurement_id"],
                    "machine_id": row["machine_id"],
                    "machine_name": row.get("machine_name", ""),
                    "measured_at_utc": measured_at.strftime("%Y-%m-%dT%H:%M:%SZ") if measured_at else "",
                    "received_at_utc": received_at.strftime("%Y-%m-%dT%H:%M:%SZ") if received_at else "",
                    "temperature_c": row["temperature_c"],
                    "temperature_unit": row.get("temperature_unit", "C"),
                    "vibration_rms_g": row["vibration_rms_g"],
                    "vibration_unit": row.get("vibration_unit", "g"),
                    "vibration_method": row.get("vibration_method", "rms"),
                    "status": row["status"],
                    "simulated": str(bool(row["simulated"])).lower(),
                    "origin_label": row.get("origin_label", "simulee" if row["simulated"] else "reelle"),
                    "alert_id": row.get("alert_id") or "",
                    "alert_level": row.get("alert_level") or "",
                    "alert_condition_status": row.get("alert_condition_status") or "",
                    "alert_ack_status": row.get("alert_ack_status") or "",
                    "alert_reason": row.get("alert_reason") or "",
                    "odoo_request_id": row["odoo_request_id"] if row.get("odoo_request_id") is not None else "",
                }
            )

    print(f"Export Power BI écrit ({len(rows)} lignes) : {out_path}")


if __name__ == "__main__":
    main()

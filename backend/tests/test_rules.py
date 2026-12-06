"""Tests de bout en bout des 10 scénarios métier (règles, alertes, hors-ligne, acquittement, BI)."""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

from backend.app.services.ingestion import IngestionService
from backend.app.services.rules import Thresholds, evaluate_measurement_status


def _msg(meas_id: str, ts: datetime, temp: float, vib: float, simulated: bool = True) -> str:
    return json.dumps(
        {
            "measurement_id": meas_id,
            "machine_id": "MP-01",
            "timestamp": ts.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "temperature_c": temp,
            "vibration_rms_g": vib,
            "simulated": simulated,
        }
    )


def test_critical_overrides_warning_when_both_thresholds_crossed():
    thresholds = Thresholds()
    res = evaluate_measurement_status(65.0, 0.55, thresholds)
    assert res.status == "critical"


def test_full_e2e_scenarios_1_to_10(test_settings, repo):
    ingestion = IngestionService(test_settings, repo)
    t0 = datetime(2026, 12, 6, 12, 0, 0, tzinfo=timezone.utc)

    # État initial : jamais 'normal' par défaut
    assert repo.get_machine("MP-01")["status"] == "offline"

    # Scénario 1 : Normal (45 °C ; 0.10 g)
    out1 = ingestion.handle_mqtt_message("usine/mp01/capteurs", _msg("m-1", t0, 45.0, 0.10), now=t0)
    assert out1 is not None and out1.computed_status == "normal"
    assert out1.opened_alert is None
    assert repo.get_machine("MP-01")["status"] == "normal"
    assert len(repo.odoo_outbox) == 0

    # Scénario 2 : Avertissement (65 °C ; 0.10 g)
    t1 = t0 + timedelta(seconds=5)
    out2 = ingestion.handle_mqtt_message("usine/mp01/capteurs", _msg("m-2", t1, 65.0, 0.10), now=t1)
    assert out2.computed_status == "warning"
    assert out2.opened_alert["level"] == "warning"
    assert len(repo.odoo_outbox) == 0

    # Scénario 3 : Critique (75 °C ; 0.10 g) -> clôture warning, ouvre critical, file Odoo
    t2 = t0 + timedelta(seconds=10)
    out3 = ingestion.handle_mqtt_message("usine/mp01/capteurs", _msg("m-3", t2, 75.0, 0.10), now=t2)
    assert out3.computed_status == "critical"
    assert out3.opened_alert["level"] == "critical"
    assert out2.opened_alert["alert_id"] in out3.resolved_alert_ids
    assert len(repo.odoo_outbox) == 1
    crit_alert_id = out3.opened_alert["alert_id"]

    # Scénario 4 : Répétition critique + doublon QoS 1 -> pas de nouvelle alerte, pas de doublon Odoo
    t3 = t0 + timedelta(seconds=15)
    out4 = ingestion.handle_mqtt_message("usine/mp01/capteurs", _msg("m-4", t3, 78.0, 0.12), now=t3)
    assert out4.computed_status == "critical"
    assert out4.opened_alert is None
    assert len(repo.odoo_outbox) == 1

    dup = ingestion.handle_mqtt_message("usine/mp01/capteurs", _msg("m-4", t3, 78.0, 0.12), now=t3)
    assert dup.duplicate is True
    assert len(repo.measurements) == 4

    # Scénario 9 (avant retour normal) : Acquittement ne résout pas la panne !
    acked = repo.acknowledge_alert(crit_alert_id, username="operator", note="En cours", now=t3)
    assert acked["ack_status"] == "acknowledged"
    assert acked["condition_status"] == "active"
    assert repo.get_machine("MP-01")["status"] == "critical"

    # Scénario 5 : Retour normal (45 °C ; 0.10 g) -> condition clôturée, historique conservé
    t4 = t0 + timedelta(seconds=20)
    out5 = ingestion.handle_mqtt_message("usine/mp01/capteurs", _msg("m-5", t4, 45.0, 0.10), now=t4)
    assert out5.computed_status == "normal"
    assert crit_alert_id in out5.resolved_alert_ids
    saved_alert = repo.get_alert(crit_alert_id)
    assert saved_alert["condition_status"] == "resolved"
    assert saved_alert["ack_status"] == "acknowledged"

    # Scénario 6 : Vibration critique (45 °C ; 0.55 g) -> nouvel épisode critique + nouvelle entrée Odoo
    t5 = t0 + timedelta(seconds=25)
    out6 = ingestion.handle_mqtt_message("usine/mp01/capteurs", _msg("m-6", t5, 45.0, 0.55), now=t5)
    assert out6.computed_status == "critical"
    assert out6.opened_alert["alert_id"] != crit_alert_id
    assert len(repo.odoo_outbox) == 2

    # Scénario 7 : Perte de données > 30 s -> hors ligne (jamais normal)
    t6 = t5 + timedelta(seconds=35)
    offline_transitions = repo.check_offline_machines(now=t6)
    assert len(offline_transitions) == 1
    assert repo.get_machine("MP-01")["status"] == "offline"
    assert repo.get_machine("MP-01")["data_quality"] == "stale"

    # Scénario 8 : JSON malformé puis reprise valide -> erreur journalisée, machine reste non-normale, service continue
    t7 = t6 + timedelta(seconds=5)
    bad = ingestion.handle_mqtt_message("usine/mp01/capteurs", b"{corrompu", now=t7)
    assert bad is None
    assert len(repo.ingestion_errors) == 1
    assert repo.get_machine("MP-01")["status"] == "offline"

    t8 = t7 + timedelta(seconds=2)
    recovered = ingestion.handle_mqtt_message("usine/mp01/capteurs", _msg("m-7", t8, 45.0, 0.10), now=t8)
    assert recovered is not None and recovered.computed_status == "normal"
    assert repo.get_machine("MP-01")["status"] == "normal"

    # Scénario 10 : Export Power BI cohérent
    pbi_rows = repo.export_powerbi_rows(machine_id="MP-01")
    assert len(pbi_rows) == 7
    assert {r["measurement_id"] for r in pbi_rows} == {"m-1", "m-2", "m-3", "m-4", "m-5", "m-6", "m-7"}

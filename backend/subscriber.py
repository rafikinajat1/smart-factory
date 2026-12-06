import json
import math
import os
from datetime import datetime, timezone
from pathlib import Path

import paho.mqtt.client as mqtt
import psycopg
from dotenv import load_dotenv

# Charger le fichier .env situé à la racine du projet.
project_root = Path(__file__).resolve().parent.parent
load_dotenv(project_root / ".env")

DB_CONFIG = {
    "host": "127.0.0.1",
    "connect_timeout": 5,
    "port": os.getenv("POSTGRES_PORT", "5433"),
    "dbname": os.getenv("POSTGRES_DB", "smartfactory"),
    "user": os.getenv("POSTGRES_USER", "smartfactory"),
    "password": os.getenv("POSTGRES_PASSWORD"),
}

TOPIC = "usine/mp01/capteurs"


def prepare_database():
    """Créer les tables nécessaires si elles n'existent pas encore."""
    with psycopg.connect(**DB_CONFIG) as conn:
        with conn.cursor() as cur:
            cur.execute("""
                CREATE TABLE IF NOT EXISTS measurements (
                    measurement_id TEXT PRIMARY KEY,
                    machine_id TEXT NOT NULL,
                    measured_at TIMESTAMPTZ NOT NULL,
                    temperature_c DOUBLE PRECISION NOT NULL,
                    vibration_rms_g DOUBLE PRECISION NOT NULL,
                    simulated BOOLEAN NOT NULL
                )
            """)

            cur.execute("""
                CREATE TABLE IF NOT EXISTS alerts (
                    id BIGSERIAL PRIMARY KEY,
                    machine_id TEXT NOT NULL,
                    level TEXT NOT NULL,
                    started_at TIMESTAMPTZ NOT NULL,
                    closed_at TIMESTAMPTZ,
                    temperature_c DOUBLE PRECISION NOT NULL,
                    vibration_rms_g DOUBLE PRECISION NOT NULL
                )
            """)

    print("Tables measurements et alerts prêtes.", flush=True)


def validate_message(payload):
    """Vérifier les champs nécessaires avant l'enregistrement."""
    data = json.loads(payload)

    if not isinstance(data, dict):
        raise ValueError("Le message doit être un objet JSON.")

    if not isinstance(data.get("measurement_id"), str) or not data["measurement_id"].strip():
        raise ValueError("Identifiant de mesure invalide.")

    if data.get("machine_id") != "MP-01":
        raise ValueError("Machine inconnue.")

    timestamp = datetime.fromisoformat(data["timestamp"].replace("Z", "+00:00"))
    if timestamp.tzinfo is None or timestamp.utcoffset() is None:
        raise ValueError("La date doit préciser son fuseau horaire.")

    for field in ("temperature_c", "vibration_rms_g"):
        value = data.get(field)
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
            raise ValueError(f"Valeur invalide : {field}")

    if data["vibration_rms_g"] < 0:
        raise ValueError("La vibration ne peut pas être négative.")

    if not isinstance(data.get("simulated"), bool):
        raise ValueError("Le champ simulated doit être vrai ou faux.")

    data["timestamp"] = timestamp.astimezone(timezone.utc)
    return data

def calculate_status(temperature, vibration):
    if temperature >= 70 or vibration >= 0.50:
        return "critical"

    if temperature >= 60 or vibration >= 0.30:
        return "warning"

    return "normal"

def update_alert(cur, data):
    """Gérer l'alerte ouverte pour une machine."""
    status = calculate_status(
        data["temperature_c"],
        data["vibration_rms_g"],
    )

    cur.execute("""
        SELECT id, level
        FROM alerts
        WHERE machine_id = %s AND closed_at IS NULL
        ORDER BY id DESC
        LIMIT 1
    """, (data["machine_id"],))

    current_alert = cur.fetchone()

    # Si le niveau ne change pas, garder la même alerte.
    if current_alert and current_alert[1] == status:
        return

    # Fermer l'ancienne alerte si l'état a changé.
    if current_alert:
        cur.execute("""
            UPDATE alerts
            SET closed_at = %s
            WHERE id = %s
        """, (data["timestamp"], current_alert[0]))

    # Ouvrir une alerte pour warning ou critical.
    if status in ("warning", "critical"):
        cur.execute("""
            INSERT INTO alerts
                (machine_id, level, started_at,
                 temperature_c, vibration_rms_g)
            VALUES (%s, %s, %s, %s, %s)
        """, (
            data["machine_id"],
            status,
            data["timestamp"],
            data["temperature_c"],
            data["vibration_rms_g"],
        ))
def on_connect(client, userdata, flags, reason_code, properties):
    if reason_code.is_failure:
        print(f"Connexion MQTT refusée : {reason_code}", flush=True)
        return

    client.subscribe(TOPIC, qos=1)
    print(f"Connecté à MQTT. Écoute de : {TOPIC}", flush=True)


def on_message(client, userdata, message):
    try:
        data = validate_message(message.payload.decode("utf-8"))

        with psycopg.connect(**DB_CONFIG) as conn:
            with conn.cursor() as cur:
                cur.execute("""
                    INSERT INTO measurements
                        (measurement_id, machine_id, measured_at,
                         temperature_c, vibration_rms_g, simulated)
                    VALUES (%s, %s, %s, %s, %s, %s)
                    ON CONFLICT (measurement_id) DO NOTHING
                """, (
                    data["measurement_id"],
                    data["machine_id"],
                    data["timestamp"],
                    data["temperature_c"],
                    data["vibration_rms_g"],
                    data["simulated"],
                ))
                inserted = cur.rowcount
                if inserted:
                    update_alert(cur, data)

        if inserted:
            status = calculate_status(
                data["temperature_c"],
                data["vibration_rms_g"],
            )
            print(
                f"Mesure enregistrée : {data['temperature_c']} °C | "
                f"{data['vibration_rms_g']} g | État : {status}",
                flush=True,
            )
        else:
            print("Mesure déjà reçue : doublon ignoré.", flush=True)

    except (ValueError, KeyError, TypeError, UnicodeDecodeError) as exc:
        print(f"Message invalide : {exc}", flush=True)
    except psycopg.Error as exc:
        print(f"Erreur PostgreSQL : {exc}", flush=True)


if __name__ == "__main__":
    if not DB_CONFIG["password"]:
        raise SystemExit("Mot de passe PostgreSQL absent du fichier .env.")

    prepare_database()

    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
    client.on_connect = on_connect
    client.on_message = on_message
    client.connect("localhost", 1883, keepalive=60)

    try:
        client.loop_forever()
    except KeyboardInterrupt:
        print("\nBackend arrêté.", flush=True)
    finally:
        client.disconnect()
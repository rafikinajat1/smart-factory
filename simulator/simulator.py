"""Simulateur pédagogique MQTT pour MP-01 ; les valeurs ne proviennent pas de capteurs."""
import argparse
import itertools
import json
import time
import uuid
from datetime import datetime, timezone

SCENARIOS = {
    "normal": (45.0, 0.10),
    "warning": (65.0, 0.10),
    "critical": (75.0, 0.10),
    "vibration": (45.0, 0.55),
}


def make_measurement(mode):
    temperature, vibration = SCENARIOS[mode]
    return {
        "measurement_id": str(uuid.uuid4()),
        "machine_id": "MP-01",
        "timestamp": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "temperature_c": temperature,
        "vibration_rms_g": vibration,
        "simulated": True,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=[*SCENARIOS, "cycle"], default="cycle")
    parser.add_argument("--host", default="localhost")
    parser.add_argument("--port", type=int, default=1883)
    parser.add_argument("--topic", default="usine/mp01/capteurs")
    parser.add_argument("--interval", type=float, default=5)
    args = parser.parse_args()
    if args.interval <= 0:
        parser.error("--interval doit être positif")
    import paho.mqtt.client as mqtt
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
    try:
        client.connect(args.host, args.port, keepalive=60)
        client.loop_start()
        modes = itertools.cycle(["normal", "warning", "critical", "vibration"]) if args.mode == "cycle" else itertools.repeat(args.mode)
        for mode in modes:
            message = json.dumps(make_measurement(mode), ensure_ascii=False)
            result = client.publish(args.topic, message, qos=1)
            result.wait_for_publish(timeout=5)
            if not result.is_published():
                raise RuntimeError("Publication MQTT non confirmée")
            print(f"{mode}: {message}", flush=True)
            time.sleep(args.interval)
    except KeyboardInterrupt:
        print("\nSimulateur arrêté.")
    except (OSError, RuntimeError) as exc:
        print(f"Erreur MQTT : {exc}")
        raise SystemExit(1) from exc
    finally:
        client.loop_stop()
        client.disconnect()


if __name__ == "__main__":
    main()

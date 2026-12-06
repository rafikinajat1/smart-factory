"""Serveur local du simulateur visuel MP-01."""
import json
import math
import uuid
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import paho.mqtt.client as mqtt

ADRESSE = "127.0.0.1"
PORT = 8765
ORIGINE = f"http://{ADRESSE}:{PORT}"
PAGE = Path(__file__).with_name("simulateur-visuel.html")
TOPIC = "usine/mp01/capteurs"


class ServeurSimulateur(BaseHTTPRequestHandler):
    def envoyer_json(self, code, contenu):
        data = json.dumps(contenu).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.headers.get("Host") != f"{ADRESSE}:{PORT}":
            self.send_error(403)
            return

        if self.path != "/":
            self.send_error(404)
            return

        try:
            page = PAGE.read_bytes()
        except OSError:
            self.send_error(500, "Page HTML introuvable")
            return

        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(page)))
        self.end_headers()
        self.wfile.write(page)

    def do_POST(self):
        # N'accepter que les requêtes venant de cette page locale.
        if (
            self.path != "/api/mesure"
            or self.headers.get("Host") != f"{ADRESSE}:{PORT}"
            or self.headers.get("Origin") != ORIGINE
            or self.headers.get_content_type() != "application/json"
        ):
            self.send_error(403)
            return

        try:
            taille = int(self.headers.get("Content-Length", "0"))
            if taille <= 0 or taille > 1024:
                raise ValueError("Taille du message invalide")

            valeurs = json.loads(self.rfile.read(taille))
            temperature = valeurs["temperature_c"]
            vibration = valeurs["vibration_rms_g"]

            for valeur in (temperature, vibration):
                if type(valeur) not in (int, float) or not math.isfinite(valeur):
                    raise ValueError("Les valeurs doivent être des nombres finis")

            if not (0 <= temperature <= 100 and 0 <= vibration <= 1):
                raise ValueError("Valeurs hors des limites de la maquette")

        except (ValueError, KeyError, TypeError, json.JSONDecodeError):
            self.envoyer_json(400, {"message": "Valeurs invalides"})
            return

        mesure = {
            "measurement_id": str(uuid.uuid4()),
            "machine_id": "MP-01",
            "timestamp": datetime.now(timezone.utc).isoformat(
                timespec="seconds"
            ).replace("+00:00", "Z"),
            "temperature_c": temperature,
            "vibration_rms_g": vibration,
            "simulated": True,
        }

        client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
        try:
            client.connect("127.0.0.1", 1883, keepalive=60)
            client.loop_start()
            resultat = client.publish(TOPIC, json.dumps(mesure), qos=1)
            resultat.wait_for_publish(timeout=5)
            if not resultat.is_published():
                raise RuntimeError("Publication non confirmée")
        except (OSError, RuntimeError, ValueError):
            self.envoyer_json(500, {"message": "Erreur de publication MQTT"})
            return
        finally:
            client.loop_stop()
            client.disconnect()

        self.envoyer_json(200, {"message": "Mesure envoyée à Mosquitto"})


if __name__ == "__main__":
    serveur = HTTPServer((ADRESSE, PORT), ServeurSimulateur)
    print(f"Simulateur disponible sur {ORIGINE}")
    print("Ctrl+C pour arrêter.")
    try:
        serveur.serve_forever()
    except KeyboardInterrupt:
        print("\nServeur arrêté.")
    finally:
        serveur.server_close()
"""Consommateur MQTT résilient avec surveillance hors-ligne et relance Odoo."""
from __future__ import annotations

import logging
import threading
from datetime import datetime, timezone

import paho.mqtt.client as mqtt

from backend.app.config import Settings
from backend.app.db.repository import BackendRepository
from backend.app.services.ingestion import IngestionService
from backend.app.services.odoo_sync import OdooSyncService

logger = logging.getLogger(__name__)


class MqttConsumerRunner:
    def __init__(
        self,
        settings: Settings,
        repo: BackendRepository,
        ingestion: IngestionService,
        odoo_sync: OdooSyncService | None = None,
        *,
        watchdog_interval_seconds: float = 5.0,
    ) -> None:
        self.settings = settings
        self.repo = repo
        self.ingestion = ingestion
        self.odoo_sync = odoo_sync
        self.watchdog_interval_seconds = watchdog_interval_seconds

        self.connected = False
        self.last_connect_at: datetime | None = None
        self.last_disconnect_at: datetime | None = None
        self.last_message_at: datetime | None = None

        self._stop_event = threading.Event()
        self._watchdog_thread: threading.Thread | None = None
        self._client = mqtt.Client(
            mqtt.CallbackAPIVersion.VERSION2,
            client_id=settings.mqtt_client_id,
            clean_session=True,
        )
        self._client.reconnect_delay_set(min_delay=1, max_delay=30)
        self._client.on_connect = self._on_connect
        self._client.on_disconnect = self._on_disconnect
        self._client.on_message = self._on_message

    def _on_connect(self, client, userdata, flags, reason_code, properties) -> None:
        if reason_code.is_failure:
            self.connected = False
            logger.error("Connexion MQTT refusée : %s", reason_code)
            return
        self.connected = True
        self.last_connect_at = datetime.now(timezone.utc)
        client.subscribe(self.settings.mqtt_topic, qos=1)
        logger.info(
            "Connecté au broker MQTT %s:%s — abonné à %s",
            self.settings.mqtt_host,
            self.settings.mqtt_port,
            self.settings.mqtt_topic,
        )

    def _on_disconnect(self, client, userdata, disconnect_flags, reason_code, properties) -> None:
        self.connected = False
        self.last_disconnect_at = datetime.now(timezone.utc)
        if not self._stop_event.is_set():
            logger.warning("Déconnexion MQTT (%s) : reconnexion automatique en cours...", reason_code)

    def _on_message(self, client, userdata, message) -> None:
        now = datetime.now(timezone.utc)
        self.last_message_at = now
        try:
            outcome = self.ingestion.handle_mqtt_message(
                message.topic,
                message.payload,
                now=now,
            )
            if outcome and outcome.queued_odoo_alert_id and self.odoo_sync is not None:
                self.odoo_sync.process_pending_outbox(now=now, limit=5)
        except Exception as exc:
            logger.exception("Erreur inattendue lors du traitement du message MQTT : %s", exc)

    def _watchdog_loop(self) -> None:
        while not self._stop_event.wait(self.watchdog_interval_seconds):
            now = datetime.now(timezone.utc)
            try:
                offline_list = self.repo.check_offline_machines(now=now)
                for item in offline_list:
                    logger.warning(
                        "Machine passée hors ligne : %s (%s)",
                        item["machine_id"],
                        item["reason"],
                    )
            except Exception as exc:
                logger.exception("Erreur watchdog hors-ligne : %s", exc)

            if self.odoo_sync is not None and self.settings.odoo_enabled:
                try:
                    self.odoo_sync.process_pending_outbox(now=now, limit=10)
                except Exception as exc:
                    logger.exception("Erreur boucle de relance Odoo : %s", exc)

    def start(self) -> None:
        self._stop_event.clear()
        self._client.connect_async(
            self.settings.mqtt_host,
            self.settings.mqtt_port,
            keepalive=self.settings.mqtt_keepalive,
        )
        self._client.loop_start()
        self._watchdog_thread = threading.Thread(
            target=self._watchdog_loop,
            name="smartfactory-watchdog",
            daemon=True,
        )
        self._watchdog_thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        try:
            self._client.disconnect()
        except Exception:
            pass
        self._client.loop_stop()
        if self._watchdog_thread is not None:
            self._watchdog_thread.join(timeout=3)

    def run_forever(self) -> None:
        self.start()
        try:
            while not self._stop_event.wait(1.0):
                pass
        except KeyboardInterrupt:
            logger.info("Arrêt demandé par l'utilisateur.")
        finally:
            self.stop()

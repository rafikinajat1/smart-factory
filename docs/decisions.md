# Décisions à valider

Propositions à discuter en équipe et à faire valider par l'encadrant :

- [ ] Machine X : motopompe MP-01, représentée par une maquette basse tension.
- [ ] ESP32, sonde DS18B20 et accéléromètre ADXL345 ; commencer par un simulateur.
- [ ] Un message MQTT toutes les 5 secondes ; absence de mesure valide pendant 30 secondes = hors ligne.
- [ ] Seuils de démonstration : avertissement ≥ 60 °C ou ≥ 0,30 g ; critique ≥ 70 °C ou ≥ 0,50 g. Ce ne sont pas des seuils de sécurité industriels.
- [ ] Backend Python/FastAPI, PostgreSQL ; web React ; mobile Expo ou autre solution acceptée.
- [ ] Odoo et version réellement disponibles ; méthode d'intégration, droits et accès API à vérifier.
- [ ] Power BI : source de données et fréquence de rafraîchissement.
- [ ] Besoin réel d'une application mobile dédiée et de notifications push.
- [ ] Répartition de Power BI : P1 proposée ici, P3 en soutien.

L'ADXL345 mesure une accélération en g, non une vitesse en mm/s. La méthode de calcul RMS, fenêtre, axes, fréquence d'échantillonnage et filtrage restent à définir et valider avant toute mesure réelle.

# Matériel proposé — à valider avec l'encadrant

- Maquette moteur 12 V CC, support et variateur PWM adapté au courant et à l'alimentation ; elle représente la motopompe MP-01.
- ESP32 DevKit V1 ; DS18B20 et résistance 4,7 kΩ ; ADXL345 ; fils, câble USB et support rigide.
- Envisager un disque déséquilibré seulement avec un dispositif protégé et sous supervision ; aucune manipulation de pièce en rotation. Faire valider la sécurité et le montage avant tout essai.
- L'ESP32 mesure seulement : il ne commande pas le moteur. Garder la partie maquette en basse tension ; ne pas manipuler le 230 V.

## Broches proposées, à confirmer selon les modules

DS18B20 : 3,3 V, GND, DATA sur GPIO 4 et résistance 4,7 kΩ entre DATA et 3,3 V. Vérifier le brochage du modèle réel plutôt que les couleurs seules.

ADXL345 : alimentation conforme au module, GND, SDA GPIO 21, SCL GPIO 22. Vérifier la compatibilité logique 3,3 V. Fixer rigidement le capteur et définir la mesure avant de fixer des seuils.

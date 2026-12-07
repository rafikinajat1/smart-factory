# Mobile — Personne 3

Application **Expo / React Native** (Android et iOS) pour consulter MP-01 : état, historique, alertes, acquittement.
Même logique et mêmes règles que `web/` : **aucun état n'est recalculé**, tout vient de l'API.

> **À valider avec l'encadrant** (guide, §09) : une application mobile dédiée est-elle obligatoire, ou une application web installable (PWA) est-elle acceptée ?
> Les notifications push sont-elles exigées ? Cette version **n'inclut pas** de push (voir plus bas).

## Lancer

Prérequis : Node 20+, application **Expo Go** sur le téléphone (ou un émulateur Android/iOS). Téléphone et PC sur le **même réseau**.

```bash
cd mobile
npm install
        # aligne les versions sur le SDK Expo installé (package.json cible le SDK 52)
cp .env.example .env          # facultatif : EXPO_PUBLIC_API_URL
npx expo start                # scanner le QR code avec Expo Go
npm test                      # tests Node des modules partagés (client API, formats, mock, URL)
```

### Adresse du serveur : `localhost` ne marche pas sur un téléphone

| Situation | Adresse à saisir sur l'écran de connexion |
| --- | --- |
| Téléphone réel, même Wi-Fi | `http://IP_DU_PC:8000` (ex. `http://192.168.1.20:8000`) |
| Émulateur Android | `http://10.0.2.2:8000` |
| Simulateur iOS | `http://127.0.0.1:8000` |

À demander à **P2** : (1) l'IP/URL réelle ; (2) que le backend écoute sur une interface joignable (`API_HOST`, et le port publié par Docker — par défaut tout est lié à `127.0.0.1`, donc injoignable depuis un téléphone) ;
(3) l'ouverture du pare-feu du PC sur le port 8000. **Ne pas exposer** le broker MQTT ni PostgreSQL. L'application avertit si l'adresse est `localhost` ou en `http` non chiffré (acceptable en réseau de laboratoire uniquement).
Android autorise le HTTP en clair dans Expo Go ; pour un build autonome il faudra HTTPS ou une configuration dédiée.

## Écrans

| Onglet | Contenu |
| --- | --- |
| Supervision | liste/sélecteur machine (`GET /api/machines`), état + raison, qualité des données, **Simulée/Réelle**, température (°C) et vibration (g) avec jauges, heure, ancienneté, alertes actives, tirer pour actualiser, actualisation auto 5 s (en pause en arrière-plan) |
| Historique | période, origine, aperçu graphique des tendances, liste paginée (« Charger plus », 50 par page) avec état de chaque mesure |
| Alertes | filtres condition / niveau / acquittement ; niveau, raison, dates ; détail ; acquittement avec note (rôles operator/admin) ; pastille du nombre d'alertes actives |
| Compte | utilisateur, rôle, serveur, expiration, déconnexion, état notifications, scénarios de démonstration |

Cas gérés : absence de réseau / serveur injoignable / délai dépassé, **session expirée (401)** → retour à la connexion avec message, 403 (lecture seule), erreur serveur, chargement, absence de données, alerte hors ligne.
Les demandes Odoo ne sont affichées que si l'API fournit `odoo_request_id`.

## Session et sécurité

- Jeton stocké avec **expo-secure-store** (Keychain iOS / Keystore Android) ; aucun mot de passe stocké ; déconnexion automatique à l'expiration.
- Aucun mot de passe partagé, clé API ou secret JWT dans l'application. La session de démonstration n'est jamais enregistrée.
- Pas de capture d'écran contenant l'adresse interne ou un jeton.

## Notifications push — état honnête

**Non implémentées.** Une alerte affichée dans l'application n'est pas une notification push. Si elles sont exigées, à définir avec P2 :
service d'envoi (Expo Push / FCM / APNs), enregistrement des **jetons d'appareil** (nouvelle route côté API), permissions utilisateur, **déduplication** (une notification par épisode d'alerte, pas par mesure),
comportement en arrière-plan, et test sur **téléphone réel** (les push ne fonctionnent pas sur simulateur iOS). Ne pas annoncer les push comme terminées avant ce test.

## Mode démonstration

« Ouvrir la démonstration » sur l'écran de connexion : données **fictives** (bandeau jaune), scénarios normal / avertissement / critique / vibration / hors ligne / vide / erreurs, depuis l'onglet Réglages.

## Modules partagés avec le web

`src/lib/{api,mock,format,status}.js` sont **la même copie** que `web/src/lib/`. Après toute modification :
```bash
cp web/src/lib/{api,mock,format,status}.js mobile/src/lib/
```
Spécifiques au mobile : `session.js` (SecureStore), `url.js`, `config.js`.

## Tests et limites

Vérifié : `npm test` (5 tests Node) ; compilation complète du code (bundle de contrôle) sans erreur.
**Non vérifié** : exécution sur téléphone ou émulateur, API réelle de P2, push. Aucune capture n'est fournie : à réaliser sur appareil, **anonymisées**.

| Test | Appareil / OS | Fait par / date | Résultat | Preuve |
| --- | --- | --- | --- | --- |
| Connexion + session expirée | | | | |
| Normal / critique / hors ligne sur API réelle | | | | |
| Acquittement operator, 403 viewer | | | | |
| Perte réseau puis reprise | | | | |
| Même mesure : API = web = mobile = CSV | | | | |

Versions : Expo SDK 52, React Native 0.76, React 18.3 (relancer `npx expo install --fix` si Expo Go est plus récent).

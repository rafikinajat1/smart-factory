# Web — Personne 3

Application de supervision de la motopompe **MP-01** : état en direct, historique avec graphiques, alertes avec acquittement.
React 18 + Vite 5. Aucune bibliothèque de graphiques : les courbes sont en SVG.

**Principe central** : l'application **n'invente aucun état**. `normal / warning / critical / offline` viennent de l'API ; les seuils affichés
sur les jauges et courbes sont ceux renvoyés par `GET /api/machines/{id}/latest` (`thresholds`). `offline` n'est jamais présenté comme normal.

## Lancer

Prérequis : Node 20+ (testé avec Node 22), backend de P2 démarré pour utiliser l'API réelle.

```bash
cd web
cp .env.example .env.local      # sur un nouveau clone uniquement ; ne pas écraser un fichier existant
npm install
npm run dev                     # http://localhost:5173  (origine déjà autorisée dans CORS_ORIGINS)
npm test                        # 30 tests (client API, formats, écrans)
npm run build                   # production -> dist/
```

| Variable (`.env.local`) | Rôle | Défaut |
| --- | --- | --- |
| `VITE_API_URL` | Adresse du backend, **sans** `/api` | `http://127.0.0.1:8000` |
| `VITE_REFRESH_SECONDS` | Actualisation de la vue machine | `5` |
| `VITE_ENABLE_DEMO` | Affiche le mode démonstration | `true` |

Aucun secret dans `.env.local` : une application web est un client public, tout ce qu'elle contient est lisible par l'utilisateur.

## Écrans

| Écran | Contenu | Routes API |
| --- | --- | --- |
| Connexion | identifiant / mot de passe, messages d'erreur sans détail technique, mode démo | `POST /api/auth/login` |
| Supervision | sélecteur machine, nom, état, raison, qualité des données, température (°C) et vibration RMS (g) avec jauges, date/heure, ancienneté, marqueur **Simulée/Réelle**, alertes actives, dernière erreur d'ingestion ; rafraîchi toutes les 5 s | `GET /api/machines`, `GET /api/machines/MP-01/latest` |
| Historique | période (15 min → tout, ou personnalisée), origine simulée/réelle, lignes par page, 2 graphiques SVG (seuils, coupure en cas de perte de communication, lecture au survol), tableau, pagination `limit/offset` | `GET /api/machines/MP-01/measurements` |
| Alertes | filtres condition / niveau / acquittement, niveau, raison, dates, `active/resolved`, `acknowledged/unacknowledged`, détail, acquittement avec note (operator, admin), n° Odoo si fourni par l'API | `GET /api/alerts`, `PATCH /api/alerts/{id}/ack` |

Vocabulaire : **Acquittée = vue**, pas réparée. **Résolue** = la condition mesurée est revenue à la normale. Acquitter ne change ni `condition_status` ni l'état machine.

## Sécurité et session

- Jeton Bearer gardé dans **`sessionStorage`** (effacé à la fermeture de l'onglet), jamais dans `localStorage`, le code, l'URL ou les journaux.
- Déconnexion automatique à l'expiration (`expires_in_minutes`) et dès qu'une route renvoie **401** ; message « session expirée » sur l'écran de connexion.
- **403** : « droits insuffisants » (aucun détail serveur affiché). **404**, **400/422**, **5xx**, réseau coupé et délai dépassé (10 s) ont chacun un message.
- Les mots de passe ne sont ni stockés ni pré-remplis. Le mode démonstration n'utilise aucun mot de passe réel.
- Ne jamais copier de capture contenant un jeton (Swagger *Curl/Authorization*, onglet Réseau).

## Mode démonstration (API indisponible)

Bouton « Ouvrir la démonstration » sur l'écran de connexion. Bandeau jaune **DONNÉES FICTIVES** permanent + sélecteur de scénario :
normal, avertissement, critique température, critique vibration, **hors ligne**, aucune donnée, serveur injoignable, serveur 500, session expirée.
Rôle *lecteur* : l'acquittement renvoie 403 comme le ferait l'API. Le mock expose la même interface que le client HTTP (`src/lib/api.js`).

## Structure

```
web/src/
  lib/api.js      client HTTP + erreurs typées       lib/mock.js    client fictif (mêmes méthodes)
  lib/status.js   libellés/couleurs d'états          lib/format.js  unités, dates, durées
  session.jsx     session, déconnexion, choix réel/démo
  pages/          Login · Machine · History · Alerts
  components/     Badges · Gauge · LineChart · States (chargement, vide, erreur, pagination)
  *.test.*        tests (vitest + Testing Library)
```
`lib/api.js`, `status.js`, `format.js` et `mock.js` sont **identiques** à ceux de `mobile/src/lib/` : en modifier un, c'est modifier l'autre (voir mobile/README.md).

## Contrat attendu de P2 — à confirmer avant fusion

- Routes et champs de `docs/api.md` (lus tels quels). `GET /api/machines/MP-01/measurements` : tri attendu **du plus récent au plus ancien** ; l'application inverse pour tracer.
- CORS : ouvrir l'application via **`http://localhost:5173`** (origine présente dans `CORS_ORIGINS`). Avec `http://127.0.0.1:5173` le navigateur bloquerait les appels : il faudrait que P2 ajoute cette origine. Pour un autre hôte/port, P2 doit mettre à jour `CORS_ORIGINS`.
- Pagination : `limit` max 1000 (mesures) et 500 (alertes). Les graphiques montrent la **page affichée**, ce qui est écrit sous les courbes.
- Les demandes Odoo ne s'affichent que si `odoo_request_id` n'est pas nul.

## Tests réalisés

Plan de tests commun : voir le guide §13 (tests 01 à 12). Côté P3, **testé automatiquement sur le mock** : normal, critique, hors ligne (non « normal »), aucune donnée, serveur injoignable, 401 → retour connexion,
acquittement opérateur (reste « Active »), lecture seule viewer, n° Odoo conditionnel, pagination 1–100 / 101–200 sur 240, identifiants refusés, erreurs HTTP 400/403/404/5xx, réseau coupé.
**Non testé** : API réelle de P2, lecteurs d'écran, navigateurs autres que Chromium. À faire : compléter le tableau ci-dessous avec date, personne, résultat et capture **anonymisée**.

| N° | Test | Fait par / date | Résultat | Preuve |
| --- | --- | --- | --- | --- |
| 11 | Même mesure sur API, web, mobile, CSV Power BI | | | |
| 09 | Login incorrect, viewer/operator, acquittement sur API réelle | | | |
| 12 | Perte réseau puis reprise (API réelle) | | | |

## Livraison (branche `feature/p3-web-mobile`)

```bash
git switch -c feature/p3-web-mobile origin/main
git add web/ mobile/
git status && git diff --staged --stat      # vérifier : aucun .env, aucun node_modules
git commit -m "feat(p3): application web et mobile (état, historique, alertes)"
git push -u origin feature/p3-web-mobile    # puis pull request vers main
```
Ne pas modifier `docs/api.md` ni le backend : toute demande de changement de contrat passe par P2.

# Smart Factory — Ajout « KPI maintenance » (Web + Mobile)

Périmètre : Personne 3 (frontend). Seuls `web/` et `mobile/` sont modifiés ;
`backend/`, `esp32/`, `simulator/`, `odoo/`, `powerbi/` et `docs/` sont inchangés.

## Ce qui a été ajouté

Une page **KPI maintenance** (onglet « KPI maintenance » sur le web, « KPI » sur le mobile),
calculée à partir de `GET /api/alerts` (aucun nouvel endpoint, aucun niveau recalculé).

| Indicateur | Calcul |
| --- | --- |
| Disponibilité | 1 − arrêt cumulé / durée de la période (alertes `critical` et `offline`, chevauchements fusionnés) |
| MTBF | (durée de la période − arrêt cumulé) / nombre d'incidents |
| MTTR | moyenne de (`resolved_at` − `started_at`) des alertes résolues |
| MTTA | moyenne de (`acknowledged_at` − `started_at`) des alertes acquittées |
| Taux de résolution | alertes résolues / alertes de la période |
| Taux d'acquittement | alertes acquittées / alertes de la période |

Graphiques : alertes par jour (empilées par niveau), répartition par niveau,
MTTR et MTTA par niveau. Période : 7, 30, 90 jours ou toute la période.
États : chargement, vide, erreur avec « Réessayer ». Aucune valeur n'est inventée :
sans donnée, l'indicateur affiche « — ».

## Fichiers

Web (`web/src/`)
- `lib/kpi.js` (nouveau) — calcul des KPI, fonctions pures
- `lib/kpi.test.js` (nouveau) — 5 tests
- `components/BarChart.jsx` (nouveau) — histogramme SVG, sans dépendance
- `pages/MaintenanceKpi.jsx` (nouveau) — la page
- `App.jsx` (modifié) — onglet + route
- `styles.css` (modifié) — styles ajoutés en fin de fichier
- `screens.test.jsx` (modifié) — 2 tests ajoutés

Mobile (`mobile/`)
- `src/lib/kpi.js` (nouveau) — même module de calcul que le web
- `src/components/BarChart.js` (nouveau) — histogramme en `View` (pas de `react-native-svg`)
- `src/screens/KpiScreen.js` (nouveau) — l'écran
- `App.js` (modifié) — onglet « KPI » ; libellés des onglets réduits (police 11) pour tenir à 6
- `src/lib/lib.test.mjs` (modifié) — 2 tests ajoutés

## Lancer

```bash
# Web
cd web && npm install && npm run dev      # tests : npm test   build : npm run build
# Mobile
cd mobile && npm install && npx expo start   # tests : npm test
```

## Résultats des vérifications

- Web : 37 tests passent, build Vite OK, page vérifiée visuellement en mode démo.
- Mobile : 7 tests passent, syntaxe JSX valide. **Rendu sur appareil non testé**
  (Expo non installé dans l'environnement de travail) : à vérifier avec `npx expo start`.

## Limites et dépendances

- Les KPI sont dérivés de l'historique des alertes ; l'API renvoie au plus 500 alertes
  (un avertissement s'affiche si le total est supérieur).
- L'API ne précise pas l'ordre de tri des alertes : si elles ne sont pas triées de la plus
  récente à la plus ancienne, le plafond de 500 peut tronquer la période → à confirmer avec Personne 2.
- Les séances de maintenance préventive (page Maintenance) sont des données locales de la
  maquette : aucun KPI dessus tant qu'une API n'existe pas (dépendance Personne 2).
- Le texte « Santé des services du backend (GET /api/health) » n'existe pas dans cette
  version du projet : rien à supprimer ici.
- Les fichiers `.env`, `.env.local`, `node_modules`, `dist` et `.expo` ne sont pas inclus
  (secrets / fichiers générés) : gardez vos `.env` locaux.

## Refonte interface (web) — 2026-12-08

- Web : coque avec barre latérale (réductible, tiroir sur mobile), en-tête, thème clair/sombre
  (préférence mémorisée, thème système au premier lancement, pas de flash), connexion refaite
  (afficher/masquer le mot de passe), tableau de bord (5 KPI, courbes température/vibration,
  alertes et mesures récentes), recherche dans les alertes, toasts, page Paramètres.
- Rôles affichés tels que renvoyés par l'API (`viewer`, `operator`, `admin`) ; aucun rôle « Responsable »
  n'est défini dans l'API : à confirmer avec Personne 2.
- Mobile : palette alignée sur le web (thème clair uniquement pour l'instant).
- Tests : `web/src/screens.test.jsx` adapté (la raison d'alerte apparaît aussi dans « Alertes récentes »).
- Vérifié : bundle esbuild OK, rendu Chromium (login, tableau de bord clair/sombre, alertes, menu mobile),
  7 tests mobile OK. Non exécutés ici (pas de réseau pour `npm install`) : `vite build` et `vitest` web.

## Interfaces par rôle (web)

- Viewer : tableau de bord en lecture seule, aucun bouton de traitement.
- Opérateur : « À traiter maintenant » (acquittement direct des alertes actives) + page Opérations (rejets d'ingestion, GET /api/ingestion-errors).
- Administrateur : tout l'opérateur + état des services (GET /api/health) et relance Odoo avec confirmation (POST /api/odoo/retry).
- La hiérarchie viewer < operator < admin vient de docs/api.md ; elle ne sert qu'à l'affichage, le serveur reste juge (403 affichés en toast).

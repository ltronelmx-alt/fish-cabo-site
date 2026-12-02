# Correction de l'audit 360° — Exotic Fish Cabo (1er décembre 2026)

**Où :** branche `fix/audit-360-corrections`, commit 3b68ba8. Staging : https://fix-audit-360-corrections-fish-cabo.small-boat-4235.workers.dev
**Production :** inchangée (d749d85). Rien n'est publié sans le GO du propriétaire.
**Verdict de LA POLICE (contre-audit indépendant du commit 6cb6b54) :** VALIDÉ AVEC RÉSERVES. Les deux P1 sont corrigés, aucune violation P0, P1 ou P2. Les réserves R1, R2, R4 et R5 sont traitées dans le commit 3b68ba8 (R5 = statut corrigé dans ce rapport). R3 et R6 sont des décisions du propriétaire.

## Mesures

| Mesure | Avant (production) | Après (staging) |
|---|---|---|
| PageSpeed mobile, accueil | 89 · LCP 3,3 s | **96 · LCP 2,6 s** · CLS 0 |
| PageSpeed ordinateur, accueil | 100 · LCP 0,8 s | **100 · LCP 0,6 s** |
| PageSpeed accessibilité / bonnes pratiques | 97 / — | 100 / 100 |

Le score PageSpeed SEO du staging (69) est normal : le staging est volontairement en noindex.

**Notes internes**, même grille que l'audit initial. Ce sont des notes de LA POLICE, pas des scores officiels.

| Domaine | Avant | Après |
|---|---|---|
| SEO | 56 | 68 |
| GEO | 51 | 58 |
| Performance mobile | 78 | 82 |
| UX | 75 | 81 |
| Accessibilité | 72 | 86 |
| Conversion | 61 | 65 |
| Crédibilité | 66 | 72 |

L'objectif de 95 n'est pas atteint. Le reste dépend de décisions et d'informations que seul le propriétaire peut fournir (liste plus bas), et d'accès manquants : Search Console, Bing, Cloudflare.

## Tests (aucun test supprimé ni affaibli)

| Suite | Résultat |
|---|---|
| booking | 398/398 |
| booking-ui | 38/38 |
| booking-ux | 31/31 |
| booking-links | 15/15 ordinateur + 15/15 mobile |
| chat | 100/100 |
| chat-assist | 16/16 |
| booking-scroll | 30/30 |
| boat-picker | 56/56 |
| links-b4 | 9/9 |
| report-lock (nouveau) | 17/17 |
| geo-entity (nouveau) | tous OK |
| reviews | 55/56 : l'échec vient du jeu de démo, qui contient des URL example.com ; déjà présent avant |
| catalogue | 11/12 : identique à la référence |
| launch-switch | 1 échec, identique à la référence |
| layout | 279/282 : 3 alertes sur le hero, identiques à la référence (vérifié par LA POLICE) |

Deux changements de test :
- **reviews.mjs :** le test attend maintenant « 5 avis moins les avis exclus par le propriétaire ». Trois contrôles sont ajoutés : aucun avis exclu affiché, aucun avis d'une entreprise affiliée, aucun témoignage en double.
- **booking.mjs :** le titre de /book-now est conservé tel quel (SEO figé).

## Anomalies

| ID | Correction | Statut |
|---|---|---|
| GEO-002 (P1) | « Captain Raul » et « Captain Lalo » remplacés par « Our captain ». La page can-tv-fishing-show-1 n'est pas touchée. | CORRIGÉ |
| CRO-005 (P1) | Avis « Cabo Casita Keeper » retiré de l'affichage. Il est archivé dans reviews.json (`excluded`) et l'original n'est pas touché. | CORRIGÉ |
| CRO-004 | Copie Google de l'avis « 15 ans » retirée. La copie Tripadvisor reste, mot pour mot. | CORRIGÉ |
| POL-002 | docs/CCK-POPUP-PRESERVE.md : popup retirée, ne pas la remettre ; bloc /contact à garder. | CORRIGÉ |
| Verrou des Fishing Logs | Avant, seul Gordo Banks Pangas était bloqué. Maintenant sont bloqués : tous les concurrents et plateformes connus, et tout lien externe hors du site et des profils officiels. Preuve : tests/report-lock.mjs. | CORRIGÉ |
| Fishing Logs en production | 43 journaux, tous en 200 : 0 concurrent, 0 nom de capitaine. Liens externes : uniquement Google, g.page et wa.me. | VÉRIFIÉ |
| SEO-001 | Pages bateaux : environ 200 → 520 à 680 mots, sections H2, FAQ ; 2 → 8 à 14 liens entrants. | PARTIEL : il faut des détails réels par bateau |
| SEO-002 | Nouvelle page /fishing-charter-cost-san-jose-del-cabo, sans prix exacts (« From $350 » / « From $600 » et échelle $–$$$$). | CORRIGÉ |
| SEO-003 / 004 / 005 / 012 / 016 / 017 | Hiérarchie des titres (32 sauts → 1), cannibalisation, /cabo-fishing, ALT, coquilles. | CORRIGÉ |
| SEO-006 | 23 pages tag : noindex, follow. Elles restent en 200. | CORRIGÉ |
| SEO-007 | Vraies dates dans le sitemap. | CORRIGÉ |
| SEO-008 | og:latitude : New York → coordonnées de la marina. | CORRIGÉ |
| SEO-018 | IndexNow : clé et script prêts, à lancer après le déploiement. | PRÊT |
| SEO-019 | 3 images de banque remplacées par de vraies photos du site. | CORRIGÉ |
| SEO-013 | 9 titles font encore plus de 60 caractères (H1 et titles figés). | PARTIEL |
| GEO-004 / 009 / SEO-009 | Nom « Exotic Fish Cabo » unifié (JSON-LD, auteur des journaux, og:site_name) ; FAQPage ; LocalBusiness avec foundingDate 2014. | CORRIGÉ |
| GEO-003 / SEO-011 | Page /about-exotic-fish-cabo créée, sans prénom. | PARTIEL : décision du propriétaire |
| GEO-007 | Page /san-jose-del-cabo-vs-cabo-san-lucas-fishing. | CORRIGÉ |
| GEO-008 | 4 nouvelles réponses directes dans la FAQ. | CORRIGÉ |
| GEO-009 | « required by law » : aucune loi trouvée, reformulé en politique maison pour les tournois. | CORRIGÉ, à valider |
| SEO-010 | Adresse de la marina dans le pied de page (sans téléphone ni email). | CORRIGÉ |
| llms.txt | Ajouté. | CORRIGÉ |
| GEO-010 | Robots IA dans Cloudflare : checklist fournie. | BLOQUÉ (accès) |
| GEO-001 / 005 | Plan de présence externe gratuite : free-presence-plan.md. | BLOQUÉ (propriétaire) |
| PERF-001 | Polices du hero seules préchargées, le reste après l'affichage ; PNG décoratifs en WebP sans perte ; cache /css. | CORRIGÉ : mobile 96 sur PageSpeed (LCP 2,6 s, pour un objectif < 2,5 s) |
| UX-001 | Étape 1 de /book-now visible à l'arrivée de 390 à 1920 px. | PARTIEL : pas sur les téléphones de 320 à 375 px ni en paysage |
| UX-002 | La bulle de chat ne recouvre plus aucun bouton BOOK : 0 chevauchement sur 6 pages × 11 tailles. | CORRIGÉ |
| UX-005 / UX-007 / A11Y-001 / 002 / 004 | Erreurs affichées champ par champ, cibles tactiles de 24 px, contrastes, focus du chat confiné. | CORRIGÉ |
| A11Y-003 | Contraste des boutons verts du chat : changement annulé pour garder le bot à l'identique. | EN ATTENTE du propriétaire |
| CRO-003 | Bloc de réassurance sur /book-now : météo selon les CGV §10, inclus / non inclus, paiement, rendez-vous à 6:30. | CORRIGÉ |
| CRO-006 | « Permis et appât vivant non inclus, payés en cash à la marina » (source : ton modèle de confirmation), sans montants. | PARTIEL : montants = décision |
| CRO-007 / 008 | « Contact for pricing » remplacé par un accès à la réservation ; boutons de réservation dans les contenus. | CORRIGÉ |
| CRO-010 | Page /review (noindex) avec QR code, plus un modèle de message pour demander un avis. | CORRIGÉ (système prêt) |
| CRO-001 / 002 / 009 | Choix déjà faits par le propriétaire. | NON MODIFIÉ (règle) |

## Décisions du propriétaire (n'ont pas bloqué les autres corrections)

1. **Provision de 7,5 % :** elle n'existe nulle part dans ce site. Le site applique +6 % sur l'acompte payé par carte (PayPal inclus), et rien sur Wise ni sur le solde en cash. Faut-il garder ce système ou passer au modèle « provision dans le prix » ?
2. **Prénom du fondateur :** peut-il apparaître sur la page About ? Garder « Captain Loïc » dans le texte de l'image (POL-001) ?
3. **Montants des extras sur le site :** permis 20 $ par personne de plus de 12 ans, appât 20 à 40 $ (montants tirés de ton modèle de confirmation). On les publie ?
4. **Nouvelle formulation des CGV §10** (proposée par l'agent 04) et durée de validité du bon (voucher).
5. **Vert des boutons du chat (A11Y-003) :** garder #25D366, ou passer au vert foncé #0F7D70 (contraste conforme) ?
6. **Distances** (30 km jusqu'à Cabo San Lucas, aéroport à environ 13 km) et **formulation des 20 %** pour l'équipage en tournoi.
7. **Page tag « Rosterfish » :** H1 et canonical corrigés (la page est en noindex).
8. **Détails réels par bateau et notes de sorties**, pour atteindre les objectifs des pages bateaux et des pages espèces.
9. **Accès Search Console / Bing / Cloudflare**, et nombre d'avis Google et Tripadvisor.
10. **Mobile :** photo hero de 800 px pour les téléphones, moins de graisses Barlow dans le hero, faits de /book-now repliés sur les petits téléphones.

## Mise en production (après le GO du propriétaire)

1. Fusionner la PR dans main.
2. Vérifier /deploy-info.json : le commit doit être celui de la PR.
3. Faire les vérifications avec grep sur le site en ligne.
4. Lancer `node scripts/indexnow.mjs`.
5. Retour arrière : revert du merge.

Rapports détaillés : docs/audit-2026-12-01/agent01 à agent04-fixes.md. Preuves : /tmp/audit/fix-0N/ et /tmp/audit/police-2/.

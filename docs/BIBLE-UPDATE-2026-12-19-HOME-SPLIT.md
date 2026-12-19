# BIBLE MAÎTRE EXOTIC · MISE À JOUR DU 19 DÉCEMBRE 2026 · ACCUEIL EN DEUX PAGES

Complément de la Bible Maître EXOTIC. Ne supprime ni ne modifie aucune décision antérieure. Exception unique au gel
accordée par le propriétaire le 19/12/2026 ; le gel définitif reprend immédiatement après cette intervention.

## 1. Décision du propriétaire
- L'accueil était trop long (surtout sur mobile). Il est divisé en deux pages complémentaires, dans les 6 langues.
- **Accueil (priorité commerciale)** : hero et présentation des bateaux (inchangés), tableau comparatif des 10 bateaux,
  introduction « Private Fishing Charters from Puerto Los Cabos Marina », avantages concis (« Why Choose Exotic Fish
  Cabo? » : chaque carte garde son titre et sa phrase clé d'origine), dernier Fishing Log (automatique), tarifs 6 h et
  8 h, carte « The Exotic Fishing Experience » vers la nouvelle page, avis Google et Tripadvisor, bande finale « Book Your
  Private Cabo Fishing Charter » avec « Book Now », footer inchangé. H1, URL, title, meta description et canonical
  inchangés.
- **Nouvelle page `/fishing-experience`** (« The Exotic Fishing Experience in San José del Cabo ») et ses 5 versions
  `/fr/`, `/de/`, `/zh/`, `/hi/`, `/ja/` : textes d'origine de l'accueil déplacés tels quels (About, avantages complets
  sous le H2 « Since 2014: Local Captains and Private Charters », zones de pêche, ce qui rend l'expérience différente,
  espèces, bateaux pour couples, familles et groupes, sorties en famille, FAQ), boutons Book Now. Seuls le H1 et deux
  courts paragraphes d'introduction sont nouveaux, sans fait nouveau ; ils renvoient vers les pages spécialisées
  (espèces, techniques, calendrier, FAQ complète, bateaux) pour éviter la cannibalisation.
- Répétitions supprimées de l'accueil : les 4 tuiles de faits de la bande finale (départ, 6 h 30, 6 ou 8 h, espèces),
  déjà présentes dans l'introduction et la section tarifs.
- Accès à la nouvelle page : carte sur l'accueil, menu Explore Fishing (« Fishing Experience », en tête de liste),
  footer (« The Exotic Fishing Experience », bloc CHARTERS & BOOKING), sitemap (6 URL), llms.txt.

## 2. Mise en œuvre (fichiers)
`src/pages/index.astro`, `src/pages/fishing-experience.astro` (nouveau), `src/styles/home-sections.css` (CSS déplacé à
l'identique depuis index.astro, partagé par les deux pages), `src/data/site.ts` (menu + footer),
`scripts/postbuild.mjs` (sitemap), `public/llms.txt`, `i18n/{fr,de,zh,hi,ja}.json` (27 segments : nouveaux textes, menus
et boutons), `tests/reviews.mjs` (la section avis précède désormais la bande finale de réservation).
Aucune modification du chatbot, des réservations, des tarifs, de Stripe et Wise, de FORT KNOX, des automatisations
Fishing Logs ni de Social Media Master.

## 3. Mesures (Playwright, scrollHeight, build de production)
| Accueil | Mobile 390 px avant → après | Desktop 1440 px avant → après |
|---|---|---|
| EN | 23 868 → 11 996 (−49,7 %) | 19 925 → 11 173 (−43,9 %) |
| FR | 25 436 → 12 550 (−50,7 %) | 20 913 → 11 495 (−45,0 %) |
| DE | 24 134 → 12 022 (−50,2 %) | 20 351 → 11 262 (−44,7 %) |
| ZH | 18 504 → 10 061 (−45,6 %) | 17 359 → 10 256 (−40,9 %) |
| HI | 21 002 → 10 788 (−48,6 %) | 18 364 → 10 683 (−41,8 %) |
| JA | 20 918 → 10 980 (−47,5 %) | 18 375 → 10 663 (−42,0 %) |

## 4. Contrôles et rollback
- Revues indépendantes en lecture seule : SEO MASTER, GEO MASTER, PERFORMANCE & UX MASTER, THE CLOSER, puis LA POLICE.
- Sauvegarde : version en ligne avant intervention = commit `0de1e6a` (tag local `backup/pre-home-split-2026-12-19` ;
  l'envoi du tag vers GitHub a été refusé, la sauvegarde repose sur l'historique de `main` et sur Cloudflare).
- Rollback : `git revert` du commit de l'intervention (redéploiement automatique) ou rollback de version dans Cloudflare.
- Pour les Fishing Logs : l'accueil affiche toujours le dernier log automatiquement ; aucune consigne des tâches ne change.

# BIBLE MAÎTRE EXOTIC · MISE À JOUR DU 17 DÉCEMBRE 2026 · FISHING LOGS (Claude)

Complément de la Bible Maître EXOTIC. Ne supprime ni ne modifie aucune décision antérieure ; en cas de conflit, les décisions
du propriétaire déjà validées et le document EXOTIC-FINAL-ET-GEL-2026-12-15 prévalent. Ce fichier est aussi la consigne
permanente lue par les deux automatisations (hebdomadaire et mensuelle) avant chaque Fishing Log.

## 1. Transfert de responsabilité
- Depuis le 17 décembre 2026, Claude reprend intégralement et définitivement les Fishing Logs EXOTIC (recherche, rédaction,
  traduction, publication, automatisation, vérification), auparavant confiés à ChatGPT.
- L'ancienne automatisation ChatGPT n'est pas visible depuis Claude : le propriétaire doit la désactiver de son côté.
  Protection contre les doublons en place quoi qu'il arrive : `scripts/check-reports.mjs` bloque le build (rien n'est
  déployé) si une même période hebdomadaire, un même titre ou une même catégorie + date existe déjà.

## 2. Deux publications obligatoires et complémentaires (heure de Los Cabos, America/Mazatlan)
- **Hebdomadaire** : chaque lundi, semaine précédente du lundi au dimanche. Catégorie `San Jose del Cabo Fishing Log`,
  fichier `san-jose-del-cabo-fishing-log-<mois>-<j1>-<j2>-<année>.md` (ex. `...-december-7-13-2026`, ou
  `...-november-30-december-6-2026` à cheval sur deux mois).
- **Mensuel** : le 1er de chaque mois, le mois précédent complet (c'est la première date à laquelle un mois entier est
  connu). Catégorie `Fishing Report`, fichier `san-jose-del-cabo-fishing-log-<mois>-<année>-recap.md`, titre
  `San Jose del Cabo Monthly Fishing Log — <Month> <Year> Recap`. Le mensuel ne remplace jamais l'hebdomadaire.

## 3. Source unique (règle permanente et non négociable du propriétaire, 17/12/2026)
- **Seule source externe autorisée : les rapports de pêche publiés sur gordobanks.com** (rubrique Fish Reports,
  `https://gordobanks.com/category/fish-reports/`). Publication habituelle le dimanche, couvrant la semaine.
- Interdits absolus : BD Outdoors, FishingBooker, les sites des concurrents, toute autre source externe de rapports.
- Ne jamais citer, nommer ou lier la source ni aucun concurrent dans un Fishing Log public (6 langues, métadonnées
  comprises). Les noms géographiques (Gordo Banks, Inner/Outer Gordo, Iman, Punta Gorda, Vinorama, San Luis, La Fortuna,
  Cardon, El 25…) restent autorisés.
- Les références de la source sont conservées uniquement dans les documents internes de vérification (rapport de
  session, jamais dans `src/`).
- Extraire uniquement les faits. Texte intégralement original : ne copier aucune phrase, aucun paragraphe, ni la structure
  ou l'enchaînement de la source ; une substitution de mots ou une traduction n'est pas une rédaction originale. Écarter
  les informations commerciales de la source (prix, offres, horaires de ses sorties, conseils pratiques propres à elle).
  Si une information ne peut être utilisée sans attribution publique, ne pas l'utiliser.
- Observations régionales uniquement ; jamais présentées comme des captures EXOTIC. Aucune invention (captures,
  statistiques, températures, témoignages, sorties EXOTIC). Une rubrique sans information vérifiable le dit sobrement
  (« Regional reports for this week did not describe… »), elle n'est jamais remplie par supposition.
- Poids arrondis à 5 lb (« about 55 lb »). Aucun nom de capitaine ni de bateau. Marques de leurres neutralisées
  (« diving plugs »).
- Photographies : uniquement les bannières EXOTIC déjà utilisées (voir §4). Aucune photo de concurrent.

## 4. Identité éditoriale : strictement identique
Modèle hebdomadaire : `src/content/fishing-reports/san-jose-del-cabo-fishing-log-november-30-december-6-2026.md`
(référence de qualité : `...-november-2-8-2026.md`). Modèle mensuel : `...-november-2026-recap.md`.
- Front matter, mêmes champs et formats : `title` (« San Jose del Cabo Fishing Log — <Month> <d>–<d>, <Year> »),
  `seoTitle` (« <Month> <d>–<d> Fishing Log | San José del Cabo »), `description`, `date` (date de publication),
  `category`, `tags` (5), `author` (« Exotic Fish Cabo » ; mensuel : « EXOTIC FISH-CABO » comme le modèle), `image` et
  `thumbnail` (bannières `1792370269004-2IYWHB1TV9VQO3C9V0RP/Weekly+Fishing+Log+Data+Banner.webp` et
  `1792368523318-BWMJG78P4VUPDDURU2LP/Weekly+Fishing+Log+Data+Banner.webp`, alt sur le même modèle), `excerpt`,
  `format: markdown`, `draft: false`.
- Corps hebdomadaire, dans cet ordre : phrase d'accroche en gras ; paragraphe de période (« This regional overview covers
  **Monday, … through Sunday, …** … not verified Exotic Fish Cabo results … ») ; `## Weather and Ocean Conditions` ;
  sections espèces `## <Espèce>: <angle>` ; `## Fishing Conditions Summary` (tableau Fishing Ground | Species | Reported
  Activity) ; `## Fishing Outlook` ; `## Weekly Fishing Highlights` (puces `- **Label:** …`) ; `## Plan Your Private
  Fishing Charter` avec les liens `/fishing-charters` et `/contact` ; avertissement final en italique
  (« *Regional observations are not verified Exotic Fish Cabo catches. Fishing results are never guaranteed.* »).
- Mensuel : même structure, `## Monthly Fishing Highlights` à la place des points forts hebdomadaires.
- Températures en °F, poids en lb, plages avec tiret demi-cadratin « – ». Le tiret cadratin n'apparaît que dans le
  `title` comme dans les modèles ; le build le retire partout (`scripts/no-em-dash.mjs`).
- Rien à moderniser, simplifier ni réinventer ; aucun changement de composant, de gabarit ni de style.

## 5. Six langues (MASTERPLAN) : EN-US, FR, DE, ZH-Hans, HI, JA
- Les pages traduites sont produites au build à partir de `i18n/<lang>.json` ; une page n'est publiée dans une langue que
  si tous ses segments y sont traduits. Règles et glossaire : `i18n/GUIDE.md` (noms d'espèces, lieux non traduits,
  dates locales).
- Procédure : `PUBLIC_SITE_ENV=production npx astro build && PUBLIC_SITE_ENV=production node scripts/postbuild.mjs`, puis
  `node scripts/i18n/missing-report.mjs` (écrit `i18n/work/<lang>/chunk-01.json` avec les segments manquants), traduire
  dans `i18n/work/<lang>/out-01.json` (mêmes clés, mêmes balises), `node scripts/i18n/accept.mjs <lang>` pour chaque langue,
  puis supprimer `i18n/work` modifié (`git checkout i18n/work && git clean -fd i18n/work`).
- Contrôle : `npm run build:prod` doit afficher `<n>/<n>` pour fr, de, zh, hi, ja ; `node tests/i18n.mjs` et
  `node tests/report-lock.mjs` doivent passer.

## 6. Contrôle LA POLICE avant chaque publication (lecture seule)
Vérifier avant tout push : aucune mention de la source ni d'un concurrent (6 langues) ; chaque fait présent dans la source ;
aucune phrase ni structure copiée ; identité éditoriale identique au modèle ; traductions fidèles et conformes au glossaire.
Toute anomalie est corrigée avant publication.

## 7. Publication et vérification
- Publication : un commit sur `main` contenant le `.md` et les `i18n/*.json` (+ `i18n/report.json`). Cloudflare Workers
  Builds déploie chaque push sur `main` ; le workflow `publish-notify.yml` vérifie l'article en ligne, envoie l'e-mail
  « Published » ou « NOT published » à contact@fish-cabo.com et soumet l'URL à IndexNow.
- Note : le circuit `editorial` (Fort Knox) n'accepte pas encore `i18n/*.json` ; tant que le propriétaire n'a pas appliqué
  `docs/fort-knox/ruleset-main.json`, la publication passe directement par `main`, comme les logs précédents.
- Après publication, vérifier réellement : `https://fish-cabo.com/deploy-info.json` montre le commit ; la page EN et
  `/fr/`, `/de/`, `/zh/`, `/hi/`, `/ja/` répondent 200 avec le titre, canonical correct, sans noindex ; présence dans
  `/fishing-reports` et dans `sitemap.xml` ; absence de doublon ; page d'accueil et `/fishing-charters` toujours 200.
- Ne jamais annoncer une publication qui n'est pas en ligne. En cas d'échec : alerte immédiate avec cause et solution.
- Notification au propriétaire : type, période, date et heure, lien, six langues, mise en ligne confirmée, anomalies.

## 8. Automatisation réelle (vérifiée le 17/12/2026)
- Deux tâches programmées Claude Code dans le cloud (une nouvelle session à chaque exécution, indépendante de l'ordinateur
  du propriétaire), environnement « EXOTIC Fishing Logs » : réseau limité à gordobanks.com, www.gordobanks.com,
  fish-cabo.com, www.fish-cabo.com, plus GitHub et les registres npm (build). Aucune autre source éditoriale.
- Hebdomadaire : chaque lundi matin (heure de Los Cabos). Mensuelle : chaque 1er du mois.
- Tâches : « EXOTIC — Fishing Log hebdomadaire (lundi) » (lundi 10 h 41, heure de Los Cabos) et « EXOTIC — Fishing Log
  mensuel (1er du mois) » (le 1er à 11 h 23). Notification push au propriétaire à la fin de chaque exécution.
- Essai réel du 17/12/2026 (exécution manuelle de la tâche hebdomadaire) : démarrage dans le cloud OK, clone du dépôt
  OK, accès gordobanks.com et fish-cabo.com OK, garde-fou anti-doublon OK (rien publié pour une semaine déjà en ligne).
  **Limite constatée : push GitHub refusé (403, dépôt non autorisé en écriture pour la tâche) et agent LA POLICE non
  chargé.** Correctif : le propriétaire ajoute `ltronelmx-alt/fish-cabo-site` aux dépôts de chaque tâche, avec l'accès en
  écriture (page de la tâche sur claude.ai/code/routines). En attendant, la tâche ne publie rien et alerte le
  propriétaire. LA POLICE est alors assurée par un agent indépendant en lecture seule avec la même grille (§6).
- Aucune dépense, aucun abonnement, aucune nouvelle GitHub Action. Le build de contrôle tourne dans la session Claude,
  pas dans GitHub Actions ; seul `publish-notify.yml` (existant) s'exécute après publication.

## 9. Coordination avec Social Media Master
- Décisions maintenues : Metricool Free ; Facebook et Instagram ; 20 publications mensuelles cumulées au maximum ; anglais
  américain ; photos authentiques EXOTIC uniquement ; musique Stella Moon Music uniquement ; relais mensuel du Fishing
  Log ; calendrier éditorial existant.
- **Aucune publication sur les réseaux sociaux sans le GO hebdomadaire du propriétaire.** L'autorisation permanente de
  publier les Fishing Logs sur le site ne vaut pas autorisation sociale : les automatisations Fishing Logs ne publient
  jamais et ne programment jamais rien dans Metricool.

## 10. Gel du développement
EXOTIC reste gelé (version finale f9466ed, 15/12/2026). Les automatisations Fishing Logs ne modifient que
`src/content/fishing-reports/<nouveau>.md`, `i18n/<lang>.json` et `i18n/report.json`. Aucune refonte, aucun changement de
design, de modèle, de chatbot, de réservation, de paiement ni de protection FORT KNOX, aucun audit général, aucune dépense.
Toute publication reste réversible par `git revert` du commit concerné.

## 11. Clôture de la configuration (17/12/2026, décision du propriétaire)
- Le propriétaire a ajouté `ltronelmx-alt/fish-cabo-site` aux deux tâches. Contrôle du 17/12/2026 :
  `git push --dry-run origin HEAD:main` et un essai à blanc vers une nouvelle branche réussissent (code 0) dans les deux
  tâches ; l'erreur 403 a disparu. Limite : un essai à blanc ne prouve pas une publication réelle ; la preuve sera la
  première publication autonome (hebdomadaire du 21/12/2026).
- Les trois anciennes automatisations ChatGPT (Fishing Log hebdomadaire, Fishing Log mensuel, Stories Fishing Log Facebook
  et Instagram) sont désactivées (vérifié par le propriétaire). Seul le suivi SEO/GEO ChatGPT reste actif, en lecture
  seule. Claude a l'exclusivité des Fishing Logs et de Social Media Master ; aucune nouvelle automatisation sociale en
  doublon de Social Media Master.
- Horaires définitifs (Los Cabos) : hebdomadaire chaque lundi 10 h 41 ; mensuel chaque 1er du mois 11 h 23.
  Prochaines échéances : 21/12/2026 (14 au 20 déc.), 28/12/2026 (21 au 27 déc.), 01/01/2027 (récap de décembre),
  04/01/2027 (28 déc. au 3 janv.).
- Contrôle indépendant : LA POLICE reste prioritaire. Si elle n'est pas chargée dans la session programmée (cas constaté
  le 17/12/2026), un agent indépendant au contexte séparé applique la même grille (§6), en lecture seule, sans rien
  corriger lui-même. **Cette lecture seule repose sur une consigne, pas sur un verrou technique.** Toute anomalie
  éditoriale ou information non vérifiable bloque la publication jusqu'à correction.
- À intégrer à la Bible Maître EXOTIC lorsqu'elle sera retrouvée.
- LA POLICE officielle (17/12/2026, GO du propriétaire, option B) : l'environnement « EXOTIC Fishing Logs » installe à chaque
  session une copie exacte de sa définition (plugin web-agents 1.0.3, empreinte SHA-256 vérifiée ; copie retirée si
  l'empreinte diffère). Sa définition n'est pas dans ce dépôt public. Dans les tâches, elle s'appelle `la-police` ; ses
  outils sont techniquement limités à la lecture (Read, Grep, Glob, WebFetch, WebSearch) et elle a un droit de veto. Contrôle
  du 17/12/2026 : chargée dans les deux tâches ; écriture de fichier et shell impossibles (vérifié dans la tâche
  hebdomadaire). Le contrôleur indépendant sur consigne reste le secours si elle ne se charge pas.

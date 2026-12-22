# MISE À JOUR DE LA BIBLE MAÎTRE : TURNSTILE ET POLITIQUE DES ROBOTS (22 déc. 2026)

Prévaut sur les documents plus anciens de la Bible pour les points ci-dessous. Aucune nouvelle fonctionnalité.

## 1. Turnstile (commits fc42081 et 13b381e, 21 déc. 2026, en production)
- En production, la réponse de siteverify doit nommer `fish-cabo.com` ou `www.fish-cabo.com` (égalité stricte, `turnstileHostOk` dans `worker/booking/envmode.ts`), pour le formulaire de contact et pour la réservation. Un jeton émis sur un autre domaine est refusé. Hors production, la paire de TEST Cloudflare reste utilisée sans ce contrôle.
- Côté navigateur (`public/js/efc-turnstile.js`) : chaque widget reçoit un `data-error-callback` posé avant le rendu ; deux nouvelles tentatives à 2,5 s d'intervalle, puis le message du formulaire et le chat restent disponibles. Plus d'exception non gérée.
- Politiques de confidentialité (ES, EN et les 5 traductions) : mention de Cloudflare Turnstile et lien vers son Turnstile Privacy Addendum ; registre `src/data/legal-versions.json` mis à jour (empreintes régénérées par le build).
- Test : `npx tsx tests/env-unit.ts` 30/30 (résumé désormais affiché après les 5 tests Turnstile).
- Limite connue : le navigateur intégré de l'app Claude obtient l'erreur Turnstile 600010 (navigateur automatisé refusé par Cloudflare) ; ce n'est pas un défaut du site. Le taux de réussite chez les vrais visiteurs se lit seulement dans Cloudflare, Turnstile, Analytics (connexion du propriétaire).

## 2. Politique des robots (commits e114b31, e73c20c et correction du 22 déc. 2026)
Décision du propriétaire (22 déc. 2026, tous les projets) :
- **Google-Extended autorisé** sur tout le contenu public, entraînement Google compris.
- Robots d'**entraînement** des autres entreprises interdits dans `robots.txt` : GPTBot, ClaudeBot, anthropic-ai, CCBot, Applebot-Extended, Bytespider, Meta-ExternalAgent, FacebookBot, cohere-training-data-crawler, Omgili, omgilibot, Webzio-Extended, ImagesiftBot, AI2Bot, Ai2Bot-Dolma, PanguBot, img2dataset.
- Robots de **recherche**, de **citation IA** et de **consultation déclenchée par l'utilisateur** ouverts (groupe `*`) : Googlebot, Bingbot, Applebot, OAI-SearchBot, ChatGPT-User, PerplexityBot, Perplexity-User, Claude-SearchBot, Claude-User, Meta-ExternalFetcher, etc.
- Correction du 22 déc. après contrôle LA POLICE : **Diffbot** retiré de la liste (sa documentation officielle le décrit comme robot de moteur de recherche et de Knowledge Graph, non utilisé pour l'entraînement) ; **SemrushBot-OCOB** retiré (outil de contenu Semrush, aucun entraînement documenté). Timpibot et cohere-ai restent ouverts faute de documentation officielle d'un usage d'entraînement.
- `robots.txt` n'est pas une sécurité : FORT KNOX reste inchangé (zones privées, admin, API, paiements jamais ouverts ; WAF jamais désactivé ; aucune confiance dans un User-Agent seul).
- Non vérifiable sans la connexion du propriétaire : réglages Cloudflare « AI Crawl Control » et blocage des robots IA. Si « Block AI bots » est actif, vérifier qu'il ne bloque ni Google-Extended, ni les robots de recherche et de citation.

## 3. Points connus, inchangés
- `/api/contact` accepte une requête sans en-tête Origin (protégée par Turnstile) : risque résiduel déjà noté le 14 déc. 2026, pas de changement.
- Libellé de version `privacy:2026-12` conservé ; l'empreinte du registre assure la traçabilité.

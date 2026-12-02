# Rapport final — audit 360°, provision, fermeture à 15 h (1er décembre 2026)

**Où :**
- Branche `fix/audit-360-corrections`, commit final **b4a5caf** (staging). PR #26, non fusionnée.
- Production inchangée (d749d85). **Aucun GO production reçu.**
- Staging : https://fix-audit-360-corrections-fish-cabo.small-boat-4235.workers.dev

## 1. Provision de paiement (formule du propriétaire, 17 h 51)

**Règle**
- Acompte carte = arrondi supérieur de (acompte net ÷ 0,925).
- Prix carte = solde cash + acompte carte.
- Le solde est inchangé. Wise est sans provision. PayPal est inchangé et inactif.

**Exemples**
- 100 → 109 · 200 → 217 · 300 → 325 · 400 → 433 · 500 → 541 · 1 000 → 1 082.
- Bateau #3, 8 h : Wise 800 $ · carte 817 $ · en ligne 217 $ · cash 600 $.

**Où la formule s'applique**
- Une seule source : `worker/booking/pricing.ts` (`cardDepositUsd`).
- Elle sert à l'affichage SHOW MY PRICE, au montant Stripe Checkout, au backend, aux emails, à l'admin et à la 2ᵉ sortie. Le chat n'affiche aucun montant.

**Contrôle de LA POLICE (passage 4)**
- Contre-calcul indépendant de 0 à 20 000 $ : 0 écart, aucune dérive de calcul.
- 19 combinaisons vérifiées en direct par l'API et par le montant Stripe.
- Défaut trouvé : une assertion de test à moitié mise à jour (booking.mjs:441). Corrigée (635ef46) ; booking 399/399.

**Historique.** La première version (ceil(7,5 % × acompte), 100 → 108) ne préservait pas le net. Elle a été remplacée partout. Elle n'a jamais été en production.

Tableau des 19 combinaisons : `docs/audit-2026-12-01/pricing-7.5.md`.

## 2. Fermeture des réservations à 15 h la veille (prompt du propriétaire)

**Heure limite**
- Contrôle côté serveur, fuseau America/Mazatlan.
- 14:59:59 accepté ; 15:00:00 et 15:01 bloqués ; le surlendemain reste ouvert.
- Bloqués aussi : appel API direct, ancienne session, ancien lien, réservation manuelle admin de dernière minute.
- Le délai Wise de 24 h n'est pas touché.

**Demande tardive**
- Le message exact du brief s'affiche, avec le surlendemain ou la prochaine date réellement libre.
- Aucune invitation à contacter le propriétaire.

**Boutons WhatsApp publics**
- Ils deviennent tous CHAT WITH US et ouvrent le chatbot existant, sans changement de design ni de vert.
- 0 lien wa.me public et 0 numéro visible.
- Exceptions :
  - clients confirmés : reçu, page de statut, email d'annulation ;
  - données invisibles JSON-LD (décision D5 en attente).

**Chatbot**
- Filtrage côté serveur, EN/FR/ES.
- Les 9 phrases du brief et leurs variantes sont refusées : pas de numéro, pas de WhatsApp, pas de lien contact, aucune notification.

**Notifications**
- Email au propriétaire après paiement vérifié : une seule fois, avec le départ 6:30 et le sujet « URGENT — NEW BOOKING FOR TOMORROW » pour le lendemain.
- **WhatsApp privé : NON OPÉRATIONNEL.**
  - Aucune solution n'est conforme à la fois aux 4 interdits : pas de Meta, pas d'API Business, rien de payant, pas de bot sur le numéro du propriétaire.
  - Options proposées : CallMeBot (gratuit, mais intermédiaire non documenté), Telegram, ntfy, alerte email prioritaire.
  - Un emplacement technique désactivé ne vaut pas une notification.
  - Réception réelle de l'email non prouvée : le staging fonctionne en envoi simulé.

## 3. Audit 360° (rappel) et deuxième tour SEO/GEO

**Points P1 corrigés** (vérifiés par LA POLICE) :
- noms de capitaines retirés ;
- avis CCK et avis « 15 ans » en double retirés de l'affichage ;
- documentation de la popup CCK à jour ;
- verrou des Fishing Logs renforcé (concurrents et liens externes).

**SEO : 56 → 69** (note de LA POLICE).
- Pages bateaux, sitemap avec images, fil d'Ariane technique, données « Service », titres.
- Écart restant :
  - environ 13 points hors site ou dépendant du temps (indexation, Search Console, Bing) ;
  - environ 12 points dépendant d'informations du propriétaire ou d'une règle (prénom, prix exacts, téléphone, H1 figés, vrais détails par bateau et par espèce).

**GEO : 51 → 60.**
- Écart restant :
  - environ 29 points de réputation et de visibilité externe ;
  - 4 points liés au prénom ;
  - 5 points d'accès ou de règle (Cloudflare, sources des journaux, notes de sorties).

**Autres**
- Distances vérifiées sur Google Maps depuis la marina : Cabo San Lucas environ 38 km / 45 min, aéroport environ 18 km / 30 min.
- PageSpeed (staging) : mobile 96 (LCP 2,6 s), ordinateur 100.

## 4. Tests sur le code final (D1 locales neuves, Stripe simulé, aucun envoi réel)

| Suite | Résultat |
|---|---|
| booking | 399/399 |
| booking-ui | 38/38 |
| booking-ux | 31/31 |
| booking-links | 15/15 + 15/15 (mobile) |
| cutoff (nouveau) | 41/41 |
| whatsapp-chat (nouveau) | 26/26 |
| chat | 107/107 |
| chat-assist | 16/16 |
| catalogue | 16/16 |
| launch-switch | 36/36 |
| qa | 167/167 |
| paypal | 28/28 |
| admin-wise | 16/16 |
| admin-2fa | 19/19 |
| gcal | 19/19 |
| notify | 12/12 |
| email-retry | 23/23 |
| booking-scroll | 30/30 |
| boat-picker | 56/56 |
| boat-showcase | 40/40 |
| links-b4 | 9/9 |
| reviews | 56/56 |
| geo-entity | 65/65 |
| report-lock | 17/17 |
| env-unit | 25/25 |
| paypal-unit | 11/11 |
| totp-unit | 7/7 |
| check-reports | OK |

**Échecs restants, tous expliqués**
- **layout 285/288 et design 378/380** : les mêmes alertes existent sur la production d749d85 (hero de l'accueil, liste /fish-species). La production en a même 2 de plus (calendrier), que la branche corrige.
- **faq-types 6/8 et faq-boat10 23/27** : ces tests comparent avec une ancienne photo du site, prise lors d'une tâche passée. Ils échouent parce que la FAQ et les métadonnées changent volontairement (phrase 15 h, chat au lieu de WhatsApp, réponses directes, données FAQ).

**Tests réparés sans les affaiblir.** Chaque modification a été vérifiée par LA POLICE (« aucune assertion affaiblie »), et les vérifications de prix et de liens ont été prouvées sensibles à une erreur volontaire.
- catalogue et launch-switch : contrôles périmés.
- qa : le contrôle du sitemap vérifie maintenant aussi que chaque image existe.
- whatsapp-chat : couvre désormais aussi les fichiers .txt.

## 5. LA POLICE

**Passage 3 : REFUSÉ** pour 2 violations, corrigées dans 7f84907 :
- V1 : llms.txt disait encore « 24 hours » ;
- V2 : le H1 de la page Cabo San Lucas avait été modifié.

**Passage 4** (contre-calcul de la provision) :
- formule conforme ;
- V1 et V2 confirmées corrigées ;
- 1 assertion de test incomplète, corrigée dans 635ef46.

Preuves : `/tmp/audit/police-3/`, `/tmp/audit/police-4/`.

## 6. Décisions en attente du propriétaire (blocages réels)

1. **Notification WhatsApp :** choisir CallMeBot, Telegram, ntfy ou l'alerte email.
2. **Numéro de téléphone** dans les données invisibles JSON-LD : le garder ou le retirer.
3. **Wise pour le lendemain :** le délai de 24 h dépasse le départ de 6:30. Faut-il l'interdire ?
4. **Paiement carte commencé avant 15 h et payé après :** honoré jusqu'à l'expiration du blocage (environ 35 min). À valider.
5. **Phrase 15 h dans les CGV :** l'ajouter ou non. Les CGV n'ont pas été modifiées.
6. **Montants des extras :** non publiés, en attente de validation.
7. **Accès** Search Console, Bing et Cloudflare (robots IA).
8. **Vrais détails** par bateau et par espèce, et notes de sorties.
9. **PayPal :** quelle règle appliquer le jour de son activation.

## 7. Mise en production (après le GO explicite uniquement)

1. Fusionner la PR #26.
2. Vérifier `/deploy-info.json`.
3. Vérifier en production : prix carte et Wise, heure limite, CHAT WITH US, absence de wa.me, distances.
4. Lancer `node scripts/indexnow.mjs`.
5. Au premier passage, la base passe automatiquement à `card_provision_pct` = 7.5 ; le vérifier dans l'admin.
6. Retour arrière : revert du merge.

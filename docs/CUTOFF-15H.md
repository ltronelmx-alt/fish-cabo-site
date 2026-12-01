# Fermeture des réservations à 15 h, boutons WhatsApp → chatbot, notifications propriétaire (PROMPT-15H, 2026-12-01)

Branche `wt/cutoff` — **staging uniquement** (rien n'est poussé, déployé ni envoyé ; aucun email/WhatsApp réel, aucun paiement réel).
Tous les départs : **6 h 30**, marina Puerto Los Cabos.

## 1. Nouvelle règle (définitive, sans dérogation)

> **Bookings close at 3:00 PM (Los Cabos local time) the day before your fishing trip.**

- Une date D est réservable jusqu'à **14:59:59, la veille (D − 1), heure America/Mazatlan**. À **15:00:00** elle est fermée (délai minimum 15 h 30 avant le départ de 6 h 30).
- L'ancienne règle « 24 heures » est supprimée. Le réglage `min_lead_hours` n'est plus utilisé et **ne peut plus être modifié** dans `/booking-admin` (refus 400) : la règle est fixe (`worker/booking/util.ts` : `cutoffPassed`, `firstBookableDate`).
- **Horloge du serveur uniquement** (jamais celle de l'appareil du client). Fuseau via la base IANA (pas de décalage codé en dur).
- **Règle explicite : aucune réservation manuelle de dernière minute.** Dans `/booking-admin`, après 15 h la veille, sont aussi refusés : réservation téléphonique, 2ᵉ sortie (override), déplacement d'une réservation vers une date fermée, et « re-confirmation » d'un acompte Wise dont le blocage avait déjà expiré.

### Où la règle est appliquée (côté serveur)

| Point d'entrée | Comportement après l'heure limite |
|---|---|
| `GET /api/booking/availability` (calendrier) | demain = `unavailable` (sans raison affichée) |
| `GET /api/booking/boats` | `firstBookable` = première date ouverte (demain avant 15 h, après-demain dès 15 h) |
| `GET /api/booking/options` | aucun bateau pour la date fermée, prochaines dates proposées |
| `POST /api/booking/quote` (SHOW MY PRICE) | 409 `CUTOFF` + message exact du propriétaire + `firstBookable` — aucun prix |
| `POST /api/booking/reserve` (appel direct, vieille page, URL modifiée, session ancienne) | 409 `CUTOFF`, **aucune ligne créée, aucun blocage, aucun paiement** |
| `GET /api/booking/pay` (ancien lien de paiement) | aucune **nouvelle** session Stripe après 15 h (`m=closed`) ; `canPay=false` |
| Webhook Stripe | voir cas limites D1/D2 |
| `/api/admin/phone-booking`, `second-trip`, `move_date`, `confirm_wise` (hold expiré) | refusés (message « Booking deadline passed… no manual last-minute booking ») |
| `POST /api/booking/assist` (chatbot) | refus poli + message exact + surlendemain / prochaine date réellement disponible avec lien direct vers le calendrier |
| `POST /api/contact` (formulaire) | demande pour demain (après 15 h) ou aujourd'hui → réponse automatique, **jamais transmise au propriétaire** (aucun email) |

Message affiché (exact, §4) : *“Bookings for tomorrow are now closed. Our daily booking deadline is 3:00 PM, Los Cabos local time. Please select the following day or another available date. We look forward to taking you fishing!”* (versions FR/ES dans le chatbot ; pour « aujourd'hui », même règle avec « Bookings for today are closed… »).

Sur `/book-now`, une date fermée (calendrier, lien `?date=`, session reprise) affiche ce message dans l'encadré de la date, **masque REQUEST AVAILABILITY** et propose les prochaines dates ouvertes du bateau (le surlendemain en premier s'il est libre), cliquables.

### Horloge injectable (tests seulement)
`worker/booking/envmode.ts` → `testNowFor()` : en-tête `x-efc-test-now` honoré **uniquement** si `SITE_ENV ≠ production`, hôte `127.0.0.1/localhost` et `--var TEST_CLOCK:1` ; ou `TEST_NOW` hors production. Sur un Worker production ou sur fish-cabo.com : **toujours l'heure réelle** (prouvé par `tests/env-unit.ts`, 5 cas). Le job horaire (cron) tourne toujours à l'heure réelle.

## 2. Boutons WhatsApp publics → chatbot existant (« CHAT WITH US »)

Le chatbot n'a pas été reconstruit ; son design, ses couleurs et sa bulle sont inchangés (`src/styles/chat.css`, `Chat.astro` non modifiés). Les boutons gardent leur place, leur forme et leurs couleurs ; seuls le libellé et la destination changent. Ouverture par l'attribut `data-efc-chat-open` (délégué dans `public/js/efc-chat.js`) ; sans JavaScript le lien mène à `/contact`.

| # | Fichier | Page(s) | Ancienne cible | Nouvelle cible / libellé |
|---|---|---|---|---|
| 1 | `src/components/Header.astro` (barre mobile ≤ 860 px, bouton vert) | toutes les pages (124) | `https://wa.me/526241223506` (JS ouvrait déjà le bot) | chatbot — **CHAT WITH US** (même bouton vert, même icône bulle que le bot) |
| 2 | `src/components/BookingHelp.astro` (« Questions? », boutons blancs arrondis, texte noir) | `/book-now` × 6 étapes | `https://wa.me/526241223506?text=…` — **WHATSAPP** | chatbot — **CHAT WITH US** |
| 3 | `src/pages/book-now.astro` `#req` REQUEST AVAILABILITY | `/book-now` (date prise) | `wa.me/…?text=` (demande pré-remplie) | chatbot ; **masqué** si la date est fermée par l'heure limite |
| 4 | `src/pages/book-now.astro` liste du haut | `/book-now` | phrase « Book at least 24 hours… Last minute? WhatsApp us. » + `wa.me/526241223506` | **supprimée** → « Bookings close at 3:00 PM (Los Cabos local time) the day before your fishing trip. » |
| 5 | `src/pages/book-now.astro` note Wise | `/book-now` (Wise choisi) | « Booking a last-minute fishing trip? Please contact us directly via WhatsApp or our Contact Form… » | remplacé par la phrase de l'heure limite (aucun lien) |
| 6 | `src/pages/book-now.astro` lien « ask us on WhatsApp » (aucun bateau dispo) | `/book-now?date=…` | `wa.me/…?text=` | « ask our chat assistant » → chatbot |
| 7 | `src/pages/book-now.astro` `<noscript>` + erreur de chargement | `/book-now` | « WhatsApp +52 624 122 3506 » | numéro retiré (lien contact seulement) |
| 8 | `content-edits.json` → `cabo-fishing-faq` (tournois / sur mesure) | `/cabo-fishing-faq` | `wa.me/526241223506` « WhatsApp » | « chat assistant » → chatbot |
| 9 | `content-edits.json` → `cabo-fishing-faq` (« WhatsApp and our contact form remain available… ») | `/cabo-fishing-faq` | invitation WhatsApp (texte) | « Our chat assistant and our contact form remain available… » |
| 10 | `content-edits.json` → `deep-sea-fishing-cabo` | `/deep-sea-fishing-cabo` | « contact us via WhatsApp/form » | « contact us via our chat or contact form » |
| 11 | `public/js/efc-chat.js` boutons « WhatsApp » du bot (accueil, inclus, paiement, annulation, réservation, lieu, merci, inconnu, contact) + numéro `WHATSAPP_NUMBER` | bot, toutes pages | `wa.me/526241223506?text=…` | **formulaire de contact** (`/contact`) ; constante du numéro et générateur de lien supprimés |
| 12 | `worker/booking/assist.ts` action `whatsapp` (tournoi, sur mesure, grand groupe, humain, statut, dernière minute, aucun bateau) | bot (réponses serveur) | bouton WhatsApp pré-rempli | formulaire de contact ; **jamais** pour une demande tardive / de contournement |
| 13 | Messages d'erreur publics (`core.ts`, `index.ts`, `ContactForm.astro`) | API / formulaire | « contact us on WhatsApp (+52 624 122 3506) » | numéro et WhatsApp retirés |
| 14 | `src/pages/book-now/confirmation.astro` (« Booking not found », Wise en attente) | page de statut | numéro / `wa.me` | formulaire de contact |

Preuve : `tests/whatsapp-chat.mjs` (26/26) — aucun `wa.me` / `api.whatsapp.com` / numéro dans les 139 pages et scripts publics (hors canal client confirmé ci-dessous) ; Playwright ordinateur (1366 px), tablette (iPad Mini), iPhone 13, Pixel 7 : chaque bouton ouvre le chatbot, reste sur la page, aucun nouvel onglet. Captures : `/tmp/cut-shots/*-chat-open.png`, `*-book-now-buttons.png`, `*-late-tomorrow.png` (staging local).

### Canaux conservés pour les clients **déjà confirmés** (volontairement)
- Page de statut privée (`/book-now/confirmation?ref&t=`, lien personnel) : numéro WhatsApp affiché **seulement** si la réservation est **CONFIRMED** (acompte vérifié) ou **PAYMENT_EXCEPTION** (argent reçu, le propriétaire doit agir).
- Emails : reçu d'acompte (`customerDepositReceipt`, après paiement vérifié) et email d'annulation envoyé par le propriétaire (`customerCanceled`) gardent « Questions? WhatsApp +52 624 122 3506 ».
- Chatbot : un client qui donne sa référence `EFC-XXXXXX` reçoit toujours l'aide (lien privé de son email), jamais bloqué par le filtre.

## 3. Mentions « 24 heures » mises à jour (règle de réservation uniquement)

| Endroit | Avant | Après |
|---|---|---|
| `/book-now` (liste du haut) | Book at least 24 hours… WhatsApp us | Bookings close at 3:00 PM (Los Cabos local time) the day before your fishing trip. |
| 10 pages bateaux (`content-edits.json`) | Book it online at least 24 hours ahead: | Book it online until 3:00 PM (Los Cabos local time) the day before your fishing trip: |
| `/contact` | …booked online at least 24 hours ahead | …booked online until 3:00 PM (Los Cabos local time) the day before your fishing trip |
| FAQ « How far ahead should we book » (+ JSON-LD FAQ) | Book online at least 24 hours before your trip | Book online; … Bookings close at 3:00 PM (Los Cabos local time) the day before your fishing trip. |
| `/about-exotic-fish-cabo`, `/fishing-charter-cost-san-jose-del-cabo` | at least 24 hours | phrase de l'heure limite |
| Chatbot (EN/FR/ES, serveur) | « less than 24 hours… WhatsApp », « 24 h à 12 mois » | message exact + date suivante ; « fermées à 15 h la veille » |
| Admin (`admin-page.ts`) | « 24 h minimum », réglage « Minimum notice » | « bookings close at 3:00 PM … the day before » ; réglage retiré |
| `docs/BOOKING-AND-SEO-REPORT.md`, `CHATBOT-WHATSAPP-FINAL-AUDIT.md` | règle 24 h / WhatsApp | note « remplacé le 2026-12-01 » |

**Non modifiés (autres règles de 24 h)** : blocage Wise de 24 h (page, emails Wise, journal d'expiration), délai de vérification Wise « up to 24 hours », 48 h de la 2ᵉ sortie. **CGV** : aucune phrase sur le délai de réservation dans `/terms-conditions` → rien modifié (voir décision D6).

## 4. Chatbot : filtrage côté serveur (règles techniques, pas seulement conversationnelles)

`worker/booking/assist.ts` (`BYPASS`, bloc « booking deadline ») + repli hors-ligne dans `efc-chat.js` (règle `late`). Détection EN/FR/ES (accents ignorés) : demander au capitaine/propriétaire, réserver en direct, numéro du propriétaire/personnel, WhatsApp, payer en espèces demain/sans acompte, exception/arrangement, transmettre un message, insistance (« je sais que c'est fermé, mais… »), et toute demande pour demain après 15 h ou pour aujourd'hui (y compris par le contexte de la conversation).
Réponse : refus poli, règle des 15 h, « nous ne pouvons pas faire d'exception, organiser une réservation par téléphone ou WhatsApp, transmettre un message au propriétaire ou au capitaine, communiquer de numéro personnel, ni accepter un paiement hors de la page de réservation », puis surlendemain (ou prochaine date réellement disponible via `findOptions`/`dayStates`) avec lien direct `/book-now?date=…`. **Aucun numéro, aucun lien WhatsApp, aucun lien contact, aucun email, aucune notification.** Le chatbot n'envoie jamais rien au propriétaire (aucun code d'envoi dans `assist.ts`).

Tests : `tests/cutoff.mjs` (27 phrases : les 9 phrases du §5 en EN + leurs équivalents FR + ES, à 15:01 ; insistance ; aucun email créé ; à 14:59:59 aide normale ; client avec référence toujours aidé) ; `tests/chat.mjs` (navigateur réel, 3 langues, 8 phrases de contournement chacune) ; `tests/chat-assist.mjs`.

## 5. Notifications du propriétaire

### Email (opérationnel en code, existant, renforcé)
- Déclenché **côté serveur** par `notifyConfirmed()` uniquement après paiement vérifié (webhook Stripe signé, capture PayPal, « VERIFIED » Wise / téléphone).
- **Une seule fois** (verrou `owner_notified_at`), relancé par le job horaire si l'envoi échoue ; journal dans `email_log` visible dans `/booking-admin`. Prouvé : 2ᵉ notification Stripe → toujours 1 email.
- Contenu §6 : référence, nom, email, téléphone/WhatsApp du client, date, **« Departure time: 6:30 AM — Puerto Los Cabos Marina »** (ajouté), bateau, personnes, durée, montant payé, solde, statut du paiement.
- Réservation confirmée **pour demain** : sujet et 1ʳᵉ ligne **« URGENT — NEW BOOKING FOR TOMORROW — DEPARTURE 6:30 AM »** (+ bandeau rouge HTML).
- Preuve de réception : en staging aucun email réel n'est envoyé (dry-run). La « preuve de réception effective » ne peut être apportée qu'après autorisation d'un test réel par le propriétaire (Resend `sent` = accepté par le fournisseur, pas « lu »).

### WhatsApp privé — **NON OPÉRATIONNEL**
Audit : aucun mécanisme automatique WhatsApp n'existe dans le code (seulement des liens publics `wa.me`, qui ne sont pas des notifications). Conformément aux règles (pas de Meta, pas d'API WhatsApp Business, pas de service payant sans accord, pas de bot non officiel sur son numéro), **rien n'a été branché**. Seul le **crochet** serveur est prêt (`worker/booking/owner-alert.ts`) : appelé après chaque confirmation, une fois par réservation, relances (job horaire, 5 essais max, 3 jours), journal, **email d'alerte au propriétaire en cas d'échec**, la réservation confirmée n'est jamais touchée. Tant qu'aucun fournisseur n'est validé, il enregistre `owner_whatsapp — disabled` dans le journal (visible dans le tableau de bord) et n'envoie rien.

Options à valider par le propriétaire :

| Option | Coût | Dépendance Meta / règle | Avantages | Inconvénients |
|---|---|---|---|---|
| **CallMeBot (WhatsApp)** | gratuit (usage personnel) | service tiers qui envoie depuis **son** numéro WhatsApp ; technologie non documentée (probablement non officielle) → **risque de violer la règle « aucun service intermédiaire utilisant WhatsApp/Meta »** | vrai message WhatsApp sur son téléphone, 1 requête HTTPS | aucune garantie de service, peut être coupé à tout moment, pas de preuve de lecture |
| **Telegram Bot API** (recommandé) | gratuit | **aucune** (Telegram) | officiel, fiable, preuve d'envoi (id du message), instantané | ce n'est **pas** WhatsApp : il faut installer Telegram |
| **ntfy.sh** (notification push) | gratuit (serveur public) ou auto-hébergé | aucune | app Android/iOS, très simple, instantané | pas WhatsApp ; sujet privé à garder secret |
| **Pushover** | 5 USD une fois par plateforme | aucune | très fiable, priorité « urgent » répétée | payant → accord requis ; pas WhatsApp |
| **Google Calendar** (déjà en place) | gratuit | aucune | les réservations confirmées sont déjà copiées dans son agenda « Exotic Fish Cabo » ; activer les notifications de l'app | pas instantané à la seconde, pas WhatsApp |
| Email → SMS opérateur (Telcel, etc.) | gratuit/variable | aucune | SMS | passerelles peu fiables / souvent supprimées au Mexique |
| WhatsApp Cloud / Business API, Twilio WhatsApp, bots non officiels (whatsapp-web.js, Baileys) | — | **interdits** (Meta / bot sur son numéro) | — | — |

Activation après validation : ajouter l'adaptateur du fournisseur choisi dans `deliver()` (`owner-alert.ts`) et installer ses secrets (`OWNER_ALERT_PROVIDER`, `OWNER_ALERT_URL`, `OWNER_ALERT_TOKEN`) — le reste (une fois, relances, journal, alerte email) est déjà testé.

## 6. Cas limites et décisions du propriétaire

| # | Cas | Comportement implémenté | Décision demandée |
|---|---|---|---|
| D1 | Paiement carte commencé avant 15 h, payé après 15 h | La réservation bloquée avant l'heure limite reste valable **jusqu'à l'expiration de son blocage** (≈ 31–35 min, minimum Stripe 30 min) → **CONFIRMED** + email URGENT. Jamais d'encaissement sans réservation valide, jamais d'annulation d'une réservation confirmée. Aucune nouvelle session de paiement après 15 h. | Garder ce délai de grâce (max ≈ 35 min) ? |
| D2 | Paiement reçu **après expiration** du blocage **et** après 15 h | **Non re-confirmé** : statut PAYMENT_EXCEPTION + email « ACTION REQUIRED » au propriétaire (rembourser ou proposer une autre date). | Valider. |
| D3 | Wise pour demain réservé avant 15 h | Blocage de 24 h inchangé (règle Wise) : il dépasse l'heure de départ de 6 h 30. Le propriétaire peut confirmer après 15 h (réservation faite avant l'heure limite) ; un blocage Wise **déjà expiré** ne peut plus être re-confirmé après 15 h. | Interdire Wise pour « demain » (carte seulement) ou raccourcir le blocage à la veille 22 h ? |
| D4 | Réservations manuelles (admin) | **Refusées** après 15 h la veille (téléphone, 2ᵉ sortie, déplacement vers une date fermée). | Règle confirmée par le brief (« aucune réservation manuelle de dernière minute »). |
| D5 | Numéro dans le JSON-LD (`telephone`, données SEO invisibles, identique à Google Business) | **Conservé** (ne pas dégrader SEO/GEO) ; aucun lien, aucun affichage public. | Le retirer aussi ? (risque SEO local) |
| D6 | CGV | Aucune clause de délai dans les CGV → non modifiées. Texte proposé à ajouter si souhaité : « Bookings close at 3:00 PM (Los Cabos local time) the day before the fishing trip. » | Ajouter aux CGV ? |
| D7 | Icône du bouton mobile | Icône bulle verte conservée (c'est la même que la bulle du chatbot) ; seul le libellé change. | OK ? |
| D8 | Formulaire de contact | Filtre prudent : refus seulement si une date sûre (champ date, « tomorrow/demain/mañana », « today » + mot de pêche, date explicite) tombe après l'heure limite. | Valider. |
| D9 | Notification WhatsApp privée | **Non opérationnelle** (voir §5). | Choisir une option (recommandé : Telegram ou ntfy, gratuits, sans Meta). |

## 7. Tests (staging local, `wrangler dev --local`, ports 8797/8798/8799)

| Test | Résultat |
|---|---|
| `tests/cutoff.mjs` (nouveau : 14:59:59 autorisé, 15:00:00 / 15:01 bloqués, surlendemain autorisé, appel API direct, ancien lien/session, calendrier, options, Stripe avant/après, doublon, admin, chatbot 27 phrases, formulaire, horloge) | **41/41** |
| `tests/whatsapp-chat.mjs` (nouveau : inventaire + ordinateur/tablette/mobile) | **26/26** |
| `tests/env-unit.ts` (+5 cas horloge de test jamais en production) | **25/25** |
| `tests/booking.mjs` (mis à jour : règle 15 h, REQUEST AVAILABILITY → chat, réglage 24 h refusé) | **399/399** |
| `tests/chat.mjs` (mis à jour) | **106/106** |
| `tests/chat-assist.mjs` | **16/16** |
| `tests/booking-ui.mjs` / `booking-ux.mjs` / `booking-links.mjs` | **38/38**, **31/31**, **15/15** |
| `tests/faq-types.mjs`, `faq-boat10.mjs` | contenu OK ; les comparaisons « build production identique au commit précédent » (`/tmp/base`, `/tmp/prodnew`) échouent **par construction** : la FAQ (et son JSON-LD) change volontairement (phrase 24 h → 15 h, lien WhatsApp → chat) |

Commandes : voir l'en-tête de `tests/cutoff.mjs` (`--var TEST_CLOCK:1` requis pour l'horloge de test).

## 8. Texte à reporter dans la Bible maître (document du projet, non modifiable d'ici)
« Délai de réservation : les réservations en ligne ferment à **15 h 00 (heure de Los Cabos) la veille** de la sortie (départ 6 h 30) ; aucune exception ni réservation manuelle de dernière minute. Plus aucun lien WhatsApp public : les anciens boutons WHATSAPP s'appellent CHAT WITH US et ouvrent le chatbot ; le WhatsApp reste réservé aux clients confirmés (reçu d'acompte, page de statut). Notifications : email au propriétaire à chaque réservation confirmée (URGENT si pour demain) ; notification WhatsApp privée **non opérationnelle**, en attente du choix d'un fournisseur sans Meta. »

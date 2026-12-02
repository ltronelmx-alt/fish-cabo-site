# Mise en production — 1er décembre 2026, 19 h 36 (heure de Los Cabos)

**Commit en production : `832aaa1`**
- C'est un commit vide de redéclenchement placé sur le merge `c26bd80` de la PR #26 : il ne change rien au contenu.
- Preuve : https://fish-cabo.com/deploy-info.json → branch main, mode production, builtAt 2026-12-02T02:36:27Z.
- Le push de `c26bd80` n'a jamais déclenché Workers Builds (aucun contrôle après 25 min). Un commit vide sans force-push l'a relancé, et le build est passé en succès.

## Vérifications en production (navigateur du propriétaire, aucun paiement, aucune réservation créée)

| Contrôle | Résultat |
|---|---|
| Montants, 19 combinaisons (API /api/booking/summary) | 0 écart avec ceil(acompte / 0,925). Ex. bateau #3, 8 h : Wise 800 $, carte 817 $, en ligne 217 $ (21 700 ¢), cash 600 $. Bateau #10 : 1 082 $ en ligne |
| Devis à 3 jours | 200, total 800 $, prix carte 817 $ |
| Fermeture à 15 h (19:37 le 1er déc.) | Devis pour demain refusé en 409 CUTOFF avec le message exact ; premier jour réservable : 3 déc. ; calendrier de demain « unavailable » |
| Chatbot (11 phrases EN/FR/ES) | 11/11 refusées avec le message de fermeture ; 0 numéro, 0 wa.me, 0 email |
| Pages (95 URL du sitemap) | 95/95 en 200 ; 0 lien wa.me ; 0 « 24 hours » ; CHAT WITH US sur 95 pages |
| Indexabilité Google et Bing | robots.txt « Allow: / » + sitemap ; 0 noindex (meta ou en-tête) sur les 95 pages ; pages tags en « noindex, follow » (voulu) ; JSON-LD valide |
| IndexNow (Bing, Yandex…) | clé en 200 ; soumission de l'accueil 202 ; soumission des 95 URL 200 |
| Google | Pas de ping disponible : renvoyer le sitemap dans Search Console (action du propriétaire) |
| Réception réelle des emails | **NON PROUVÉE.** Le formulaire de contact a répondu 403 « Verification failed » (anti-robot Turnstile) à mon envoi automatisé. Je ne contourne pas un anti-robot. À faire par le propriétaire : envoyer lui-même un message de test depuis /contact, ou faire une réservation test. |

## Point mineur observé
- Le filtre de fermeture du formulaire de contact lit aussi les dates écrites dans le message : un message contenant la date du jour est refusé comme « closed ».
- Après ce refus, renvoyer le formulaire sans recharger la page donne « Verification failed », parce que le jeton anti-robot est déjà utilisé.
- Ce n'est pas critique. À corriger seulement si le propriétaire le demande.

## Non inclus dans cette mise en production
- Notification sonore sur téléphone (ntfy) : branche `wip/ntfy-alert`, non déployée, à finaliser séparément après test réel de réception.

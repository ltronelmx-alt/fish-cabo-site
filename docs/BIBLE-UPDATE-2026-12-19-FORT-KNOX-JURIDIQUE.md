# BIBLE MAÎTRE EXOTIC · MISE À JOUR DU 19 DÉCEMBRE 2026 · FORT KNOX JURIDIQUE ET COMMERCIAL

Complément de la Bible Maître EXOTIC. Ne supprime aucune décision antérieure. Publication sur GO explicite du
propriétaire (19/12/2026). Les éléments confidentiels (analyses de risque, démarches administratives, projets de
société) sont conservés hors du dépôt public, dans le dossier privé du propriétaire.

## 1. Décisions permanentes du propriétaire
- Le client réserve une expérience de pêche : le discours commercial reste centré sur l'expérience, les bateaux, les
  capitaines, la connaissance locale, la confiance et la réputation depuis 2014.
- Aucun vocabulaire juridique ou administratif dans les contenus commerciaux (ni « intermediary », « booking agency »,
  « third-party », « we do not own the boats »… ni leurs équivalents). Le rôle exact d'Exotic est défini sobrement
  dans les Terms & Conditions uniquement.
- Ne jamais prétendre qu'Exotic possède les bateaux, emploie les capitaines ou assume la sécurité maritime.
  Formulations naturelles admises : « our selection of fishing boats », « our trusted / experienced local captains »,
  « the captains we work with », « our captains », « explore our fishing boats ».
- L'expérience réelle du fondateur (ancien capitaine et propriétaire de son propre bateau) est conservée, au passé.
- Checkout : ZÉRO case, ZÉRO clic, ZÉRO écran, ZÉRO pop-up supplémentaires. Case obligatoire du solde en espèces
  conservée. Phrase d'acceptation : « By paying your deposit, you confirm that you have read and agree to our Terms &
  Conditions and acknowledge our Privacy Policy. »
- Stripe et Wise pour l'acompte uniquement ; solde en espèces directement au capitaine ; PayPal non activé.

## 2. Ce qui a été publié
- **Terms & Conditions** (version 2026-12) : `/terms-conditions` (anglais) et la version contractuelle espagnole
  `/terminos-y-condiciones` (prévaut ; exigence de la Ley Federal de Protección al Consumidor, art. 85), plus fr, de, zh,
  hi, ja. Supprimé : modèle « tours operated by / rental agreement / liability waiver », renonciations et « covenant
  not to sue » (nuls, LFPC art. 90). Ajouté : rôle d'Exotic, obligations d'Exotic et du prestataire, autorité du
  capitaine, mineurs (Ley General de Turismo art. 58 X Ter), droit de rétractation légal (LFPC art. 51 et 56),
  défaillance du prestataire, substitution, accidents, photos avec autorisation, réclamations, preuves électroniques,
  version applicable figée.
- **Privacy Policy** (version 2026-12) : `/privacy-policy` et la version espagnole de référence `/aviso-de-privacidad`,
  plus 5 langues. Base : nouvelle Ley Federal de Protección de Datos Personales en Posesión de los Particulares (DOF
  20-03-2025) ; aucune donnée de santé demandée (données sensibles) ; prestataires techniques nommés ; ARCO (20 + 15
  jours) ; conservation des preuves 10 ans (Código de Comercio art. 49).
- **Checkout** : phrase d'acceptation validée + avis de confidentialité simplifié (texte seul, art. 16-II), mention de
  la rétractation légale dans les conditions déjà affichées. Libellé Stripe : « Booking deposit… paid to Exotic Fish
  Cabo ».
- **Contenus commerciaux** : 98 passages revus un par un ; corrigés uniquement ceux qui affirmaient une propriété ou une
  exploitation actuelle, une garantie de sécurité ou une promesse de résultat (6 langues). Tableau de décision dans le
  dossier privé.
- **Preuves numériques** : table `booking_consents` (une ligne par nouvelle réservation) : langue de la page, version et
  SHA-256 des textes présentés (dont les versions espagnoles), entité juridique, étapes présentation, demande,
  paiement initié, paiement vérifié, confirmation. Acceptation enregistrée seulement au paiement vérifié (webhook Stripe
  signé, capture PayPal, vérification Wise par le propriétaire). Réservations téléphone : aucune acceptation simulée.
  Anciennes réservations inchangées. Manifeste `src/data/legal-versions.json` généré à chaque build : son historique Git
  est le registre des versions juridiques.

## 3. Identité juridique (architecture)
- Source unique : `src/data/legal-entity.json` (exploitant, forme, dénomination, RFC et `publishRfc`, domicile, contacts,
  RNT, responsable des données, dates d'entrée en vigueur). Une entité future s'ajoute sans réécrire le site ; les
  réservations gardent l'entité du jour du dépôt.
- Les champs non validés par le propriétaire sont omis, jamais affichés en brouillon : `scripts/legal-guard.mjs` fait
  échouer tout build de production qui contiendrait un champ non rempli.
- Le RFC n'est pas publié (aucune obligation de publication sur le site identifiée).

## 4. Règles pour les automatisations et les futures modifications
- Fishing Logs et Social Media Master : règles inchangées ; ne jamais écrire « our fleet », « our boats this week » au
  sens de propriété, ni garantir un résultat.
- Toute modification d'un texte juridique : nouvelle version datée, nouvelles traductions, manifeste commité, tag Git.
- Contrôle LA POLICE obligatoire avant publication.

## 5. Publication, sauvegarde et rollback
- Publié le 20/12/2026 : `main` = `c456ce4` (avance rapide depuis `40152ec`), Workers Builds « success »,
  `deploy-info.json` = `c456ce4`.
- Sauvegarde vérifiée de la version précédente : bundle Git de `40152ec` (vérifié par `git bundle verify`), conservé
  hors dépôt public ; `40152ec` reste aussi dans l'historique de `main` et dans Cloudflare.
- Rollback : `git revert --no-edit 40152ec..c456ce4` puis push sur `main` (redéploiement automatique), ou retour de
  version dans Cloudflare. La table `booking_consents` est additive : un rollback du code la laisse intacte et sans effet.

## 6. Actions du propriétaire (hors site)
- Fournir le nom légal complet et l'adresse professionnelle à publier (LFPC art. 76 Bis III ; LFPDPPP art. 15-I),
  puis les inscrire dans `src/data/legal-entity.json` : ils s'affichent automatiquement dans les CGV, la Privacy et
  l'avis du checkout.
- Indiquer dans chaque confirmation officielle le nom du prestataire (capitaine ou propriétaire du bateau qui fournit la
  sortie), comme le prévoient les CGV §2.3 et la NOM-010-TUR-2001.
- Mineurs : à l'embarquement, vérifier le document officiel de l'adulte accompagnant (LGT art. 58 X Ter).

## 7. Ajustements du propriétaire (20/12/2026)
- Téléphone retiré de tous les textes juridiques (CGV, Privacy, versions espagnoles et traductions) : contact unique
  contact@fish-cabo.com. (Les données structurées LocalBusiness du site, invisibles, gardent le téléphone.)
- CGV : la section « Our role / Nuestro papel » est placée en dernier (section 21) ; les autres sections sont
  renumérotées (clause du solde = §3.2 ; nom du prestataire dans la confirmation = §2.3 ; météo §10 ; annulation et
  rétractation §11). Les renvois du checkout et de /book-now indiquent les sections 10 et 11.
- Décision du propriétaire (20/12/2026) : aucun remboursement, dans aucun cas. Météo ou fermeture du port : report, sinon
  bon (voucher) pour une sortie lors de la prochaine visite. Défaillance du prestataire ou bateau refusé : autre bateau,
  autre date ou bon pour la prochaine visite. La clause de rétractation (LFPC art. 51 et 56) et toutes les mentions
  de remboursement sont retirées des CGV (6 langues + espagnol), du checkout, du chatbot et des pages FAQ, About et prix,
  qui reprennent leur formulation antérieure. Risque juridique signalé au propriétaire : la loi s'applique même si les
  CGV ne la mentionnent pas.

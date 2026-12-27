# Étape 7 — campagne de tests et préparation Netlify

## Périmètre et sécurité

Exécuter cette campagne uniquement sur un projet Supabase de staging dédié, avec des comptes et des données de test. Ne pas utiliser les références, comptes ou événements de production. `PAYMENT_MODE` doit rester `mock`; aucune clé FlexPay réelle n'est nécessaire. En mode mock, le simulateur permet volontairement de confirmer un paiement sans encaissement : une mise en ligne publique ne prouve donc pas qu'un paiement a été reçu.

Préparer un événement publié, deux catégories, un compte admin actif, un vendeur actif, un vérificateur actif et un vendeur inactif. Garder les identifiants de test dans un gestionnaire sécurisé; ne pas les ajouter au dépôt.

## Matrice reproductible

Pour chaque scénario, noter l'identifiant de l'événement, les références de paiement et les codes de billet de test. Vérifier l'état final dans l'interface et, pour les invariants financiers, dans les tables accessibles à l'admin.

| Domaine | Action de test | Résultat attendu |
|---|---|---|
| Stock | Attribuer 2 places au vendeur, puis tenter une allocation supérieure au quota global | La première attribution est visible; le dépassement est refusé et l'allocation reste inchangée |
| Stock | Réduire l'allocation sous le nombre de billets vendeur encore réservés | Refus; les billets pending, valid et used consomment une place |
| Stock | Faire échouer ou annuler une demande vendeur, puis réessayer | La réservation libérée rend une place disponible |
| Stock | Initier deux ventes simultanées sur la dernière place vendeur | Une seule réservation réussit |
| Public/mock | Acheter publiquement et vérifier la demande avant simulation | Paiement pending, billet pending, aucune activation |
| Public/mock | Simuler success | Paiement success, billet valid avec code `AVI-...` et QR téléchargeable |
| Vendeur/mock | Vendre depuis son allocation | Le lien du simulateur suit une demande pending; aucune action du vendeur ne peut choisir success |
| Vendeur/mock | Simuler success | Billet valid avec code `AVI-...`; l'interface précise que le billet vendeur n'a pas de QR |
| États terminaux | Sur des demandes distinctes, simuler failed, expired et cancelled | État correspondant, billet annulé, réservation libérée, aucun point crédité |
| Idempotence | Utiliser « Tester un webhook envoyé deux fois » avec success | Un seul billet activé, une seule transaction de points, second appel idempotent |
| Contradiction | Terminer une demande en failed, puis envoyer success depuis les notifications contradictoires | Le premier état terminal reste failed; succès tardif journalisé pour réconciliation; billet non activé |
| Contradiction | Terminer une demande en success, puis envoyer failed | Paiement et billet restent success/valid; aucun second crédit ni reversal |
| Activation | Via l'API Supabase avec un compte vendeur, tenter UPDATE direct sur tickets, payment_attempts, point_transactions et seller_allocations | Écritures directes refusées |
| Références | Créer plusieurs billets et vérifier les codes ainsi que les références de paiement/commande | Codes globalement uniques; une référence de paiement n'active qu'un billet |
| Points | Comparer un vendeur à un vérificateur sur vente success et pending | Seul le vendeur reçoit une transaction sale_reward, uniquement après success |
| Points | Payer une partie ou la totalité du solde, puis annuler administrativement un billet récompensé | Écriture reversal négative; solde non négatif et dette traçable; nouveau reward compense la dette avant d'augmenter le solde |
| Remboursement | Demander puis approuver un remboursement sans le confirmer manuellement | État de demande seulement; aucun billet `refunded`, aucun enregistrement de remboursement financier |
| Remboursement | Confirmer un remboursement manuel avec référence et preuve, puis rejouer l'action | Un seul remboursement lié au paiement; billet refunded; rejeu sans double remboursement |
| RLS | Avec anon, lire événements et catégories publiés puis tenter brouillons, profils, billets, paiements et logs | Seuls les événements publiés, catégories et disponibilité publique sont lisibles |
| RLS | Avec vendeur, lire le profil, allocations, billets, paiements et points d'un autre vendeur | Aucune donnée d'un autre vendeur; aucune écriture directe dans les tables métier |
| RLS | Avec vérificateur, tenter de lire soldes, points, paiements, allocations et audit_logs | Aucun accès; seule la RPC `verify_ticket` est utilisée par le scanner |
| Rôle | Avec un utilisateur authentifié, tenter d'élever `profiles.role` ou `is_active` | Écriture refusée |
| Scanner | Laisser le scan verrouillé, puis appeler `verify_ticket` avec un billet valide | Aucun changement de statut |
| Scanner | Ouvrir le scan comme admin, scanner un billet valide deux fois et tester pending/failed/expired/cancelled/inconnu | Première validation atomique; second scan refusé avec `used_at`; états non valides refusés |
| Exports | Télécharger les exports billets et vendeurs comme admin, puis comme vendeur/vérificateur | Exports cohérents et accessibles uniquement à l'admin |

Les contrôles RLS doivent être faits avec les sessions/API de chaque rôle dans le projet de staging, pas seulement avec l'éditeur SQL Supabase (qui peut s'exécuter avec des privilèges élevés).

## Contrôle local avant Netlify

```powershell
npm run check:deployment
npm run lint
npm run build
git diff --check
```

Le contrôle de déploiement exige `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` et `SUPABASE_SERVICE_ROLE_KEY`, impose le mode mock et cherche les valeurs de secrets dans `.next/static` sans jamais les afficher. Pour l'exécuter à chaque déploiement Netlify, utiliser la commande de build `npm run build && npm run check:deployment`.

Dans Netlify, configurer les trois variables dans **Project configuration → Environment variables** pour chaque contexte utilisé (production et deploy previews). `SUPABASE_SERVICE_ROLE_KEY` doit être disponible côté fonctions serveur seulement, jamais sous un nom `NEXT_PUBLIC_*`. Ne pas configurer de secrets FlexPay réels à cette étape. `.env.local` doit rester ignoré par Git; seul `.env.example` est versionné.

Le dépôt n'a pas de `netlify.toml` ni de configuration Netlify explicite. Vérifier dans les journaux du dernier déploiement que Netlify détecte et active son runtime/adaptateur Next.js, que la commande de build est `npm run build`, et que les variables nécessaires sont aussi disponibles aux fonctions serveur, pas seulement au build. Vérifier que la version Node configurée par Netlify satisfait celle requise par Next.js 16.

## Limites de validation

Le contrôle local ne contacte pas Supabase et ne remplace pas l'exécution de la matrice sur staging. Vérifier dans un deploy preview Netlify que les variables Supabase sont définies pour le contexte concerné et que le build ainsi que les fonctions serveur passent. Ne pas configurer les secrets FlexPay réels ni déclarer l'intégration de paiements réels prête avant l'étape 8.

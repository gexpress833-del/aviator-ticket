# Phase 8 — campagne staging Netlify / Supabase

## Préparation

- Projet Supabase de staging distinct de la production.
- Appliquer les migrations `014` à `024` dans l'ordre documenté.
- `PAYMENT_MODE=mock` uniquement hors production.
- Ne jamais définir `PAYMENT_MODE=mock` en production.
- Aucun secret FlexPay réel; le webhook FlexPay doit rester `501`.
- Comptes admin, vendeur, vérificateur et acheteur public de test.
- Ne pas utiliser de données ou références réelles.

## Campagne

| Statut | Domaine | Scénario / action | Résultat attendu | Preuve / référence |
|---|---|---|---|---|
| À faire | Stock | Attribution, modification et dépassement de quota | Refus atomique hors quota | |
| À faire | Stock | Réduction sous les réservations/activations | Refus; aucune perte de réservations | |
| À faire | Stock | Deux ventes concurrentes sur la dernière place | Une seule réservation | |
| À faire | Paiement | Public USD: pending -> success | Ticket valid, QR + code `AVI-...` | |
| À faire | Paiement | Public CDF: pending -> failed/expired/cancelled | Aucun ticket valide, place libérée | |
| À faire | Paiement | Vendeur USD/CDF sur allocation | Demande mock, stock réservé, ticket vendeur sans QR | |
| À faire | Paiement | Double webhook success | Une activation, commission unique | |
| À faire | Paiement | Contradiction failed puis success | Premier état terminal conservé | |
| À faire | Paiement | Success après expiration | Aucun activation automatique; alerte/réconciliation admin | |
| À faire | Production | `PAYMENT_MODE=mock` en production | Build/runtime refusé | |
| À faire | Commissions | Vente USD/CDF et annulation/réversal | Aucun crédit double; aucun mouvement inter-devise | |
| À faire | Retraits | Solde insuffisant et bornes hors limites | RPC refusée | |
| À faire | Retraits | Deux demandes concurrentes | Réservation atomique unique/limitée | |
| À faire | Retraits | Reject/cancel/failed | `reserved_balance` relibéré | |
| À faire | Retraits | Paid | `reserved_balance` baisse, `withdrawn_total` augmente, preuve requise | |
| À faire | Scanner | Scan verrouillé | Aucun changement de ticket | |
| À faire | Scanner | Double scan concurrent | Un seul `used` avec `used_at` | |
| À faire | Scanner | Ticket pending/failed/expired/cancelled/refunded | Refus serveur | |
| À faire | Scanner | Vendeur public USD/CDF | QR public ou code manuel vendeur accepté selon format | |
| À faire | RLS | Admin/vendeur/vérificateur/anon | Isolation des rôles respectée | |
| À faire | Exports | PDF billets/vendeurs USD/CDF | Colonnes séparées; aucun total croisé | |

## Contrôle local

```powershell
npm run test
npm run lint
npm run build
npm run check:deployment
git diff --check
```

## Netlify

- Vérifier le runtime/adaptateur Next.js détecté par Netlify.
- Vérifier la version Node compatible avec Next.js 16.
- Configurer `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` et `SUPABASE_SERVICE_ROLE_KEY` pour chaque contexte nécessaire.
- `SUPABASE_SERVICE_ROLE_KEY` doit être disponible aux fonctions serveur uniquement, jamais sous `NEXT_PUBLIC_*`.
- Lancer au moins un déploiement preview hors production avec `PAYMENT_MODE=mock`.
- Ne pas mettre de secrets FlexPay réels.
- Vérifier les journaux build/fonctions et que le webhook FlexPay reste `501`.

## Limites

Les tests SQL/réels Supabase ne remplacent pas une exécution en staging avec authentification utilisateur et concurrence réseau. Les succès tardifs mock doivent rester visibles pour réconciliation admin sans activation automatique. Les montants USD et CDF doivent être rapportés séparément.

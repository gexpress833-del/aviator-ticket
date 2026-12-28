# Préparation de l'intégration FlexPay réelle

## État actuel

- Les chemins réels restent bloqués.
- Le webhook FlexPay reste `501`.
- Aucun endpoint, signature, schéma de réponse ou comportement officiel n'est inventé.
- `mock` reste réservé aux environnements de test explicitement autorisés.

## Informations officielles à fournir avant activation

- URL officielle d'initiation et méthode HTTP.
- Schémas officiels des requêtes/réponses.
- Champs de référence transaction/commande et format des montants/devises.
- Mapping officiel des statuts.
- Mécanisme officiel d'authentification et de vérification des callbacks.
- URL officielle du webhook, règles de replay et idempotence.
- Informations sandbox, identifiants de test et limites réseau.
- Processus officiel de confirmation tardive/réconciliation.

## Adaptation prévue

Créer un adaptateur serveur derrière `src/lib/payments/flexpay-contract.ts` :

- `initiate(...)`
- `query(...)`
- `verifyWebhook(...)`

Les réponses seront converties dans les états internes existants :
`pending`, `success`, `failed`, `expired`, `cancelled`.

Avant toute activation production :

- ajouter des tests avec les fixtures officielles sandbox ;
- confirmer les montants/devise/référence transaction/référence commande côté serveur ;
- vérifier la signature webhook selon la documentation officielle ;
- conserver les états terminaux immuables ;
- router les confirmations tardives vers la réconciliation admin ;
- vérifier les écritures de commissions et réversals ;
- déployer uniquement après validation staging.

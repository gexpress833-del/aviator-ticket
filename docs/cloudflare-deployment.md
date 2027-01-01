# Déploiement Cloudflare Workers (OpenNext)

Le site est déployé sur **Cloudflare Workers** via l'adaptateur [`@opennextjs/cloudflare`](https://opennext.js.org/cloudflare) (Next.js 16). Netlify n'est plus la cible de déploiement.

Site en production : **https://aviator-ticket.aviator-tickets.workers.dev** (compte Cloudflare `aviatormusic001@gmail.com`, Worker `aviator-ticket`).

## Prérequis

- Node.js `>= 22.19.0` (exigé par Wrangler 4.177 et OpenNext 1.21).
- Un compte Cloudflare avec Workers activé.
- Le dépôt Supabase du projet (schéma et migrations à jour, dont `026_live_entry_counter.sql` et `027_recruitment.sql`).
- Un compte Cloudinary avec une clé API et son secret pour le stockage privé des documents du recrutement (`type=authenticated`).

## Configuration Cloudflare

Le Worker `aviator-ticket` est décrit dans `wrangler.jsonc` :

- entrée `.open-next/worker.js`, assets statiques `.open-next/assets` (binding `ASSETS`) ;
- flags `nodejs_compat` et `global_fetch_strictly_public` ;
- binding de service `WORKER_SELF_REFERENCE` vers `aviator-ticket` ;
- cache incrémental en lecture seule basé sur les assets statiques (`open-next.config.ts`), avec `enableCacheInterception: true`. Ce mode sert les pages pré-rendues (`/`, `/disponibilite`, `/infos`) depuis le CDN sans nécessiter R2, KV ni Durable Objects.

`public/_headers` configure le cache des assets immuables et les en-têtes de sécurité des fichiers statiques. Les pages rendues par le Worker reçoivent leurs en-têtes de sécurité depuis `next.config.ts` (CSP, HSTS, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP, `poweredByHeader: false`). Les routes privées (`/admin`, `/billets`, `/tickets`, `/payments`, `/login`, `/api`, etc.) reçoivent en plus `Cache-Control: private, no-store` et `X-Robots-Tag: noindex, nofollow`.

## Variables d'environnement

### Build (et runtime pour les variables publiques)

Ces variables doivent être présentes au moment du build (`next build`) et dans l'environnement du Worker :

| Variable | Rôle |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL du projet Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clé anon Supabase (publique) |
| `NEXT_PUBLIC_APP_URL` | URL publique Cloudflare du site (ex. `https://aviator-ticket.<sous-domaine>.workers.dev`) |

En local, elles sont lues depuis `.env.local` (ignoré par Git). Pour un build CI (GitHub Actions ou Workers Builds), les définir dans les variables d'environnement du build.

### Runtime du Worker

Les variables suivantes sont lues à l'exécution par le Worker. Les secrets ne doivent **jamais** être commités ni préfixés `NEXT_PUBLIC_` :

| Variable | Type | Notes |
| --- | --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY` | secret | Strictement serveur |
| `PAYMENT_MODE` | variable | `flexpay_sandbox` ou `flexpay_live` en production ; `mock` est interdit en production |
| `FLEXPAY_REAL_ENABLED` | variable | `false` tant que l'intégration réelle n'est pas validée, sinon `true` |
| `FLEXPAY_AUTHORIZATION` | secret | En-tête d'autorisation FlexPay |
| `FLEXPAY_MERCHANT` | secret | Identifiant marchand FlexPay |
| `FLEXPAY_WEBHOOK_SECRET` | secret | Si webhook signé activé |
| `FLEXPAY_CURRENCY` | variable | `USD` par défaut |
| `FLEXPAY_CARD_PAYMENT_URL` | variable | Endpoint de paiement FlexPay |
| `FLEXPAY_CHECK_BASE_URL` | variable | Base de vérification FlexPay |
| `FLEXPAY_APP_URL` | variable | URL publique utilisée pour le callback (`/payments/webhook`) |
| `FLEXPAY_WEBHOOK_URL` | variable | URL publique du webhook (documentation/configuration) |
| `CLOUDINARY_CLOUD_NAME` | secret serveur | Nom du cloud Cloudinary utilisé pour les documents privés du recrutement |
| `CLOUDINARY_API_KEY` | secret serveur | Clé API Cloudinary (authentification Basic côté serveur uniquement) |
| `CLOUDINARY_API_SECRET` | secret serveur | Secret API Cloudinary utilisé pour les uploads signés et les URL de livraison privées |

Exemples (à exécuter une fois authentifié sur Cloudflare) :

```bash
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put FLEXPAY_AUTHORIZATION
npx wrangler secret put FLEXPAY_MERCHANT
npx wrangler secret put FLEXPAY_WEBHOOK_SECRET
npx wrangler secret put CLOUDINARY_CLOUD_NAME
npx wrangler secret put CLOUDINARY_API_KEY
npx wrangler secret put CLOUDINARY_API_SECRET

npx wrangler secret put PAYMENT_MODE          # flexpay_live ou flexpay_sandbox
npx wrangler secret put FLEXPAY_REAL_ENABLED  # false ou true
npx wrangler secret put NEXT_PUBLIC_SUPABASE_URL
npx wrangler secret put NEXT_PUBLIC_SUPABASE_ANON_KEY
npx wrangler secret put NEXT_PUBLIC_APP_URL
npx wrangler secret put FLEXPAY_APP_URL
```

Les variables non secrètes peuvent aussi être définies dans **Workers & Pages → aviator-ticket → Settings → Variables and Secrets**, ou dans une section `vars` de `wrangler.jsonc` (ne pas y mettre de secret).

## Recrutement des Ambassadeurs : migration et stockage privé

Le module de recrutement (`/recrutement`, `/recrutement/suivi`, `/activation-vendeur`, `/admin/recruitment`) dépend de :

1. **La migration Supabase** `supabase/migrations/027_recruitment.sql`, à exécuter dans l'éditeur SQL Supabase (ou via la CLI) **avant** le déploiement. Elle crée les tables `recruitment_settings`, `recruitment_steps`, `ambassador_applications`, `application_documents`, `seller_invites`, les colonnes d'identité/avatar de `profiles`, l'unicité du téléphone normalisé, et verrouille RLS (aucun accès direct `anon`/`authenticated`, tout passe par le serveur en service role).
2. **Les trois secrets Cloudinary** (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`), à définir avec `npx wrangler secret put ...` en production, et dans `.env.local` / `.dev.vars` en local. Aucun préfixe `NEXT_PUBLIC_` : ils ne sont jamais exposés au navigateur.

Comportement attendu :

- tant que les variables Cloudinary manquent, la page publique affiche « candidatures momentanément indisponibles » et `POST /api/recruitment/apply` renvoie `503` ;
- le recrutement est **fermé par défaut** (`recruitment_settings.is_open = false`). L'admin l'ouvre depuis **Administration → Recrutement** ; l'état est vérifié côté interface et de nouveau côté serveur (fermé = `403`) ;
- les trois captures (carte d'électeur recto/verso, photo passeport) sont prises uniquement par la caméra côté navigateur, compressées puis envoyées au serveur qui les dépose dans Cloudinary en `type=authenticated` sous `aviator/recrutement/...` ;
- les documents ne sont jamais servis par une URL Cloudinary publique : l'admin les consulte via la route serveur authentifiée `/api/admin/recruitment/documents/[documentId]`, le vendeur via `/api/profile/avatar` (photo passeport promue comme avatar) ;
- la promotion d'une candidature acceptée crée un compte Auth sans mot de passe et un lien d'activation unique (`/activation-vendeur?token=...`, valable 72 h, hash SHA-256 stocké uniquement). Aucun mot de passe générique n'est créé ;
- les documents des candidatures rejetées sont supprimés automatiquement après 30 jours (purge opportuniste planifiée via `after()` à chaque dépôt, suivi et ouverture de l'admin).

Vérification rapide après déploiement :

```bash
curl -I https://aviator-ticket.aviator-tickets.workers.dev/recrutement
curl -I https://aviator-ticket.aviator-tickets.workers.dev/recrutement/suivi
curl -I "https://aviator-ticket.aviator-tickets.workers.dev/activation-vendeur?token=test"
curl -X POST https://aviator-ticket.aviator-tickets.workers.dev/api/recruitment/apply \
  -H "Content-Type: application/json" -d '{}'
```

- `/recrutement` et `/recrutement/suivi` : `200`, `Cache-Control: private, no-store`, `X-Robots-Tag: noindex, nofollow` ;
- `POST /api/recruitment/apply` avec recrutement fermé : `403` (message « Le recrutement est actuellement fermé. ») ou `503` tant que la migration/Cloudinary n'est pas configuré ;
- `/admin/recruitment` sans session admin : redirection vers `/login?next=...`.

## Aperçu local dans le runtime Cloudflare

1. Créer `.dev.vars` à partir de `.env.local` (fichier ignoré par Git), avec au minimum :
   - `PAYMENT_MODE=flexpay_live` (ou `flexpay_sandbox`) car le build est en mode production ;
   - `FLEXPAY_REAL_ENABLED=false` pour un aperçu sans paiement réel ;
   - les clés Supabase et URLs publiques ;
   - les trois variables Cloudinary pour tester le dépôt des candidatures.
2. Lancer :

```bash
npm run preview
```

La commande construit l'application, copie le cache statique dans les assets, puis démarre Wrangler sur `http://localhost:8787`. Le serveur de développement Next.js classique reste disponible via `npm run dev` (`http://localhost:3000`) et lit `.env.local`.

> OpenNext signale que Windows n'est pas pleinement pris en charge (WSL recommandé). Le build et l'aperçu fonctionnent sur Windows, mais préférer Linux/WSL pour les déploiements de production.

## Déployer

1. Se connecter à Cloudflare :

```bash
npx wrangler login
```

Pour la CI, définir `CLOUDFLARE_API_TOKEN` et `CLOUDFLARE_ACCOUNT_ID` à la place.

2. Vérifier la configuration du build local (`.env.local` renseigné, `PAYMENT_MODE` non mock pour la production), puis déployer :

```bash
npm run deploy
```

`opennextjs-cloudflare deploy` construit l'application, met à jour le cache statique et publie le Worker. Le Worker pèse environ 2,3 Mio compressé (limite plan gratuit : 3 Mio).

3. URL du Worker : `https://aviator-ticket.aviator-tickets.workers.dev` (sous-domaine `aviator-tickets` du compte). Mettre à jour si nécessaire :

   - `NEXT_PUBLIC_APP_URL` et `FLEXPAY_APP_URL` dans `.env.local` (build) et dans les secrets du Worker (`npx wrangler secret bulk .dev.vars`) ;
   - `FLEXPAY_WEBHOOK_URL` et la callback FlexPay (`https://aviator-ticket.aviator-tickets.workers.dev/payments/webhook`) ;
   - dans Supabase **Authentication → URL Configuration** :
     - Site URL : `https://aviator-ticket.aviator-tickets.workers.dev` ;
     - Redirect URLs : `https://aviator-ticket.aviator-tickets.workers.dev/auth/callback` et `http://localhost:3000/auth/callback` (développement local).

   Puis relancer `npm run deploy` pour que les variables `NEXT_PUBLIC_*` soient intégrées au build.

> **Important** : la récupération de mot de passe dans le runtime Cloudflare utilise la variable `NEXT_PUBLIC_APP_URL` côté serveur (`https://aviator-ticket.aviator-tickets.workers.dev/auth/callback?next=/reset-password`). Tant que cette URL n'est pas ajoutée dans Supabase Auth (Site URL + Redirect URLs), Supabase remplace le lien par l'ancienne Site URL (Netlify).

Optionnel : associer un domaine personnalisé dans **Workers & Pages → aviator-ticket → Settings → Domains & Routes**, puis remplacer les URLs ci-dessus.

## Vérifications après déploiement

```bash
curl -I https://<domaine>/
curl -I https://<domaine>/login
curl -I https://<domaine>/manifest.webmanifest
```

Contrôler notamment :

- `/` : `200`, CSP, HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, absence de `X-Powered-By` ;
- `/login`, `/forgot-password`, `/reset-password` : `Cache-Control: private, no-store` et `X-Robots-Tag: noindex, nofollow` ;
- `/admin`, `/scan`, `/vendeur` sans session : redirection `307` vers `/login?next=...` avec `Cache-Control: private, no-store` ;
- `/admin/recruitment` sans session admin : redirection vers `/login?next=...`, et `403`/redirection pour un rôle non admin ;
- `/recrutement`, `/recrutement/charte`, `/recrutement/suivi`, `/activation-vendeur` : pages publiques non indexées, sans cache, et formulaire de candidature masqué quand le recrutement est fermé ;
- `/api/public/availability` : `404` volontaire (le stock n'est jamais public) ;
- `/api/public/tickets/verify` : vérification par code uniquement, sans nom du propriétaire ni date d'achat ;
- `/manifest.webmanifest`, `/sw.js`, `/icons/*`, `/offline.html` : `200` et en-têtes de cache attendus ;
- installation PWA sur Android et iPhone, icône Aviator ;
- parcours `/forgot-password` → email Supabase → `/auth/callback` → `/reset-password`.

## Sécurité

- `SUPABASE_SERVICE_ROLE_KEY`, `FLEXPAY_AUTHORIZATION`, `FLEXPAY_MERCHANT` et les secrets `CLOUDINARY_*` restent côté serveur uniquement.
- `PAYMENT_MODE=mock` est refusé dès que `NODE_ENV=production`.
- Les documents du recrutement sont stockés en Cloudinary `type=authenticated` et livrés via des URL signées éphémères générées côté serveur ; aucune clé Cloudinary ni URL privée permanente ne transite vers le navigateur.
- La clé `CLOUDINARY_API_SECRET` ne doit jamais être préfixée `NEXT_PUBLIC_` (le script `npm run check:deployment` échoue si c'est le cas).
- Les pages privées et les API ne sont jamais mises en cache par le service worker ni par le CDN.
- Aucun secret ni fichier `.env.local` / `.dev.vars` ne doit être commité (voir `.gitignore`).

# Aviator Tickets

Billetterie officielle Aviator Music : Next.js 16 (App Router), Supabase (Auth + Postgres), PWA installable et déploiement **Cloudflare Workers** via OpenNext.

Production : https://aviator-ticket.aviator-tickets.workers.dev

## Fonctionnalités

- Catalogue public sans stock ni capacité exposés.
- Vérification publique d'un billet par son code uniquement, sans nom du propriétaire ni date d'achat.
- Compteur d'entrées et scanner réservés aux rôles autorisés (`verificateur`, `admin`).
- Navigation responsive (menu hamburger sous `xl`), récupération de mot de passe par email.
- PWA avec icône Aviator (Android et iPhone), sans mise en cache des pages privées ni des billets.
- En-têtes de sécurité (CSP, HSTS, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP) et `poweredByHeader: false`.

## Développement local

Prérequis : Node.js `>= 22.19.0`, npm.

```bash
npm install
cp .env.example .env.local   # renseigner les variables, ne jamais commiter .env.local
npm run dev
```

Ouvrir [http://localhost:3000](http://localhost:3000). En développement, `PAYMENT_MODE=mock` active le simulateur de paiement ; il est interdit en production.

## Déploiement Cloudflare

Le projet est configuré pour Cloudflare Workers (`.open-next/worker.js`, assets statiques et cache incrémental dans `open-next.config.ts` / `wrangler.jsonc`).

```bash
npx wrangler login
npm run preview   # build + aperçu local dans le runtime Cloudflare (http://localhost:8787)
npm run deploy    # build + déploiement du Worker
```

Guide complet (variables, secrets, Supabase Auth, vérifications post-déploiement) : [`docs/cloudflare-deployment.md`](docs/cloudflare-deployment.md).

## Tests et contrôles

```bash
npm run lint
npx tsc --noEmit
npm test
npm run check:deployment   # contrôle des variables et absence de secrets dans le build
```

## Structure utile

- `src/app` : pages et routes API (App Router).
- `src/lib/supabase` : clients Supabase (navigateur, serveur, admin service role côté serveur uniquement).
- `src/proxy.ts` : protection des routes `/admin`, `/vendeur`, `/scan`, `/login`.
- `supabase/migrations` : migrations SQL (dont `026_live_entry_counter.sql`).
- `public` : manifest PWA, service worker, icônes, `_headers` Cloudflare.
- `wrangler.jsonc`, `open-next.config.ts`, `public/_headers` : configuration Cloudflare.

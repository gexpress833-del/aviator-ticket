import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("Cloudflare Workers configuration targets OpenNext with static assets cache", async () => {
  const wrangler = JSON.parse(await readFile("wrangler.jsonc", "utf8"));
  const openNextConfig = await readFile("open-next.config.ts", "utf8");
  const packageJson = JSON.parse(await readFile("package.json", "utf8"));
  const gitignore = await readFile(".gitignore", "utf8");

  assert.equal(wrangler.main, ".open-next/worker.js");
  assert.equal(wrangler.name, "aviator-ticket");
  assert.match(wrangler.compatibility_date, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(wrangler.compatibility_date >= "2024-09-23");
  assert.ok(wrangler.compatibility_flags.includes("nodejs_compat"));
  assert.ok(wrangler.compatibility_flags.includes("global_fetch_strictly_public"));
  assert.equal(wrangler.assets.directory, ".open-next/assets");
  assert.equal(wrangler.assets.binding, "ASSETS");
  assert.ok(
    wrangler.services.some(
      (service) =>
        service.binding === "WORKER_SELF_REFERENCE" && service.service === wrangler.name,
    ),
  );

  assert.match(openNextConfig, /defineCloudflareConfig/);
  assert.match(openNextConfig, /staticAssetsIncrementalCache/);
  assert.match(openNextConfig, /enableCacheInterception:\s*true/);

  assert.equal(packageJson.engines?.node, ">=22.19.0");
  assert.ok(packageJson.devDependencies["@opennextjs/cloudflare"]);
  assert.ok(packageJson.devDependencies.wrangler);
  for (const script of ["preview", "deploy", "upload", "cf-typegen"]) {
    assert.ok(packageJson.scripts[script], `script ${script} manquant`);
  }
  assert.match(packageJson.scripts.deploy, /opennextjs-cloudflare deploy/);
  assert.match(packageJson.scripts.preview, /opennextjs-cloudflare preview/);

  assert.match(gitignore, /\/\.open-next\//);
  assert.match(gitignore, /\/\.wrangler\//);
  assert.match(gitignore, /\.dev\.vars/);
  assert.equal(existsSync("netlify.toml"), false);
});

test("Cloudflare security headers protect private routes and documents", async () => {
  const nextConfig = await readFile("next.config.ts", "utf8");
  const proxy = await readFile("src/proxy.ts", "utf8");
  const headersFile = await readFile("public/_headers", "utf8");

  assert.match(nextConfig, /poweredByHeader:\s*false/);
  assert.match(nextConfig, /initOpenNextCloudflareForDev/);
  assert.doesNotMatch(nextConfig, /cacheComponents:\s*true/);
  for (const directive of [
    /"default-src 'self'"/,
    /"frame-ancestors 'none'"/,
    /"object-src 'none'"/,
    /"base-uri 'self'"/,
    /upgrade-insecure-requests/,
    /Strict-Transport-Security/,
    /X-Frame-Options/,
    /X-Content-Type-Options/,
    /Referrer-Policy/,
    /Permissions-Policy/,
    /Cross-Origin-Opener-Policy/,
    /Cross-Origin-Resource-Policy/,
  ]) {
    assert.match(nextConfig, directive);
  }
  for (const route of [
    "/admin/:path*",
    "/vendeur/:path*",
    "/scan/:path*",
    "/profile/:path*",
    "/billets/:path*",
    "/tickets/:path*",
    "/payments/:path*",
    "/login/:path*",
    "/forgot-password/:path*",
    "/reset-password/:path*",
    "/auth/:path*",
    "/api/:path*",
  ]) {
    assert.ok(nextConfig.includes(`"${route}"`), `route privée non couverte : ${route}`);
  }
  assert.match(nextConfig, /Cache-Control", value: "private, no-store, max-age=0/);
  assert.match(nextConfig, /X-Robots-Tag", value: "noindex, nofollow/);

  assert.match(proxy, /NextResponse\.redirect\(loginUrl\)/);
  assert.match(proxy, /redirectResponse\.headers\.set\("Cache-Control", "private, no-store, max-age=0"\)/);
  assert.match(proxy, /redirectResponse\.headers\.set\("X-Robots-Tag", "noindex, nofollow"\)/);

  assert.match(headersFile, /X-Content-Type-Options: nosniff/);
  assert.match(headersFile, /\/_next\/static\/\*\r?\n\s+Cache-Control: public, max-age=31536000, immutable/);
  assert.match(headersFile, /\/offline\.html[\s\S]*connect-src 'none'/);
  assert.doesNotMatch(
    headersFile,
    /^\/(admin|api|tickets|payments|profile|login|billets|scan|vendeur|auth)/m,
  );
});

test("environment example and deployment guide point to Cloudflare", async () => {
  const envExample = await readFile(".env.example", "utf8");
  const guide = await readFile("docs/cloudflare-deployment.md", "utf8");
  const readme = await readFile("README.md", "utf8");

  assert.doesNotMatch(envExample, /netlify/i);
  assert.match(envExample, /FLEXPAY_WEBHOOK_URL=https:\/\/aviator-ticket\.<sous-domaine>\.workers\.dev\/payments\/webhook/);
  assert.match(envExample, /SUPABASE_SERVICE_ROLE_KEY=/);
  assert.match(guide, /npx wrangler login/);
  assert.match(guide, /npm run deploy/);
  assert.match(guide, /`mock` est interdit en production/);
  assert.match(guide, /\/auth\/callback/);
  assert.match(guide, /\/api\/public\/availability/);
  assert.match(readme, /docs\/cloudflare-deployment\.md/);
});

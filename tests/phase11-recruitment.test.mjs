import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("recruitment schema keeps applications private and stores only invite hashes", async () => {
  const migration = await readFile(
    "supabase/migrations/027_recruitment.sql",
    "utf8",
  );

  for (const table of [
    "recruitment_settings",
    "recruitment_steps",
    "ambassador_applications",
    "application_documents",
    "seller_invites",
  ]) {
    assert.match(
      migration,
      new RegExp(`create table if not exists public\\.${table}\\b`, "i"),
      `table manquante : ${table}`,
    );
  }
  assert.match(migration, /values \(1, false\)/);
  assert.match(
    migration,
    /create unique index if not exists profiles_normalized_phone_unique_idx\s+on public\.profiles \(public\.normalize_cd_phone\(phone\)\)/,
  );
  assert.match(migration, /create or replace function public\.normalize_cd_phone/);
  assert.match(migration, /token_hash text not null unique check \(char_length\(token_hash\) = 64\)/);
  assert.match(migration, /enable row level security/);
  assert.match(
    migration,
    /revoke all on table public\.%I from public, anon, authenticated/,
  );
  assert.match(
    migration,
    /grant all on table public\.%I to service_role/,
  );
  assert.doesNotMatch(migration, /grant .* to anon/i);
  assert.doesNotMatch(migration, /grant .* to authenticated/i);
  assert.match(migration, /avatar_public_id text/);
  assert.match(migration, /status in \('submitted', 'in_review', 'accepted', 'rejected', 'promoted'\)/);
});

test("public application API enforces opening, validation, privacy and rollback", async () => {
  const applyRoute = await readFile("src/app/api/recruitment/apply/route.ts", "utf8");
  const constants = await readFile("src/lib/recruitment/constants.ts", "utf8");
  const validation = await readFile("src/lib/recruitment/validation.ts", "utf8");

  assert.match(applyRoute, /settings\?\.is_open !== true/);
  assert.match(applyRoute, /return fail\(403, "Le recrutement est actuellement fermé\."\)/);
  assert.match(applyRoute, /isCloudinaryConfigured\(\)/);
  assert.match(applyRoute, /validateApplicationFields\(body, new Date\(\)\)/);
  assert.match(applyRoute, /validateDocumentsPayload\(body\.documents, MAX_DOCUMENT_BYTES\)/);
  assert.match(applyRoute, /body\.website/);
  assert.match(applyRoute, /cleanupUploads\(uploaded\)/);
  assert.match(applyRoute, /charter_version: RECRUITMENT_CHARTER_VERSION/);
  assert.match(applyRoute, /charter_accepted_at: nowIso/);
  assert.match(applyRoute, /privacy_accepted_at: nowIso/);
  assert.match(applyRoute, /submission_ip_hash: ipHash/);
  assert.match(applyRoute, /status: "submitted"/);
  assert.doesNotMatch(applyRoute, /auth\.admin/);
  assert.doesNotMatch(applyRoute, /createUser/);
  assert.doesNotMatch(applyRoute, /buyer_name|buyer_phone/);
  assert.match(constants, /MAX_DOCUMENT_BYTES = 2_500_000/);
  assert.match(constants, /RECRUITMENT_INVITE_TTL_HOURS = 72/);
  assert.match(constants, /REJECTED_DOCUMENTS_RETENTION_DAYS = 30/);
  assert.match(validation, /isAtLeast18/);
  assert.match(validation, /maxBirthDateFor18/);
  assert.match(validation, /23456789ABCDEFGHJKLMNPQRSTUVWXYZ/);
});

test("public tracking exposes only status and steps, never personal data", async () => {
  const trackRoute = await readFile("src/app/api/recruitment/track/route.ts", "utf8");

  assert.match(trackRoute, /normalizeTrackingCode/);
  assert.match(trackRoute, /isTrackingCodeFormat/);
  const responseBlock = trackRoute.slice(trackRoute.indexOf("return NextResponse.json"));
  assert.match(responseBlock, /trackingCode:/);
  assert.match(responseBlock, /statusLabel:/);
  assert.match(responseBlock, /currentStepName:/);
  assert.doesNotMatch(responseBlock, /\bemail\b/);
  assert.doesNotMatch(responseBlock, /\bphone\b/);
  assert.doesNotMatch(responseBlock, /\bfirst_name\b|\blast_name\b/);
  assert.doesNotMatch(responseBlock, /admin_notes/);
  assert.doesNotMatch(responseBlock, /documents/);
});

test("documents are captured from camera only and stored privately in Cloudinary", async () => {
  const camera = await readFile(
    "src/components/recruitment/document-camera-capture.tsx",
    "utf8",
  );
  const form = await readFile(
    "src/components/recruitment/recruitment-application-form.tsx",
    "utf8",
  );
  const cloudinary = await readFile("src/lib/recruitment/cloudinary.ts", "utf8");

  assert.match(camera, /navigator\.mediaDevices\.getUserMedia/);
  assert.match(camera, /facingMode/);
  assert.match(camera, /toDataURL\("image\/jpeg"/);
  assert.doesNotMatch(camera, /type="file"/);
  assert.doesNotMatch(camera, /<input[^>]+file/i);
  assert.doesNotMatch(form, /type="file"/);
  assert.match(form, /DocumentCameraCapture/);
  assert.match(form, /charterAccepted/);
  assert.match(form, /privacyAccepted/);
  assert.match(form, /\/api\/recruitment\/apply/);
  assert.match(form, /ton code de suivi/i);

  assert.match(cloudinary, /import "server-only"/);
  assert.match(cloudinary, /type", "authenticated"/);
  assert.match(cloudinary, /Basic \$\{Buffer\.from/);
  assert.match(cloudinary, /image\/authenticated\/s--\$\{signature\}--/);
  assert.match(cloudinary, /createHash\("sha1"\)/);
  assert.doesNotMatch(cloudinary, /NEXT_PUBLIC_/);
});

test("promotion creates the seller account without a password and sends a single-use invite", async () => {
  const promote = await readFile("src/lib/recruitment/promote.ts", "utf8");
  const activation = await readFile("src/lib/recruitment/activation.ts", "utf8");
  const actions = await readFile(
    "src/app/activation-vendeur/actions.ts",
    "utf8",
  );
  const page = await readFile("src/app/activation-vendeur/page.tsx", "utf8");
  const adminActions = await readFile(
    "src/app/admin/recruitment/actions.ts",
    "utf8",
  );

  assert.match(promote, /admin\.auth\.admin\.createUser\(\{/);
  assert.doesNotMatch(promote, /password:/);
  assert.match(promote, /is_active: false/);
  assert.match(promote, /randomBytes\(32\)\.toString\("base64url"\)/);
  assert.match(promote, /createHash\("sha256"\)/);
  assert.match(promote, /token_hash: tokenHash/);
  assert.match(promote, /revoked_at: nowIso/);
  assert.match(promote, /normalizePhone\(profile\.phone\) === normalizedPhone/);
  assert.match(promote, /avatar_public_id: passport\.cloudinary_public_id/);
  assert.match(promote, /\/activation-vendeur/);
  assert.match(promote, /already_active/);

  assert.match(activation, /TOKEN_PATTERN/);
  assert.match(activation, /expires_at/);
  assert.match(activation, /used_at/);
  assert.match(activation, /revoked_at/);
  assert.match(activation, /\.is\("used_at", null\)/);
  assert.match(activation, /\.is\("revoked_at", null\)/);
  assert.match(activation, /\.gt\("expires_at", nowIso\)/);
  assert.match(activation, /admin\.auth\.admin\.updateUserById/);
  assert.match(activation, /is_active: true/);
  assert.match(activation, /validateActivationPassword/);

  assert.match(actions, /activateSellerWithInvite/);
  assert.match(actions, /signInWithPassword/);
  assert.match(actions, /redirect\("\/vendeur"\)/);
  assert.match(page, /inspectSellerInvite/);
  assert.match(page, /robots: \{ index: false, follow: false \}/);

  assert.match(adminActions, /requireRole\(\["admin"\]\)/);
  assert.match(adminActions, /current\.status === "promoted"/);
  assert.match(adminActions, /documents_purged/);
});

test("admin recruitment, public pages and navigation are wired", async () => {
  const adminPage = await readFile("src/app/admin/recruitment/page.tsx", "utf8");
  const adminDetail = await readFile(
    "src/app/admin/recruitment/[id]/page.tsx",
    "utf8",
  );
  const adminNav = await readFile("src/components/admin/admin-navigation.tsx", "utf8");
  const publicPage = await readFile("src/app/recrutement/page.tsx", "utf8");
  const charterPage = await readFile("src/app/recrutement/charte/page.tsx", "utf8");
  const trackingPage = await readFile("src/app/recrutement/suivi/page.tsx", "utf8");
  const privacyPage = await readFile("src/app/confidentialite/page.tsx", "utf8");
  const header = await readFile(
    "src/components/storefront/storefront-header.tsx",
    "utf8",
  );
  const navigation = await readFile(
    "src/components/storefront/storefront-navigation.tsx",
    "utf8",
  );
  const promoteButton = await readFile(
    "src/components/admin/promote-application-button.tsx",
    "utf8",
  );
  const documentRoute = await readFile(
    "src/app/api/admin/recruitment/documents/[documentId]/route.ts",
    "utf8",
  );
  const avatarRoute = await readFile("src/app/api/profile/avatar/route.ts", "utf8");

  assert.match(adminPage, /requireRole\(\["admin"\]\)/);
  assert.match(adminPage, /scheduleRejectedDocumentsPurge\(\)/);
  assert.match(adminPage, /setRecruitmentOpen/);
  assert.match(adminPage, /createRecruitmentStep/);
  assert.match(adminPage, /updateRecruitmentStep/);
  assert.match(adminPage, /moveRecruitmentStep/);
  assert.match(adminPage, /isCloudinaryConfigured\(\)/);
  assert.match(adminDetail, /requireRole\(\["admin"\]\)/);
  assert.match(adminDetail, /updateApplication/);
  assert.match(adminDetail, /PromoteApplicationButton/);
  assert.match(adminDetail, /\/api\/admin\/recruitment\/documents\//);
  assert.match(adminNav, /href: "\/admin\/recruitment"/);
  assert.match(publicPage, /getPublicRecruitmentState/);
  assert.match(publicPage, /state\.isOpen/);
  assert.match(charterPage, /RECRUITMENT_CHARTER_TITLE/);
  assert.match(trackingPage, /TrackingLookup/);
  assert.match(privacyPage, /supprimés automatiquement/);
  assert.match(header, /href="\/recrutement"/);
  assert.match(navigation, /label: "Ambassadeurs"/);
  assert.match(
    promoteButton,
    /\/api\/admin\/recruitment\/applications\/\$\{encodeURIComponent\(applicationId\)\}\/promote/,
  );
  assert.match(promoteButton, /clipboard\.writeText/);
  assert.match(documentRoute, /requireApiRole\(\["admin"\]\)/);
  assert.match(documentRoute, /buildSignedCloudinaryUrl/);
  assert.match(avatarRoute, /requireApiRole\(\["admin", "vendeur", "verificateur"\]\)/);
  assert.match(avatarRoute, /c_fill,g_face,w_320,h_320,q_auto/);
});

test("recruitment configuration documents Cloudinary, private paths and env example", async () => {
  const nextConfig = await readFile("next.config.ts", "utf8");
  const envExample = await readFile(".env.example", "utf8");
  const guide = await readFile("docs/cloudflare-deployment.md", "utf8");
  const checkScript = await readFile("scripts/check-deployment-env.mjs", "utf8");

  for (const route of [
    '"/recrutement"',
    '"/recrutement/:path*"',
    '"/activation-vendeur"',
    '"/activation-vendeur/:path*"',
  ]) {
    assert.ok(nextConfig.includes(route), `route absente : ${route}`);
  }
  assert.match(envExample, /CLOUDINARY_CLOUD_NAME=/);
  assert.match(envExample, /CLOUDINARY_API_KEY=/);
  assert.match(envExample, /CLOUDINARY_API_SECRET=/);
  assert.doesNotMatch(envExample, /NEXT_PUBLIC_.*CLOUDINARY/);
  assert.match(guide, /027_recruitment\.sql/);
  assert.match(guide, /npx wrangler secret put CLOUDINARY_API_SECRET/);
  assert.match(guide, /CLOUDINARY_API_SECRET/);
  assert.match(guide, /\/activation-vendeur/);
  assert.match(checkScript, /CLOUDINARY_CLOUD_NAME/);
  assert.match(checkScript, /NEXT_PUBLIC_.*CLOUDINARY/);
});

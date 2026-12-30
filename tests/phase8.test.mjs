import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  calculateSellerCommissionAmount,
  parseMoneyToMinorUnits,
} from "../src/lib/wallets/format-money.ts";
import {
  assertMockPaymentMode,
  resolvePaymentMode,
} from "../src/lib/payments/payment-mode-policy.ts";
import {
  terminalStateConflict,
  terminalPaymentStates,
} from "../src/lib/payments/payment-state-policy.ts";
import { validateWithdrawalBounds } from "../src/lib/payments/withdrawal-policy.ts";

test("payment mode is mandatory, allowlisted and mock is forbidden in production", () => {
  assert.throws(() => resolvePaymentMode(undefined, "production"), /obligatoire/);
  assert.throws(() => resolvePaymentMode("unknown", "production"), /invalide/);
  assert.throws(() => resolvePaymentMode("mock", "production"), /interdit/);
  assert.equal(assertMockPaymentMode("mock", "development"), "mock");
  assert.throws(() => assertMockPaymentMode("flexpay_sandbox", "development"), /simulateur/);
});

test("terminal payment states preserve the first terminal result", () => {
  assert.deepEqual([...terminalPaymentStates], ["success", "failed", "expired", "cancelled"]);
  assert.equal(terminalStateConflict("failed", "success"), true);
  assert.equal(terminalStateConflict("success", "failed"), true);
  assert.equal(terminalStateConflict("success", "success"), false);
  assert.equal(terminalStateConflict("pending", "success"), false);
});

test("money calculations use integer minor units and commissions are exact", () => {
  assert.equal(parseMoneyToMinorUnits("12.34"), 1234n);
  assert.equal(parseMoneyToMinorUnits("12"), 1200n);
  assert.equal(
    calculateSellerCommissionAmount({
      markup: "10.00",
      type: "percent",
      ratePct: "70",
      fixedAmount: "0",
    }),
    "7.00",
  );
});

test("withdrawal bounds are enforced", () => {
  assert.equal(validateWithdrawalBounds(50, 10, 100), 50);
  assert.throws(() => validateWithdrawalBounds(5, 10, 100), /minimum/);
  assert.throws(() => validateWithdrawalBounds(101, 10, 100), /maximum/);
});

test("consolidation migrations retain SQL row locks and scanner snapshot checks", async () => {
  const allocationMigration = await readFile(
    "supabase/migrations/014_seller_ticket_allocations.sql",
    "utf8",
  );
  const currencyMigration = await readFile(
    "supabase/migrations/021_multicurrency_pricing_commissions.sql",
    "utf8",
  );
  const consolidationMigration = await readFile(
    "supabase/migrations/024_consolidation_fixes.sql",
    "utf8",
  );

  assert.match(allocationMigration, /for update/i);
  assert.match(currencyMigration, /for update/i);
  assert.match(consolidationMigration, /v_attempt\.currency is distinct from v_ticket\.currency/i);
  assert.match(consolidationMigration, /create or replace function public\.verify_ticket/i);
});

test("live entry counter is authenticated and public ticket catalogue hides exact stock", async () => {
  const migration = await readFile(
    "supabase/migrations/026_live_entry_counter.sql",
    "utf8",
  );
  const publicAvailabilityRoute = await readFile(
    "src/app/api/public/availability/route.ts",
    "utf8",
  );
  const publicTicketVerificationRoute = await readFile(
    "src/app/api/public/tickets/verify/route.ts",
    "utf8",
  );
  const publicTicketVerificationPage = await readFile(
    "src/components/storefront/ticket-authenticity-check.tsx",
    "utf8",
  );

  assert.match(migration, /security definer/i);
  assert.match(migration, /set search_path = public, pg_temp/i);
  assert.match(migration, /auth\.uid\(\)/i);
  assert.match(migration, /role not in \('verificateur', 'admin'\)/i);
  assert.match(migration, /status::text = 'used'[\s\S]*used_at is not null/i);
  assert.match(migration, /revoke all on function public\.get_event_entry_count/i);
  assert.match(migration, /grant execute on function public\.get_event_entry_count\(uuid\)[\s\S]*to authenticated/i);
  assert.match(migration, /revoke select \(total_quota, sold_count\)/i);
  assert.match(migration, /as is_available/i);
  assert.match(publicAvailabilityRoute, /status:\s*404/);
  assert.doesNotMatch(publicAvailabilityRoute, /public_remaining|total_quota|sold_count/);
  assert.match(publicTicketVerificationRoute, /return NextResponse\.json\(\{ outcome: "valid", event: publicEvent \}/);
  assert.doesNotMatch(publicTicketVerificationRoute, /buyer_name|buyer_phone|created_at/);
  assert.match(publicTicketVerificationPage, /fetch\("\/api\/public\/tickets\/verify"/);
  assert.match(publicTicketVerificationPage, /Date de l’événement/);
  assert.doesNotMatch(publicTicketVerificationPage, /buyer_name|buyer_phone|date d’achat/i);
});

test("account recovery uses a private Supabase recovery link and password visibility controls", async () => {
  const loginPage = await readFile("src/app/login/page.tsx", "utf8");
  const forgotPasswordPage = await readFile(
    "src/app/forgot-password/page.tsx",
    "utf8",
  );
  const resetPasswordPage = await readFile(
    "src/app/reset-password/page.tsx",
    "utf8",
  );
  const authCallback = await readFile("src/app/auth/callback/route.ts", "utf8");
  const passwordInput = await readFile(
    "src/components/auth/password-visibility-input.tsx",
    "utf8",
  );

  assert.match(loginPage, /Mot de passe oublié \?/);
  assert.match(loginPage, /PasswordVisibilityInput/);
  assert.match(forgotPasswordPage, /resetPasswordForEmail/);
  assert.match(forgotPasswordPage, /Same response for existing and unknown addresses/);
  assert.match(forgotPasswordPage, /\/auth\/callback/);
  assert.match(authCallback, /exchangeCodeForSession/);
  assert.match(authCallback, /safeNextPath/);
  assert.match(resetPasswordPage, /auth\.updateUser\(\{ password \}\)/);
  assert.match(resetPasswordPage, /password !== confirmation/);
  assert.match(passwordInput, /visible \? "text" : "password"/);
  assert.match(passwordInput, /aria-pressed=\{visible\}/);
});

test("FlexPay real adapter is disabled unless explicitly enabled", async () => {
  const previous = process.env.FLEXPAY_REAL_ENABLED;
  delete process.env.FLEXPAY_REAL_ENABLED;
  const { getRealFlexPayMode, assertRealFlexPayEnabled } =
    await import("../src/lib/payments/flexpay-real.ts");
  assert.equal(getRealFlexPayMode(), "disabled");
  assert.throws(() => assertRealFlexPayEnabled(), /désactivé/);
  if (previous === undefined) delete process.env.FLEXPAY_REAL_ENABLED;
  else process.env.FLEXPAY_REAL_ENABLED = previous;
});

test("FlexPay Mobile Money payload shape is prepared server-side", async () => {
  const source = await readFile(
    "src/lib/payments/flexpay-real.ts",
    "utf8",
  );
  assert.match(source, /initiateRealFlexPayMobileMoney/i);
  assert.match(source, /type:\s*["']1["']/);
  assert.match(source, /callbackUrl:\s*input\.callbackUrl/);
});

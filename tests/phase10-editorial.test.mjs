import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("public storefront presents Aviator Music as a multi-event ticketing platform", async () => {
  const home = await readFile("src/app/page.tsx", "utf8");
  const featuredEventPage = await readFile("src/app/festival/page.tsx", "utf8");
  const navigation = await readFile(
    "src/components/storefront/storefront-navigation.tsx",
    "utf8",
  );
  const footer = await readFile(
    "src/components/storefront/storefront-header.tsx",
    "utf8",
  );
  const layout = await readFile("src/app/layout.tsx", "utf8");

  assert.match(home, /Tous rendez-vous Aviator Music/);
  assert.match(home, /au même endroit, avec une seule billetterie/);
  assert.match(home, /getFeaturedEvent/);
  assert.doesNotMatch(home, /Découvrir le festival/);
  assert.doesNotMatch(home, /Date annoncée sur la page Festival/);
  assert.match(featuredEventPage, /title: "À l’affiche \| Aviator Music"/);
  assert.match(featuredEventPage, /\{event\?\.name \?\?/);
  assert.match(featuredEventPage, /À travers ses événements, Aviator Music/);
  assert.doesNotMatch(featuredEventPage, /le festival crée/);
  assert.match(navigation, /label: "À l’affiche"/);
  assert.match(
    footer,
    /La billetterie officielle des événements Aviator Music\./,
  );
  assert.match(
    layout,
    /Billetterie officielle Aviator Music : réserve ta place/,
  );
});

test("public ticket catalogue hides test tiers and unconfigured currencies", async () => {
  const billets = await readFile("src/app/billets/page.tsx", "utf8");
  const purchaseFlow = await readFile(
    "src/components/storefront/ticket-purchase-flow.tsx",
    "utf8",
  );
  const authenticityCheck = await readFile(
    "src/components/storefront/ticket-authenticity-check.tsx",
    "utf8",
  );

  assert.match(billets, /startsWith\("TEST-"\)/);
  assert.doesNotMatch(billets, /non configuré/);
  assert.match(billets, /Tarif à confirmer/);
  assert.match(billets, /contacte Aviator Music/);
  assert.match(purchaseFlow, /const currencyOptions/);
  assert.match(purchaseFlow, /currencyOptions\.map/);
  assert.doesNotMatch(authenticityCheck, /contacte l’organisateur/);
});

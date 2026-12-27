import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());

const required = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
];
const missing = required.filter((name) => !process.env[name]?.trim());
const paymentMode = process.env.PAYMENT_MODE?.trim().toLowerCase() || "mock";
const exposedSecretNames = Object.keys(process.env).filter((name) =>
  /^NEXT_PUBLIC_.*(SERVICE_ROLE|SECRET|PRIVATE|PASSWORD|TOKEN|AUTHORIZATION|FLEXPAY)/i.test(name),
);

if (missing.length || paymentMode !== "mock" || exposedSecretNames.length) {
  if (missing.length) {
    console.error(`Variables requises manquantes : ${missing.join(", ")}`);
  }
  if (paymentMode !== "mock") {
    console.error("PAYMENT_MODE doit rester à mock pour cette étape.");
  }
  if (exposedSecretNames.length) {
    console.error(
      `Variables secrètes exposées côté client : ${exposedSecretNames.join(", ")}`,
    );
  }
  process.exitCode = 1;
} else {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  try {
    const parsedUrl = new URL(supabaseUrl);
    if (
      parsedUrl.protocol !== "https:"
      && !["localhost", "127.0.0.1"].includes(parsedUrl.hostname)
    ) {
      throw new Error();
    }
  } catch {
    console.error("NEXT_PUBLIC_SUPABASE_URL doit être une URL HTTPS valide.");
    process.exitCode = 1;
  }
}

if (process.exitCode) {
  process.exit();
}

const secretValues = [
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  process.env.FLEXPAY_AUTHORIZATION,
  process.env.FLEXPAY_MERCHANT,
].filter((value) => value && value.length >= 24);
const staticDirectory = join(process.cwd(), ".next", "static");

async function findSecretLeaks(directory) {
  const entries = await readdir(directory, { withFileTypes: true });

  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (await findSecretLeaks(path)) return true;
      continue;
    }

    const content = await readFile(path);
    if (secretValues.some((secret) => content.includes(secret))) {
      return true;
    }
  }

  return false;
}

try {
  if (await findSecretLeaks(staticDirectory)) {
    console.error("Une valeur secrète apparaît dans les fichiers clients .next/static.");
    process.exitCode = 1;
  } else {
    console.log("Configuration de déploiement valide : mode mock, secrets absents du client.");
  }
} catch (error) {
  if (error?.code === "ENOENT") {
    console.error("Build absent : lancez npm run build avant ce contrôle.");
  } else {
    throw error;
  }
  process.exitCode = 1;
}

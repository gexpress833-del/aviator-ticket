import { createHash, randomBytes, randomUUID } from "node:crypto";

import { connection, NextResponse } from "next/server";

import {
  MAX_APPLICATION_BODY_BYTES,
  MAX_DOCUMENT_BYTES,
  RECRUITMENT_CHARTER_VERSION,
} from "@/lib/recruitment/constants";
import {
  destroyAuthenticatedCloudinaryImage,
  isCloudinaryConfigured,
  uploadAuthenticatedCloudinaryImage,
  type CloudinaryUploadResult,
} from "@/lib/recruitment/cloudinary";
import { scheduleRejectedDocumentsPurge } from "@/lib/recruitment/purge-scheduler";
import { isMissingRecruitmentSchemaError } from "@/lib/recruitment/schema";
import {
  generateTrackingCode,
  validateApplicationFields,
  validateDocumentsPayload,
} from "@/lib/recruitment/validation";
import { DOCUMENT_TYPES, type DocumentType } from "@/lib/recruitment/constants";
import { createAdminClient } from "@/lib/supabase/admin";

const noStore = {
  "Cache-Control": "no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
};

type RateBucket = { count: number; resetAt: number };
const rateBuckets = new Map<string, RateBucket>();
const RATE_WINDOW_MS = 15 * 60_000;
const RATE_MAX = 8;

function fail(status: number, error: string, field?: string) {
  return NextResponse.json(
    { ok: false, error, ...(field ? { field } : {}) },
    { status, headers: noStore },
  );
}

function getClientIpHash(request: Request): string {
  const ip =
    request.headers.get("cf-connecting-ip")?.trim()
    || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || request.headers.get("x-real-ip")?.trim()
    || "unknown";
  return createHash("sha256").update(`recruitment:${ip}`).digest("hex");
}

function isBurstLimited(ipHash: string): boolean {
  const now = Date.now();
  for (const [key, bucket] of rateBuckets) {
    if (bucket.resetAt <= now) rateBuckets.delete(key);
  }
  if (rateBuckets.size > 10_000) rateBuckets.clear();
  const existing = rateBuckets.get(ipHash);
  if (existing && existing.count >= RATE_MAX && existing.resetAt > now) {
    return true;
  }
  rateBuckets.set(ipHash, {
    count: existing && existing.resetAt > now ? existing.count + 1 : 1,
    resetAt: existing && existing.resetAt > now ? existing.resetAt : now + RATE_WINDOW_MS,
  });
  return false;
}

function capturedAtValue(raw: unknown, type: DocumentType, fallback: string) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return fallback;
  const value = (raw as Record<string, unknown>)[type];
  if (typeof value !== "string") return fallback;
  const time = Date.parse(value);
  if (Number.isNaN(time)) return fallback;
  const now = Date.now();
  if (time > now + 5 * 60_000 || time < now - 24 * 60 * 60_000) return fallback;
  return new Date(time).toISOString();
}

async function cleanupUploads(
  uploads: Array<{ type: DocumentType; result: CloudinaryUploadResult }>,
) {
  await Promise.allSettled(
    uploads.map(({ result }) =>
      destroyAuthenticatedCloudinaryImage(result.publicId, result.resourceType),
    ),
  );
}

export async function POST(request: Request) {
  await connection();
  scheduleRejectedDocumentsPurge();

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > MAX_APPLICATION_BODY_BYTES) {
    return fail(413, "Les captures sont trop volumineuses. Reprends les photos et réessaie.");
  }

  const ipHash = getClientIpHash(request);
  if (isBurstLimited(ipHash)) {
    return fail(429, "Trop de tentatives. Réessaie dans quelques minutes.");
  }

  let body: Record<string, unknown>;
  try {
    const rawText = await request.text();
    if (rawText.length > MAX_APPLICATION_BODY_BYTES) {
      return fail(413, "Les captures sont trop volumineuses. Reprends les photos et réessaie.");
    }
    const parsed: unknown = JSON.parse(rawText);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return fail(400, "Requête invalide.");
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return fail(400, "Requête invalide.");
  }

  if (typeof body.website === "string" && body.website.trim().length > 0) {
    return fail(422, "Requête invalide.");
  }

  const admin = createAdminClient();

  const { data: settings, error: settingsError } = await admin
    .from("recruitment_settings")
    .select("is_open")
    .eq("id", 1)
    .maybeSingle();

  if (settingsError) {
    if (isMissingRecruitmentSchemaError(settingsError)) {
      return fail(503, "Le recrutement n’est pas encore ouvert.");
    }
    console.error("[recruitment-apply] Settings lookup failed", settingsError.code);
    return fail(503, "Le recrutement est momentanément indisponible. Réessaie plus tard.");
  }
  if (settings?.is_open !== true) {
    return fail(403, "Le recrutement est actuellement fermé.");
  }

  if (!isCloudinaryConfigured()) {
    return fail(503, "Le dépôt des documents n’est pas encore configuré. Contacte Aviator Music.");
  }

  const windowStart = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
  const { count: recentCount, error: rateError } = await admin
    .from("ambassador_applications")
    .select("id", { count: "exact", head: true })
    .eq("submission_ip_hash", ipHash)
    .gte("created_at", windowStart);
  if (rateError) {
    if (isMissingRecruitmentSchemaError(rateError)) {
      return fail(503, "Le recrutement n’est pas encore ouvert.");
    }
    console.error("[recruitment-apply] Rate lookup failed", rateError.code);
    return fail(503, "Le recrutement est momentanément indisponible. Réessaie plus tard.");
  }
  if ((recentCount ?? 0) >= 10) {
    return fail(429, "Trop de candidatures envoyées depuis cet appareil. Réessaie demain.");
  }

  const fieldsResult = validateApplicationFields(body, new Date());
  if (!fieldsResult.ok) {
    return fail(422, fieldsResult.message, fieldsResult.field);
  }
  const fields = fieldsResult.data;

  const documentsResult = validateDocumentsPayload(body.documents, MAX_DOCUMENT_BYTES);
  if (!documentsResult.ok) {
    return fail(422, documentsResult.message, documentsResult.field);
  }
  const documents = documentsResult.documents;

  const activeStatuses = ["submitted", "in_review", "accepted", "promoted"];
  const [emailDuplicate, phoneDuplicate] = await Promise.all([
    admin
      .from("ambassador_applications")
      .select("id")
      .eq("email", fields.email)
      .in("status", activeStatuses)
      .limit(1)
      .maybeSingle(),
    admin
      .from("ambassador_applications")
      .select("id")
      .eq("phone", fields.phone)
      .in("status", activeStatuses)
      .limit(1)
      .maybeSingle(),
  ]);
  if (emailDuplicate.error || phoneDuplicate.error) {
    const error = emailDuplicate.error ?? phoneDuplicate.error;
    if (isMissingRecruitmentSchemaError(error)) {
      return fail(503, "Le recrutement n’est pas encore ouvert.");
    }
    console.error("[recruitment-apply] Duplicate lookup failed", error?.code);
    return fail(503, "Le recrutement est momentanément indisponible. Réessaie plus tard.");
  }
  if (emailDuplicate.data || phoneDuplicate.data) {
    return fail(
      409,
      "Une candidature active existe déjà avec cet e-mail ou ce numéro WhatsApp. Utilise ton code de suivi ou contacte Aviator Music.",
    );
  }

  const { data: firstStep, error: stepError } = await admin
    .from("recruitment_steps")
    .select("id")
    .eq("is_active", true)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (stepError && !isMissingRecruitmentSchemaError(stepError)) {
    console.error("[recruitment-apply] Step lookup failed", stepError.code);
    return fail(503, "Le recrutement est momentanément indisponible. Réessaie plus tard.");
  }

  const applicationId = randomUUID();
  const uploads = await Promise.allSettled(
    DOCUMENT_TYPES.map(async (type) => {
      const suffix = randomBytes(8).toString("hex");
      const result = await uploadAuthenticatedCloudinaryImage(
        documents[type],
        `aviator/recrutement/${applicationId}/${type}-${suffix}`,
      );
      return { type, result };
    }),
  );
  const uploaded = uploads
    .filter(
      (entry): entry is PromiseFulfilledResult<{ type: DocumentType; result: CloudinaryUploadResult }> =>
        entry.status === "fulfilled",
    )
    .map((entry) => entry.value);

  if (uploads.some((entry) => entry.status === "rejected")) {
    await cleanupUploads(uploaded);
    console.error("[recruitment-apply] Cloudinary upload failed");
    return fail(502, "Le dépôt des documents a échoué. Vérifie ta connexion et réessaie.");
  }

  const tooSmall = uploaded.find(
    ({ result }) =>
      result.width !== null
      && result.height !== null
      && (result.width < 240 || result.height < 240),
  );
  if (tooSmall) {
    await cleanupUploads(uploaded);
    return fail(
      422,
      "Une capture est trop petite ou illisible. Reprends la photo en remplissant le cadre.",
      `documents.${tooSmall.type}`,
    );
  }

  const nowIso = new Date().toISOString();
  let trackingCode = generateTrackingCode();
  let inserted = false;
  let insertError: { code?: string; message?: string } | null = null;

  for (let attempt = 0; attempt < 2 && !inserted; attempt += 1) {
    const { error } = await admin.from("ambassador_applications").insert({
      id: applicationId,
      tracking_code: trackingCode,
      last_name: fields.lastName,
      post_name: fields.postName,
      first_name: fields.firstName,
      birth_date: fields.birthDate,
      phone: fields.phone,
      email: fields.email,
      province: fields.province,
      city: fields.city,
      commune: fields.commune,
      physical_address: fields.physicalAddress,
      education_level: fields.educationLevel,
      motivation: fields.motivation,
      charter_version: RECRUITMENT_CHARTER_VERSION,
      charter_accepted_at: nowIso,
      privacy_accepted_at: nowIso,
      current_step_id: firstStep?.id ?? null,
      status: "submitted",
      submission_ip_hash: ipHash,
    });
    if (!error) {
      inserted = true;
      insertError = null;
      break;
    }
    insertError = error;
    if (
      error.code === "23505"
      && error.message.toLowerCase().includes("tracking_code")
      && attempt === 0
    ) {
      trackingCode = generateTrackingCode();
      continue;
    }
    break;
  }

  if (!inserted) {
    await cleanupUploads(uploaded);
    if (insertError?.code === "23505") {
      return fail(
        409,
        "Une candidature active existe déjà avec cet e-mail ou ce numéro WhatsApp. Utilise ton code de suivi ou contacte Aviator Music.",
      );
    }
    console.error("[recruitment-apply] Application insert failed", insertError?.code);
    return fail(500, "La candidature n’a pas pu être enregistrée. Réessaie plus tard.");
  }

  const { error: documentsError } = await admin.from("application_documents").insert(
    uploaded.map(({ type, result }) => ({
      application_id: applicationId,
      document_type: type,
      cloudinary_public_id: result.publicId,
      cloudinary_version: result.version,
      cloudinary_format: result.format,
      cloudinary_resource_type: result.resourceType,
      mime_type: documents[type].mime,
      bytes: result.bytes,
      width: result.width,
      height: result.height,
      captured_at: capturedAtValue(body.capturedAt, type, nowIso),
    })),
  );

  if (documentsError) {
    await admin.from("ambassador_applications").delete().eq("id", applicationId);
    await cleanupUploads(uploaded);
    console.error("[recruitment-apply] Documents insert failed", documentsError.code);
    return fail(500, "La candidature n’a pas pu être enregistrée. Réessaie plus tard.");
  }

  await admin.from("audit_logs").insert({
    actor_id: null,
    action: "recruitment_application_submitted",
    entity_type: "ambassador_application",
    entity_id: applicationId,
    metadata: { tracking_code: trackingCode },
  });

  return NextResponse.json(
    { ok: true, trackingCode },
    { status: 201, headers: noStore },
  );
}

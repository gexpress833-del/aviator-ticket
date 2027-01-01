import { createHash } from "node:crypto";

import { connection, NextResponse } from "next/server";

import { scheduleRejectedDocumentsPurge } from "@/lib/recruitment/purge-scheduler";
import { isMissingRecruitmentSchemaError } from "@/lib/recruitment/schema";
import {
  isTrackingCodeFormat,
  normalizeTrackingCode,
} from "@/lib/recruitment/validation";
import { createAdminClient } from "@/lib/supabase/admin";

const noStore = {
  "Cache-Control": "no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
};

type RateBucket = { count: number; resetAt: number };
const rateBuckets = new Map<string, RateBucket>();
const RATE_WINDOW_MS = 15 * 60_000;
const RATE_MAX = 40;

function fail(status: number, error: string) {
  return NextResponse.json({ ok: false, error }, { status, headers: noStore });
}

function getClientIpHash(request: Request): string {
  const ip =
    request.headers.get("cf-connecting-ip")?.trim()
    || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || request.headers.get("x-real-ip")?.trim()
    || "unknown";
  return createHash("sha256").update(`recruitment-track:${ip}`).digest("hex");
}

function isRateLimited(key: string): boolean {
  const now = Date.now();
  for (const [bucketKey, bucket] of rateBuckets) {
    if (bucket.resetAt <= now) rateBuckets.delete(bucketKey);
  }
  if (rateBuckets.size > 10_000) rateBuckets.clear();
  const existing = rateBuckets.get(key);
  if (existing && existing.count >= RATE_MAX && existing.resetAt > now) {
    return true;
  }
  rateBuckets.set(key, {
    count: existing && existing.resetAt > now ? existing.count + 1 : 1,
    resetAt: existing && existing.resetAt > now ? existing.resetAt : now + RATE_WINDOW_MS,
  });
  return false;
}

const STATUS_LABELS: Record<string, string> = {
  submitted: "Candidature reçue",
  in_review: "En cours d’examen",
  accepted: "Candidature acceptée",
  rejected: "Candidature non retenue",
  promoted: "Compte vendeur créé",
};

type StepRow = {
  id: string;
  name: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
};

export async function POST(request: Request) {
  await connection();
  scheduleRejectedDocumentsPurge();

  const ipHash = getClientIpHash(request);
  if (isRateLimited(`ip:${ipHash}`)) {
    return fail(429, "Trop de recherches. Réessaie dans quelques minutes.");
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return fail(400, "Requête invalide.");
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return fail(400, "Requête invalide.");
  }

  const trackingCode = normalizeTrackingCode(body.trackingCode);
  if (!isTrackingCodeFormat(trackingCode)) {
    return fail(422, "Code de suivi invalide. Format attendu : AMB-XXXX-XXXX-XXXX.");
  }
  if (isRateLimited(`code:${createHash("sha256").update(trackingCode).digest("hex")}`)) {
    return fail(429, "Trop de recherches pour ce code. Réessaie plus tard.");
  }

  const admin = createAdminClient();
  const { data: application, error } = await admin
    .from("ambassador_applications")
    .select("tracking_code, status, current_step_id, created_at, updated_at")
    .eq("tracking_code", trackingCode)
    .maybeSingle();

  if (error) {
    if (isMissingRecruitmentSchemaError(error)) {
      return fail(503, "Le suivi des candidatures n’est pas encore disponible.");
    }
    console.error("[recruitment-track] Lookup failed", error.code);
    return fail(503, "Le suivi est momentanément indisponible. Réessaie plus tard.");
  }
  if (!application) {
    return fail(404, "Aucune candidature ne correspond à ce code de suivi.");
  }

  const { data: stepsData, error: stepsError } = await admin
    .from("recruitment_steps")
    .select("id, name, description, sort_order, is_active")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (stepsError) {
    console.error("[recruitment-track] Steps lookup failed", stepsError.code);
    return fail(503, "Le suivi est momentanément indisponible. Réessaie plus tard.");
  }

  const steps = (stepsData ?? []) as StepRow[];
  const activeSteps = steps.filter((step) => step.is_active);
  const currentStep = steps.find((step) => step.id === application.current_step_id) ?? null;
  const currentStepIsHidden =
    Boolean(currentStep) && !activeSteps.some((step) => step.id === currentStep?.id);
  const visibleSteps = [...activeSteps];
  if (currentStep && currentStepIsHidden && currentStep) {
    const insertAt = visibleSteps.findIndex(
      (step) => step.sort_order > (currentStep as StepRow).sort_order,
    );
    if (insertAt === -1) visibleSteps.push(currentStep);
    else visibleSteps.splice(insertAt, 0, currentStep);
  }

  const currentIndex = currentStep
    ? visibleSteps.findIndex((step) => step.id === currentStep.id)
    : -1;
  const status = String(application.status);
  const isClosedOutcome = status === "rejected" || status === "promoted";

  const publicSteps = visibleSteps.map((step, index) => {
    let state: "done" | "current" | "upcoming" = "upcoming";
    if (status === "promoted") {
      state = "done";
    } else if (status === "rejected") {
      state = index < currentIndex || (currentStep === null && index === 0) ? "done" : "upcoming";
    } else if (currentIndex >= 0) {
      state = index < currentIndex ? "done" : index === currentIndex ? "current" : "upcoming";
    } else if (activeSteps.length > 0 && index === 0) {
      state = "current";
    }
    return {
      name: step.name,
      description: step.description,
      state,
    };
  });

  return NextResponse.json(
    {
      ok: true,
      trackingCode: application.tracking_code,
      status,
      statusLabel: STATUS_LABELS[status] ?? "Candidature en cours",
      outcomeClosed: isClosedOutcome,
      currentStepName:
        !isClosedOutcome && currentStep
          ? currentStep.name
          : !isClosedOutcome && activeSteps[0]
            ? activeSteps[0].name
            : null,
      steps: publicSteps,
      submittedAt: application.created_at,
      updatedAt: application.updated_at,
    },
    { headers: noStore },
  );
}

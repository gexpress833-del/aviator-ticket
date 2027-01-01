"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireRole } from "@/lib/auth/guards";
import { EDITABLE_APPLICATION_STATUSES } from "@/lib/recruitment/constants";
import { isMissingRecruitmentSchemaError } from "@/lib/recruitment/schema";
import { createAdminClient } from "@/lib/supabase/admin";

function textValue(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function recruitmentPath(applicationId?: string): string {
  return applicationId && UUID_PATTERN.test(applicationId)
    ? `/admin/recruitment/${applicationId}`
    : "/admin/recruitment";
}

function redirectError(code: string, applicationId?: string): never {
  redirect(`${recruitmentPath(applicationId)}?error=${encodeURIComponent(code)}`);
}

function redirectSuccess(code: string, applicationId?: string): never {
  redirect(`${recruitmentPath(applicationId)}?ok=${encodeURIComponent(code)}`);
}

function revalidateRecruitment() {
  revalidatePath("/admin/recruitment");
  revalidatePath("/recrutement");
  revalidatePath("/recrutement/suivi");
}

export async function setRecruitmentOpen(formData: FormData) {
  const { profile } = await requireRole(["admin"]);
  const isOpen = textValue(formData, "is_open") === "true";
  const admin = createAdminClient();

  const { error } = await admin.from("recruitment_settings").upsert(
    {
      id: 1,
      is_open: isOpen,
      updated_by: profile.id,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" },
  );
  if (error) {
    if (isMissingRecruitmentSchemaError(error)) redirectError("schema");
    console.error("[recruitment-admin] Settings update failed", error.code);
    redirectError("settings");
  }

  await admin.from("audit_logs").insert({
    actor_id: profile.id,
    action: isOpen ? "recruitment_opened" : "recruitment_closed",
    entity_type: "recruitment_settings",
    entity_id: null,
    metadata: { is_open: isOpen },
  });

  revalidateRecruitment();
  redirectSuccess("settings");
}

export async function createRecruitmentStep(formData: FormData) {
  const { profile } = await requireRole(["admin"]);
  const admin = createAdminClient();
  const name = textValue(formData, "name").replace(/\s+/g, " ");
  const description = textValue(formData, "description");

  if (name.length < 2 || name.length > 80) {
    redirectError("step_name");
  }
  if (description.length > 500) {
    redirectError("step_description");
  }

  const { data: lastStep, error: orderError } = await admin
    .from("recruitment_steps")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (orderError) {
    if (isMissingRecruitmentSchemaError(orderError)) redirectError("schema");
    console.error("[recruitment-admin] Step order lookup failed", orderError.code);
    redirectError("step_create");
  }

  const { data: created, error } = await admin
    .from("recruitment_steps")
    .insert({
      name,
      description: description || null,
      sort_order: Number(lastStep?.sort_order ?? 0) + 1,
      is_active: true,
    })
    .select("id")
    .single();
  if (error || !created) {
    if (isMissingRecruitmentSchemaError(error)) redirectError("schema");
    console.error("[recruitment-admin] Step creation failed", error?.code);
    redirectError("step_create");
  }

  await admin.from("audit_logs").insert({
    actor_id: profile.id,
    action: "recruitment_step_created",
    entity_type: "recruitment_step",
    entity_id: created.id,
    metadata: { name },
  });

  revalidateRecruitment();
  redirectSuccess("step_created");
}

export async function updateRecruitmentStep(formData: FormData) {
  const { profile } = await requireRole(["admin"]);
  const admin = createAdminClient();
  const stepId = textValue(formData, "step_id");
  const name = textValue(formData, "name").replace(/\s+/g, " ");
  const description = textValue(formData, "description");
  const isActive = textValue(formData, "is_active") === "true";

  if (!stepId) redirectError("step_update");
  if (name.length < 2 || name.length > 80) redirectError("step_name");
  if (description.length > 500) redirectError("step_description");

  const { error } = await admin
    .from("recruitment_steps")
    .update({
      name,
      description: description || null,
      is_active: isActive,
    })
    .eq("id", stepId);
  if (error) {
    if (isMissingRecruitmentSchemaError(error)) redirectError("schema");
    console.error("[recruitment-admin] Step update failed", error.code);
    redirectError("step_update");
  }

  await admin.from("audit_logs").insert({
    actor_id: profile.id,
    action: "recruitment_step_updated",
    entity_type: "recruitment_step",
    entity_id: stepId,
    metadata: { name, is_active: isActive },
  });

  revalidateRecruitment();
  redirectSuccess("step_updated");
}

export async function moveRecruitmentStep(formData: FormData) {
  const { profile } = await requireRole(["admin"]);
  const admin = createAdminClient();
  const stepId = textValue(formData, "step_id");
  const direction = textValue(formData, "direction");
  if (!stepId || !["up", "down"].includes(direction)) {
    redirectError("step_move");
  }

  const { data: steps, error } = await admin
    .from("recruitment_steps")
    .select("id, sort_order")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (error || !steps) {
    if (isMissingRecruitmentSchemaError(error)) redirectError("schema");
    console.error("[recruitment-admin] Step list failed", error?.code);
    redirectError("step_move");
  }

  const index = steps.findIndex((step) => step.id === stepId);
  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (index === -1 || targetIndex < 0 || targetIndex >= steps.length) {
    redirectSuccess("step_moved");
  }

  const reordered = [...steps];
  [reordered[index], reordered[targetIndex]] = [reordered[targetIndex], reordered[index]];
  const updates = reordered.map((step, position) =>
    admin
      .from("recruitment_steps")
      .update({ sort_order: position + 1 })
      .eq("id", step.id),
  );
  const results = await Promise.all(updates);
  if (results.some((result) => result.error)) {
    console.error("[recruitment-admin] Step reorder failed");
    redirectError("step_move");
  }

  await admin.from("audit_logs").insert({
    actor_id: profile.id,
    action: "recruitment_step_moved",
    entity_type: "recruitment_step",
    entity_id: stepId,
    metadata: { direction },
  });

  revalidateRecruitment();
  redirectSuccess("step_moved");
}

export async function updateApplication(formData: FormData) {
  const { profile } = await requireRole(["admin"]);
  const admin = createAdminClient();
  const applicationId = textValue(formData, "application_id");
  const stepId = textValue(formData, "step_id");
  const requestedStatus = textValue(formData, "status");
  const notes = textValue(formData, "admin_notes");

  if (!applicationId || !UUID_PATTERN.test(applicationId)) {
    redirectError("application_update");
  }
  if (notes.length > 2000) redirectError("notes_length", applicationId);

  const { data: current, error: currentError } = await admin
    .from("ambassador_applications")
    .select("id, status, documents_purged_at")
    .eq("id", applicationId)
    .maybeSingle();
  if (currentError) {
    if (isMissingRecruitmentSchemaError(currentError)) redirectError("schema", applicationId);
    console.error("[recruitment-admin] Application lookup failed", currentError.code);
    redirectError("application_update", applicationId);
  }
  if (!current) redirectError("application_not_found", applicationId);

  let nextStatus = current.status;
  if (current.status === "promoted") {
    nextStatus = "promoted";
  } else {
    if (
      !(EDITABLE_APPLICATION_STATUSES as readonly string[]).includes(requestedStatus)
    ) {
      redirectError("status", applicationId);
    }
    nextStatus = requestedStatus;
  }

  if (current.documents_purged_at && nextStatus !== "rejected") {
    redirectError("documents_purged", applicationId);
  }

  let rejectedAt: string | null | undefined;
  if (nextStatus === "rejected" && current.status !== "rejected") {
    rejectedAt = new Date().toISOString();
  } else if (nextStatus !== "rejected") {
    rejectedAt = null;
  }

  if (stepId) {
    const { data: step, error: stepError } = await admin
      .from("recruitment_steps")
      .select("id")
      .eq("id", stepId)
      .maybeSingle();
    if (stepError || !step) {
      if (isMissingRecruitmentSchemaError(stepError)) redirectError("schema", applicationId);
      redirectError("step", applicationId);
    }
  }

  const update: Record<string, unknown> = {
    current_step_id: stepId || null,
    status: nextStatus,
    admin_notes: notes || null,
    updated_at: new Date().toISOString(),
  };
  if (rejectedAt !== undefined) update.rejected_at = rejectedAt;

  const { error } = await admin
    .from("ambassador_applications")
    .update(update)
    .eq("id", applicationId);
  if (error) {
    if (isMissingRecruitmentSchemaError(error)) redirectError("schema", applicationId);
    console.error("[recruitment-admin] Application update failed", error.code);
    redirectError("application_update", applicationId);
  }

  await admin.from("audit_logs").insert({
    actor_id: profile.id,
    action: "recruitment_application_updated",
    entity_type: "ambassador_application",
    entity_id: applicationId,
    metadata: {
      from_status: current.status,
      to_status: nextStatus,
      step_id: stepId || null,
    },
  });

  revalidateRecruitment();
  revalidatePath(`/admin/recruitment/${applicationId}`);
  redirectSuccess("application_updated", applicationId);
}

export function isMissingRecruitmentSchemaError(
  error: { code?: string | null; message?: string | null } | null | undefined,
): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  if (
    ["42P01", "42703", "PGRST202", "PGRST204", "PGRST205"].includes(code)
  ) {
    return true;
  }
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("could not find the table")
    || message.includes("could not find") && message.includes("schema cache")
    || /relation "public\.(recruitment_settings|recruitment_steps|ambassador_applications|application_documents|seller_invites)"/.test(
      message,
    )
    || /column .*\.(avatar_public_id|avatar_version|avatar_format|first_name|post_name|last_name|birth_date|province|city|commune|physical_address|education_level)/.test(
      message,
    )
  );
}

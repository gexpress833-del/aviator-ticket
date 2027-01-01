import "server-only";

import { REJECTED_DOCUMENTS_RETENTION_DAYS } from "@/lib/recruitment/constants";
import { destroyAuthenticatedCloudinaryImage } from "@/lib/recruitment/cloudinary";
import { isMissingRecruitmentSchemaError } from "@/lib/recruitment/schema";
import { createAdminClient } from "@/lib/supabase/admin";

export async function purgeRejectedApplicationDocuments(): Promise<{
  purgedApplications: number;
  purgedDocuments: number;
}> {
  const admin = createAdminClient();
  const cutoff = new Date(
    Date.now() - REJECTED_DOCUMENTS_RETENTION_DAYS * 24 * 60 * 60_000,
  ).toISOString();

  const { data: applications, error } = await admin
    .from("ambassador_applications")
    .select("id")
    .eq("status", "rejected")
    .is("documents_purged_at", null)
    .not("rejected_at", "is", null)
    .lte("rejected_at", cutoff)
    .limit(10);

  if (error) {
    if (!isMissingRecruitmentSchemaError(error)) {
      console.error("[recruitment-purge] Lookup failed", error.code);
    }
    return { purgedApplications: 0, purgedDocuments: 0 };
  }

  let purgedApplications = 0;
  let purgedDocuments = 0;

  for (const application of applications ?? []) {
    const { data: documents, error: documentsError } = await admin
      .from("application_documents")
      .select("id, cloudinary_public_id, cloudinary_resource_type")
      .eq("application_id", application.id);
    if (documentsError) {
      console.error("[recruitment-purge] Documents lookup failed", documentsError.code);
      continue;
    }
    if (!documents || documents.length === 0) {
      await admin
        .from("ambassador_applications")
        .update({ documents_purged_at: new Date().toISOString() })
        .eq("id", application.id);
      purgedApplications += 1;
      continue;
    }

    const results = await Promise.all(
      documents.map((document) =>
        destroyAuthenticatedCloudinaryImage(
          document.cloudinary_public_id,
          document.cloudinary_resource_type ?? "image",
        ),
      ),
    );
    if (results.some((ok) => !ok)) {
      console.error("[recruitment-purge] Cloudinary destroy failed for an application");
      continue;
    }

    const documentIds = documents.map((document) => document.id);
    const { error: deleteError } = await admin
      .from("application_documents")
      .delete()
      .in("id", documentIds);
    if (deleteError) {
      console.error("[recruitment-purge] Document metadata delete failed", deleteError.code);
      continue;
    }

    await admin
      .from("ambassador_applications")
      .update({ documents_purged_at: new Date().toISOString() })
      .eq("id", application.id);
    purgedApplications += 1;
    purgedDocuments += documents.length;
  }

  return { purgedApplications, purgedDocuments };
}

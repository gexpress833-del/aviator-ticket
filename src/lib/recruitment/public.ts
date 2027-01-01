import "server-only";

import { isCloudinaryConfigured } from "@/lib/recruitment/cloudinary";
import { isMissingRecruitmentSchemaError } from "@/lib/recruitment/schema";
import { createAdminClient } from "@/lib/supabase/admin";

export type PublicRecruitmentStep = {
  id: string;
  name: string;
  description: string | null;
  sort_order: number;
};

export type PublicRecruitmentState = {
  available: boolean;
  isOpen: boolean;
  steps: PublicRecruitmentStep[];
  cloudinaryConfigured: boolean;
};

export async function getPublicRecruitmentState(): Promise<PublicRecruitmentState> {
  const cloudinaryConfigured = isCloudinaryConfigured();
  try {
    const admin = createAdminClient();
    const [settingsResult, stepsResult] = await Promise.all([
      admin
        .from("recruitment_settings")
        .select("is_open")
        .eq("id", 1)
        .maybeSingle(),
      admin
        .from("recruitment_steps")
        .select("id, name, description, sort_order")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
    ]);

    if (
      settingsResult.error
      || stepsResult.error
    ) {
      if (
        isMissingRecruitmentSchemaError(settingsResult.error)
        || isMissingRecruitmentSchemaError(stepsResult.error)
      ) {
        return {
          available: false,
          isOpen: false,
          steps: [],
          cloudinaryConfigured,
        };
      }
      console.error(
        "[recruitment] Public state unavailable",
        settingsResult.error?.code ?? stepsResult.error?.code ?? "unknown",
      );
      return {
        available: false,
        isOpen: false,
        steps: [],
        cloudinaryConfigured,
      };
    }

    return {
      available: true,
      isOpen: settingsResult.data?.is_open === true,
      steps: (stepsResult.data ?? []) as PublicRecruitmentStep[],
      cloudinaryConfigured,
    };
  } catch (error) {
    console.error(
      "[recruitment] Public state failed",
      error instanceof Error ? error.name : "unknown-error",
    );
    return {
      available: false,
      isOpen: false,
      steps: [],
      cloudinaryConfigured,
    };
  }
}

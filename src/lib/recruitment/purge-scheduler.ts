import "server-only";

import { after } from "next/server";

import { purgeRejectedApplicationDocuments } from "@/lib/recruitment/purge";

const PURGE_INTERVAL_MS = 6 * 60 * 60_000;
let lastScheduledAt = 0;

/**
 * Planifie la purge des documents des candidatures rejetées depuis plus de 30 jours.
 * La purge s'exécute après la réponse HTTP, au plus une fois toutes les 6 heures par instance.
 */
export function scheduleRejectedDocumentsPurge() {
  const now = Date.now();
  if (now - lastScheduledAt < PURGE_INTERVAL_MS) return;
  lastScheduledAt = now;

  try {
    after(async () => {
      try {
        await purgeRejectedApplicationDocuments();
      } catch (error) {
        console.error(
          "[recruitment-purge] Scheduled run failed",
          error instanceof Error ? error.name : "unknown-error",
        );
      }
    });
  } catch (error) {
    // `after` can only be scheduled in a request scope.
    console.error(
      "[recruitment-purge] Unable to schedule purge",
      error instanceof Error ? error.name : "unknown-error",
    );
  }
}

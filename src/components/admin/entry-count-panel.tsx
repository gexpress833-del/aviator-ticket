"use client";

import { useEffect, useState } from "react";
import { getEventEntryCounts } from "@/app/scan/actions";

type EntryCountItem = {
  event_id: string;
  event_name: string;
  checked_in_count: number | null;
};

export function EntryCountPanel({ initialCounts }: { initialCounts: EntryCountItem[] }) {
  const [counts, setCounts] = useState(initialCounts);
  const [refreshError, setRefreshError] = useState(false);

  useEffect(() => {
    let active = true;
    let inFlight = false;

    async function refresh() {
      if (!active || inFlight || document.visibilityState === "hidden") return;
      const eventIds = initialCounts.map((item) => item.event_id);
      if (eventIds.length === 0) return;
      inFlight = true;
      try {
        const latest = await getEventEntryCounts(eventIds);
        if (active) {
          const byId = new Map(latest.map((item) => [item.event_id, item.checked_in_count]));
          setCounts((current) => current.map((item) => ({
            ...item,
            checked_in_count: byId.get(item.event_id) ?? item.checked_in_count,
          })));
          setRefreshError(false);
        }
      } catch {
        if (active) setRefreshError(true);
      } finally {
        inFlight = false;
      }
    }

    const timer = window.setInterval(() => void refresh(), 5_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [initialCounts]);

  if (counts.length === 0) return null;

  return (
    <section aria-label="Compteur exact des entrées par événement" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {counts.map((item) => (
        <article key={item.event_id} className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950 shadow-sm" aria-live="polite">
          <p className="truncate text-xs font-bold uppercase tracking-wide text-emerald-800" title={item.event_name}>{item.event_name}</p>
          <p className="mt-2 text-sm font-semibold">Entrées validées</p>
          <p className="mt-1 text-3xl font-black tabular-nums">{item.checked_in_count ?? "—"}</p>
          <p className="mt-1 text-xs text-emerald-800">
            {refreshError ? "Actualisation momentanément indisponible" : "Comptage exact · actualisé toutes les 5 secondes"}
          </p>
        </article>
      ))}
    </section>
  );
}

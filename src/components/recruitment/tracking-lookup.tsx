"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Circle,
  CircleDot,
  Clock3,
  Loader2,
  Search,
  ShieldCheck,
  XCircle,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  isTrackingCodeFormat,
  normalizeTrackingCode,
} from "@/lib/recruitment/validation";

type TrackingStep = {
  name: string;
  description: string | null;
  state: "done" | "current" | "upcoming";
};

type TrackingResult = {
  ok: true;
  trackingCode: string;
  status: string;
  statusLabel: string;
  outcomeClosed: boolean;
  currentStepName: string | null;
  steps: TrackingStep[];
  submittedAt: string;
  updatedAt: string;
};

type TrackingLookupProps = {
  initialCode?: string;
};

function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" });
}

export function TrackingLookup({ initialCode = "" }: TrackingLookupProps) {
  const [code, setCode] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TrackingResult | null>(null);

  const lookup = useCallback(async (rawCode: string) => {
    const normalized = normalizeTrackingCode(rawCode);
    setError(null);
    if (!isTrackingCodeFormat(normalized)) {
      setResult(null);
      setError("Saisis un code de suivi valide au format AMB-XXXX-XXXX-XXXX.");
      return;
    }
    setLoading(true);
    try {
      const response = await fetch("/api/recruitment/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trackingCode: normalized }),
      });
      const payload = (await response.json().catch(() => null)) as
        | TrackingResult
        | { ok?: false; error?: string }
        | null;
      if (!response.ok || !payload || payload.ok !== true) {
        setResult(null);
        setError(
          (payload && "error" in payload && payload.error) ||
            "Le suivi est momentanément indisponible. Réessaie plus tard.",
        );
        return;
      }
      setResult(payload);
      setCode(payload.trackingCode);
    } catch {
      setResult(null);
      setError("Connexion impossible. Vérifie ta connexion internet puis réessaie.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const normalized = normalizeTrackingCode(initialCode);
    if (!isTrackingCodeFormat(normalized)) return;
    const timer = window.setTimeout(() => {
      void lookup(normalized);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialCode, lookup]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void lookup(code);
  }

  const statusTone =
    result?.status === "rejected"
      ? "border-rose-200 bg-rose-50 text-rose-800"
      : result?.status === "promoted" || result?.status === "accepted"
        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
        : "border-amber-200 bg-amber-50 text-amber-900";

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSubmit}
        className="rounded-3xl border border-zinc-200/80 bg-white p-5 shadow-sm sm:p-6"
      >
        <div className="grid gap-2">
          <Label htmlFor="tracking-code" className="text-sm font-semibold text-zinc-800">
            Code de suivi
          </Label>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Input
              id="tracking-code"
              name="trackingCode"
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="AMB-XXXX-XXXX-XXXX"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={24}
              className="h-12 flex-1 rounded-xl border-zinc-200 bg-white font-mono text-base tracking-[0.06em] shadow-sm focus-visible:border-amber-500 focus-visible:ring-amber-500/20"
              required
            />
            <Button
              type="submit"
              disabled={loading}
              className="h-12 shrink-0 justify-center gap-2 rounded-xl bg-zinc-950 px-5 text-white shadow-lg shadow-zinc-900/10 transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {loading ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <Search aria-hidden="true" className="size-4" />
              )}
              {loading ? "Recherche…" : "Vérifier l’avancement"}
            </Button>
          </div>
          <p className="text-xs leading-5 text-zinc-500">
            Le code t’a été remis après l’envoi de ta candidature. Le suivi n’affiche aucune
            information personnelle : uniquement l’étape et le statut de la candidature.
          </p>
        </div>
        {error ? (
          <p
            role="alert"
            className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium leading-6 text-rose-800"
          >
            {error}
          </p>
        ) : null}
      </form>

      {result ? (
        <section className="rounded-3xl border border-zinc-200/80 bg-white p-5 shadow-sm sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-zinc-500">
                Candidature
              </p>
              <p className="mt-1 font-mono text-lg font-black tracking-[0.06em] text-zinc-950">
                {result.trackingCode}
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold ${statusTone}`}
            >
              {result.status === "rejected" ? (
                <XCircle aria-hidden="true" className="size-4" />
              ) : result.status === "accepted" || result.status === "promoted" ? (
                <CheckCircle2 aria-hidden="true" className="size-4" />
              ) : (
                <Clock3 aria-hidden="true" className="size-4" />
              )}
              {result.statusLabel}
            </span>
          </div>

          <div className="mt-4 grid gap-2 text-sm text-zinc-600 sm:grid-cols-2">
            <p>
              <span className="font-semibold text-zinc-800">Envoyée le :</span>{" "}
              {formatDateTime(result.submittedAt)}
            </p>
            <p>
              <span className="font-semibold text-zinc-800">Dernière mise à jour :</span>{" "}
              {formatDateTime(result.updatedAt)}
            </p>
          </div>

          {result.currentStepName && !result.outcomeClosed ? (
            <p className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-950">
              Étape en cours : {result.currentStepName}
            </p>
          ) : null}

          {result.status === "rejected" ? (
            <p className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-900">
              Ta candidature n’a pas été retenue. Tu peux contacter Aviator Music via ses canaux
              officiels pour toute question. Les documents associés sont supprimés automatiquement
              après 30 jours.
            </p>
          ) : null}

          {result.status === "promoted" ? (
            <p className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-900">
              Ton compte vendeur a été créé. Si tu n’as pas encore activé ton accès, utilise le lien
              d’activation unique transmis par l’équipe Aviator Music avant son expiration.
            </p>
          ) : null}

          {result.steps.length > 0 ? (
            <div className="mt-6">
              <h2 className="text-sm font-bold uppercase tracking-[0.16em] text-zinc-500">
                Parcours de la candidature
              </h2>
              <ol className="mt-4 space-y-3">
                {result.steps.map((step, index) => (
                  <li
                    key={`${step.name}-${index}`}
                    className={`flex gap-3 rounded-2xl border p-3 ${
                      step.state === "current"
                        ? "border-amber-300 bg-amber-50"
                        : step.state === "done"
                          ? "border-emerald-200 bg-emerald-50/70"
                          : "border-zinc-200 bg-zinc-50"
                    }`}
                  >
                    <span className="mt-0.5 shrink-0">
                      {step.state === "done" ? (
                        <CheckCircle2 aria-hidden="true" className="size-5 text-emerald-700" />
                      ) : step.state === "current" ? (
                        <CircleDot aria-hidden="true" className="size-5 text-amber-700" />
                      ) : (
                        <Circle aria-hidden="true" className="size-5 text-zinc-400" />
                      )}
                    </span>
                    <div>
                      <p
                        className={`text-sm font-bold ${
                          step.state === "upcoming" ? "text-zinc-500" : "text-zinc-950"
                        }`}
                      >
                        {step.name}
                      </p>
                      {step.description ? (
                        <p className="mt-0.5 text-xs leading-5 text-zinc-600">
                          {step.description}
                        </p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}

          <p className="mt-6 flex items-start gap-2 border-t border-zinc-100 pt-4 text-xs leading-5 text-zinc-500">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-emerald-700" />
            Ce suivi est strictement anonyme : aucune donnée personnelle, aucun document et aucune
            note interne ne sont exposés.
          </p>
        </section>
      ) : null}
    </div>
  );
}

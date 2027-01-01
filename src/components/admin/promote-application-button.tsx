"use client";

import { useState } from "react";
import { Check, Copy, Link2, Loader2, UserPlus } from "lucide-react";

type PromoteApplicationButtonProps = {
  applicationId: string;
  mode: "promote" | "regenerate";
  latestInviteStatus?: string | null;
};

type PromoteResponse = {
  ok?: boolean;
  activationUrl?: string;
  expiresAt?: string;
  error?: string;
};

export function PromoteApplicationButton({
  applicationId,
  mode,
  latestInviteStatus,
}: PromoteApplicationButtonProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ activationUrl: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleClick() {
    const confirmation =
      mode === "promote"
        ? "Créer le compte vendeur et générer un lien d’activation unique pour cette candidature ?"
        : "Révoquer l’ancien lien et générer un nouveau lien d’activation unique ?";
    if (typeof window !== "undefined" && !window.confirm(confirmation)) return;

    setLoading(true);
    setError(null);
    setCopied(false);
    try {
      const response = await fetch(
        `/api/admin/recruitment/applications/${encodeURIComponent(applicationId)}/promote`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode }),
        },
      );
      const payload = (await response.json().catch(() => null)) as PromoteResponse | null;
      if (!response.ok || !payload?.ok || !payload.activationUrl || !payload.expiresAt) {
        setError(payload?.error ?? "La génération du lien a échoué.");
        return;
      }
      setResult({
        activationUrl: payload.activationUrl,
        expiresAt: payload.expiresAt,
      });
    } catch {
      setError("Connexion impossible. Vérifie ton réseau et réessaie.");
    } finally {
      setLoading(false);
    }
  }

  async function copyLink() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.activationUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setError("Copie impossible. Sélectionne le lien et copie-le manuellement.");
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleClick}
          disabled={loading}
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-zinc-950 px-4 text-sm font-semibold text-white transition hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? (
            <Loader2 aria-hidden="true" className="size-4 animate-spin" />
          ) : mode === "promote" ? (
            <UserPlus aria-hidden="true" className="size-4" />
          ) : (
            <Link2 aria-hidden="true" className="size-4" />
          )}
          {loading
            ? "Génération…"
            : mode === "promote"
              ? "Promouvoir vendeur"
              : "Régénérer le lien d’activation"}
        </button>
        {latestInviteStatus ? (
          <span className="text-xs font-medium text-zinc-500">
            Dernier lien : {latestInviteStatus}
          </span>
        ) : null}
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-800"
        >
          {error}
        </p>
      ) : null}

      {result ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-sm font-bold text-emerald-900">
            Lien d’activation généré — à transmettre immédiatement
          </p>
          <p className="mt-1 text-xs leading-5 text-emerald-800">
            Ce lien n’est affiché qu’une seule fois, ne peut être utilisé qu’une seule fois et expire le{" "}
            {new Date(result.expiresAt).toLocaleString("fr-FR", {
              dateStyle: "medium",
              timeStyle: "short",
            })}
            . L’ambassadeur y définira lui-même son mot de passe.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              readOnly
              value={result.activationUrl}
              aria-label="Lien d’activation vendeur"
              onFocus={(event) => event.currentTarget.select()}
              className="h-11 min-w-0 flex-1 rounded-xl border border-emerald-200 bg-white px-3 font-mono text-xs text-zinc-800"
            />
            <button
              type="button"
              onClick={copyLink}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white transition hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
            >
              {copied ? (
                <Check aria-hidden="true" className="size-4" />
              ) : (
                <Copy aria-hidden="true" className="size-4" />
              )}
              {copied ? "Copié" : "Copier le lien"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

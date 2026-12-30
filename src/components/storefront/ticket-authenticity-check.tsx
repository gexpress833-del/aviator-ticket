"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, BadgeCheck, CircleAlert, CircleCheck, CircleX, LoaderCircle, ShieldCheck } from "lucide-react";

type CheckEvent = {
  name: string;
  location: string | null;
  startsAt: string | null;
  scanEnabled: boolean;
  ticketCategory: string;
};

type CheckResult = {
  outcome: "valid" | "used" | "pending" | "not_valid" | "not_found" | "rate_limited" | "unavailable";
  event?: CheckEvent;
  message?: string;
};

export function TicketAuthenticityCheck({ compact = false }: { compact?: boolean }) {
  const [code, setCode] = useState("");
  const [result, setResult] = useState<CheckResult | null>(null);
  const [checking, setChecking] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = code.trim().toUpperCase();
    setResult(null);
    if (!/^AVI-[A-Z0-9]{8,32}$/.test(normalized)) {
      setResult({ outcome: "not_found" });
      return;
    }

    setChecking(true);
    try {
      const response = await fetch("/api/public/tickets/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ code: normalized }),
      });
      const data = await response.json() as CheckResult;
      setResult(data);
    } catch {
      setResult({ outcome: "unavailable", message: "Connexion indisponible. Réessaie." });
    } finally {
      setChecking(false);
    }
  }

  const titleId = compact ? "ticket-check-summary-title" : "ticket-check-title";
  const valid = result?.outcome === "valid";
  const used = result?.outcome === "used";
  const pending = result?.outcome === "pending";
  const notValid = result?.outcome === "not_valid" || result?.outcome === "not_found";

  return (
    <section aria-labelledby={titleId} className={`rounded-[1.75rem] border border-zinc-200 bg-white text-zinc-950 shadow-sm ${compact ? "p-5 sm:p-7" : "p-6 sm:p-9"}`}>
      <div className="flex items-start gap-4">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-800"><ShieldCheck aria-hidden="true" className="size-5" /></span>
        <div>
          <p className="text-xs font-black uppercase tracking-[0.2em] text-red-700">Contrôle d’authenticité</p>
          <h2 id={titleId} className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">
            {compact ? "Vérifie ton billet" : "Ce billet correspond-il à l’événement ?"}
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-600">
            Saisis le code imprimé sur ton billet. Nous vérifions son enregistrement, son paiement et l’événement auquel il est rattaché.
          </p>
        </div>
      </div>

      <form onSubmit={submit} className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <label htmlFor={titleId + "-code"} className="mb-2 block text-sm font-bold">Code du billet</label>
          <input
            id={titleId + "-code"}
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={36}
            placeholder="Ex. AVI-1A2B3C4D5E6F"
            className="h-12 w-full rounded-xl border border-zinc-300 bg-white px-4 font-mono text-sm uppercase tracking-wide outline-none transition placeholder:font-sans placeholder:normal-case placeholder:tracking-normal focus:border-red-600 focus:ring-4 focus:ring-red-600/10"
          />
        </div>
        <button type="submit" disabled={checking || !code.trim()} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-zinc-950 px-5 text-sm font-bold text-white transition hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600">
          {checking ? <><LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> Vérification…</> : <><BadgeCheck aria-hidden="true" className="size-4" /> Vérifier le billet</>}
        </button>
      </form>

      {result ? (
        <div className={`mt-5 rounded-2xl border p-4 sm:p-5 ${valid ? "border-emerald-200 bg-emerald-50" : used || pending || notValid ? "border-amber-200 bg-amber-50" : "border-red-200 bg-red-50"}`} role="status" aria-live="polite">
          <div className="flex items-start gap-3">
            {valid ? <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-emerald-700" /> : used || pending || notValid ? <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-amber-700" /> : <CircleX aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-red-700" />}
            <div className="min-w-0">
              <h3 className={`font-black ${valid ? "text-emerald-950" : used || pending || notValid ? "text-amber-950" : "text-red-950"}`}>
                {valid ? "Billet authentique et valide" : used ? "Billet déjà utilisé" : pending ? "Paiement ou réservation en attente" : notValid ? "Billet non valide" : result.message ?? "Vérification indisponible"}
              </h3>
              <p className="mt-1 text-sm leading-6 text-zinc-700">
                {valid ? `Le code existe, le paiement est confirmé et ce billet est rattaché à l’événement ci-dessous. ${result.event?.scanEnabled ? "L’accès devra encore être confirmé au scanner officiel à l’entrée." : "Le contrôle d’entrée n’est pas encore ouvert."}` : used ? "Ce code a déjà été présenté au contrôle d’entrée. Il ne peut pas servir une seconde fois." : pending ? "La réservation n’est pas encore confirmée comme billet utilisable. Vérifie le résultat du paiement avant de te déplacer." : notValid ? "Ce code ne correspond pas à un billet actuellement utilisable. Vérifie sa saisie ou contacte l’organisateur." : result.message ?? "Réessaie plus tard ou contacte l’organisateur."}
              </p>
              {result.event ? (
                <dl className="mt-4 grid gap-2 border-t border-current/10 pt-3 text-sm sm:grid-cols-2">
                  <div><dt className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Événement lié</dt><dd className="mt-1 font-bold">{result.event.name}</dd></div>
                  <div><dt className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Catégorie</dt><dd className="mt-1 font-semibold">{result.event.ticketCategory}</dd></div>
                  {result.event.startsAt ? <div><dt className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Date de l’événement</dt><dd className="mt-1 font-semibold">{new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short" }).format(new Date(result.event.startsAt))}</dd></div> : null}
                  {result.event.location ? <div><dt className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Lieu</dt><dd className="mt-1 font-semibold">{result.event.location}</dd></div> : null}
                </dl>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      <p className="mt-5 rounded-xl bg-zinc-50 px-4 py-3 text-xs leading-5 text-zinc-600">
        Cette vérification ne remplace pas le contrôle à l’entrée : seul le scanner officiel de l’équipe peut marquer un billet comme utilisé. Ne partage jamais ton code ni ton QR code.
      </p>
      {compact ? <Link href="/disponibilite" className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-red-700 hover:text-red-900">Ouvrir la vérification complète <ArrowRight aria-hidden="true" className="size-4" /></Link> : null}
    </section>
  );
}

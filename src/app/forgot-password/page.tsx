import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { ArrowLeft, KeyRound, Mail, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Récupérer mon compte | Aviator Music",
  description: "Recevez un lien sécurisé pour réinitialiser votre mot de passe Aviator Music.",
};

async function getApplicationOrigin() {
  const configuredUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configuredUrl) {
    const parsedUrl = new URL(configuredUrl);
    if (parsedUrl.protocol !== "https:" && parsedUrl.hostname !== "localhost" && parsedUrl.hostname !== "127.0.0.1") {
      throw new Error("NEXT_PUBLIC_APP_URL doit utiliser HTTPS hors développement local.");
    }
    return parsedUrl.origin;
  }

  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host")?.split(",")[0].trim()
    ?? requestHeaders.get("host");
  if (!host) throw new Error("Impossible de déterminer l’adresse de l’application.");

  const forwardedProtocol = requestHeaders.get("x-forwarded-proto")?.split(",")[0].trim();
  const protocol = forwardedProtocol === "http" || forwardedProtocol === "https"
    ? forwardedProtocol
    : host.startsWith("localhost") || host.startsWith("127.0.0.1")
      ? "http"
      : "https";
  return new URL(`${protocol}://${host}`).origin;
}

async function requestPasswordReset(formData: FormData) {
  "use server";

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    redirect("/forgot-password?error=email");
  }

  try {
    const origin = await getApplicationOrigin();
    const redirectTo = new URL("/auth/callback", origin);
    redirectTo.searchParams.set("next", "/reset-password");

    const supabase = await createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: redirectTo.toString(),
    });
    if (error) {
      console.error("[password-recovery] Request could not be completed", error.code);
    }
  } catch (error) {
    console.error(
      "[password-recovery] Request failed",
      error instanceof Error ? error.name : "unknown-error",
    );
  }

  // Same response for existing and unknown addresses to prevent account enumeration.
  redirect("/forgot-password?sent=1");
}

type ForgotPasswordPageProps = {
  searchParams: Promise<{ sent?: string; error?: string }>;
};

export default async function ForgotPasswordPage({ searchParams }: ForgotPasswordPageProps) {
  const { sent, error } = await searchParams;

  return (
    <main className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-[#11110f] px-4 py-20 text-white sm:px-6">
      <div aria-hidden="true" className="absolute -left-40 top-[-8rem] size-[30rem] rounded-full bg-red-600/20 blur-[120px]" />
      <div aria-hidden="true" className="absolute -right-40 bottom-[-10rem] size-[34rem] rounded-full bg-amber-400/15 blur-[130px]" />

      <Link
        href="/login"
        className="absolute left-4 top-5 z-20 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-4 py-2 text-sm font-medium text-zinc-300 backdrop-blur-md transition hover:border-white/20 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300 sm:left-6 sm:top-6"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Retour à la connexion
      </Link>

      <section className="relative w-full max-w-lg rounded-[2rem] border border-white/10 bg-[#f8f6f0] p-6 text-zinc-950 shadow-[0_30px_100px_rgba(0,0,0,0.45)] sm:p-10">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-900">
          <KeyRound aria-hidden="true" className="size-6" />
        </span>
        <p className="mt-7 text-xs font-black uppercase tracking-[0.2em] text-red-700">Récupération sécurisée</p>
        <h1 className="mt-3 text-3xl font-black tracking-[-0.04em] sm:text-4xl">Mot de passe oublié ?</h1>
        <p className="mt-3 text-sm leading-6 text-zinc-600">
          Saisissez l’adresse e-mail liée à votre compte. Si elle est reconnue, vous recevrez un lien pour choisir un nouveau mot de passe.
        </p>

        {sent === "1" ? (
          <p role="status" className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-900">
            Si un compte correspond à cette adresse, un e-mail de récupération vient d’être envoyé. Vérifiez aussi vos courriers indésirables.
          </p>
        ) : null}
        {error === "email" ? (
          <p role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800">
            Saisissez une adresse e-mail valide.
          </p>
        ) : null}

        <form action={requestPasswordReset} className="mt-7 grid gap-5">
          <div className="grid gap-2">
            <Label htmlFor="recovery-email" className="text-sm font-semibold text-zinc-800">Adresse e-mail</Label>
            <div className="relative">
              <Mail aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
              <Input
                id="recovery-email"
                name="email"
                type="email"
                autoComplete="email"
                maxLength={254}
                placeholder="nom@exemple.com"
                required
                className="h-12 rounded-xl border-zinc-200 bg-white pl-11 text-sm shadow-sm placeholder:text-zinc-400 focus-visible:border-amber-500 focus-visible:ring-amber-500/20"
              />
            </div>
          </div>
          <Button type="submit" className="h-12 w-full justify-between rounded-xl bg-zinc-950 px-5 text-white shadow-lg shadow-zinc-900/10 transition hover:bg-zinc-800">
            <span>Envoyer le lien de récupération</span>
            <Mail aria-hidden="true" className="size-4" />
          </Button>
        </form>

        <p className="mt-7 flex items-center gap-2 border-t border-zinc-200 pt-5 text-xs leading-5 text-zinc-500">
          <ShieldCheck aria-hidden="true" className="size-4 shrink-0 text-emerald-700" />
          Nous ne révélons pas si une adresse e-mail est associée à un compte.
        </p>
      </section>
    </main>
  );
}

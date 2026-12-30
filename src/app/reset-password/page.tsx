import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, KeyRound, LockKeyhole, ShieldCheck } from "lucide-react";

import { PasswordVisibilityInput } from "@/components/auth/password-visibility-input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Nouveau mot de passe | Aviator Music",
  description: "Choisissez un nouveau mot de passe pour votre compte Aviator Music.",
};

async function updatePassword(formData: FormData) {
  "use server";

  const password = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("confirm_password") ?? "");
  if (password.length < 8 || password.length > 128) {
    redirect("/reset-password?error=length");
  }
  if (password !== confirmation) {
    redirect("/reset-password?error=mismatch");
  }

  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    redirect("/login?error=recovery");
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    console.error("[password-recovery] Password update failed", error.code);
    redirect("/reset-password?error=update");
  }

  await supabase.auth.signOut();
  redirect("/login?password_updated=1");
}

type ResetPasswordPageProps = {
  searchParams: Promise<{ error?: string }>;
};

export default async function ResetPasswordPage({ searchParams }: ResetPasswordPageProps) {
  const { error } = await searchParams;
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) redirect("/login?error=recovery");

  const errorMessages: Record<string, string> = {
    length: "Le mot de passe doit contenir entre 8 et 128 caractères.",
    mismatch: "Les deux mots de passe ne correspondent pas.",
    update: "La modification a échoué. Vérifiez le lien et réessayez.",
  };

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
        <h1 className="mt-3 text-3xl font-black tracking-[-0.04em] sm:text-4xl">Choisir un nouveau mot de passe</h1>
        <p className="mt-3 text-sm leading-6 text-zinc-600">
          Utilisez au moins 8 caractères et confirmez votre nouveau mot de passe avant de l’enregistrer.
        </p>

        {error && errorMessages[error] ? (
          <p role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800">
            {errorMessages[error]}
          </p>
        ) : null}

        <form action={updatePassword} className="mt-7 grid gap-5">
          <div className="grid gap-2">
            <Label htmlFor="new-password" className="text-sm font-semibold text-zinc-800">Nouveau mot de passe</Label>
            <div className="relative">
              <LockKeyhole aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 z-10 size-4 -translate-y-1/2 text-zinc-400" />
              <PasswordVisibilityInput
                id="new-password"
                name="password"
                autoComplete="new-password"
                minLength={8}
                placeholder="8 caractères minimum"
                className="h-12 rounded-xl border-zinc-200 bg-white pl-11 text-sm shadow-sm focus-visible:border-amber-500 focus-visible:ring-amber-500/20"
              />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="confirm-password" className="text-sm font-semibold text-zinc-800">Confirmer le mot de passe</Label>
            <div className="relative">
              <LockKeyhole aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 z-10 size-4 -translate-y-1/2 text-zinc-400" />
              <PasswordVisibilityInput
                id="confirm-password"
                name="confirm_password"
                autoComplete="new-password"
                minLength={8}
                placeholder="Saisissez-le à nouveau"
                className="h-12 rounded-xl border-zinc-200 bg-white pl-11 text-sm shadow-sm focus-visible:border-amber-500 focus-visible:ring-amber-500/20"
              />
            </div>
          </div>
          <Button type="submit" className="mt-1 h-12 w-full justify-between rounded-xl bg-zinc-950 px-5 text-white shadow-lg shadow-zinc-900/10 transition hover:bg-zinc-800">
            <span>Enregistrer le nouveau mot de passe</span>
            <KeyRound aria-hidden="true" className="size-4" />
          </Button>
        </form>

        <p className="mt-7 flex items-center gap-2 border-t border-zinc-200 pt-5 text-xs leading-5 text-zinc-500">
          <ShieldCheck aria-hidden="true" className="size-4 shrink-0 text-emerald-700" />
          Le lien de récupération ne peut être utilisé qu’une fois.
        </p>
      </section>
    </main>
  );
}

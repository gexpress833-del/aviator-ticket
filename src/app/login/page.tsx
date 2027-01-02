import { redirect } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowLeft,
  ArrowRight,
  LockKeyhole,
  Mail,
  ShieldCheck,
} from "lucide-react";

import { PasswordVisibilityInput } from "@/components/auth/password-visibility-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type LoginPageProps = {
  searchParams: Promise<{ error?: string; password_updated?: string }>;
};

async function login(formData: FormData) {
  "use server";

  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    redirect("/login?error=missing");
  }

  const normalizedEmail = email.trim().toLowerCase();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password,
  });

  if (error || !data.user) {
    console.error(
      "[login] Supabase credential sign-in failed",
      error?.code ?? "missing-user",
      error?.message ? "message-present" : "no-message",
    );
    redirect("/login?error=credentials");
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    console.error(
      "[login] Authenticated user verification failed",
      userError?.code ?? "missing-user",
    );
    await supabase.auth.signOut();
    redirect("/login?error=profile");
  }

  if (user.id !== data.user.id) {
    console.error("[login] Authenticated user ID differs from sign-in response");
  }

  // Service-role lookup avoids stale browser/cookie RLS state at sign-in time.
  const admin = createAdminClient();
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error(
      "[login] Profile query failed",
      profileError.code,
      profileError.message,
    );
    await supabase.auth.signOut();
    redirect("/login?error=profile");
  }

  if (!profile) {
    console.error("[login] No profile found for authenticated user", user.id);
    await supabase.auth.signOut();
    redirect("/login?error=profile");
  }

  if (!profile.is_active) {
    await supabase.auth.signOut();
    redirect("/login?error=disabled");
  }

  if (profile.role === "admin") {
    redirect("/admin");
  }

  if (profile.role === "vendeur") {
    redirect("/vendeur");
  }

  if (profile.role === "verificateur") {
    redirect("/scan");
  }

  await supabase.auth.signOut();
  redirect("/login?error=role");
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { error, password_updated: passwordUpdated } = await searchParams;
  const messages: Record<string, string> = {
    missing: "Saisissez votre adresse e-mail et votre mot de passe.",
    credentials: "Adresse e-mail ou mot de passe incorrect.",
    profile: "Votre profil est introuvable.",
    disabled: "Votre compte est désactivé.",
    role: "Votre rôle ne permet pas d'accéder à un espace.",
    recovery: "Ce lien de récupération est invalide ou expiré. Demandez-en un nouveau.",
  };

  return (
    <main className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-[#11110f] px-4 py-20 text-white sm:px-6">
      <div
        aria-hidden="true"
        className="absolute -left-40 top-[-8rem] size-[30rem] rounded-full bg-red-600/20 blur-[120px]"
      />
      <div
        aria-hidden="true"
        className="absolute -right-40 bottom-[-10rem] size-[34rem] rounded-full bg-amber-400/15 blur-[130px]"
      />

      <Link
        href="/"
        className="absolute left-4 top-5 z-20 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-4 py-2 text-sm font-medium text-zinc-300 backdrop-blur-md transition hover:border-white/20 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300 sm:left-6 sm:top-6"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Retour au site
      </Link>

      <div className="relative grid w-full max-w-5xl overflow-hidden rounded-[2rem] border border-white/10 bg-[#f8f6f0] text-zinc-950 shadow-[0_30px_100px_rgba(0,0,0,0.45)] lg:min-h-[620px] lg:grid-cols-[1.05fr_0.95fr]">
        <section className="relative hidden overflow-hidden bg-gradient-to-br from-amber-300 via-orange-500 to-red-600 p-10 text-zinc-950 lg:flex lg:flex-col lg:justify-between xl:p-12">
          <div
            aria-hidden="true"
            className="absolute -right-20 -top-16 size-72 rounded-full border border-white/25 bg-white/[0.06] shadow-[inset_0_0_50px_rgba(255,255,255,0.12)]"
          />
          <div
            aria-hidden="true"
            className="absolute -bottom-24 -left-20 size-80 rounded-full bg-amber-100/30 blur-3xl"
          />

          <div className="relative">
            <div className="flex items-center gap-3">
              <Image
                src="/logo.jpg"
                alt=""
                width={96}
                height={96}
                className="size-12 rounded-2xl border border-white/70 object-cover shadow-lg shadow-red-950/20"
                priority
              />
              <span>
                <span className="block text-sm font-black tracking-[0.16em]">
                  AVIATOR <span className="text-white">MUSIC</span>
                </span>
                <span className="mt-1 block text-[9px] font-semibold uppercase tracking-[0.2em] text-zinc-950/65">
                  Billetterie officielle
                </span>
              </span>
            </div>

            <p className="mt-16 inline-flex items-center gap-2 rounded-full border border-white/35 bg-white/20 px-4 py-2 text-xs font-bold uppercase tracking-[0.14em] shadow-lg shadow-red-950/10 backdrop-blur-md">
              <ShieldCheck aria-hidden="true" className="size-4" />
              Accès sécurisé
            </p>
            <h2 className="mt-6 max-w-lg text-4xl font-black leading-[1.05] tracking-[-0.045em] xl:text-5xl">
              Votre espace Aviator Music.
            </h2>
            <p className="mt-5 max-w-md text-base leading-7 text-zinc-950/75">
              Gérez les événements, les billets et les accès depuis un espace
              unique, adapté à votre rôle dans l&apos;équipe.
            </p>
          </div>

          <div className="relative">
            <p className="mb-3 text-[10px] font-black uppercase tracking-[0.18em] text-zinc-950/65">
              Un accès selon votre rôle
            </p>
            <div className="flex flex-wrap gap-2">
              {["Administration", "Vendeur", "Vérificateur"].map((role) => (
                <span
                  key={role}
                  className="rounded-full border border-white/35 bg-white/20 px-3 py-2 text-xs font-bold shadow-sm backdrop-blur-md"
                >
                  {role}
                </span>
              ))}
            </div>
          </div>
        </section>

        <section className="flex flex-col justify-center px-6 py-9 sm:px-10 sm:py-12 lg:px-12 xl:px-14">
          <div className="mb-10 flex items-center gap-3 lg:hidden">
            <Image
              src="/logo.jpg"
              alt=""
              width={80}
              height={80}
              className="size-10 rounded-xl border border-zinc-200 object-cover shadow-sm"
              priority
            />
            <span className="text-sm font-black tracking-[0.14em]">
              AVIATOR <span className="text-red-700">MUSIC</span>
            </span>
          </div>

          <div>
            <p className="text-xs font-black uppercase tracking-[0.2em] text-red-700">
              Espace professionnel
            </p>
            <h1 className="mt-3 text-3xl font-black tracking-[-0.04em] sm:text-4xl">
              Connexion
            </h1>
            <p className="mt-3 max-w-sm text-sm leading-6 text-zinc-600">
              Connectez-vous pour accéder à votre espace de travail Aviator
              Music.
            </p>
            <p className="mt-2 text-xs font-medium text-zinc-500">
              Accès réservé aux administrateurs, vendeurs et vérificateurs.
            </p>
          </div>

          {passwordUpdated === "1" ? (
            <p
              className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-800"
              role="status"
            >
              Votre mot de passe a été modifié. Connectez-vous avec votre nouveau mot de passe.
            </p>
          ) : null}
          {error && messages[error] ? (
            <p
              className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800"
              role="alert"
            >
              {messages[error]}
            </p>
          ) : null}

          <form action={login} className="mt-8 grid gap-5">
            <div className="grid gap-2">
              <Label
                htmlFor="email"
                className="text-sm font-semibold text-zinc-800"
              >
                Adresse e-mail
              </Label>
              <div className="relative">
                <Mail
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-zinc-400"
                />
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="nom@exemple.com"
                  className="h-12 rounded-xl border-zinc-200 bg-white pl-11 text-sm shadow-sm placeholder:text-zinc-400 focus-visible:border-amber-500 focus-visible:ring-amber-500/20"
                  required
                />
              </div>
            </div>
            <div className="grid gap-2">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <Label
                  htmlFor="password"
                  className="text-sm font-semibold text-zinc-800"
                >
                  Mot de passe
                </Label>
                <Link
                  href="/forgot-password"
                  className="text-xs font-bold text-red-700 underline-offset-4 transition hover:text-red-900 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600"
                >
                  Mot de passe oublié ?
                </Link>
              </div>
              <div className="relative">
                <LockKeyhole
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 z-10 size-4 -translate-y-1/2 text-zinc-400"
                />
                <PasswordVisibilityInput
                  id="password"
                  name="password"
                  autoComplete="current-password"
                  className="h-12 rounded-xl border-zinc-200 bg-white pl-11 text-sm shadow-sm focus-visible:border-amber-500 focus-visible:ring-amber-500/20"
                />
              </div>
            </div>
            <Button
              type="submit"
              className="mt-2 h-12 w-full justify-between rounded-xl bg-zinc-950 px-5 text-white shadow-lg shadow-zinc-900/10 transition hover:bg-zinc-800"
            >
              <span>Se connecter</span>
              <ArrowRight
                aria-hidden="true"
                className="size-4 transition-transform group-hover/button:translate-x-1"
              />
            </Button>
          </form>

          <p className="mt-7 flex items-center gap-2 border-t border-zinc-200 pt-5 text-xs leading-5 text-zinc-500">
            <ShieldCheck
              aria-hidden="true"
              className="size-4 shrink-0 text-emerald-700"
            />
            Connexion sécurisée pour l&apos;équipe Aviator Music.
          </p>
        </section>
      </div>
    </main>
  );
}

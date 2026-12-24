import { redirect } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loadProfile } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

type LoginPageProps = {
  searchParams: Promise<{ error?: string }>;
};

async function login(formData: FormData) {
  "use server";

  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    redirect("/login?error=missing");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.user) {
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

  const { data: profile, error: profileError } = await loadProfile(
    supabase,
    user.id,
  );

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
    console.error("[login] No profile found for authenticated user");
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
  const { error } = await searchParams;
  const messages: Record<string, string> = {
    missing: "Saisissez votre adresse e-mail et votre mot de passe.",
    credentials: "Adresse e-mail ou mot de passe incorrect.",
    profile: "Votre profil est introuvable.",
    disabled: "Votre compte est désactivé.",
    role: "Votre rôle ne permet pas d'accéder à un espace.",
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-10">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardDescription>Aviator Music</CardDescription>
          <CardTitle className="text-2xl">Connexion</CardTitle>
        </CardHeader>
        <CardContent>
          {error && messages[error] ? (
            <p
              className="mb-5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              role="alert"
            >
              {messages[error]}
            </p>
          ) : null}

          <form action={login} className="grid gap-5">
            <div className="grid gap-2">
              <Label htmlFor="email">Adresse e-mail</Label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="nom@exemple.com"
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="password">Mot de passe</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
            </div>
            <Button type="submit" className="w-full">
              Se connecter
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}

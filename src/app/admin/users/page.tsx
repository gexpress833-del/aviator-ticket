import { Badge } from "@/components/ui/badge";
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
import { requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createManagedUser,
  resetManagedUserPassword,
  setGlobalSellerCashPolicy,
  setManagedUserActive,
  setManagedUserRole,
} from "./actions";

export const instant = false;

export default async function UsersAdminPage() {
  await requireRole(["admin"]);
  const admin = createAdminClient();

  const [{ data: profiles, error: profilesError }, { data: authUsers }] =
    await Promise.all([
      admin
        .from("profiles")
        .select(
          "id, role, is_active, display_name, phone, points_balance, max_unsettled_cash, cash_ticket_limit",
        )
        .in("role", ["vendeur", "verificateur", "admin"])
        .order("display_name"),
      admin.auth.admin.listUsers(),
    ]);

  const { data: cashPolicy } = await admin
    .from("seller_cash_policy")
    .select(
      "default_max_unsettled_cash, default_cash_ticket_limit",
    )
    .eq("id", true)
    .maybeSingle();

  if (profilesError) {
    throw new Error(profilesError.message);
  }

  const authEmailById = new Map(
    (authUsers?.users ?? []).map((user) => [
      user.id,
      user.email ?? "",
    ]),
  );
  const activeProfileCount = (profiles ?? []).filter(
    (profile) => profile.is_active,
  ).length;
  const roleLabels: Record<string, string> = {
    admin: "Administrateur",
    vendeur: "Vendeur",
    verificateur: "Vérificateur",
  };

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <section className="relative isolate overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#171511] via-[#211814] to-[#5a211a] p-6 text-white shadow-xl shadow-zinc-900/10 sm:p-8">
        <div
          aria-hidden="true"
          className="absolute -right-20 -top-28 size-80 rounded-full border border-white/10 bg-white/[0.04]"
        />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-amber-200/20 bg-white/[0.06] px-3 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-amber-200">
              Comptes et accès
            </p>
            <h1 className="mt-4 text-3xl font-black tracking-[-0.045em] sm:text-4xl">
              Gestion des utilisateurs
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-zinc-300">
              Créez les comptes de l&apos;équipe, gérez les rôles et définissez
              les limites de caisse.
            </p>
          </div>
          <div className="flex gap-2">
            <span className="rounded-xl border border-white/15 bg-white/[0.06] px-4 py-3 text-sm font-semibold">
              {(profiles ?? []).length} comptes
            </span>
            <span className="rounded-xl border border-emerald-200/20 bg-emerald-400/10 px-4 py-3 text-sm font-semibold text-emerald-100">
              {activeProfileCount} actifs
            </span>
          </div>
        </div>
      </section>

      <Card className="rounded-3xl border-zinc-200/80 bg-white shadow-sm">
        <CardHeader className="border-b border-zinc-100 px-5 py-5 sm:px-6">
          <CardDescription>Ajouter un membre à l&apos;équipe</CardDescription>
          <CardTitle className="mt-1 text-xl font-bold">
            Créer un compte
          </CardTitle>
        </CardHeader>
        <CardContent className="p-5 sm:p-6">
          <form
            action={createManagedUser}
            className="grid gap-4 md:grid-cols-2"
          >
            <div className="grid gap-2">
              <Label htmlFor="managed-email">Email</Label>
              <Input
                id="managed-email"
                name="email"
                type="email"
                autoComplete="email"
                className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="managed-password">
                Mot de passe temporaire
              </Label>
              <Input
                id="managed-password"
                name="password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="managed-name">Nom complet</Label>
              <Input
                id="managed-name"
                name="display_name"
                autoComplete="name"
                className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="managed-phone">Téléphone</Label>
              <Input
                id="managed-phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="managed-role">Rôle</Label>
              <select
                id="managed-role"
                name="role"
                defaultValue="vendeur"
                className="h-11 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm"
              >
                <option value="vendeur">Vendeur</option>
                <option value="verificateur">Vérificateur</option>
                <option value="admin">Administrateur</option>
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="managed-cash">Plafond cash USD</Label>
              <Input
                id="managed-cash"
                name="max_unsettled_cash"
                type="number"
                min="0"
                step="0.01"
                defaultValue="100"
                className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
              />
            </div>
            <label className="flex items-center gap-2 md:col-span-2">
              <input
                type="checkbox"
                name="is_active"
                value="true"
                defaultChecked
                className="size-4 accent-amber-500"
              />
              Compte actif
            </label>
            <div className="md:col-span-2">
              <Button
                type="submit"
                className="h-11 rounded-xl bg-zinc-950 px-5 text-white hover:bg-zinc-800"
              >
                Créer le compte
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="rounded-3xl border-zinc-200/80 bg-white shadow-sm">
        <CardHeader className="border-b border-zinc-100 px-5 py-5 sm:px-6">
          <CardDescription>Politique globale cash</CardDescription>
          <CardTitle className="mt-1 text-xl font-bold">
            Limites par défaut des vendeurs
          </CardTitle>
        </CardHeader>
        <CardContent className="p-5 sm:p-6">
          <form
            action={setGlobalSellerCashPolicy}
            className="grid gap-4 md:grid-cols-3"
          >
            <div className="grid gap-2">
              <Label>Plafond cash global USD</Label>
              <Input
                name="default_max_unsettled_cash"
                type="number"
                min="0"
                step="0.01"
                defaultValue={Number(
                  cashPolicy?.default_max_unsettled_cash ?? 100,
                )}
                className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
                required
              />
            </div>
            <div className="grid gap-2">
              <Label>Nombre max. de billets cash en attente</Label>
              <Input
                name="default_cash_ticket_limit"
                type="number"
                min="0"
                step="1"
                defaultValue={Number(
                  cashPolicy?.default_cash_ticket_limit ?? 10,
                )}
                className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
                required
              />
            </div>
            <label className="flex items-center gap-2 md:self-end">
              <input
                type="checkbox"
                name="apply_to_existing"
                value="true"
                className="size-4 accent-amber-500"
              />
              Appliquer aux vendeurs existants
            </label>
            <div className="md:col-span-3">
              <Button
                type="submit"
                variant="outline"
                className="h-10 rounded-xl px-4"
              >
                Enregistrer la politique globale
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="overflow-hidden rounded-3xl border-zinc-200/80 bg-white shadow-sm">
        <CardHeader className="border-b border-zinc-100 px-5 py-5 sm:px-6">
          <CardDescription>Comptes configurés</CardDescription>
          <CardTitle className="mt-1 text-xl font-bold">
            Membres de l&apos;équipe
          </CardTitle>
        </CardHeader>
        <CardContent className="p-5 sm:p-6">
          {(profiles ?? []).length === 0 ? (
            <p className="rounded-xl bg-zinc-50 px-4 py-3 text-sm text-zinc-500">
              Aucun utilisateur configuré.
            </p>
          ) : (
            <div className="space-y-4">
              {(profiles ?? []).map((profile) => (
                <div
                  key={profile.id}
                  className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-base font-bold text-zinc-900">
                        {profile.display_name || "Utilisateur sans nom"}
                      </p>
                      <p className="mt-1 text-sm text-zinc-500">
                        {authEmailById.get(profile.id) || "-"}
                      </p>
                      {profile.phone ? (
                        <p className="text-sm text-zinc-500">
                          {profile.phone}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Badge
                        variant="secondary"
                        className="rounded-full px-3 py-1"
                      >
                        {roleLabels[profile.role] ?? profile.role}
                      </Badge>
                      <Badge
                        variant={profile.is_active ? "default" : "outline"}
                        className={
                          profile.is_active
                            ? "rounded-full bg-emerald-700 px-3 py-1"
                            : "rounded-full px-3 py-1"
                        }
                      >
                        {profile.is_active ? "Actif" : "Inactif"}
                      </Badge>
                    </div>
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    <p className="rounded-xl bg-zinc-50 p-3 text-xs font-medium text-zinc-500">
                      Points disponibles
                      <strong className="mt-1 block text-sm font-bold text-zinc-900">
                        {Number(profile.points_balance ?? 0).toFixed(2)}
                      </strong>
                    </p>
                    <p className="rounded-xl bg-zinc-50 p-3 text-xs font-medium text-zinc-500">
                      Plafond cash
                      <strong className="mt-1 block text-sm font-bold text-zinc-900">
                        {Number(profile.max_unsettled_cash ?? 0).toFixed(2)} USD
                      </strong>
                    </p>
                    <p className="rounded-xl bg-zinc-50 p-3 text-xs font-medium text-zinc-500">
                      Billets cash en attente max.
                      <strong className="mt-1 block text-sm font-bold text-zinc-900">
                        {Number(profile.cash_ticket_limit ?? 10)}
                      </strong>
                    </p>
                  </div>

                  <details className="mt-4 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4">
                    <summary className="cursor-pointer text-sm font-semibold text-zinc-800">
                      Modifier le rôle et les limites
                    </summary>
                    <form
                      action={setManagedUserRole}
                      className="mt-3 grid gap-3 md:grid-cols-3"
                    >
                      <input type="hidden" name="user_id" value={profile.id} />
                      <div className="grid gap-2">
                        <Label>Rôle</Label>
                        <select
                          name="role"
                          defaultValue={profile.role}
                          className="h-11 rounded-xl border border-zinc-200 bg-white px-3 text-sm"
                        >
                          <option value="vendeur">Vendeur</option>
                          <option value="verificateur">Vérificateur</option>
                          <option value="admin">Administrateur</option>
                        </select>
                      </div>
                      <div className="grid gap-2">
                        <Label>Plafond cash USD</Label>
                        <Input
                          name="max_unsettled_cash"
                          type="number"
                          min="0"
                          step="0.01"
                          defaultValue={Number(
                            profile.max_unsettled_cash ?? 0,
                          )}
                          className="h-11 rounded-xl border-zinc-200 bg-white"
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label>Billets cash en attente max.</Label>
                        <Input
                          name="cash_ticket_limit"
                          type="number"
                          min="0"
                          step="1"
                          defaultValue={Number(
                            profile.cash_ticket_limit ?? 10,
                          )}
                          className="h-11 rounded-xl border-zinc-200 bg-white"
                        />
                      </div>
                      <div className="md:col-span-3">
                        <Button
                          type="submit"
                          variant="outline"
                          className="h-10 rounded-xl px-4"
                        >
                          Mettre à jour le rôle
                        </Button>
                      </div>
                    </form>
                  </details>

                  <div className="mt-4 grid gap-3 md:grid-cols-2">
                    <form action={setManagedUserActive}>
                      <input type="hidden" name="user_id" value={profile.id} />
                      <input
                        type="hidden"
                        name="is_active"
                        value={profile.is_active ? "false" : "true"}
                      />
                      <Button
                        type="submit"
                        variant={profile.is_active ? "outline" : "default"}
                        className="h-11 w-full rounded-xl"
                      >
                        {profile.is_active
                          ? "Désactiver le compte"
                          : "Activer le compte"}
                      </Button>
                    </form>

                    <details className="rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4">
                      <summary className="cursor-pointer text-sm font-semibold text-zinc-800">
                        Réinitialiser le mot de passe
                      </summary>
                      <form
                        action={resetManagedUserPassword}
                        className="mt-3 grid gap-3"
                      >
                        <input type="hidden" name="user_id" value={profile.id} />
                        <Input
                          name="password"
                          type="password"
                          minLength={8}
                          placeholder="Nouveau mot de passe"
                          className="h-11 rounded-xl border-zinc-200 bg-white"
                          required
                        />
                        <Button
                          type="submit"
                          variant="outline"
                          className="h-10 rounded-xl px-4"
                        >
                          Réinitialiser
                        </Button>
                      </form>
                    </details>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

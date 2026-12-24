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

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10">
      <div>
        <p className="text-sm font-medium text-red-700">Administration</p>
        <h1 className="mt-1 text-3xl font-bold">Gestion des utilisateurs</h1>
      </div>

      <Card>
        <CardHeader>
          <CardDescription>Créer un compte sécurisé</CardDescription>
          <CardTitle>Nouveau utilisateur</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={createManagedUser} className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="managed-email">Email</Label>
              <Input
                id="managed-email"
                name="email"
                type="email"
                autoComplete="email"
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
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="managed-name">Nom complet</Label>
              <Input
                id="managed-name"
                name="display_name"
                autoComplete="name"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="managed-phone">Téléphone</Label>
              <Input
                id="managed-phone"
                name="phone"
                type="tel"
                autoComplete="tel"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="managed-role">Rôle</Label>
              <select
                id="managed-role"
                name="role"
                defaultValue="vendeur"
                className="h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm"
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
              />
            </div>
            <label className="flex items-center gap-2 md:col-span-2">
              <input
                type="checkbox"
                name="is_active"
                value="true"
                defaultChecked
                className="size-4"
              />
              Compte actif
            </label>
            <div className="md:col-span-2">
              <Button type="submit">Créer le compte</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardDescription>Politique globale cash</CardDescription>
          <CardTitle>Limites par défaut des vendeurs</CardTitle>
        </CardHeader>
        <CardContent>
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
                required
              />
            </div>
            <label className="flex items-center gap-2 md:self-end">
              <input
                type="checkbox"
                name="apply_to_existing"
                value="true"
                className="size-4"
              />
              Appliquer aux vendeurs existants
            </label>
            <div className="md:col-span-3">
              <Button type="submit" variant="outline">
                Enregistrer la politique globale
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardDescription>Comptes configurés</CardDescription>
          <CardTitle>Utilisateurs</CardTitle>
        </CardHeader>
        <CardContent>
          {(profiles ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucun utilisateur configuré.
            </p>
          ) : (
            <div className="space-y-4">
              {(profiles ?? []).map((profile) => (
                <div key={profile.id} className="rounded-xl border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold">
                        {profile.display_name || "Utilisateur sans nom"}
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {authEmailById.get(profile.id) || "-"}
                      </p>
                      {profile.phone ? (
                        <p className="text-sm text-muted-foreground">
                          {profile.phone}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="secondary">{profile.role}</Badge>
                      <Badge
                        variant={profile.is_active ? "default" : "outline"}
                      >
                        {profile.is_active ? "Actif" : "Inactif"}
                      </Badge>
                    </div>
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    <p className="text-sm text-muted-foreground">
                      Points :{" "}
                      <strong className="text-foreground">
                        {Number(profile.points_balance ?? 0).toFixed(2)}
                      </strong>
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Plafond cash :{" "}
                      <strong className="text-foreground">
                        {Number(profile.max_unsettled_cash ?? 0).toFixed(2)} USD
                      </strong>
                    </p>
                  </div>

                  <details className="mt-4 rounded-lg border p-3">
                    <summary className="cursor-pointer text-sm font-medium">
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
                          className="h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm"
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
                        />
                      </div>
                      <div className="md:col-span-3">
                        <Button type="submit" variant="outline">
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
                        className="w-full"
                      >
                        {profile.is_active
                          ? "Désactiver le compte"
                          : "Activer le compte"}
                      </Button>
                    </form>

                    <details className="rounded-lg border p-3">
                      <summary className="cursor-pointer text-sm font-medium">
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
                          required
                        />
                        <Button type="submit" variant="outline">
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

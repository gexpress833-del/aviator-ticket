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
import { formatWalletAmount, isWalletCurrency } from "@/lib/wallets/format-money";
import {
  approveWithdrawalSelection,
  processWithdrawal,
  upsertWithdrawalMethod,
} from "./actions";

export const instant = false;

const statusLabels: Record<string, string> = {
  pending: "En attente",
  approved: "Approuvée",
  rejected: "Refusée",
  processing: "En traitement",
  paid: "Payée",
  failed: "Échec",
  cancelled: "Annulée",
};

type WithdrawalsAdminPageProps = {
  searchParams: Promise<{
    status?: string;
    currency?: string;
    search?: string;
    page?: string;
  }>;
};

export default async function WithdrawalsAdminPage({
  searchParams,
}: WithdrawalsAdminPageProps) {
  await requireRole(["admin"]);
  const admin = createAdminClient();
  const params = await searchParams;
  const status = params.status ?? "";
  const currencyFilter = params.currency ?? "";
  const search = params.search?.trim() ?? "";
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const pageSize = 25;

  const [{ data: methods, error: methodsError }, requestsResult] =
    await Promise.all([
      admin
        .from("seller_withdrawal_methods")
        .select("*")
        .order("currency")
        .order("label"),
      (async () => {
        let sellerIds: string[] | null = null;
        if (search) {
          const { data: matchingSellers } = await admin
            .from("profiles")
            .select("id")
            .ilike("display_name", `%${search}%`)
            .limit(200);
          sellerIds = (matchingSellers ?? []).map((seller) => seller.id);
        }

        let query = admin
          .from("seller_withdrawal_requests")
          .select(
            "id, seller_id, currency, payout_method_id, amount, recipient_details, status, external_reference, proof_note, rejection_reason, reviewed_at, paid_at, created_at, idempotency_key",
            { count: "exact" },
          )
          .order("created_at", { ascending: false });

        if (status) query = query.eq("status", status);
        if (currencyFilter === "USD" || currencyFilter === "CDF") {
          query = query.eq("currency", currencyFilter);
        }
        if (search) {
          const uuidPattern =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
          if (uuidPattern.test(search)) {
            query = query.or(
              `id.eq.${search},external_reference.ilike.%${search}%,idempotency_key.ilike.%${search}%`,
            );
          } else if (sellerIds?.length) {
            query = query.in("seller_id", sellerIds);
          } else {
            query = query.or(
              `external_reference.ilike.%${search}%,idempotency_key.ilike.%${search}%`,
            );
          }
        }

        const from = (page - 1) * pageSize;
        return query.range(from, from + pageSize - 1);
      })(),
    ]);

  if (methodsError) throw new Error(methodsError.message);
  if (requestsResult.error) throw new Error(requestsResult.error.message);
  const requests = requestsResult.data ?? [];
  const totalCount = requestsResult.count ?? 0;
  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize));

  const sellerIds = [...new Set((requests ?? []).map((request) => request.seller_id))];
  const { data: sellers } = sellerIds.length
    ? await admin
        .from("profiles")
        .select("id, display_name")
        .in("id", sellerIds)
    : { data: [] };
  const sellerNames = Object.fromEntries(
    (sellers ?? []).map((seller) => [
      seller.id,
      seller.display_name || "Vendeur sans nom",
    ]),
  );

  const methodById = new Map(
    (methods ?? []).map((method) => [method.id, method]),
  );

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <section className="rounded-[2rem] bg-gradient-to-br from-[#171511] via-[#211814] to-[#5a211a] p-6 text-white sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber-200">
          Paiements vendeurs
        </p>
        <h1 className="mt-3 text-3xl font-black">Retraits USD &amp; CDF</h1>
        <p className="mt-2 text-sm leading-6 text-zinc-300">
          Configurez les moyens de paiement et traitez les demandes avec des
          transitions contrôlées.
        </p>
      </section>

      <Card className="rounded-3xl">
        <CardHeader>
          <CardDescription>Configuration dynamique</CardDescription>
          <CardTitle>Moyens de retrait</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          {(methods ?? []).length > 0 ? (
            <div className="grid gap-3 md:grid-cols-2">
              {(methods ?? []).map((method) => (
                <div key={method.id} className="rounded-xl border p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-bold">{method.label}</p>
                      <p className="font-mono text-xs text-zinc-500">
                        {method.currency} · {method.provider_code}
                      </p>
                    </div>
                    <Badge variant={method.is_active ? "default" : "outline"}>
                      {method.is_active ? "Actif" : "Inactif"}
                    </Badge>
                  </div>
                  {method.instructions ? (
                    <p className="mt-2 text-sm text-zinc-600">
                      {method.instructions}
                    </p>
                  ) : null}
                      <p className="mt-2 text-xs text-zinc-500">
                        Bornes : {method.min_amount} {method.currency}
                        {method.max_amount != null
                          ? ` – ${method.max_amount} ${method.currency}`
                          : " – aucune limite maximale"}
                        {" · "}Référence {method.requires_reference ? "requise" : "optionnelle"}
                      </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-xl bg-zinc-50 p-4 text-sm text-zinc-500">
              Aucun moyen configuré.
            </p>
          )}

          <details className="rounded-2xl border border-dashed p-4">
            <summary className="cursor-pointer font-semibold">
              Ajouter ou modifier un moyen
            </summary>
            <form action={upsertWithdrawalMethod} className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="withdraw-method-id">ID existant (optionnel)</Label>
                <Input id="withdraw-method-id" name="method_id" />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="withdraw-method-currency">Devise</Label>
                <select
                  id="withdraw-method-currency"
                  name="currency"
                  className="h-11 rounded-xl border px-3 text-sm"
                  defaultValue="USD"
                >
                  <option value="USD">USD</option>
                  <option value="CDF">CDF</option>
                </select>
              </div>
              <div className="grid gap-2">
                <Label>Libellé</Label>
                <Input name="label" required />
              </div>
              <div className="grid gap-2">
                <Label>Code fournisseur</Label>
                <Input name="provider_code" required />
              </div>
              <div className="grid gap-2 sm:col-span-2">
                <Label>Instructions</Label>
                <Input name="instructions" />
              </div>
              <div className="grid gap-2">
                <Label>Actif</Label>
                <select
                  name="is_active"
                  className="h-11 rounded-xl border px-3 text-sm"
                  defaultValue="true"
                >
                  <option value="true">Oui</option>
                  <option value="false">Non</option>
                </select>
              </div>
              <div className="grid gap-2">
                <Label>Montant minimum</Label>
                <Input name="min_amount" type="number" min="0" step="0.01" defaultValue="0" required />
              </div>
              <div className="grid gap-2">
                <Label>Montant maximum (optionnel)</Label>
                <Input name="max_amount" type="number" min="0" step="0.01" />
              </div>
              <div className="grid gap-2">
                <Label>Référence prestataire requise</Label>
                <select name="requires_reference" className="h-11 rounded-xl border px-3 text-sm" defaultValue="true">
                  <option value="true">Oui</option>
                  <option value="false">Non</option>
                </select>
              </div>
              <div className="flex items-end">
                <Button type="submit">Enregistrer</Button>
              </div>
            </form>
          </details>
        </CardContent>
      </Card>

      <form method="get" className="grid gap-3 rounded-2xl border bg-white p-4 md:grid-cols-4">
        <div className="grid gap-2">
          <Label>Statut</Label>
          <select name="status" defaultValue={status} className="h-10 rounded-xl border px-3 text-sm">
            <option value="">Tous</option>
            {Object.entries(statusLabels).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        <div className="grid gap-2">
          <Label>Devise</Label>
          <select name="currency" defaultValue={currencyFilter} className="h-10 rounded-xl border px-3 text-sm">
            <option value="">Toutes</option>
            <option value="USD">USD</option>
            <option value="CDF">CDF</option>
          </select>
        </div>
        <div className="grid gap-2">
          <Label>Vendeur / référence</Label>
          <Input name="search" defaultValue={search} />
        </div>
        <div className="flex items-end">
          <Button type="submit" className="h-10">Filtrer</Button>
        </div>
      </form>

      <Card className="rounded-3xl">
        <CardHeader>
          <CardDescription>Historique et traitement</CardDescription>
          <CardTitle>Demandes de retrait</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <form id="bulk-withdrawal-approval" action={approveWithdrawalSelection} />
          {requests.length > 0 ? (
            <div className="flex items-center justify-end">
              <Button
                type="submit"
                form="bulk-withdrawal-approval"
                variant="outline"
              >
                Approuver la sélection
              </Button>
            </div>
          ) : null}
          {requests.length === 0 ? (
            <p className="rounded-xl bg-zinc-50 p-4 text-sm text-zinc-500">
              Aucune demande.
            </p>
          ) : (
            requests.map((request) => {
              const method = methodById.get(request.payout_method_id);
              const currency = isWalletCurrency(request.currency)
                ? request.currency
                : "USD";
              const recipient =
                request.recipient_details &&
                typeof request.recipient_details === "object"
                  ? request.recipient_details
                  : {};

              return (
                <section key={request.id} className="rounded-2xl border p-4">
                  {request.status === "pending" ? (
                    <label className="mb-3 flex items-center gap-2 text-sm font-semibold">
                      <input
                        type="checkbox"
                        name="request_ids"
                        value={request.id}
                        form="bulk-withdrawal-approval"
                      />
                      Sélectionner pour approbation
                    </label>
                  ) : null}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-bold">
                        {sellerNames[request.seller_id] ?? request.seller_id}
                      </p>
                      <p className="text-sm text-zinc-500">
                        {method?.label ?? "Moyen supprimé"} · {method?.provider_code ?? "—"}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-black">
                        {formatWalletAmount(request.amount, currency)}
                      </p>
                      <Badge variant="outline">
                        {statusLabels[request.status] ?? request.status}
                      </Badge>
                    </div>
                  </div>
                  <dl className="mt-3 grid gap-2 text-xs text-zinc-600 sm:grid-cols-2">
                    {Object.entries(recipient).map(([key, value]) => (
                      <div key={key}>
                        <dt className="font-semibold">{key}</dt>
                        <dd>{String(value)}</dd>
                      </div>
                    ))}
                  </dl>

                  {request.status === "pending" ? (
                    <div className="mt-4 grid gap-2 sm:grid-cols-3">
                      {[
                        ["approve", "Approuver"],
                        ["reject", "Refuser"],
                        ["cancel", "Annuler"],
                      ].map(([action, label]) => (
                        <form action={processWithdrawal} key={action}>
                          <input type="hidden" name="request_id" value={request.id} />
                          <input type="hidden" name="action" value={action} />
                          {action !== "approve" ? (
                            <Input name="reason" placeholder="Motif" required />
                          ) : null}
                          <Button type="submit" variant="outline" className="mt-2 w-full">
                            {label}
                          </Button>
                        </form>
                      ))}
                    </div>
                  ) : null}

                  {request.status === "approved" ? (
                    <div className="mt-4 grid gap-2 sm:grid-cols-2">
                      {[
                        ["process", "Passer en traitement"],
                        ["cancel", "Annuler"],
                      ].map(([action, label]) => (
                        <form action={processWithdrawal} key={action}>
                          <input type="hidden" name="request_id" value={request.id} />
                          <input type="hidden" name="action" value={action} />
                          <Button type="submit" variant="outline" className="w-full">
                            {label}
                          </Button>
                        </form>
                      ))}
                    </div>
                  ) : null}

                  {request.status === "processing" ? (
                    <form action={processWithdrawal} className="mt-4 grid gap-3 sm:grid-cols-2">
                      <input type="hidden" name="request_id" value={request.id} />
                      <div className="grid gap-2">
                        <Label>Référence prestataire</Label>
                        <Input name="external_reference" />
                      </div>
                      <div className="grid gap-2">
                        <Label>Preuve / note</Label>
                        <Input name="proof_note" />
                      </div>
                      <div className="grid gap-2">
                        <Label>Motif d&apos;échec (si échec)</Label>
                        <Input name="reason" />
                      </div>
                      <div className="flex items-end gap-2">
                        <Button type="submit" name="action" value="paid">
                          Confirmer paiement
                        </Button>
                        <Button type="submit" name="action" value="failed" variant="outline">
                          Marquer échec
                        </Button>
                      </div>
                    </form>
                  ) : null}
                </section>
              );
            })
          )}
          {pageCount > 1 ? (
            <nav className="flex items-center justify-between gap-3 text-sm" aria-label="Pagination">
              {page > 1 ? (
                <a
                  className="rounded-lg border px-3 py-2"
                  href={`/admin/withdrawals?status=${encodeURIComponent(status)}&currency=${encodeURIComponent(currencyFilter)}&search=${encodeURIComponent(search)}&page=${page - 1}`}
                >
                  Précédent
                </a>
              ) : <span />}
              <span>Page {page} / {pageCount}</span>
              {page < pageCount ? (
                <a
                  className="rounded-lg border px-3 py-2"
                  href={`/admin/withdrawals?status=${encodeURIComponent(status)}&currency=${encodeURIComponent(currencyFilter)}&search=${encodeURIComponent(search)}&page=${page + 1}`}
                >
                  Suivant
                </a>
              ) : <span />}
            </nav>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

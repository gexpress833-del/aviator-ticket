import { notFound, redirect } from "next/navigation";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  confirmMockPayment,
  type PaymentOutcome,
} from "@/lib/payments/mock-payments";
import { assertMockPaymentsAvailable } from "@/lib/payments/payment-config";
import {
  formatWalletAmount,
  isWalletCurrency,
} from "@/lib/wallets/format-money";

type MockPaymentPageProps = {
  params: Promise<{ reference: string }>;
  searchParams: Promise<{
    result?: string;
    notification?: string;
    double?: string;
    reconciliation?: string;
  }>;
};

const outcomes: {
  value: PaymentOutcome;
  label: string;
}[] = [
  { value: "success", label: "Succès" },
  { value: "failed", label: "Échec" },
  { value: "expired", label: "Expiration" },
  { value: "cancelled", label: "Annulation" },
];

const statusLabels: Record<PaymentOutcome | "pending", string> = {
  pending: "En attente",
  success: "Confirmé",
  failed: "Échoué",
  expired: "Expiré",
  cancelled: "Annulé",
};

export const instant = false;

async function simulate(formData: FormData) {
  "use server";

  const reference = String(formData.get("reference") ?? "").trim();
  const outcome = String(formData.get("outcome") ?? "");

  if (
    !reference
    || !outcomes.some((candidate) => candidate.value === outcome)
  ) {
    redirect("/");
  }

  const result = await confirmMockPayment(
    reference,
    outcome as PaymentOutcome,
    true,
  );

  if (result.status === "success" && !result.reconciliationRequired) {
    redirect(`/payments/confirmation/${result.ticketId}`);
  }

  redirect(
    `/payments/mock/${encodeURIComponent(reference)}?notification=${outcome}&result=${result.status}&reconciliation=${result.reconciliationRequired ? "required" : "none"}`,
  );
}

async function simulateDoubleWebhook(formData: FormData) {
  "use server";

  const reference = String(formData.get("reference") ?? "").trim();
  const outcome = String(formData.get("outcome") ?? "");

  if (
    !reference
    || !outcomes.some((candidate) => candidate.value === outcome)
  ) {
    redirect("/");
  }

  await confirmMockPayment(
    reference,
    outcome as PaymentOutcome,
    true,
  );
  const result = await confirmMockPayment(
    reference,
    outcome as PaymentOutcome,
    true,
  );

  redirect(
    `/payments/mock/${encodeURIComponent(reference)}?notification=${outcome}&result=${result.status}&double=${result.idempotent ? "deduplicated" : "not-deduplicated"}&reconciliation=${result.reconciliationRequired ? "required" : "none"}`,
  );
}

export default async function MockPaymentPage({
  params,
  searchParams,
}: MockPaymentPageProps) {
  try {
    assertMockPaymentsAvailable();
  } catch {
    notFound();
  }

  const { reference } = await params;
  const { result, notification, double, reconciliation } = await searchParams;
  const admin = createAdminClient();

  const { data: attempt, error } = await admin
    .from("payment_attempts")
    .select(
      "id, reference, status, channel, total_price, currency, ticket_id, buyer_name, buyer_phone",
    )
    .eq("reference", reference)
    .eq("provider", "mock")
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  if (!attempt) {
    notFound();
  }
  if (!isWalletCurrency(attempt.currency)) {
    throw new Error("La devise du paiement est invalide.");
  }

  const canSimulate = attempt.status === "pending";
  const alternateOutcomes = outcomes.filter(
    (outcome) => outcome.value !== attempt.status,
  );

  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-10">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardDescription>Simulateur interne uniquement</CardDescription>
              <CardTitle>Paiement Mobile Money</CardTitle>
            </div>
            <Badge variant="secondary">Mode mock</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {notification && result ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Notification simulée : {statusLabels[notification as PaymentOutcome] ?? notification}.
              État conservé : {statusLabels[result as PaymentOutcome] ?? result}.
              {result !== notification
                ? " Le premier résultat terminal n'a pas été modifié."
                : ""}
              {reconciliation === "required"
                ? " Le succès tardif est enregistré pour réconciliation, mais ce billet n'a pas été activé. Consultez le tableau de bord admin."
                : ""}
              {double === "deduplicated"
                ? " La notification dupliquée a été traitée de façon idempotente."
                : ""}
            </p>
          ) : null}

          <dl className="grid gap-3 rounded-xl border p-4 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Référence</dt>
              <dd className="font-mono text-right">{attempt.reference}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Parcours</dt>
              <dd>{attempt.channel === "seller" ? "Vendeur" : "Acheteur public"}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Client</dt>
              <dd className="text-right">{attempt.buyer_name ?? "-"}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Téléphone Mobile Money</dt>
              <dd className="text-right">{attempt.buyer_phone ?? "-"}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Montant</dt>
              <dd className="font-semibold">
                {formatWalletAmount(attempt.total_price, attempt.currency)}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">État</dt>
              <dd>{statusLabels[attempt.status as keyof typeof statusLabels] ?? attempt.status}</dd>
            </div>
          </dl>

          {canSimulate ? (
            <div className="space-y-4">
              <p className="text-sm leading-6 text-zinc-600">
                Ces actions représentent les notifications du fournisseur
                simulé. Le vendeur ne modifie pas directement le paiement.
              </p>
              <div className="grid gap-3">
                {outcomes.map((outcome) => (
                  <form action={simulate} key={outcome.value}>
                    <input type="hidden" name="reference" value={reference} />
                    <input
                      type="hidden"
                      name="outcome"
                      value={outcome.value}
                    />
                    <Button
                      type="submit"
                      variant={outcome.value === "success" ? "default" : "outline"}
                      className="w-full"
                    >
                      Simuler {outcome.label.toLowerCase()}
                    </Button>
                  </form>
                ))}
                <details className="rounded-xl border p-4">
                  <summary className="cursor-pointer text-sm font-semibold">
                    Tester un webhook envoyé deux fois
                  </summary>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {outcomes.map((outcome) => (
                      <form action={simulateDoubleWebhook} key={outcome.value}>
                        <input
                          type="hidden"
                          name="reference"
                          value={reference}
                        />
                        <input
                          type="hidden"
                          name="outcome"
                          value={outcome.value}
                        />
                        <Button
                          type="submit"
                          variant="secondary"
                          className="w-full"
                        >
                          Double {outcome.label.toLowerCase()}
                        </Button>
                      </form>
                    ))}
                  </div>
                </details>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm leading-6 text-zinc-600">
                Cette demande a atteint un état terminal. Les notifications
                contradictoires sont ignorées et ne changent pas le premier
                résultat enregistré.
              </p>
              <details className="rounded-xl border p-4">
                <summary className="cursor-pointer text-sm font-semibold">
                  Tester des notifications contradictoires
                </summary>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {alternateOutcomes.map((outcome) => (
                    <form action={simulate} key={outcome.value}>
                      <input type="hidden" name="reference" value={reference} />
                      <input
                        type="hidden"
                        name="outcome"
                        value={outcome.value}
                      />
                      <Button
                        type="submit"
                        variant="outline"
                        className="w-full"
                      >
                        Recevoir {outcome.label.toLowerCase()}
                      </Button>
                    </form>
                  ))}
                </div>
              </details>
              {attempt.status === "success" && attempt.ticket_id ? (
                <Link
                  className={buttonVariants({ className: "w-full" })}
                  href={`/payments/confirmation/${attempt.ticket_id}`}
                >
                  Voir le billet activé
                </Link>
              ) : null}
            </div>
          )}
        </CardContent>
      </Card>
    </main>
  );
}

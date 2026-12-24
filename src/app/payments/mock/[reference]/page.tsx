import { notFound, redirect } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "cn";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { createAdminClient } from "@/lib/supabase/admin";
import { confirmMockPayment } from "@/lib/payments/flexpay";

type MockPaymentPageProps = {
  params: Promise<{ reference: string }>;
  searchParams: Promise<{ result?: string }>;
};

export const instant = false;

async function simulate(formData: FormData) {
  "use server";

  const reference = String(formData.get("reference") ?? "");
  const outcome = String(formData.get("outcome") ?? "");

  if (!reference || !["success", "failed", "cancelled"].includes(outcome)) {
    redirect("/");
  }

  const result = await confirmMockPayment(
    reference,
    outcome as "success" | "failed" | "cancelled",
    false,
  );

  if (result.status === "success") {
    redirect(`/payments/confirmation/${result.ticketId}`);
  }

  redirect(`/payments/mock/${reference}?result=${result.status}`);
}

async function simulateWebhookDouble(formData: FormData) {
  "use server";

  const reference = String(formData.get("reference") ?? "");
  if (!reference) {
    redirect("/");
  }

  await confirmMockPayment(reference, "success", true);
  const result = await confirmMockPayment(reference, "success", true);

  redirect(`/payments/confirmation/${result.ticketId}`);
}

export default async function MockPaymentPage({
  params,
  searchParams,
}: MockPaymentPageProps) {
  if (process.env.PAYMENT_MODE === "live") {
    notFound();
  }

  const { reference } = await params;
  const { result } = await searchParams;
  const admin = createAdminClient();

  const { data: attempt, error } = await admin
    .from("payment_attempts")
    .select(
      "id, reference, status, amount_usd, ticket_id, buyer_name, buyer_phone",
    )
    .eq("reference", reference)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  if (!attempt) {
    notFound();
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-10">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardDescription>Simulateur de paiement</CardDescription>
              <CardTitle>Paiement interne</CardTitle>
            </div>
            <Badge variant="secondary">Mode mock</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {result ? (
            <p
              className={
                result === "failed"
                  ? "rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                  : "rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700"
              }
            >
              Résultat simulé : {result}.
            </p>
          ) : null}

          <dl className="grid gap-3 rounded-xl border p-4 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Référence</dt>
              <dd className="font-mono text-right">{attempt.reference}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Montant</dt>
              <dd className="font-semibold">
                {Number(attempt.amount_usd).toFixed(2)} USD
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">État</dt>
              <dd>{attempt.status}</dd>
            </div>
          </dl>

          {attempt.status === "pending" ? (
            <div className="grid gap-3">
              <form action={simulate}>
                <input type="hidden" name="reference" value={reference} />
                <input type="hidden" name="outcome" value="success" />
                <Button type="submit" className="w-full">
                  Simuler paiement réussi
                </Button>
              </form>
              <form action={simulate}>
                <input type="hidden" name="reference" value={reference} />
                <input type="hidden" name="outcome" value="failed" />
                <Button type="submit" variant="outline" className="w-full">
                  Simuler échec
                </Button>
              </form>
              <form action={simulate}>
                <input type="hidden" name="reference" value={reference} />
                <input type="hidden" name="outcome" value="cancelled" />
                <Button type="submit" variant="outline" className="w-full">
                  Simuler annulation
                </Button>
              </form>
              <form action={simulateWebhookDouble}>
                <input type="hidden" name="reference" value={reference} />
                <Button type="submit" variant="secondary" className="w-full">
                  Simuler webhook en double
                </Button>
              </form>
            </div>
          ) : attempt.status === "success" ? (
            <a
              href={`/payments/confirmation/${attempt.ticket_id}`}
              className={cn(buttonVariants({}), "w-full")}
            >
              Voir le billet
            </a>
          ) : (
            <p className="text-sm text-muted-foreground">
              Ce paiement a été marqué : {attempt.status}.
            </p>
          )}
        </CardContent>
      </Card>
    </main>
  );
}

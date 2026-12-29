import { notFound } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createAdminClient } from "@/lib/supabase/admin";
import { getRealFlexPayMode } from "@/lib/payments/flexpay-real";
import { reconcileRealPaymentByOrderNumber } from "@/lib/payments/real-payments";

export const instant = false;

export default async function FlexPayPendingPage({
  params,
}: {
  params: Promise<{ reference: string }>;
}) {
  if (getRealFlexPayMode() === "disabled") notFound();
  const { reference } = await params;
  const admin = createAdminClient();
  const { data: attempt, error } = await admin
    .from("payment_attempts")
    .select("reference, order_number, status, ticket_id")
    .eq("reference", reference)
    .eq("provider", "flexpay")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!attempt) notFound();

  let reconciled: unknown = null;
  if (attempt.status === "pending" && attempt.order_number) {
    reconciled = await reconcileRealPaymentByOrderNumber(
      attempt.reference,
      attempt.order_number,
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Paiement FlexPay</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Badge>{attempt.status}</Badge>
          <p className="text-sm text-zinc-600">
            Référence : <span className="font-mono">{attempt.reference}</span>
          </p>
          {attempt.order_number ? (
            <p className="text-sm text-zinc-600">
              Commande : <span className="font-mono">{attempt.order_number}</span>
            </p>
          ) : null}
          {reconciled ? (
            <p className="text-sm">Statut rapproché avec FlexPay.</p>
          ) : null}
        </CardContent>
      </Card>
    </main>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { createClient } from "@/lib/supabase/client";
import { formatWalletAmount, type WalletCurrency } from "@/lib/wallets/format-money";

export type SellerPaymentAttempt = {
  id: string;
  reference: string;
  status: "pending" | "success" | "failed" | "expired" | "cancelled";
  total_price: string;
  currency: WalletCurrency;
  ticket_id: string | null;
  buyer_name: string | null;
  buyer_phone: string | null;
  created_at: string;
};

type SellerPaymentActivityProps = {
  sellerId: string;
  initialAttempts: SellerPaymentAttempt[];
};

const statusLabels: Record<SellerPaymentAttempt["status"], string> = {
  pending: "En attente",
  success: "Confirmé",
  failed: "Échoué",
  expired: "Expiré",
  cancelled: "Annulé",
};

export function SellerPaymentActivity({
  sellerId,
  initialAttempts,
}: SellerPaymentActivityProps) {
  const [attempts, setAttempts] = useState(initialAttempts);
  const [connected, setConnected] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();

    async function refreshAttempts() {
      const { data, error } = await supabase
        .from("payment_attempts")
        .select(
          "id, reference, status, total_price, currency, ticket_id, buyer_name, buyer_phone, created_at",
        )
        .eq("seller_id", sellerId)
        .eq("provider", "mock")
        .order("created_at", { ascending: false })
        .limit(30);

      if (error) {
        console.error("[seller-payment] Refresh failed", error.message);
        return;
      }

      setAttempts((data ?? []) as SellerPaymentAttempt[]);
      router.refresh();
    }

    const channel = supabase
      .channel(`seller-payments-${sellerId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "payment_attempts",
          filter: `seller_id=eq.${sellerId}`,
        },
        () => {
          void refreshAttempts();
        },
      )
      .subscribe((status) => {
        setConnected(status === "SUBSCRIBED");
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [router, sellerId]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Les changements de statut apparaissent automatiquement.
        </p>
        <Badge variant={connected ? "default" : "outline"}>
          {connected ? "Temps réel" : "Connexion..."}
        </Badge>
      </div>

      {attempts.length === 0 ? (
        <p className="rounded-xl bg-zinc-50 px-4 py-3 text-sm text-zinc-500">
          Aucune demande de paiement.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Téléphone Mobile Money</TableHead>
                <TableHead>Montant</TableHead>
                <TableHead>Référence</TableHead>
                <TableHead>État</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {attempts.map((attempt) => (
                <TableRow key={attempt.id}>
                  <TableCell>
                    {new Date(attempt.created_at).toLocaleString("fr-FR")}
                  </TableCell>
                  <TableCell>{attempt.buyer_name ?? "-"}</TableCell>
                  <TableCell>{attempt.buyer_phone ?? "-"}</TableCell>
                  <TableCell>
                    {formatWalletAmount(attempt.total_price, attempt.currency)}
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {attempt.reference}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        attempt.status === "success"
                          ? "default"
                          : attempt.status === "pending"
                            ? "secondary"
                            : "outline"
                      }
                    >
                      {statusLabels[attempt.status]}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        className={buttonVariants({
                          size: "sm",
                          variant: "outline",
                        })}
                        href={`/payments/mock/${attempt.reference}`}
                      >
                        Simulateur
                      </Link>
                      {attempt.status === "success" && attempt.ticket_id ? (
                        <Link
                          className={buttonVariants({ size: "sm" })}
                          href={`/payments/confirmation/${attempt.ticket_id}`}
                        >
                          Billet
                        </Link>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { createClient } from "@/lib/supabase/client";

export type LiveBuyer = {
  id: string;
  ticket_code: string;
  seller_id: string | null;
  buyer_name: string | null;
  buyer_phone: string | null;
  status: string;
  created_at: string;
};

type SellerBuyerLiveProps = {
  initialBuyers: LiveBuyer[];
  sellerNames: Record<string, string>;
};

export function SellerBuyersLive({
  initialBuyers,
  sellerNames,
}: SellerBuyerLiveProps) {
  const [buyers, setBuyers] = useState(initialBuyers);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const supabase = createClient();

    async function refresh() {
      const { data, error } = await supabase
        .from("tickets")
        .select(
          "id, ticket_code, seller_id, buyer_name, buyer_phone, status, created_at",
        )
        .not("seller_id", "is", null)
        .order("created_at", { ascending: false })
        .limit(100);

      if (!error) {
        setBuyers((data ?? []) as LiveBuyer[]);
      }
    }

    const channel = supabase
      .channel("admin-seller-buyers")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tickets" },
        () => {
          void refresh();
        },
      )
      .subscribe((status) => {
        setConnected(status === "SUBSCRIBED");
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Acheteurs physiques liés à chaque vendeur
        </p>
        <Badge variant={connected ? "default" : "outline"}>
          {connected ? "Temps réel" : "Connexion..."}
        </Badge>
      </div>

      {buyers.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Aucun acheteur enregistré.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Vendeur</TableHead>
                <TableHead>Acheteur</TableHead>
                <TableHead>Téléphone</TableHead>
                <TableHead>Billet</TableHead>
                <TableHead>Statut</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {buyers.map((buyer) => (
                <TableRow key={buyer.id}>
                  <TableCell>
                    {buyer.seller_id
                      ? sellerNames[buyer.seller_id] ?? buyer.seller_id
                      : "-"}
                  </TableCell>
                  <TableCell>{buyer.buyer_name ?? "-"}</TableCell>
                  <TableCell>{buyer.buyer_phone ?? "-"}</TableCell>
                  <TableCell className="font-mono">
                    {buyer.ticket_code}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        buyer.status === "valid"
                          ? "default"
                          : buyer.status === "pending"
                            ? "outline"
                            : "secondary"
                      }
                    >
                      {buyer.status}
                    </Badge>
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

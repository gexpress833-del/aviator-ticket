import { Badge } from "@/components/ui/badge";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { initiatePayment } from "@/lib/payments/flexpay";
import { redirect } from "next/navigation";

export const instant = false;

async function purchaseTicket(formData: FormData) {
  "use server";

  const tierId = String(formData.get("tier_id") ?? "");
  const eventId = String(formData.get("event_id") ?? "");
  const buyerName = String(formData.get("buyer_name") ?? "").trim();
  const buyerPhone = String(formData.get("buyer_phone") ?? "").trim();

  if (!tierId || !eventId || !buyerName || !buyerPhone) {
    redirect("/?error=purchase");
  }

  let paymentReference: string;
  let redirectUrl: string | undefined;

  try {
    const payment = await initiatePayment({
      eventId,
      tierId,
      buyerName,
      buyerPhone,
    });
    paymentReference = payment.reference;
    redirectUrl = payment.redirectUrl;
  } catch (error) {
    console.error("[payment] Initiation failed", error);
    redirect("/?error=purchase");
  }

  if (redirectUrl) {
    redirect(redirectUrl);
  }

  redirect(`/payments/mock/${paymentReference}`);
}

type HomeProps = {
  searchParams: Promise<{ error?: string }>;
};

export default async function Home({ searchParams }: HomeProps) {
  const { error } = await searchParams;
  const supabase = await createClient();
  const { data: event } = await supabase
    .from("events")
    .select("id, name, location, description, starts_at")
    .eq("status", "published")
    .order("starts_at", { ascending: true, nullsFirst: false })
    .limit(1)
    .maybeSingle();

  const { data: tiers } = event
    ? await supabase
        .from("ticket_tiers")
        .select("id, name, price_usd, total_quota, sold_count")
        .eq("event_id", event.id)
        .order("name")
    : { data: [] };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[radial-gradient(circle_at_top,_rgba(239,68,68,0.16),_transparent_38%),linear-gradient(135deg,_#fffaf2,_#fff)] px-6 py-16">
      <section className="w-full max-w-3xl rounded-3xl border border-amber-200/70 bg-white/90 p-8 shadow-[0_24px_80px_rgba(120,53,15,0.12)] sm:p-12">
        <div className="mb-8 flex items-center gap-3" aria-hidden="true">
          <span className="h-3 w-3 rounded-full bg-red-600" />
          <span className="h-3 w-3 rounded-full bg-amber-400" />
          <span className="h-3 w-3 rounded-full bg-emerald-600" />
        </div>
        <p className="mb-3 text-sm font-semibold uppercase tracking-[0.24em] text-red-700">
          Aviator Music
        </p>
        <h1 className="max-w-2xl text-4xl font-bold tracking-tight text-zinc-950 sm:text-5xl">
          Festival d&apos;Aviator Music au Cœur du Congo
        </h1>
        <p className="mt-5 max-w-xl text-lg leading-8 text-zinc-600">
          Billetterie officielle. La vente, la vérification et le suivi des
          billets seront disponibles ici.
        </p>
        {event ? (
          <div className="mt-10 space-y-6">
            <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-5">
              <p className="text-sm font-medium text-red-700">Événement actif</p>
              <h2 className="mt-2 text-2xl font-bold text-zinc-950">
                {event.name}
              </h2>
              {event.location ? (
                <p className="mt-2 text-zinc-600">{event.location}</p>
              ) : null}
              {event.description ? (
                <p className="mt-3 text-zinc-600">{event.description}</p>
              ) : null}
              {event.starts_at ? (
                <p className="mt-3 text-sm text-zinc-500">
                  {new Intl.DateTimeFormat("fr-FR", {
                    dateStyle: "long",
                    timeStyle: "short",
                  }).format(new Date(event.starts_at))}
                </p>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {(tiers ?? []).map((tier) => {
                const remaining = tier.total_quota - tier.sold_count;
                const exhausted = remaining <= 0;

                return (
                  <article
                    key={tier.id}
                    className="rounded-2xl border border-zinc-200 bg-white p-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-semibold text-zinc-950">{tier.name}</h3>
                      {exhausted ? (
                        <Badge variant="destructive">Épuisé</Badge>
                      ) : (
                        <Badge variant="secondary">
                          {remaining} place{remaining > 1 ? "s" : ""}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-4 text-2xl font-bold text-zinc-950">
                      {Number(tier.price_usd).toFixed(2)} USD
                    </p>
                  </article>
                );
              })}
            </div>

            {(tiers ?? []).some(
              (tier) => tier.total_quota - tier.sold_count > 0,
            ) ? (
              <Card className="mt-6">
                <CardHeader>
                  <CardDescription>Achat en ligne</CardDescription>
                  <CardTitle>Réserver un billet</CardTitle>
                </CardHeader>
                <CardContent>
                  {error === "purchase" ? (
                    <p
                      className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                      role="alert"
                    >
                      L&apos;achat n&apos;a pas pu être lancé.
                    </p>
                  ) : null}
                  <form action={purchaseTicket} className="grid gap-4">
                    <input type="hidden" name="event_id" value={event.id} />
                    <div className="grid gap-2">
                      <Label htmlFor="tier_id">Catégorie</Label>
                      <select
                        id="tier_id"
                        name="tier_id"
                        className="h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm"
                        required
                      >
                        {(tiers ?? [])
                          .filter(
                            (tier) =>
                              tier.total_quota - tier.sold_count > 0,
                          )
                          .map((tier) => (
                            <option key={tier.id} value={tier.id}>
                              {tier.name} - {Number(tier.price_usd).toFixed(2)} USD
                            </option>
                          ))}
                      </select>
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="buyer_name">Nom complet</Label>
                      <Input
                        id="buyer_name"
                        name="buyer_name"
                        autoComplete="name"
                        required
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="buyer_phone">Téléphone</Label>
                      <Input
                        id="buyer_phone"
                        name="buyer_phone"
                        type="tel"
                        autoComplete="tel"
                        required
                      />
                    </div>
                    {process.env.PAYMENT_MODE === "live" ? (
                      <p className="text-sm text-amber-700">
                        Le paiement live est temporairement désactivé.
                      </p>
                    ) : (
                      <Button type="submit" size="lg">
                        Continuer vers le simulateur
                      </Button>
                    )}
                  </form>
                </CardContent>
              </Card>
            ) : null}

            {(tiers ?? []).length === 0 ? (
              <p className="text-sm text-zinc-500">
                Les catégories de billets seront publiées prochainement.
              </p>
            ) : null}
          </div>
        ) : (
          <div className="mt-10 rounded-2xl border border-zinc-200 bg-zinc-50 p-5">
            <p className="font-semibold text-zinc-900">
              Aucun événement publié pour le moment.
            </p>
            <p className="mt-2 text-sm text-zinc-600">
              Revenez bientôt pour découvrir les prochaines catégories.
            </p>
          </div>
        )}
      </section>
    </main>
  );
}

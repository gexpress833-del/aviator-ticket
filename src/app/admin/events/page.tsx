import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requireRole } from "@/lib/auth/guards";
import {
  addMoneyAmounts,
  formatWalletAmount,
} from "@/lib/wallets/format-money";
import {
  createEvent,
  createTier,
  setEventScanEnabled,
  updateEvent,
  updateTier,
} from "./actions";

export const instant = false;

function datetimeLocalValue(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000)
    .toISOString()
    .slice(0, 16);
}

export default async function EventsAdminPage() {
  const { supabase } = await requireRole(["admin"]);

  const { data: events, error: eventsError } = await supabase
    .from("events")
    .select("id, name, location, description, starts_at, status, scan_enabled")
    .order("starts_at", { ascending: true, nullsFirst: false });

  if (eventsError) {
    throw new Error(eventsError.message);
  }

  const eventList = events ?? [];
  const eventIds = eventList.map((event) => event.id);

  const { data: tiers, error: tiersError } = eventIds.length
    ? await supabase
        .from("ticket_tiers")
        .select(
          "id, event_id, name, price_usd, price_cdf, seller_markup_usd, seller_markup_cdf, seller_commission_type, seller_commission_rate_pct, seller_commission_fixed_usd, seller_commission_fixed_cdf, total_quota, sold_count",
        )
        .in("event_id", eventIds)
        .order("name")
    : { data: [], error: null };

  if (tiersError) {
    throw new Error(tiersError.message);
  }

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
              Programmation
            </p>
            <h1 className="mt-4 text-3xl font-black tracking-[-0.045em] sm:text-4xl">
              Événements et billets
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-zinc-300">
              Créez les événements, configurez leurs billets et suivez leur
              publication.
            </p>
          </div>
          <Link
            href="/admin"
            className="inline-flex h-10 items-center rounded-xl border border-white/15 bg-white/[0.06] px-4 text-sm font-semibold text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
          >
            Tableau de bord
          </Link>
        </div>
      </section>

      <Card className="rounded-3xl border-zinc-200/80 bg-white shadow-sm">
        <CardHeader className="border-b border-zinc-100 px-5 py-5 sm:px-6">
          <CardDescription>Commencez par les informations principales</CardDescription>
          <CardTitle className="mt-1 text-xl font-bold">
            Créer un événement
          </CardTitle>
        </CardHeader>
        <CardContent className="p-5 sm:p-6">
          <form action={createEvent} className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="event-name">Titre</Label>
              <Input
                id="event-name"
                name="name"
                className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="event-location">Lieu</Label>
              <Input
                id="event-location"
                name="location"
                className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="event-date">Date et heure de début</Label>
              <Input
                id="event-date"
                name="starts_at"
                type="datetime-local"
                className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="event-status">Statut</Label>
              <select
                id="event-status"
                name="status"
                className="h-11 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm"
                defaultValue="draft"
              >
                <option value="draft">Brouillon</option>
                <option value="published">Publié</option>
                <option value="cancelled">Annulé</option>
                <option value="completed">Terminé</option>
              </select>
            </div>
            <div className="grid gap-2 md:col-span-2">
              <Label htmlFor="event-description">Description</Label>
              <textarea
                id="event-description"
                name="description"
                rows={3}
                className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-sm outline-none transition focus-visible:border-amber-500 focus-visible:ring-3 focus-visible:ring-amber-500/15"
              />
            </div>
            <div className="md:col-span-2">
              <Button
                type="submit"
                className="h-11 rounded-xl bg-zinc-950 px-5 text-white hover:bg-zinc-800"
              >
                Créer l&apos;événement
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {eventList.length === 0 ? (
        <Card className="rounded-3xl border-zinc-200/80 bg-white shadow-sm">
          <CardContent className="py-10 text-center text-sm text-zinc-500">
            Aucun événement pour le moment.
          </CardContent>
        </Card>
      ) : null}

      {eventList.map((event) => {
        const eventTiers = (tiers ?? []).filter(
          (tier) => tier.event_id === event.id,
        );

        return (
          <Card
            key={event.id}
            className="overflow-hidden rounded-3xl border-zinc-200/80 bg-white shadow-sm"
          >
            <CardHeader className="border-b border-zinc-100 px-5 py-5 sm:px-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <CardDescription className="inline-flex rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
                    {event.location || "Lieu à définir"}
                  </CardDescription>
                  <CardTitle className="mt-2 text-xl font-bold">
                    {event.name}
                  </CardTitle>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={event.status === "published" ? "default" : "outline"}
                    className={
                      event.status === "published"
                        ? "rounded-full bg-emerald-700 px-3 py-1"
                        : "rounded-full px-3 py-1"
                    }
                  >
                    {event.status === "published"
                      ? "Publié"
                      : event.status === "draft"
                        ? "Brouillon"
                        : event.status === "cancelled"
                          ? "Annulé"
                          : "Terminé"}
                  </Badge>
                  <Badge
                    variant={event.scan_enabled ? "default" : "destructive"}
                    className={
                      event.scan_enabled
                        ? "rounded-full bg-emerald-700 px-3 py-1"
                        : "rounded-full px-3 py-1"
                    }
                  >
                    {event.scan_enabled ? "Scan ouvert" : "Scan verrouillé"}
                  </Badge>
                  <form action={setEventScanEnabled}>
                    <input type="hidden" name="event_id" value={event.id} />
                    <input
                      type="hidden"
                      name="scan_enabled"
                      value={event.scan_enabled ? "false" : "true"}
                    />
                    <Button
                      type="submit"
                      variant={event.scan_enabled ? "destructive" : "outline"}
                      disabled={
                        !event.scan_enabled && event.status !== "published"
                      }
                    >
                      {event.scan_enabled ? "Fermer le scan" : "Ouvrir le scan"}
                    </Button>
                  </form>
                </div>
              </div>
              {!event.scan_enabled && event.status !== "published" ? (
                <p className="mt-3 text-xs text-zinc-500">
                  Publiez l&apos;événement avant d&apos;ouvrir le scan.
                </p>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-8 p-5 sm:p-6">
              <form
                action={updateEvent}
                className="grid gap-4 md:grid-cols-2"
              >
                <input type="hidden" name="id" value={event.id} />
                <div className="grid gap-2">
                  <Label htmlFor={`name-${event.id}`}>Titre</Label>
                  <Input
                    id={`name-${event.id}`}
                    name="name"
                    defaultValue={event.name}
                    className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
                    required
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor={`location-${event.id}`}>Lieu</Label>
                  <Input
                    id={`location-${event.id}`}
                    name="location"
                    defaultValue={event.location ?? ""}
                    className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor={`date-${event.id}`}>
                    Date et heure de début
                  </Label>
                  <Input
                    id={`date-${event.id}`}
                    name="starts_at"
                    type="datetime-local"
                    defaultValue={datetimeLocalValue(event.starts_at)}
                    className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor={`status-${event.id}`}>Statut</Label>
                  <select
                    id={`status-${event.id}`}
                    name="status"
                    className="h-11 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm"
                    defaultValue={event.status}
                  >
                    <option value="draft">Brouillon</option>
                    <option value="published">Publié</option>
                    <option value="cancelled">Annulé</option>
                    <option value="completed">Terminé</option>
                  </select>
                </div>
                <div className="grid gap-2 md:col-span-2">
                  <Label htmlFor={`description-${event.id}`}>Description</Label>
                  <textarea
                    id={`description-${event.id}`}
                    name="description"
                    rows={3}
                    defaultValue={event.description ?? ""}
                    className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-sm outline-none transition focus-visible:border-amber-500 focus-visible:ring-3 focus-visible:ring-amber-500/15"
                  />
                </div>
                <div className="md:col-span-2">
                  <Button
                    type="submit"
                    variant="outline"
                    className="h-10 rounded-xl px-4"
                  >
                    Enregistrer l&apos;événement
                  </Button>
                </div>
              </form>

              <div className="border-t border-zinc-100 pt-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-bold text-zinc-900">
                    Catégories de billets
                  </h2>
                  <Badge variant="outline" className="rounded-full">
                    {eventTiers.length} catégorie
                    {eventTiers.length > 1 ? "s" : ""}
                  </Badge>
                </div>

                {eventTiers.length > 0 ? (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-zinc-50/80 hover:bg-zinc-50/80">
                          <TableHead className="pl-4">Catégorie</TableHead>
                          <TableHead>Prix public</TableHead>
                          <TableHead>Prix vendeur</TableHead>
                          <TableHead>Commission vendeur</TableHead>
                          <TableHead>Quota</TableHead>
                          <TableHead>Vendus</TableHead>
                          <TableHead>Restantes</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {eventTiers.map((tier) => (
                          <TableRow
                            key={tier.id}
                            className="hover:bg-amber-50/40"
                          >
                            <TableCell className="pl-4 font-semibold text-zinc-800">
                              {tier.name}
                            </TableCell>
                            <TableCell>
                              <div>{formatWalletAmount(tier.price_usd, "USD")}</div>
                              <div>{formatWalletAmount(tier.price_cdf, "CDF")}</div>
                            </TableCell>
                            <TableCell>
                              <div>
                                {formatWalletAmount(
                                  addMoneyAmounts(tier.price_usd, tier.seller_markup_usd),
                                  "USD",
                                )}
                              </div>
                              <div>
                                {formatWalletAmount(
                                  addMoneyAmounts(tier.price_cdf, tier.seller_markup_cdf),
                                  "CDF",
                                )}
                              </div>
                            </TableCell>
                            <TableCell>
                              {tier.seller_commission_type === "percent" ? (
                                <span>
                                  {String(tier.seller_commission_rate_pct).replace(".", ",")}%
                                  {" de la majoration"}
                                </span>
                              ) : (
                                <>
                                  <div>
                                    {formatWalletAmount(tier.seller_commission_fixed_usd, "USD")} fixe
                                  </div>
                                  <div>
                                    {formatWalletAmount(tier.seller_commission_fixed_cdf, "CDF")} fixe
                                  </div>
                                </>
                              )}
                            </TableCell>
                            <TableCell>{tier.total_quota}</TableCell>
                            <TableCell>{tier.sold_count}</TableCell>
                            <TableCell>
                              <Badge
                                variant={
                                  tier.total_quota - tier.sold_count <= 0
                                    ? "destructive"
                                    : "secondary"
                                }
                              >
                                {tier.total_quota - tier.sold_count}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <p className="mb-4 rounded-xl bg-zinc-50 px-4 py-3 text-sm text-zinc-500">
                    Aucune catégorie créée.
                  </p>
                )}

                <details className="mt-5 rounded-2xl border border-dashed border-zinc-300 bg-zinc-50/70 p-4">
                  <summary className="cursor-pointer font-semibold text-zinc-800">
                    Ajouter une catégorie
                  </summary>
                  <form
                    action={createTier}
                    className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
                  >
                    <input type="hidden" name="event_id" value={event.id} />
                    <div className="grid gap-2">
                      <Label htmlFor={`tier-name-${event.id}`}>Nom</Label>
                      <Input
                        id={`tier-name-${event.id}`}
                        name="name"
                        placeholder="Standard, VIP..."
                        className="h-11 rounded-xl border-zinc-200 bg-white"
                        required
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor={`tier-price-usd-${event.id}`}>Prix public USD</Label>
                      <Input
                        id={`tier-price-usd-${event.id}`}
                        name="price_usd"
                        type="number"
                        min="0"
                        step="0.01"
                        defaultValue="0.00"
                        className="h-11 rounded-xl border-zinc-200 bg-white"
                        required
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor={`tier-price-cdf-${event.id}`}>Prix public CDF</Label>
                      <Input
                        id={`tier-price-cdf-${event.id}`}
                        name="price_cdf"
                        type="number"
                        min="0"
                        step="0.01"
                        defaultValue="0.00"
                        className="h-11 rounded-xl border-zinc-200 bg-white"
                        required
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor={`tier-markup-usd-${event.id}`}>Majoration vendeur USD</Label>
                      <Input
                        id={`tier-markup-usd-${event.id}`}
                        name="seller_markup_usd"
                        type="number"
                        min="0"
                        step="0.01"
                        defaultValue="0"
                        className="h-11 rounded-xl border-zinc-200 bg-white"
                        required
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor={`tier-markup-cdf-${event.id}`}>Majoration vendeur CDF</Label>
                      <Input
                        id={`tier-markup-cdf-${event.id}`}
                        name="seller_markup_cdf"
                        type="number"
                        min="0"
                        step="0.01"
                        defaultValue="0"
                        className="h-11 rounded-xl border-zinc-200 bg-white"
                        required
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor={`tier-commission-type-${event.id}`}>Commission vendeur</Label>
                      <select
                        id={`tier-commission-type-${event.id}`}
                        name="seller_commission_type"
                        defaultValue="percent"
                        className="h-11 rounded-xl border border-zinc-200 bg-white px-3 text-sm"
                      >
                        <option value="percent">Pourcentage de la majoration</option>
                        <option value="fixed">Montant fixe par vente</option>
                      </select>
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor={`tier-commission-rate-${event.id}`}>Taux vendeur (%)</Label>
                      <Input
                        id={`tier-commission-rate-${event.id}`}
                        name="seller_commission_rate_pct"
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        defaultValue="70.00"
                        className="h-11 rounded-xl border-zinc-200 bg-white"
                        required
                      />
                      <p className="text-xs leading-5 text-zinc-500">
                        La part plateforme correspond au complément de ce taux sur la majoration.
                      </p>
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor={`tier-commission-fixed-usd-${event.id}`}>Commission fixe USD</Label>
                      <Input
                        id={`tier-commission-fixed-usd-${event.id}`}
                        name="seller_commission_fixed_usd"
                        type="number"
                        min="0"
                        step="0.01"
                        defaultValue="0.00"
                        className="h-11 rounded-xl border-zinc-200 bg-white"
                        required
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor={`tier-commission-fixed-cdf-${event.id}`}>Commission fixe CDF</Label>
                      <Input
                        id={`tier-commission-fixed-cdf-${event.id}`}
                        name="seller_commission_fixed_cdf"
                        type="number"
                        min="0"
                        step="0.01"
                        defaultValue="0.00"
                        className="h-11 rounded-xl border-zinc-200 bg-white"
                        required
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor={`tier-quota-${event.id}`}>Quota total</Label>
                      <Input
                        id={`tier-quota-${event.id}`}
                        name="total_quota"
                        type="number"
                        min="0"
                        step="1"
                        className="h-11 rounded-xl border-zinc-200 bg-white"
                        required
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Button
                        type="submit"
                        className="h-11 rounded-xl bg-zinc-950 px-5 text-white hover:bg-zinc-800"
                      >
                        Ajouter la catégorie
                      </Button>
                    </div>
                  </form>
                </details>

                {eventTiers.map((tier) => (
                  <details
                    key={tier.id}
                    className="mt-3 rounded-2xl border border-zinc-200 bg-white p-4"
                  >
                    <summary className="cursor-pointer font-semibold text-zinc-800">
                      Modifier {tier.name}
                    </summary>
                    <form
                      action={updateTier}
                      className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
                    >
                      <input type="hidden" name="id" value={tier.id} />
                      <div className="grid gap-2">
                        <Label>Nom</Label>
                        <Input
                          name="name"
                          defaultValue={tier.name}
                          className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
                          required
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label>Prix public USD</Label>
                        <Input
                          name="price_usd"
                          type="number"
                          min="0"
                          step="0.01"
                          defaultValue={tier.price_usd}
                          className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
                          required
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label>Prix public CDF</Label>
                        <Input
                          name="price_cdf"
                          type="number"
                          min="0"
                          step="0.01"
                          defaultValue={tier.price_cdf}
                          className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
                          required
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label>Majoration vendeur USD</Label>
                        <Input
                          name="seller_markup_usd"
                          type="number"
                          min="0"
                          step="0.01"
                          defaultValue={tier.seller_markup_usd}
                          className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
                          required
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label>Majoration vendeur CDF</Label>
                        <Input
                          name="seller_markup_cdf"
                          type="number"
                          min="0"
                          step="0.01"
                          defaultValue={tier.seller_markup_cdf}
                          className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
                          required
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label>Règle de commission vendeur</Label>
                        <select
                          name="seller_commission_type"
                          defaultValue={tier.seller_commission_type}
                          className="h-11 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm"
                        >
                          <option value="percent">Pourcentage de la majoration</option>
                          <option value="fixed">Montant fixe par vente</option>
                        </select>
                      </div>
                      <div className="grid gap-2">
                        <Label>Taux vendeur (%)</Label>
                        <Input
                          name="seller_commission_rate_pct"
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          defaultValue={tier.seller_commission_rate_pct}
                          className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
                          required
                        />
                        <p className="text-xs leading-5 text-zinc-500">
                          La part plateforme correspond au complément de ce taux sur la majoration.
                        </p>
                      </div>
                      <div className="grid gap-2">
                        <Label>Commission fixe USD</Label>
                        <Input
                          name="seller_commission_fixed_usd"
                          type="number"
                          min="0"
                          step="0.01"
                          defaultValue={tier.seller_commission_fixed_usd}
                          className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
                          required
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label>Commission fixe CDF</Label>
                        <Input
                          name="seller_commission_fixed_cdf"
                          type="number"
                          min="0"
                          step="0.01"
                          defaultValue={tier.seller_commission_fixed_cdf}
                          className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
                          required
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label>Quota total</Label>
                        <Input
                          name="total_quota"
                          type="number"
                          min={tier.sold_count}
                          step="1"
                          defaultValue={tier.total_quota}
                          className="h-11 rounded-xl border-zinc-200 bg-zinc-50"
                          required
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Button
                          type="submit"
                          variant="outline"
                          className="h-10 rounded-xl px-4"
                        >
                          Enregistrer la catégorie
                        </Button>
                      </div>
                    </form>
                  </details>
                ))}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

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
  createEvent,
  createTier,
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
    .select("id, name, location, description, starts_at, status")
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
          "id, event_id, name, price_usd, total_quota, sold_count, seller_points",
        )
        .in("event_id", eventIds)
        .order("name")
    : { data: [], error: null };

  if (tiersError) {
    throw new Error(tiersError.message);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-red-700">Administration</p>
          <h1 className="mt-1 text-3xl font-bold">Événements et billets</h1>
        </div>
        <a
          href="/admin"
          className={cn(buttonVariants({ variant: "outline" }))}
        >
          Retour au tableau de bord
        </a>
      </div>

      <Card>
        <CardHeader>
          <CardDescription>Créer un nouvel événement</CardDescription>
          <CardTitle>Nouvel événement</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={createEvent} className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="event-name">Titre</Label>
              <Input id="event-name" name="name" required />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="event-location">Lieu</Label>
              <Input id="event-location" name="location" />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="event-date">Date et heure</Label>
              <Input
                id="event-date"
                name="starts_at"
                type="datetime-local"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="event-status">Statut</Label>
              <select
                id="event-status"
                name="status"
                className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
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
                className="rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3"
              />
            </div>
            <div className="md:col-span-2">
              <Button type="submit">Créer l&apos;événement</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {eventList.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-sm text-muted-foreground">
            Aucun événement pour le moment.
          </CardContent>
        </Card>
      ) : null}

      {eventList.map((event) => {
        const eventTiers = (tiers ?? []).filter(
          (tier) => tier.event_id === event.id,
        );

        return (
          <Card key={event.id}>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <CardDescription>
                    {event.location || "Lieu à définir"}
                  </CardDescription>
                  <CardTitle>{event.name}</CardTitle>
                </div>
                <Badge variant={event.status === "published" ? "default" : "outline"}>
                  {event.status === "published"
                    ? "Publié"
                    : event.status === "draft"
                      ? "Brouillon"
                      : event.status === "cancelled"
                        ? "Annulé"
                        : "Terminé"}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-8">
              <form action={updateEvent} className="grid gap-4 md:grid-cols-2">
                <input type="hidden" name="id" value={event.id} />
                <div className="grid gap-2">
                  <Label htmlFor={`name-${event.id}`}>Titre</Label>
                  <Input
                    id={`name-${event.id}`}
                    name="name"
                    defaultValue={event.name}
                    required
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor={`location-${event.id}`}>Lieu</Label>
                  <Input
                    id={`location-${event.id}`}
                    name="location"
                    defaultValue={event.location ?? ""}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor={`date-${event.id}`}>Date et heure</Label>
                  <Input
                    id={`date-${event.id}`}
                    name="starts_at"
                    type="datetime-local"
                    defaultValue={datetimeLocalValue(event.starts_at)}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor={`status-${event.id}`}>Statut</Label>
                  <select
                    id={`status-${event.id}`}
                    name="status"
                    className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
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
                    className="rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3"
                  />
                </div>
                <div className="md:col-span-2">
                  <Button type="submit" variant="outline">
                    Enregistrer l&apos;événement
                  </Button>
                </div>
              </form>

              <div className="border-t pt-6">
                <h2 className="mb-4 text-lg font-semibold">
                  Catégories de billets
                </h2>

                {eventTiers.length > 0 ? (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Catégorie</TableHead>
                          <TableHead>Prix USD</TableHead>
                          <TableHead>Quota</TableHead>
                          <TableHead>Vendus</TableHead>
                          <TableHead>Restantes</TableHead>
                          <TableHead>Points vendeur</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {eventTiers.map((tier) => (
                          <TableRow key={tier.id}>
                            <TableCell className="font-medium">{tier.name}</TableCell>
                            <TableCell>{Number(tier.price_usd).toFixed(2)}</TableCell>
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
                            <TableCell>{tier.seller_points}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <p className="mb-4 text-sm text-muted-foreground">
                    Aucune catégorie créée.
                  </p>
                )}

                <details className="mt-5 rounded-lg border p-4">
                  <summary className="cursor-pointer font-medium">
                    Ajouter une catégorie
                  </summary>
                  <form
                    action={createTier}
                    className="mt-4 grid gap-4 sm:grid-cols-2"
                  >
                    <input type="hidden" name="event_id" value={event.id} />
                    <div className="grid gap-2">
                      <Label htmlFor={`tier-name-${event.id}`}>Nom</Label>
                      <Input
                        id={`tier-name-${event.id}`}
                        name="name"
                        placeholder="Standard, VIP..."
                        required
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor={`tier-price-${event.id}`}>Prix USD</Label>
                      <Input
                        id={`tier-price-${event.id}`}
                        name="price_usd"
                        type="number"
                        min="0"
                        step="0.01"
                        defaultValue="0"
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
                        required
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor={`tier-points-${event.id}`}>
                        Points vendeur
                      </Label>
                      <Input
                        id={`tier-points-${event.id}`}
                        name="seller_points"
                        type="number"
                        min="0"
                        step="0.01"
                        defaultValue="0"
                        required
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Button type="submit">Ajouter la catégorie</Button>
                    </div>
                  </form>
                </details>

                {eventTiers.map((tier) => (
                  <details
                    key={tier.id}
                    className="mt-3 rounded-lg border p-4"
                  >
                    <summary className="cursor-pointer font-medium">
                      Modifier {tier.name}
                    </summary>
                    <form
                      action={updateTier}
                      className="mt-4 grid gap-4 sm:grid-cols-2"
                    >
                      <input type="hidden" name="id" value={tier.id} />
                      <div className="grid gap-2">
                        <Label>Nom</Label>
                        <Input name="name" defaultValue={tier.name} required />
                      </div>
                      <div className="grid gap-2">
                        <Label>Prix USD</Label>
                        <Input
                          name="price_usd"
                          type="number"
                          min="0"
                          step="0.01"
                          defaultValue={Number(tier.price_usd)}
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
                          required
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label>Points vendeur</Label>
                        <Input
                          name="seller_points"
                          type="number"
                          min="0"
                          step="0.01"
                          defaultValue={Number(tier.seller_points)}
                          required
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Button type="submit" variant="outline">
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

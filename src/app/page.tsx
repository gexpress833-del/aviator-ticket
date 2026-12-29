import Image from "next/image";
import {
  ArrowDown,
  ArrowRight,
  CalendarDays,
  Check,
  MapPin,
  Music2,
  Ticket,
} from "lucide-react";
import { TicketPurchaseFlow } from "@/components/storefront/ticket-purchase-flow";
import { createClient } from "@/lib/supabase/server";
import { loadProfile } from "@/lib/auth/guards";
import type { ProfileRole } from "@/lib/auth/guards";
import { UserProfileLink } from "@/components/auth/user-profile-link";
import { initiatePayment } from "@/lib/payments/mock-payments";
import { initiatePublicRealPayment } from "@/lib/payments/real-payments";
import { getRealFlexPayMode } from "@/lib/payments/flexpay-real";
import { getPaymentMode } from "@/lib/payments/payment-config";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import {
  formatWalletAmount,
  parseMoneyToMinorUnits,
} from "@/lib/wallets/format-money";

export const instant = false;

async function purchaseTicket(formData: FormData) {
  "use server";

  const tierId = String(formData.get("tier_id") ?? "");
  const eventId = String(formData.get("event_id") ?? "");
  const currency = String(formData.get("currency") ?? "");
  const selectedCurrency = currency === "USD"
    ? "USD"
    : currency === "CDF"
      ? "CDF"
      : null;
  const buyerName = String(formData.get("buyer_name") ?? "").trim();
  const buyerPhone = String(formData.get("buyer_phone") ?? "").trim();

  if (
    !tierId
    || !eventId
    || !selectedCurrency
    || !buyerName
    || !buyerPhone
    || buyerName.length > 120
    || buyerPhone.length > 40
  ) {
    redirect("/?error=purchase");
  }

  let paymentReference: string;

  try {
    if (getRealFlexPayMode() === "sandbox") {
      const payment = await initiatePublicRealPayment({
        eventId,
        tierId,
        currency: selectedCurrency,
        buyerName,
        buyerPhone,
      });
      paymentReference = payment.reference;
      if (payment.providerUrl) {
        redirect(payment.providerUrl);
      }
    } else {
      const payment = await initiatePayment({
        eventId,
        tierId,
        currency: selectedCurrency,
        buyerName,
        buyerPhone,
      });
      paymentReference = payment.reference;
    }
  } catch (error) {
    console.error("[payment] Initiation failed", error);
    redirect("/?error=purchase");
  }

  if (getRealFlexPayMode() === "sandbox") {
    redirect(`/payments/flexpay/${encodeURIComponent(paymentReference)}`);
  }
  redirect(`/payments/mock/${encodeURIComponent(paymentReference)}`);
}

type HomeProps = {
  searchParams: Promise<{ error?: string }>;
};

type HomeAccount = {
  displayName: string | null;
  email: string | null;
  role: ProfileRole;
};

export default async function Home({ searchParams }: HomeProps) {
  await io();
  const { error } = await searchParams;
  const paymentMode = getPaymentMode();
  const mockPaymentsEnabled =
    process.env.NODE_ENV !== "production" && paymentMode === "mock";
  const realPaymentsEnabled =
    getRealFlexPayMode() === "sandbox";
  const checkoutEnabled = mockPaymentsEnabled || realPaymentsEnabled;
  const supabase = await createClient();
  let accountLink = { label: "Connexion", href: "/login" };
  let accountProfile: HomeAccount | null = null;
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) {
    console.error("[home] Session lookup failed", authError.message);
  } else if (user) {
    const { data: profile, error: profileError } = await loadProfile(
      supabase,
      user.id,
    );

    if (profileError) {
      console.error("[home] Profile lookup failed", profileError.message);
      accountLink = { label: "Accès au compte", href: "/login?error=profile" };
    } else if (!profile) {
      console.error("[home] Authenticated user has no profile");
      accountLink = { label: "Accès au compte", href: "/login?error=profile" };
    } else if (!profile.is_active) {
      accountLink = { label: "Compte désactivé", href: "/login?error=disabled" };
    } else if (profile.role === "admin") {
      accountProfile = {
        displayName: profile.display_name,
        email: user.email ?? null,
        role: "admin",
      };
    } else if (profile.role === "vendeur") {
      accountProfile = {
        displayName: profile.display_name,
        email: user.email ?? null,
        role: "vendeur",
      };
    } else if (profile.role === "verificateur") {
      accountProfile = {
        displayName: profile.display_name,
        email: user.email ?? null,
        role: "verificateur",
      };
    } else {
      accountLink = { label: "Accès au compte", href: "/login?error=role" };
    }
  }

  const { data: event } = await supabase
    .from("events")
    .select("id, name, location, description, starts_at")
    .eq("status", "published")
    .order("starts_at", { ascending: true, nullsFirst: false })
    .limit(1)
    .maybeSingle();

  const { data: tiers } = event
    ? await supabase
        .from("public_ticket_tier_availability")
        .select("id, name, price_usd, price_cdf, total_quota, sold_count, public_remaining")
        .eq("event_id", event.id)
        .order("name")
    : { data: [] };

  const ticketTiers = (tiers ?? []).map((tier) => {
    const totalQuota = Number(tier.total_quota);
    const soldCount = Number(tier.sold_count);

    return {
      id: tier.id,
      name: tier.name,
      priceUsd: String(tier.price_usd),
      priceCdf: String(tier.price_cdf),
      totalQuota,
      soldCount,
      remaining: Number(tier.public_remaining),
    };
  });
  const totalQuota = ticketTiers.reduce(
    (total, tier) => total + tier.totalQuota,
    0,
  );
  const totalSold = ticketTiers.reduce(
    (total, tier) => total + tier.soldCount,
    0,
  );
  const remainingPlaces = ticketTiers.reduce(
    (total, tier) => total + tier.remaining,
    0,
  );
  const salesPercentage =
    totalQuota > 0
      ? Math.min(100, Math.round((totalSold / totalQuota) * 100))
      : 0;
  const availableTiers = ticketTiers.filter(
    (tier) =>
      tier.remaining > 0
      && (
        parseMoneyToMinorUnits(tier.priceUsd) > BigInt(0)
        || parseMoneyToMinorUnits(tier.priceCdf) > BigInt(0)
      ),
  );
  const startsAtLabel = event?.starts_at
    ? new Intl.DateTimeFormat("fr-FR", {
        dateStyle: "long",
        timeStyle: "short",
      }).format(new Date(event.starts_at))
    : "Date à confirmer";

  return (
    <main className="min-h-screen bg-[#f7f5f0] text-zinc-950">
      <header className="sticky top-0 z-50 border-b border-white/10 bg-[#11110f]/95 text-white backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3 sm:px-6 lg:px-8">
          <a
            href="#festival"
            className="flex shrink-0 items-center gap-3 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300"
          >
            <Image
              src="/logo.jpg"
              alt=""
              width={1080}
              height={1080}
              className="size-11 rounded-xl object-cover"
              priority
            />
            <span className="leading-none">
              <span className="block text-sm font-black tracking-[0.16em]">
                AVIATOR <span className="text-amber-300">MUSIC</span>
              </span>
              <span className="mt-1.5 block text-[9px] font-medium tracking-[0.2em] text-zinc-400">
                BILLETTERIE OFFICIELLE
              </span>
            </span>
          </a>

          <nav
            aria-label="Navigation principale"
            className="order-3 flex w-full gap-1 overflow-x-auto border-t border-white/10 pt-2 sm:order-none sm:w-auto sm:border-0 sm:pt-0"
          >
            {[
              ["Le festival", "#festival"],
              ["Billets", "#billets"],
            ].map(([label, href]) => (
              <a
                key={href}
                href={href}
                className="shrink-0 rounded-full px-3 py-2 text-sm text-zinc-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
              >
                {label}
              </a>
            ))}
            {accountProfile ? (
              <UserProfileLink
                displayName={accountProfile.displayName}
                email={accountProfile.email}
                role={accountProfile.role}
              />
            ) : (
              <a
                href={accountLink.href}
                className="shrink-0 rounded-full px-3 py-2 text-sm text-zinc-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
              >
                {accountLink.label}
              </a>
            )}
            <a
              href="#infos"
              className="shrink-0 rounded-full px-3 py-2 text-sm text-zinc-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
            >
              Infos pratiques
            </a>
          </nav>

          <a
            href="#billets"
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-amber-300 px-4 text-sm font-bold text-zinc-950 transition hover:bg-amber-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300"
          >
            Réserver <ArrowRight aria-hidden="true" className="size-4" />
          </a>
        </div>
      </header>

      <section
        id="festival"
        className="scroll-mt-28 bg-[#f7f5f0] px-4 py-20 sm:px-6 sm:py-24 lg:px-8"
      >
        <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
          <div className="max-w-xl">
            <p className="text-xs font-black uppercase tracking-[0.22em] text-red-700">
              {event ? "L’événement à l’affiche" : "Aviator Music"}
            </p>
            <h1 className="mt-4 text-4xl font-black leading-tight tracking-[-0.045em] sm:text-5xl">
              Un festival qui rassemble des peuples
            </h1>
            <p className="mt-5 text-base leading-7 text-zinc-600">
              Un festival de musique qui célèbre les talents, les grâces et les
              richesses artistiques de chaque région de la République
              démocratique du Congo.
            </p>
            <div className="mt-6 rounded-r-2xl border-l-4 border-red-700 bg-white p-5 shadow-sm">
              <p className="text-xs font-black uppercase tracking-[0.16em] text-red-700">
                Notre vision
              </p>
              <p className="mt-2 text-sm leading-6 text-zinc-700">
                À travers la musique, les talents et le partage, le festival
                crée un espace de rencontre entre les peuples de la République
                démocratique du Congo, favorisant la fraternité, la cohésion
                nationale et l&apos;amour du prochain, dans l&apos;unité en Christ.
              </p>
              <p className="mt-3 text-sm leading-6 text-zinc-700">
                Son message est universel :{" "}
                <strong>« Aime ton prochain comme toi-même. »</strong>
              </p>
            </div>
            {!event ? (
              <p className="mt-5 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-zinc-700 ring-1 ring-zinc-200">
                <span className="size-2 rounded-full bg-amber-400" />
                Aucun événement publié pour le moment
              </p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <article className="rounded-[1.75rem] border border-zinc-200/80 bg-white p-6 shadow-sm">
              <span className="flex size-11 items-center justify-center rounded-2xl bg-amber-100 text-amber-800">
                <CalendarDays aria-hidden="true" className="size-5" />
              </span>
              <h2 className="mt-5 font-bold">La date</h2>
              <p className="mt-2 text-sm leading-6 text-zinc-600">
                {event ? startsAtLabel : "Prochainement annoncée"}
              </p>
            </article>
            <article className="rounded-[1.75rem] border border-zinc-200/80 bg-white p-6 shadow-sm sm:translate-y-8">
              <span className="flex size-11 items-center justify-center rounded-2xl bg-red-100 text-red-700">
                <MapPin aria-hidden="true" className="size-5" />
              </span>
              <h2 className="mt-5 font-bold">Le lieu</h2>
              <p className="mt-2 text-sm leading-6 text-zinc-600">
                {event?.location || "Mbujimayi, République démocratique du Congo"}
              </p>
            </article>
            <article className="rounded-[1.75rem] border border-zinc-200/80 bg-white p-6 shadow-sm">
              <span className="flex size-11 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-800">
                <Ticket aria-hidden="true" className="size-5" />
              </span>
              <h2 className="mt-5 font-bold">Les billets</h2>
              <p className="mt-2 text-sm leading-6 text-zinc-600">
                Consulte les catégories et les disponibilités avant de réserver.
              </p>
            </article>
            <article className="rounded-[1.75rem] border border-zinc-200/80 bg-white p-6 shadow-sm sm:translate-y-8">
              <span className="flex size-11 items-center justify-center rounded-2xl bg-sky-100 text-sky-800">
                <Check aria-hidden="true" className="size-5" />
              </span>
              <h2 className="mt-5 font-bold">La réservation</h2>
              <p className="mt-2 text-sm leading-6 text-zinc-600">
                Un parcours simple, étape par étape, depuis cette billetterie.
              </p>
            </article>
          </div>
        </div>
      </section>

      <section
        id="accueil"
        className="relative isolate scroll-mt-28 overflow-hidden bg-[#11110f] text-white"
      >
        <div
          aria-hidden="true"
          className="absolute -left-40 top-0 size-[28rem] rounded-full bg-red-600/20 blur-[110px]"
        />
        <div
          aria-hidden="true"
          className="absolute -right-32 bottom-0 size-[30rem] rounded-full bg-amber-400/15 blur-[120px]"
        />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16 lg:px-8 lg:py-24">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-amber-200/20 bg-white/5 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-amber-200">
              <span className="size-1.5 rounded-full bg-amber-300" />
              Aviator Music · des événements dans toute la RDC
            </span>
            <h2 className="mt-7 text-5xl font-black leading-[0.98] tracking-[-0.055em] sm:text-6xl lg:text-7xl">
              La musique nous rassemble
              <span className="mt-2 block text-amber-300">partout en RDC.</span>
            </h2>
            <p className="mt-6 max-w-xl text-base leading-7 text-zinc-300 sm:text-lg sm:leading-8">
              Une célébration musicale au cœur de{" "}
              <strong className="font-semibold text-amber-200">
                {event?.location || "la RDC"}
              </strong>
              , mettant à l&apos;honneur{" "}
              <span className="text-white">
                les talents, les voix et la diversité musicale locale.
              </span>
            </p>

            {event ? (
              <div className="mt-7 flex flex-wrap gap-x-5 gap-y-2 rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-3 text-sm text-zinc-100 shadow-inner shadow-white/[0.03] backdrop-blur-md">
                <span className="inline-flex items-center gap-2">
                  <CalendarDays
                    aria-hidden="true"
                    className="size-4 shrink-0 text-amber-300"
                  />
                  {startsAtLabel}
                </span>
                {event.location ? (
                  <span className="inline-flex items-center gap-2">
                    <MapPin
                      aria-hidden="true"
                      className="size-4 shrink-0 text-amber-300"
                    />
                    {event.location}
                  </span>
                ) : null}
              </div>
            ) : null}

            <div className="mt-9 flex flex-wrap items-center gap-3">
              <a
                href="#billets"
                className="inline-flex h-12 items-center gap-2 rounded-full bg-amber-300 px-6 font-bold text-zinc-950 transition hover:bg-amber-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300"
              >
                <Ticket aria-hidden="true" className="size-4" />
                Découvrir les billets
              </a>
              <a
                href="#festival"
                className="inline-flex h-12 items-center gap-2 rounded-full border border-white/20 px-6 font-semibold text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
              >
                Découvrir le festival
                <ArrowDown aria-hidden="true" className="size-4" />
              </a>
            </div>
            <p className="mt-5 text-xs text-zinc-400">
              Billetterie officielle Aviator Music
            </p>
          </div>

          <div className="relative mx-auto w-full max-w-md pb-20">
            <div
              aria-hidden="true"
              className="festival-ticket-halo absolute -inset-5 rounded-[2.5rem] bg-gradient-to-br from-amber-300/20 via-red-500/20 to-transparent blur-2xl"
            />
            <article className="festival-ticket-card relative isolate min-h-[27rem] overflow-hidden rounded-[2rem] border border-white/35 bg-gradient-to-br from-amber-300 via-orange-500 to-red-600 p-5 text-zinc-950 sm:min-h-[32rem] sm:p-7">
              <div
                aria-hidden="true"
                className="festival-ticket-ambient festival-ticket-ambient-gold"
              />
              <div
                aria-hidden="true"
                className="festival-ticket-ambient festival-ticket-ambient-coral"
              />
              <div
                aria-hidden="true"
                className="festival-ticket-sheen"
              />
              <div className="relative z-10 flex h-full min-h-[23rem] flex-col justify-between sm:min-h-[27rem]">
                <div className="flex items-center justify-between gap-4 text-[10px] font-black uppercase tracking-[0.2em]">
                  <span className="rounded-full border border-white/35 bg-white/15 px-3 py-2 shadow-lg shadow-red-950/10 backdrop-blur-md">
                    Aviator Music
                  </span>
                  <span className="relative isolate inline-flex size-9 items-center justify-center rounded-full border border-white/35 bg-white/15 shadow-lg shadow-red-950/10 backdrop-blur-md">
                    <span
                      aria-hidden="true"
                      className="festival-ticket-wave"
                    />
                    <span
                      aria-hidden="true"
                      className="festival-ticket-wave festival-ticket-wave-delayed"
                    />
                    <span
                      aria-hidden="true"
                      className="festival-ticket-wave festival-ticket-wave-delayed-more"
                    />
                    <Music2
                      aria-hidden="true"
                      className="festival-ticket-note size-4"
                    />
                  </span>
                </div>
                <div className="my-8 flex justify-center">
                  <div className="festival-ticket-logo rounded-[1.75rem] border border-white/70 bg-white/90 p-3 shadow-xl shadow-red-950/20 ring-1 ring-white/40 backdrop-blur-xl">
                    <Image
                      src="/logo.jpg"
                      alt="Logo Aviator Music"
                      width={1080}
                      height={1080}
                      className="size-36 rounded-[1.25rem] object-cover sm:size-44"
                    />
                  </div>
                </div>
                <div className="rounded-[1.5rem] border border-white/40 bg-white/[0.18] p-4 text-zinc-950 shadow-lg shadow-red-950/10 ring-1 ring-white/10 backdrop-blur-xl sm:p-5">
                  <p className="inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.16em] sm:text-xs">
                    <CalendarDays
                      aria-hidden="true"
                      className="size-4 text-red-950/70"
                    />
                    {event ? startsAtLabel : "La prochaine édition"}
                  </p>
                  <h3 className="mt-3 max-w-sm break-words text-3xl font-black leading-tight tracking-[-0.04em] sm:text-4xl">
                    {event?.name || "Le festival Aviator Music"}
                  </h3>
                  <p className="mt-4 inline-flex max-w-full items-center gap-2 rounded-full border border-zinc-950/10 bg-zinc-950/[0.06] px-3 py-1.5 text-xs font-bold text-zinc-950 sm:text-sm">
                    <MapPin
                      aria-hidden="true"
                      className="size-4 shrink-0 text-red-800"
                    />
                    <span className="min-w-0 break-words">
                      {event?.location || "Mbujimayi · RDC"}
                    </span>
                  </p>
                </div>
              </div>
            </article>
            <div className="absolute bottom-0 left-3 rounded-2xl border border-white/20 bg-white/10 px-4 py-3 text-white shadow-xl shadow-red-950/20 backdrop-blur-xl sm:left-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-300">
                Réserve ta place
              </p>
              <p className="mt-1 text-sm font-bold">Vis l&apos;expérience en direct</p>
            </div>
          </div>
        </div>
      </section>

      <section
        id="billets"
        className="scroll-mt-28 bg-[#151411] px-4 py-20 text-white sm:px-6 sm:py-24 lg:px-8"
      >
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-black uppercase tracking-[0.22em] text-amber-300">
              La billetterie
            </p>
            <h2 className="mt-4 text-4xl font-black leading-tight tracking-[-0.045em] sm:text-5xl">
              Ton prochain souvenir commence ici.
            </h2>
            <p className="mt-4 text-base leading-7 text-zinc-300">
              Choisis la catégorie qui te convient et réserve ta place pour
              l&apos;événement.
            </p>
          </div>

          {totalQuota > 0 ? (
            <div className="mx-auto mt-10 max-w-3xl rounded-2xl border border-white/10 bg-white/[0.04] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold">Disponibilité des billets</p>
                <p className="text-sm text-zinc-300">
                  {remainingPlaces} place{remainingPlaces > 1 ? "s" : ""} restante
                  {remainingPlaces > 1 ? "s" : ""}
                </p>
              </div>
              <div
                className="mt-4 h-2.5 overflow-hidden rounded-full bg-white/10"
                role="progressbar"
                aria-label="Progression des billets vendus"
                aria-valuemin={0}
                aria-valuemax={totalQuota}
                aria-valuenow={Math.min(Math.max(totalSold, 0), totalQuota)}
                aria-valuetext={`${salesPercentage}% des billets vendus`}
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-300 to-orange-500 transition-[width] duration-700"
                  style={{ width: `${salesPercentage}%` }}
                />
              </div>
              <p className="mt-2 text-right text-xs text-zinc-400">
                {salesPercentage}% des billets vendus
              </p>
            </div>
          ) : null}

          <div className="mt-10 grid items-start gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-10">
            <div className="space-y-4">
              <h3 className="text-lg font-bold">Catégories disponibles</h3>
              {ticketTiers.length > 0 ? (
                ticketTiers.map((tier, index) => (
                  <article
                    key={tier.id}
                    className={`rounded-[1.5rem] border p-5 transition ${
                      tier.remaining > 0
                        ? "border-white/10 bg-white/[0.05] hover:border-amber-300/50"
                        : "border-white/5 bg-white/[0.02] opacity-65"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-[0.16em] text-zinc-400">
                          Pass {String(index + 1).padStart(2, "0")}
                        </p>
                        <h4 className="mt-2 text-lg font-bold">{tier.name}</h4>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold ${
                          tier.remaining > 0
                            ? "bg-emerald-300/10 text-emerald-200"
                            : "bg-red-300/10 text-red-200"
                        }`}
                      >
                        {tier.remaining > 0
                          ? `${tier.remaining} place${tier.remaining > 1 ? "s" : ""}`
                          : "Épuisé"}
                      </span>
                    </div>
                    <div className="mt-5 flex items-end justify-between gap-3">
                      <p className="text-2xl font-black tracking-tight">
                        <span className="text-sm">
                          {parseMoneyToMinorUnits(tier.priceUsd) > BigInt(0)
                            ? formatWalletAmount(tier.priceUsd, "USD")
                            : "USD non configuré"}
                        </span>
                        <span className="mt-1 block text-sm font-semibold text-zinc-400">
                          {parseMoneyToMinorUnits(tier.priceCdf) > BigInt(0)
                            ? formatWalletAmount(tier.priceCdf, "CDF")
                            : "CDF non configuré"}
                        </span>
                      </p>
                      {tier.remaining > 0 ? (
                        <span className="text-xs text-zinc-400">
                          Réservation ouverte
                        </span>
                      ) : null}
                    </div>
                  </article>
                ))
              ) : (
                <p className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 text-sm leading-6 text-zinc-300">
                  Les catégories de billets seront publiées prochainement.
                </p>
              )}
            </div>

            <div id="reservation" className="scroll-mt-28">
              {!checkoutEnabled ? (
                <div className="rounded-[2rem] border border-amber-200/20 bg-amber-300/10 p-6 text-amber-100 sm:p-8">
                  Le paiement live est temporairement désactivé.
                </div>
              ) : availableTiers.length > 0 && event ? (
                <TicketPurchaseFlow
                  eventId={event.id}
                  tiers={availableTiers}
                  error={error === "purchase"}
                  action={purchaseTicket}
                />
              ) : ticketTiers.length > 0 ? (
                <div className="rounded-[2rem] border border-white/10 bg-white/[0.04] p-6 text-zinc-300 sm:p-8">
                  Tous les billets de cet événement sont épuisés.
                </div>
              ) : (
                <div className="rounded-[2rem] border border-white/10 bg-white/[0.04] p-6 text-zinc-300 sm:p-8">
                  La réservation sera disponible dès la publication des billets.
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <section
        id="infos"
        className="scroll-mt-28 bg-white px-4 py-20 sm:px-6 sm:py-24 lg:px-8"
      >
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.22em] text-red-700">
                Comment ça marche
              </p>
              <h2 className="mt-4 max-w-2xl text-4xl font-black leading-tight tracking-[-0.045em] sm:text-5xl">
                Ta réservation, en trois étapes.
              </h2>
            </div>
            <p className="max-w-md text-sm leading-6 text-zinc-600">
              Suis les indications de la billetterie pour choisir ton pass et
              démarrer la réservation.
            </p>
          </div>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {[
              {
                number: "01",
                title: "Choisis ton billet",
                description:
                  "Compare les catégories et sélectionne celle qui te convient.",
                icon: Ticket,
              },
              {
                number: "02",
                title: "Renseigne tes coordonnées",
                description:
                  "Indique ton nom et ton numéro pour préparer ta réservation.",
                icon: Check,
              },
              {
                number: "03",
                title: "Finalise le parcours",
                description:
                  "Vérifie le récapitulatif puis continue vers l'étape de paiement.",
                icon: ArrowRight,
              },
            ].map(({ number, title, description, icon: Icon }) => (
              <article
                key={number}
                className="rounded-[1.75rem] border border-zinc-200 bg-[#f7f5f0] p-6 sm:p-7"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-black tracking-[0.16em] text-red-700">
                    {number}
                  </span>
                  <Icon aria-hidden="true" className="size-5 text-zinc-500" />
                </div>
                <h3 className="mt-8 text-xl font-bold">{title}</h3>
                <p className="mt-3 text-sm leading-6 text-zinc-600">
                  {description}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <footer className="bg-[#11110f] px-4 py-8 text-white sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="font-bold tracking-[0.12em]">
            AVIATOR <span className="text-amber-300">MUSIC</span>
          </p>
          <p className="text-zinc-400">Aviator Music · Billetterie officielle</p>
          <a
            href="#festival"
            className="text-zinc-300 transition hover:text-amber-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300"
          >
            Retour en haut
          </a>
        </div>
      </footer>
    </main>
  );
}

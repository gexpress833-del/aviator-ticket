import { createHash } from "node:crypto";
import { connection, NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { parseMoneyToMinorUnits } from "@/lib/wallets/format-money";

type TicketRecord = {
  id: string;
  event_id: string;
  tier_id: string;
  seller_id: string | null;
  channel: string;
  status: string;
  payment_confirmed: boolean;
  currency: string | null;
  base_price: string | number | null;
  seller_markup: string | number | null;
  total_price: string | number | null;
  seller_commission_amount: string | number | null;
  platform_share_amount: string | number | null;
  commission_rule_snapshot: unknown;
};

type PaymentAttempt = {
  status: string;
  event_id: string;
  tier_id: string;
  seller_id: string | null;
  channel: string;
  currency: string | null;
  base_price: string | number | null;
  seller_markup: string | number | null;
  total_price: string | number | null;
  seller_commission_amount: string | number | null;
  platform_share_amount: string | number | null;
  commission_rule_snapshot: unknown;
  amount_usd: string | number | null;
  reference: string | null;
  order_number: string | null;
  provider_reference: string | null;
};

type RateBucket = { count: number; resetAt: number };
const rateBuckets = new Map<string, RateBucket>();
const RATE_WINDOW_MS = 60_000;

function isAllowedRequest(request: Request, normalizedCode: string) {
  const now = Date.now();
  const forwarded = request.headers.get("x-vercel-forwarded-for")
    ?? request.headers.get("x-real-ip")
    ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const keys = [
    ...(forwarded ? [`ip:${createHash("sha256").update(forwarded).digest("hex")}`] : []),
    `code:${createHash("sha256").update(normalizedCode).digest("hex")}`,
  ];

  for (const [key, bucket] of rateBuckets) {
    if (bucket.resetAt <= now) rateBuckets.delete(key);
  }
  if (rateBuckets.size > 10_000) rateBuckets.clear();

  const limits = keys.map((key) => ({
    key,
    maximum: key.startsWith("ip:") ? 20 : 5,
    bucket: rateBuckets.get(key),
  }));
  if (limits.some(({ bucket, maximum }) => bucket && bucket.count >= maximum)) {
    return false;
  }
  for (const { key, bucket } of limits) {
    rateBuckets.set(key, {
      count: (bucket?.count ?? 0) + 1,
      resetAt: bucket?.resetAt ?? now + RATE_WINDOW_MS,
    });
  }
  return true;
}

function sameMoney(left: string | number | null, right: string | number | null) {
  if (left === null || right === null) return left === right;
  try {
    return parseMoneyToMinorUnits(String(left)) === parseMoneyToMinorUnits(String(right));
  } catch {
    return false;
  }
}

function sameJson(left: unknown, right: unknown) {
  return JSON.stringify(left ?? {}) === JSON.stringify(right ?? {});
}

function paymentMatches(ticket: TicketRecord, attempt: PaymentAttempt | null) {
  return Boolean(
    attempt
    && attempt.status === "success"
    && attempt.event_id === ticket.event_id
    && attempt.tier_id === ticket.tier_id
    && attempt.seller_id === ticket.seller_id
    && attempt.channel === ticket.channel
    && attempt.currency === ticket.currency
    && sameMoney(attempt.base_price, ticket.base_price)
    && sameMoney(attempt.seller_markup, ticket.seller_markup)
    && sameMoney(attempt.total_price, ticket.total_price)
    && sameMoney(attempt.seller_commission_amount, ticket.seller_commission_amount)
    && sameMoney(attempt.platform_share_amount, ticket.platform_share_amount)
    && sameJson(attempt.commission_rule_snapshot, ticket.commission_rule_snapshot)
    && sameMoney(attempt.amount_usd, ticket.total_price)
    && ["USD", "CDF"].includes(attempt.currency ?? "")
    && sameMoney(ticket.total_price, addMoney(ticket.base_price, ticket.seller_markup))
    && sameMoney(
      addMoney(ticket.seller_commission_amount, ticket.platform_share_amount),
      ticket.seller_markup,
    )
    && Boolean(attempt.reference?.trim())
    && Boolean(attempt.order_number?.trim())
    && Boolean(attempt.provider_reference?.trim())
  );
}

function addMoney(left: string | number | null, right: string | number | null) {
  if (left === null || right === null) return null;
  try {
    const total = parseMoneyToMinorUnits(String(left)) + parseMoneyToMinorUnits(String(right));
    const hundred = BigInt(100);
    return `${total / hundred}.${String(total % hundred).padStart(2, "0")}`;
  } catch {
    return null;
  }
}

const noStore = { "Cache-Control": "no-store, max-age=0", "Referrer-Policy": "no-referrer" };

export async function POST(request: Request) {
  await connection();

  let rawCode: unknown;
  try {
    const body = await request.json() as { code?: unknown };
    rawCode = body.code;
  } catch {
    return NextResponse.json({ outcome: "not_found" }, { headers: noStore });
  }

  const normalizedCode = typeof rawCode === "string" ? rawCode.trim().toUpperCase() : "";
  if (!/^AVI-[A-Z0-9]{8,32}$/.test(normalizedCode)) {
    return NextResponse.json({ outcome: "not_found" }, { headers: noStore });
  }
  if (!isAllowedRequest(request, normalizedCode)) {
    return NextResponse.json(
      { outcome: "rate_limited", message: "Trop de tentatives. Réessaie dans une minute." },
      { status: 429, headers: { ...noStore, "Retry-After": "60" } },
    );
  }

  try {
    const admin = createAdminClient();
    const { data: ticket, error: ticketError } = await admin
      .from("tickets")
      .select("id, event_id, tier_id, seller_id, channel, status, payment_confirmed, currency, base_price, seller_markup, total_price, seller_commission_amount, platform_share_amount, commission_rule_snapshot")
      .ilike("ticket_code", normalizedCode)
      .maybeSingle();

    if (ticketError) throw ticketError;
    if (!ticket) return NextResponse.json({ outcome: "not_found" }, { headers: noStore });

    const safeTicket = ticket as TicketRecord;
    const [{ data: event, error: eventError }, { data: tier, error: tierError }] = await Promise.all([
      admin.from("events").select("name, location, starts_at, status, scan_enabled").eq("id", safeTicket.event_id).maybeSingle(),
      admin.from("ticket_tiers").select("name, event_id").eq("id", safeTicket.tier_id).maybeSingle(),
    ]);
    if (eventError) throw eventError;
    if (tierError) throw tierError;
    if (!event || !tier || tier.event_id !== safeTicket.event_id || event.status !== "published") {
      return NextResponse.json({ outcome: "not_valid" }, { headers: noStore });
    }

    const publicEvent = {
      name: event.name,
      location: event.location,
      startsAt: event.starts_at,
      scanEnabled: event.scan_enabled,
      ticketCategory: tier.name,
    };

    if (safeTicket.status === "used") {
      return NextResponse.json({ outcome: "used", event: publicEvent }, { headers: noStore });
    }
    if (safeTicket.status === "pending" || !safeTicket.payment_confirmed) {
      return NextResponse.json({ outcome: "pending", event: publicEvent }, { headers: noStore });
    }
    if (safeTicket.status === "cancelled" || safeTicket.status === "refunded") {
      return NextResponse.json({ outcome: "not_valid", event: publicEvent }, { headers: noStore });
    }
    if (safeTicket.status !== "valid") {
      return NextResponse.json({ outcome: "not_valid", event: publicEvent }, { headers: noStore });
    }

    const { data: attempt, error: attemptError } = await admin
      .from("payment_attempts")
      .select("status, event_id, tier_id, seller_id, channel, currency, base_price, seller_markup, total_price, seller_commission_amount, platform_share_amount, commission_rule_snapshot, amount_usd, reference, order_number, provider_reference")
      .eq("ticket_id", safeTicket.id)
      .maybeSingle();
    if (attemptError) throw attemptError;

    if (!paymentMatches(safeTicket, attempt as PaymentAttempt | null)) {
      return NextResponse.json({ outcome: "not_valid", event: publicEvent }, { headers: noStore });
    }

    return NextResponse.json({ outcome: "valid", event: publicEvent }, { headers: noStore });
  } catch (error) {
    console.error("[public-ticket-check] Verification failed", error);
    return NextResponse.json(
      { outcome: "unavailable", message: "Vérification indisponible. Réessaie plus tard." },
      { status: 503, headers: noStore },
    );
  }
}

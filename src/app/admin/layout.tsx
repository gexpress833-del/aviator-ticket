import type { ReactNode } from "react";
import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  CalendarDays,
  LayoutDashboard,
  Store,
  Users,
  WalletCards,
} from "lucide-react";
import { io } from "next/cache";

import { UserProfileLink } from "@/components/auth/user-profile-link";
import { requireRole } from "@/lib/auth/guards";

export const instant = false;

const adminNavigation = [
  { href: "/admin", label: "Tableau de bord", Icon: LayoutDashboard },
  { href: "/admin/events", label: "Événements", Icon: CalendarDays },
  { href: "/admin/sellers", label: "Vendeurs", Icon: Store },
  { href: "/admin/withdrawals", label: "Retraits", Icon: WalletCards },
  { href: "/admin/users", label: "Utilisateurs", Icon: Users },
] as const;

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <main className="min-h-screen bg-[#f7f5f0] text-zinc-950">
      <Suspense
        fallback={
          <div className="min-h-screen">
            <header className="border-b border-zinc-200/80 bg-white/95">
              <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
                <div className="h-10 w-48 animate-pulse rounded-xl bg-zinc-100" />
                <div className="size-10 animate-pulse rounded-full bg-zinc-100" />
              </div>
            </header>
            <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
              <div className="h-40 animate-pulse rounded-3xl bg-white" />
            </div>
          </div>
        }
      >
        <AdminContent>{children}</AdminContent>
      </Suspense>
    </main>
  );
}

async function AdminContent({ children }: { children: ReactNode }) {
  await io();
  const { profile, user } = await requireRole(["admin"]);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-zinc-200/80 bg-white/95 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-3 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-500"
          >
            <Image
              src="/logo.jpg"
              alt=""
              width={96}
              height={96}
              className="size-10 rounded-xl object-cover shadow-sm"
            />
            <span className="leading-none">
              <span className="block text-sm font-black tracking-[0.14em]">
                AVIATOR <span className="text-red-700">MUSIC</span>
              </span>
              <span className="mt-1.5 block text-[9px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                Administration
              </span>
            </span>
          </Link>

          <nav
            aria-label="Navigation d’administration"
            className="order-3 flex w-full gap-1 overflow-x-auto border-t border-zinc-100 pt-2 sm:order-none sm:w-auto sm:border-0 sm:pt-0"
          >
            {adminNavigation.map(({ href, label, Icon }) => (
              <Link
                key={href}
                href={href}
                className="inline-flex shrink-0 items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-950 sm:text-sm"
              >
                <Icon aria-hidden="true" className="size-4" />
                {label}
              </Link>
            ))}
          </nav>

          <UserProfileLink
            displayName={profile.display_name}
            email={user.email ?? null}
            role={profile.role}
          />
        </div>
      </header>
      {children}
    </>
  );
}

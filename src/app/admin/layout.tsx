import type { ReactNode } from "react";
import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { io } from "next/cache";

import { AdminNavigation } from "@/components/admin/admin-navigation";
import { UserProfileLink } from "@/components/auth/user-profile-link";
import { requireRole } from "@/lib/auth/guards";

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
        <div className="relative mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-3 sm:gap-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="flex min-w-0 shrink items-center gap-2 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-500"
          >
            <Image
              src="/logo.jpg"
              alt=""
              width={96}
              height={96}
              className="size-9 rounded-xl object-cover shadow-sm sm:size-10"
            />
            <span className="leading-none">
              <span className="block text-xs font-black tracking-[0.08em] sm:text-sm sm:tracking-[0.14em]">
                AVIATOR <span className="text-red-700">MUSIC</span>
              </span>
              <span className="mt-1.5 hidden text-[9px] font-semibold uppercase tracking-[0.2em] text-zinc-500 sm:block">
                Administration
              </span>
            </span>
          </Link>

          <AdminNavigation />

          <UserProfileLink
            displayName={profile.display_name}
            email={user.email ?? null}
            role={profile.role}
            avatarUrl={profile.avatar_public_id ? "/api/profile/avatar" : null}
          />
        </div>
      </header>
      {children}
    </>
  );
}

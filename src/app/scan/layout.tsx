import type { ReactNode } from "react";
import { Suspense } from "react";
import { io } from "next/cache";

import { UserProfileLink } from "@/components/auth/user-profile-link";
import { requireRole } from "@/lib/auth/guards";

export default async function ScanLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <main className="min-h-screen bg-zinc-50">
      <Suspense
        fallback={
          <div className="min-h-screen">
            <header className="border-b bg-white">
              <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
                <div className="h-6 w-36 animate-pulse rounded bg-zinc-100" />
                <div className="size-10 animate-pulse rounded-full bg-zinc-100" />
              </div>
            </header>
          </div>
        }
      >
        <ScanContent>{children}</ScanContent>
      </Suspense>
    </main>
  );
}

async function ScanContent({ children }: { children: ReactNode }) {
  await io();
  const { profile, user } = await requireRole(["verificateur", "admin"]);

  return (
    <>
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <p className="font-semibold">Accès vérificateur</p>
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

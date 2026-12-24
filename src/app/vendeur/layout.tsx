import type { ReactNode } from "react";
import { Suspense } from "react";
import { io } from "next/cache";

import { LogoutButton } from "@/components/auth/logout-button";
import { requireRole } from "@/lib/auth/guards";

export const instant = false;

export default async function SellerLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <main className="min-h-screen bg-zinc-50">
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <p className="font-semibold">Espace vendeur</p>
          <LogoutButton />
        </div>
      </header>
      <Suspense fallback={<div className="mx-auto max-w-6xl px-4 py-10">Chargement...</div>}>
        <SellerContent>{children}</SellerContent>
      </Suspense>
    </main>
  );
}

async function SellerContent({ children }: { children: ReactNode }) {
  await io();
  await requireRole(["vendeur", "admin"]);
  return children;
}

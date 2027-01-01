"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";
import {
  CalendarDays,
  ClipboardList,
  LayoutDashboard,
  Store,
  Users,
  WalletCards,
} from "lucide-react";

const adminNavigation = [
  { href: "/admin", label: "Tableau de bord", Icon: LayoutDashboard },
  { href: "/admin/events", label: "Événements", Icon: CalendarDays },
  { href: "/admin/recruitment", label: "Recrutement", Icon: ClipboardList },
  { href: "/admin/sellers", label: "Vendeurs", Icon: Store },
  { href: "/admin/withdrawals", label: "Retraits", Icon: WalletCards },
  { href: "/admin/users", label: "Utilisateurs", Icon: Users },
] as const;

export function AdminNavigation() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  return (
    <>
      <button
        type="button"
        aria-label={open ? "Fermer la navigation d’administration" : "Ouvrir la navigation d’administration"}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((current) => !current)}
        className="inline-flex size-11 shrink-0 flex-col items-center justify-center gap-[5px] rounded-xl border border-zinc-200 bg-white text-zinc-800 transition hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 xl:hidden"
      >
        <span className={`h-0.5 w-5 rounded-full bg-current transition-transform ${open ? "translate-y-[7px] rotate-45" : ""}`} />
        <span className={`h-0.5 w-5 rounded-full bg-current transition-opacity ${open ? "opacity-0" : "opacity-100"}`} />
        <span className={`h-0.5 w-5 rounded-full bg-current transition-transform ${open ? "-translate-y-[7px] -rotate-45" : ""}`} />
      </button>

      <nav
        id={menuId}
        aria-label="Navigation d’administration"
        className={`${open ? "absolute left-0 right-0 top-full flex" : "hidden"} z-50 flex-col gap-1 rounded-b-2xl border border-t-0 border-zinc-200 bg-white p-3 shadow-xl shadow-zinc-900/10 xl:static xl:z-auto xl:ml-auto xl:flex xl:w-auto xl:flex-row xl:items-center xl:justify-center xl:gap-1 xl:rounded-none xl:border-0 xl:bg-transparent xl:p-0 xl:shadow-none`}
      >
        {adminNavigation.map(({ href, label, Icon }) => {
          const active = pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`));
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              onClick={() => setOpen(false)}
              className={`inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-4 py-3 text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 xl:rounded-full xl:px-3 xl:py-2 ${
                active
                  ? "bg-amber-50 font-bold text-amber-900 xl:bg-zinc-100"
                  : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
              }`}
            >
              <Icon aria-hidden="true" className="size-4 shrink-0" />
              {label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}

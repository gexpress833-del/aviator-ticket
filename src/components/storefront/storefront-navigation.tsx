"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";

const links = [
  { href: "/", label: "Accueil" },
  { href: "/festival", label: "À l’affiche" },
  { href: "/billets", label: "Billets" },
  { href: "/disponibilite", label: "Vérifier un billet" },
  { href: "/infos", label: "Infos pratiques" },
  { href: "/recrutement", label: "Ambassadeurs" },
  { href: "/login", label: "Connexion" },
];

export function StorefrontNavigation({ active }: { active?: string }) {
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
        aria-label={open ? "Fermer le menu" : "Ouvrir le menu"}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((current) => !current)}
        className="inline-flex size-11 shrink-0 flex-col items-center justify-center gap-[5px] rounded-xl border border-white/15 text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 xl:hidden"
      >
        <span className={`h-0.5 w-5 rounded-full bg-current transition-transform ${open ? "translate-y-[7px] rotate-45" : ""}`} />
        <span className={`h-0.5 w-5 rounded-full bg-current transition-opacity ${open ? "opacity-0" : "opacity-100"}`} />
        <span className={`h-0.5 w-5 rounded-full bg-current transition-transform ${open ? "-translate-y-[7px] -rotate-45" : ""}`} />
      </button>

      <nav
        id={menuId}
        aria-label="Navigation principale"
        className={`${open ? "absolute left-0 right-0 top-full flex" : "hidden"} z-50 flex-col gap-1 rounded-b-2xl border border-t-0 border-white/10 bg-[#11110f] p-3 shadow-2xl shadow-black/30 xl:static xl:z-auto xl:ml-3 xl:flex xl:w-auto xl:flex-row xl:items-center xl:gap-1 xl:rounded-none xl:border-0 xl:bg-transparent xl:p-0 xl:shadow-none`}
      >
        {links.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            aria-current={active === href ? "page" : undefined}
            onClick={() => setOpen(false)}
            className={`whitespace-nowrap rounded-xl px-4 py-3 text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 xl:rounded-full xl:px-3 xl:py-2 ${
              active === href
                ? "bg-white/10 font-bold text-amber-200"
                : "text-zinc-300 hover:bg-white/10 hover:text-white"
            }`}
          >
            {label}
          </Link>
        ))}
      </nav>
    </>
  );
}

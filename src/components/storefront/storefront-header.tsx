import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

const links = [
  { href: "/", label: "Accueil" },
  { href: "/festival", label: "Le festival" },
  { href: "/billets", label: "Billets" },
  { href: "/disponibilite", label: "Vérifier billet" },
  { href: "/infos", label: "Infos pratiques" },
];

export function StorefrontHeader({ active }: { active?: string }) {
  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-[#11110f]/95 text-white backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3 sm:px-6 lg:px-8">
        <Link
          href="/"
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
        </Link>

        <nav
          aria-label="Navigation principale"
          className="order-3 flex w-full gap-1 overflow-x-auto border-t border-white/10 pt-2 sm:order-none sm:w-auto sm:border-0 sm:pt-0"
        >
          {links.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              aria-current={active === href ? "page" : undefined}
              className={`shrink-0 rounded-full px-3 py-2 text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 ${
                active === href
                  ? "bg-white/10 font-bold text-amber-200"
                  : "text-zinc-300 hover:bg-white/10 hover:text-white"
              }`}
            >
              {label}
            </Link>
          ))}
          <Link
            href="/login"
            className="shrink-0 rounded-full px-3 py-2 text-sm text-zinc-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
          >
            Connexion
          </Link>
        </nav>

        <Link
          href="/billets"
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-amber-300 px-4 text-sm font-bold text-zinc-950 transition hover:bg-amber-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300"
        >
          Réserver <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
    </header>
  );
}

export function StorefrontFooter() {
  return (
    <footer className="bg-[#11110f] px-4 py-8 text-white sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 text-sm sm:flex-row sm:items-center sm:justify-between">
        <Link href="/" className="font-bold tracking-[0.12em]">
          AVIATOR <span className="text-amber-300">MUSIC</span>
        </Link>
        <p className="text-zinc-400">Aviator Music · Billetterie officielle</p>
        <Link href="/infos" className="text-zinc-300 transition hover:text-amber-300">
          Aide & infos pratiques
        </Link>
      </div>
    </footer>
  );
}

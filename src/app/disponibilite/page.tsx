import { TicketAuthenticityCheck } from "@/components/storefront/ticket-authenticity-check";
import { StorefrontFooter, StorefrontHeader } from "@/components/storefront/storefront-header";

export const metadata = {
  title: "Vérifier un billet | Aviator Music",
  description: "Vérifiez par son code qu’un billet Aviator Music est enregistré, payé et associé au bon événement.",
};

export default function TicketVerificationPage() {
  return (
    <main className="min-h-screen bg-[#f7f5f0] text-zinc-950">
      <StorefrontHeader active="/disponibilite" />
      <section className="bg-[#11110f] px-4 py-14 text-white sm:px-6 sm:py-16 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <p className="text-xs font-black uppercase tracking-[0.22em] text-amber-300">Protection contre les faux billets</p>
          <h1 className="mt-4 max-w-3xl text-4xl font-black leading-tight tracking-[-0.045em] sm:text-5xl">Vérifie l’authenticité de ton billet</h1>
          <p className="mt-4 max-w-2xl leading-7 text-zinc-300">Le contrôle compare le code à nos billets enregistrés et confirme le paiement ainsi que l’événement associé. Cette consultation ne consomme pas le billet.</p>
        </div>
      </section>
      <section className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <TicketAuthenticityCheck />
      </section>
      <StorefrontFooter />
    </main>
  );
}

import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

import { StorefrontFooter, StorefrontHeader } from "@/components/storefront/storefront-header";
import {
  RECRUITMENT_CHARTER_TITLE,
  RECRUITMENT_CHARTER_VERSION,
  REJECTED_DOCUMENTS_RETENTION_DAYS,
} from "@/lib/recruitment/constants";

export const metadata = {
  title: "Politique de confidentialité | Aviator Music",
  description:
    "Comment Aviator Music traite et protège les données des candidats Ambassadeurs, des vendeurs et des acheteurs de billets.",
};

const sections = [
  {
    title: "1. Responsable du traitement",
    body: "Aviator Music, billetterie officielle de ses événements, est responsable du traitement des données collectées sur ce site.",
  },
  {
    title: "2. Données collectées pour le recrutement des Ambassadeurs",
    body: "Lors d’une candidature, nous collectons : nom, postnom, prénom, date de naissance, numéro WhatsApp, adresse e-mail, province, ville ou territoire, commune, quartier et adresse physique, niveau d’études, demande de titularisation, consentement au traitement, version et date d’acceptation de la charte, ainsi que trois captures : carte d’électeur (recto et verso) et photo passeport.",
  },
  {
    title: "3. Finalités et base légale",
    body: "Ces données servent uniquement à examiner ta candidature, échanger avec toi, vérifier ton identité et, si ta candidature est retenue, créer et activer ton compte vendeur Aviator Music. Le traitement repose sur ton consentement explicite et sur les mesures nécessaires à la conclusion de la relation d’Ambassadeur.",
  },
  {
    title: "4. Suivi par code confidentiel",
    body: "Le suivi public d’une candidature fonctionne uniquement avec le code de suivi qui t’est remis après l’envoi. Le suivi affiche l’étape en cours et le statut général, sans jamais afficher ton nom, ton téléphone, ton e-mail ni tes documents.",
  },
  {
    title: "5. Stockage et sécurité des documents",
    body: "Les trois captures sont transmises directement depuis la caméra de ton appareil (aucun import de fichier n’est accepté), compressées sur ton appareil, puis stockées de façon privée sur notre prestataire Cloudinary. Elles ne sont accessibles qu’à l’équipe d’administration Aviator Music via une route protégée. Les accès aux bases de données sont limités au serveur.",
  },
  {
    title: "6. Durée de conservation",
    body: `Les documents d’une candidature rejetée sont supprimés automatiquement ${REJECTED_DOCUMENTS_RETENTION_DAYS} jours après le rejet. Les données d’une candidature acceptée et promue sont copiées dans le profil vendeur (dont la photo passeport, qui devient la photo de profil) et conservées pendant la durée de la relation d’Ambassadeur. Les candidatures non abouties sont supprimées ou anonymisées sur demande.`,
  },
  {
    title: "7. Acheteurs de billets",
    body: "Les acheteurs de billets n’ont pas de compte sur la plateforme : seuls le nom et le téléphone indiqués lors de la commande sont enregistrés sur la commande et le billet, uniquement pour l’émission et la vérification du billet. Ces informations ne créent aucun compte et sont indépendantes des comptes vendeurs de l’équipe.",
  },
  {
    title: "8. Partage des données",
    body: "Tes données ne sont ni vendues ni cédées à des tiers. Elles sont hébergées auprès de nos prestataires techniques (base de données Supabase et stockage documentaire privé Cloudinary) pour les seuls besoins décrits ci-dessus.",
  },
  {
    title: "9. Tes droits",
    body: "Tu peux demander l’accès, la rectification ou la suppression de tes données, ou retirer ton consentement, en contactant l’équipe Aviator Music via ses canaux officiels. Une demande de suppression d’une candidature en cours peut interrompre son traitement.",
  },
  {
    title: "10. Charte des Ambassadeurs",
    body: `La ${RECRUITMENT_CHARTER_TITLE} (version ${RECRUITMENT_CHARTER_VERSION}) complète la présente politique pour les règles de représentation, de vente et de confidentialité applicables aux Ambassadeurs.`,
  },
];

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-[#f7f5f0] text-zinc-950">
      <StorefrontHeader active="/confidentialite" />

      <section className="bg-[#11110f] px-4 py-12 text-white sm:px-6 sm:py-16 lg:px-8">
        <div className="mx-auto max-w-4xl">
          <p className="inline-flex items-center gap-2 rounded-full border border-amber-200/20 bg-white/[0.06] px-3 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-amber-200">
            <ShieldCheck aria-hidden="true" className="size-4" />
            Données personnelles
          </p>
          <h1 className="mt-5 text-3xl font-black leading-tight tracking-[-0.045em] sm:text-5xl">
            Politique de confidentialité
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-zinc-300 sm:text-base">
            Dernière mise à jour : janvier 2027. Cette politique explique quelles données Aviator
            Music collecte, pourquoi, combien de temps elle les conserve et comment elle les protège.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <div className="space-y-4">
          {sections.map((section) => (
            <article
              key={section.title}
              className="rounded-3xl border border-zinc-200/80 bg-white p-5 shadow-sm sm:p-7"
            >
              <h2 className="text-lg font-black tracking-tight text-zinc-950">{section.title}</h2>
              <p className="mt-3 text-sm leading-7 text-zinc-600">{section.body}</p>
            </article>
          ))}
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/recrutement"
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-zinc-950 px-5 text-sm font-semibold text-white transition hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Retour au recrutement
          </Link>
          <Link
            href="/recrutement/charte"
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-5 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
          >
            Lire la charte des Ambassadeurs
          </Link>
        </div>
      </section>

      <StorefrontFooter />
    </main>
  );
}

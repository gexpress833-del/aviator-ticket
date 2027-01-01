import Image from "next/image";
import Link from "next/link";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  CheckCircle2,
  CircleAlert,
  Clock3,
  FileText,
  IdCard,
  Link2,
  MapPin,
  ShieldCheck,
  UserRound,
  XCircle,
} from "lucide-react";

import { PromoteApplicationButton } from "@/components/admin/promote-application-button";
import { requireRole } from "@/lib/auth/guards";
import {
  APPLICATION_STATUS_LABELS,
  DOCUMENT_LABELS,
  DOCUMENT_TYPES,
  EDITABLE_APPLICATION_STATUSES,
  EDUCATION_LEVELS,
  RECRUITMENT_CHARTER_TITLE,
  type ApplicationStatus,
  type DocumentType,
} from "@/lib/recruitment/constants";
import { isMissingRecruitmentSchemaError } from "@/lib/recruitment/schema";
import { createAdminClient } from "@/lib/supabase/admin";

import { updateApplication } from "../actions";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type DetailPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
};

type ApplicationDetail = {
  id: string;
  tracking_code: string;
  last_name: string;
  post_name: string;
  first_name: string;
  birth_date: string;
  phone: string;
  email: string;
  province: string;
  city: string;
  commune: string;
  physical_address: string;
  education_level: string;
  motivation: string;
  charter_version: string;
  charter_accepted_at: string;
  privacy_accepted_at: string;
  current_step_id: string | null;
  status: string;
  admin_notes: string | null;
  promoted_user_id: string | null;
  promoted_at: string | null;
  rejected_at: string | null;
  documents_purged_at: string | null;
  created_at: string;
  updated_at: string;
};

type DocumentRow = {
  id: string;
  document_type: string;
  mime_type: string | null;
  bytes: number;
  width: number | null;
  height: number | null;
  captured_at: string | null;
  created_at: string;
};

type InviteRow = {
  id: string;
  created_at: string;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
};

type StepRow = {
  id: string;
  name: string;
  is_active: boolean;
  sort_order: number;
};

const OK_MESSAGES: Record<string, string> = {
  application_updated: "La décision et les notes internes ont été enregistrées.",
};

const ERROR_MESSAGES: Record<string, string> = {
  schema: "Le module de recrutement n’est pas encore activé en base (migration 027).",
  application_update: "Impossible de mettre à jour la candidature.",
  application_not_found: "Candidature introuvable.",
  notes_length: "Les notes internes ne peuvent pas dépasser 2 000 caractères.",
  status: "Statut de candidature invalide.",
  documents_purged:
    "Les documents de cette candidature ont été purgés : le statut ne peut plus quitter « rejetée ».",
  step: "L’étape sélectionnée est introuvable.",
};

const STATUS_BADGE: Record<string, string> = {
  submitted: "border-amber-200 bg-amber-50 text-amber-900",
  in_review: "border-sky-200 bg-sky-50 text-sky-800",
  accepted: "border-emerald-200 bg-emerald-50 text-emerald-800",
  rejected: "border-rose-200 bg-rose-50 text-rose-800",
  promoted: "border-zinc-200 bg-zinc-100 text-zinc-800",
};

function formatDateTime(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("fr-FR", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Africa/Kinshasa",
  });
}

function formatBirthDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("fr-FR", { dateStyle: "long", timeZone: "UTC" });
}

function inviteStatus(invite: InviteRow): { label: string; tone: string } {
  if (invite.used_at) {
    return {
      label: `Utilisé le ${formatDateTime(invite.used_at)}`,
      tone: "border-emerald-200 bg-emerald-50 text-emerald-800",
    };
  }
  if (invite.revoked_at) {
    return {
      label: `Révoqué le ${formatDateTime(invite.revoked_at)}`,
      tone: "border-zinc-200 bg-zinc-100 text-zinc-700",
    };
  }
  if (Date.parse(invite.expires_at) <= Date.now()) {
    return {
      label: `Expiré le ${formatDateTime(invite.expires_at)}`,
      tone: "border-rose-200 bg-rose-50 text-rose-800",
    };
  }
  return {
    label: `Actif — expire le ${formatDateTime(invite.expires_at)}`,
    tone: "border-amber-200 bg-amber-50 text-amber-900",
  };
}

function InfoRow({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="rounded-2xl bg-zinc-50 px-4 py-3">
      <dt className="text-[11px] font-bold uppercase tracking-[0.12em] text-zinc-500">
        {label}
      </dt>
      <dd className="mt-1 break-words text-sm font-semibold text-zinc-950">
        {value && value.trim() ? value : "—"}
      </dd>
    </div>
  );
}

export default async function RecruitmentApplicationDetailPage({
  params,
  searchParams,
}: DetailPageProps) {
  await io();
  await requireRole(["admin"]);
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();
  const feedback = await searchParams;
  const okMessage = typeof feedback.ok === "string" ? OK_MESSAGES[feedback.ok] : undefined;
  const errorMessage =
    typeof feedback.error === "string" ? ERROR_MESSAGES[feedback.error] : undefined;

  const admin = createAdminClient();
  const { data: applicationData, error: applicationError } = await admin
    .from("ambassador_applications")
    .select(
      "id, tracking_code, last_name, post_name, first_name, birth_date, phone, email, province, city, commune, physical_address, education_level, motivation, charter_version, charter_accepted_at, privacy_accepted_at, current_step_id, status, admin_notes, promoted_user_id, promoted_at, rejected_at, documents_purged_at, created_at, updated_at",
    )
    .eq("id", id)
    .maybeSingle();

  if (applicationError) {
    if (isMissingRecruitmentSchemaError(applicationError)) {
      return (
        <div className="mx-auto max-w-4xl space-y-5 px-4 py-8 sm:px-6 lg:px-8">
          <Link
            href="/admin/recruitment"
            className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-700 hover:text-zinc-950"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Retour au recrutement
          </Link>
          <div className="rounded-3xl border border-amber-200 bg-amber-50 p-6 text-sm leading-6 text-amber-950">
            Le module de recrutement n’est pas encore activé en base de données. Applique la
            migration 027_recruitment.sql dans Supabase.
          </div>
        </div>
      );
    }
    throw new Error(applicationError.message);
  }
  if (!applicationData) notFound();
  const application = applicationData as ApplicationDetail;

  const [documentsResult, stepsResult, invitesResult, promotedProfileResult] = await Promise.all([
    admin
      .from("application_documents")
      .select("id, document_type, mime_type, bytes, width, height, captured_at, created_at")
      .eq("application_id", application.id),
    admin
      .from("recruitment_steps")
      .select("id, name, is_active, sort_order")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    admin
      .from("seller_invites")
      .select("id, created_at, expires_at, used_at, revoked_at")
      .eq("application_id", application.id)
      .order("created_at", { ascending: false })
      .limit(5),
    application.promoted_user_id
      ? admin
          .from("profiles")
          .select("id, display_name, is_active, role")
          .eq("id", application.promoted_user_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  const documents = (documentsResult.data ?? []) as DocumentRow[];
  const steps = (stepsResult.data ?? []) as StepRow[];
  const invites = (invitesResult.data ?? []) as InviteRow[];
  const promotedProfile = promotedProfileResult.data as
    | { id: string; display_name: string | null; is_active: boolean; role: string }
    | null;
  const documentsByType = new Map(
    documents.map((document) => [document.document_type, document]),
  );
  const currentStep = steps.find((step) => step.id === application.current_step_id) ?? null;
  const fullName = [application.last_name, application.post_name, application.first_name]
    .filter(Boolean)
    .join(" ");
  const educationLabel =
    EDUCATION_LEVELS.find((level) => level.value === application.education_level)?.label ??
    application.education_level;
  const latestInvite = invites[0];
  const latestInviteStatus = latestInvite ? inviteStatus(latestInvite).label : null;
  const isPromoted = application.status === "promoted";
  const isAlreadyActive =
    isPromoted && promotedProfile?.is_active === true;
  const canPromote =
    (application.status === "accepted" || isPromoted) && !application.documents_purged_at;
  const statusLabel =
    APPLICATION_STATUS_LABELS[application.status as ApplicationStatus] ?? application.status;

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/admin/recruitment"
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Retour aux candidatures
        </Link>
        <span className="font-mono text-xs font-bold text-zinc-500">
          {application.tracking_code}
        </span>
      </div>

      <section className="relative isolate overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#171511] via-[#211814] to-[#5a211a] p-6 text-white shadow-xl shadow-zinc-900/10 sm:p-8">
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-200">
              Dossier de candidature
            </p>
            <h1 className="mt-3 text-3xl font-black tracking-[-0.045em] sm:text-4xl">
              {fullName}
            </h1>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-bold ${
                  STATUS_BADGE[application.status] ??
                  "border-white/20 bg-white/10 text-white"
                }`}
              >
                {statusLabel}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 font-semibold text-zinc-200">
                <CalendarClock aria-hidden="true" className="size-3.5" />
                Reçue le {formatDateTime(application.created_at)}
              </span>
              {currentStep ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 font-semibold text-zinc-200">
                  Étape : {currentStep.name}
                  {!currentStep.is_active ? " (désactivée)" : ""}
                </span>
              ) : null}
            </div>
          </div>
          <div className="rounded-2xl border border-white/15 bg-white/[0.06] px-4 py-3 text-xs text-zinc-300">
            <p className="font-semibold text-white">Candidature</p>
            <p className="mt-1 font-mono">{application.tracking_code}</p>
            <p className="mt-2">Dernière mise à jour : {formatDateTime(application.updated_at)}</p>
          </div>
        </div>
      </section>

      {okMessage ? (
        <div
          role="status"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
        >
          {okMessage}
        </div>
      ) : null}
      {errorMessage ? (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"
        >
          {errorMessage}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1.4fr_0.9fr]">
        <div className="space-y-6">
          <section className="rounded-3xl border border-zinc-200/80 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-xl bg-amber-100 text-amber-900">
                <UserRound aria-hidden="true" className="size-5" />
              </span>
              <div>
                <h2 className="font-bold text-zinc-950">Identité et contact</h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Informations déclarées par le candidat
                </p>
              </div>
            </div>
            <dl className="mt-5 grid gap-3 sm:grid-cols-2">
              <InfoRow label="Nom" value={application.last_name} />
              <InfoRow label="Postnom" value={application.post_name} />
              <InfoRow label="Prénom" value={application.first_name} />
              <InfoRow
                label="Date de naissance"
                value={formatBirthDate(application.birth_date)}
              />
              <InfoRow label="WhatsApp" value={application.phone} />
              <InfoRow label="E-mail" value={application.email} />
            </dl>
          </section>

          <section className="rounded-3xl border border-zinc-200/80 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-xl bg-red-50 text-red-700">
                <MapPin aria-hidden="true" className="size-5" />
              </span>
              <div>
                <h2 className="font-bold text-zinc-950">Résidence et parcours</h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Adresse physique, études et demande de titularisation
                </p>
              </div>
            </div>
            <dl className="mt-5 grid gap-3 sm:grid-cols-2">
              <InfoRow label="Province" value={application.province} />
              <InfoRow label="Ville / territoire" value={application.city} />
              <InfoRow label="Commune" value={application.commune} />
              <InfoRow label="Quartier / adresse physique" value={application.physical_address} />
              <InfoRow label="Niveau d’études" value={educationLabel} />
            </dl>
            <div className="mt-4 rounded-2xl bg-zinc-50 px-4 py-3">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-zinc-500">
                Demande de titularisation
              </p>
              <p className="mt-2 whitespace-pre-line text-sm leading-7 text-zinc-700">
                {application.motivation}
              </p>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs leading-5 text-emerald-900">
                <p className="font-bold">Charte acceptée</p>
                <p className="mt-1">
                  {RECRUITMENT_CHARTER_TITLE} — version {application.charter_version}
                </p>
                <p className="mt-1">Le {formatDateTime(application.charter_accepted_at)}</p>
              </div>
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs leading-5 text-emerald-900">
                <p className="font-bold">Consentement données</p>
                <p className="mt-1">Traitement accepté</p>
                <p className="mt-1">Le {formatDateTime(application.privacy_accepted_at)}</p>
              </div>
            </div>
          </section>

          <section className="rounded-3xl border border-zinc-200/80 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-xl bg-zinc-100 text-zinc-800">
                <IdCard aria-hidden="true" className="size-5" />
              </span>
              <div>
                <h2 className="font-bold text-zinc-950">Documents justificatifs</h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Stockage privé Cloudinary — consultation réservée aux administrateurs
                </p>
              </div>
            </div>

            {application.documents_purged_at ? (
              <p className="mt-5 rounded-2xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm leading-6 text-zinc-700">
                Les documents de cette candidature ont été supprimés automatiquement le{" "}
                {formatDateTime(application.documents_purged_at)} (candidature rejetée depuis plus
                de 30 jours).
              </p>
            ) : null}

            <div className="mt-5 grid gap-4 lg:grid-cols-1">
              {DOCUMENT_TYPES.map((type: DocumentType) => {
                const document = documentsByType.get(type);
                if (!document) {
                  return (
                    <div
                      key={type}
                      className="rounded-2xl border border-dashed border-zinc-300 bg-zinc-50 p-4 text-sm text-zinc-500"
                    >
                      {DOCUMENT_LABELS[type]} —{" "}
                      {application.documents_purged_at ? "document supprimé" : "document manquant"}
                    </div>
                  );
                }
                const documentUrl = `/api/admin/recruitment/documents/${document.id}`;
                return (
                  <div key={type} className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold text-zinc-950">
                          {DOCUMENT_LABELS[type]}
                        </h3>
                        <p className="mt-1 text-xs text-zinc-500">
                          {(document.bytes / 1024).toFixed(0)} Ko
                          {document.width && document.height
                            ? ` · ${document.width} × ${document.height} px`
                            : ""}
                          {document.captured_at
                            ? ` · capturé le ${formatDateTime(document.captured_at)}`
                            : ""}
                        </p>
                      </div>
                      <Link
                        href={documentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
                      >
                        <FileText aria-hidden="true" className="size-3.5" />
                        Ouvrir l’original
                      </Link>
                    </div>
                    <Link
                      href={documentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 block overflow-hidden rounded-xl border border-zinc-200 bg-zinc-950"
                    >
                      <Image
                        src={documentUrl}
                        alt={`${DOCUMENT_LABELS[type]} — ${fullName}`}
                        width={960}
                        height={640}
                        unoptimized
                        className="h-auto max-h-[28rem] w-full object-contain"
                      />
                    </Link>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <div className="space-y-6">
          <section className="rounded-3xl border border-zinc-200/80 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-xl bg-amber-100 text-amber-900">
                <ShieldCheck aria-hidden="true" className="size-5" />
              </span>
              <div>
                <h2 className="font-bold text-zinc-950">Gestion du dossier</h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Étape de suivi, statut et notes internes
                </p>
              </div>
            </div>

            <form action={updateApplication} className="mt-5 grid gap-4">
              <input type="hidden" name="application_id" value={application.id} />
              <div className="grid gap-2">
                <label
                  htmlFor="application-step"
                  className="text-sm font-semibold text-zinc-800"
                >
                  Étape actuelle
                </label>
                <select
                  id="application-step"
                  name="step_id"
                  defaultValue={application.current_step_id ?? ""}
                  className="h-11 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 shadow-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                >
                  <option value="">Aucune étape</option>
                  {steps.map((step) => (
                    <option key={step.id} value={step.id}>
                      {step.name}
                      {!step.is_active ? " (désactivée)" : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-2">
                <label
                  htmlFor="application-status"
                  className="text-sm font-semibold text-zinc-800"
                >
                  Statut de la candidature
                </label>
                {isPromoted ? (
                  <>
                    <input type="hidden" name="status" value="promoted" />
                    <select
                      id="application-status"
                      value="promoted"
                      disabled
                      className="h-11 w-full rounded-xl border border-zinc-200 bg-zinc-100 px-3 text-sm text-zinc-600"
                    >
                      <option value="promoted">{APPLICATION_STATUS_LABELS.promoted}</option>
                    </select>
                    <p className="text-xs leading-5 text-zinc-500">
                      Le statut est verrouillé car le compte vendeur est déjà lié à cette
                      candidature.
                    </p>
                  </>
                ) : (
                  <select
                    id="application-status"
                    name="status"
                    defaultValue={application.status}
                    className="h-11 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 shadow-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                  >
                    {EDITABLE_APPLICATION_STATUSES.map((status) => (
                      <option
                        key={status}
                        value={status}
                        disabled={Boolean(application.documents_purged_at) && status !== "rejected"}
                      >
                        {APPLICATION_STATUS_LABELS[status]}
                      </option>
                    ))}
                  </select>
                )}
                <p className="text-xs leading-5 text-zinc-500">
                  « Candidature acceptée » autorise la promotion en vendeur. Un rejet programme la
                  suppression automatique des documents après 30 jours.
                </p>
              </div>

              {application.rejected_at ? (
                <p className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs leading-5 text-rose-800">
                  Rejetée le {formatDateTime(application.rejected_at)}.
                  {application.documents_purged_at
                    ? " Documents purgés."
                    : " Les documents seront purgés 30 jours après cette date."}
                </p>
              ) : null}

              <div className="grid gap-2">
                <label
                  htmlFor="application-notes"
                  className="text-sm font-semibold text-zinc-800"
                >
                  Notes internes
                </label>
                <textarea
                  id="application-notes"
                  name="admin_notes"
                  rows={5}
                  maxLength={2000}
                  defaultValue={application.admin_notes ?? ""}
                  placeholder="Observations après vérification des documents, échanges WhatsApp…"
                  className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-sm text-zinc-900 shadow-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                />
                <p className="text-xs text-zinc-500">
                  Jamais visibles par le candidat ni exposées dans le suivi public.
                </p>
              </div>

              <button
                type="submit"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 text-sm font-semibold text-white transition hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
              >
                <CheckCircle2 aria-hidden="true" className="size-4" />
                Enregistrer la décision
              </button>
            </form>
          </section>

          <section className="rounded-3xl border border-zinc-200/80 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-xl bg-amber-100 text-amber-900">
                <BadgeCheck aria-hidden="true" className="size-5" />
              </span>
              <div>
                <h2 className="font-bold text-zinc-950">Promotion vendeur</h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Compte Auth vendeur + lien d’activation unique et temporaire
                </p>
              </div>
            </div>

            {isAlreadyActive ? (
              <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                <p className="flex items-center gap-2 text-sm font-bold text-emerald-900">
                  <CheckCircle2 aria-hidden="true" className="size-4" />
                  Compte vendeur activé
                </p>
                <p className="mt-1 text-xs leading-5 text-emerald-800">
                  {promotedProfile?.display_name ?? fullName} a défini son mot de passe et accède
                  à son espace vendeur. La photo passeport de la candidature est utilisée comme
                  photo de profil.
                </p>
                <Link
                  href="/admin/users"
                  className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100"
                >
                  Voir les comptes
                  <ArrowRight aria-hidden="true" className="size-3.5" />
                </Link>
              </div>
            ) : canPromote ? (
              <div className="mt-5 space-y-4">
                <p className="rounded-2xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-xs leading-5 text-zinc-600">
                  {isPromoted
                    ? "Le compte vendeur existe mais n’est pas encore activé. Génère un nouveau lien pour remplacer l’ancien (révoqué automatiquement)."
                    : "La promotion crée le compte Auth vendeur (inactif) avec toutes les informations et la photo passeport du candidat, puis génère un lien d’activation à usage unique valable 72 heures. Aucun mot de passe générique n’est créé : l’ambassadeur définira lui-même le sien."}
                </p>
                <PromoteApplicationButton
                  applicationId={application.id}
                  mode={isPromoted ? "regenerate" : "promote"}
                  latestInviteStatus={latestInviteStatus}
                />
              </div>
            ) : application.documents_purged_at ? (
              <p className="mt-5 flex items-start gap-2 rounded-2xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-xs leading-5 text-zinc-600">
                <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                Les documents de cette candidature ont été supprimés après 30 jours : la photo
                passeport n’est plus disponible pour créer le profil vendeur. La promotion est
                impossible.
              </p>
            ) : (
              <p className="mt-5 flex items-start gap-2 rounded-2xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-xs leading-5 text-zinc-600">
                <Clock3 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                Passe d’abord le statut à « Candidature acceptée » puis enregistre pour pouvoir
                promouvoir ce candidat en vendeur.
              </p>
            )}

            {invites.length > 0 ? (
              <div className="mt-5 border-t border-zinc-100 pt-4">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.12em] text-zinc-500">
                  <Link2 aria-hidden="true" className="size-3.5" />
                  Historique des liens
                </p>
                <ul className="mt-2 space-y-2">
                  {invites.map((invite) => {
                    const status = inviteStatus(invite);
                    return (
                      <li
                        key={invite.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-zinc-50 px-3 py-2 text-xs text-zinc-600"
                      >
                        <span>Créé le {formatDateTime(invite.created_at)}</span>
                        <span className={`rounded-full border px-2 py-0.5 font-bold ${status.tone}`}>
                          {status.label}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-2 text-[11px] leading-5 text-zinc-500">
                  Seul le hash SHA-256 du jeton est stocké ; le lien en clair n’est affiché
                  qu’une seule fois au moment de sa génération.
                </p>
              </div>
            ) : null}
          </section>

          {application.promoted_user_id ? (
            <section className="rounded-3xl border border-zinc-200/80 bg-white p-5 text-xs leading-5 text-zinc-600 shadow-sm sm:p-6">
              <p className="flex items-center gap-2 font-bold text-zinc-900">
                {promotedProfile?.is_active ? (
                  <CheckCircle2 aria-hidden="true" className="size-4 text-emerald-700" />
                ) : (
                  <XCircle aria-hidden="true" className="size-4 text-amber-700" />
                )}
                Compte vendeur lié
              </p>
              <p className="mt-2">
                Profil : {promotedProfile?.display_name ?? fullName} — rôle{" "}
                {promotedProfile?.role ?? "vendeur"} —{" "}
                {promotedProfile?.is_active ? "actif" : "en attente d’activation"}.
              </p>
              {application.promoted_at ? (
                <p className="mt-1">Promu le {formatDateTime(application.promoted_at)}.</p>
              ) : null}
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}

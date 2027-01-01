import Link from "next/link";
import { io } from "next/cache";
import {
  ArrowDown,
  ArrowUp,
  ArrowRight,
  BriefcaseBusiness,
  CalendarClock,
  CheckCircle2,
  CircleAlert,
  Cloud,
  ListChecks,
  Plus,
  Save,
  Search,
  UsersRound,
} from "lucide-react";

import { requireRole } from "@/lib/auth/guards";
import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LABELS,
  EDITABLE_APPLICATION_STATUSES,
  type ApplicationStatus,
} from "@/lib/recruitment/constants";
import { isCloudinaryConfigured } from "@/lib/recruitment/cloudinary";
import { scheduleRejectedDocumentsPurge } from "@/lib/recruitment/purge-scheduler";
import { isMissingRecruitmentSchemaError } from "@/lib/recruitment/schema";
import { createAdminClient } from "@/lib/supabase/admin";

import {
  createRecruitmentStep,
  moveRecruitmentStep,
  setRecruitmentOpen,
  updateRecruitmentStep,
} from "./actions";

type RecruitmentAdminPageProps = {
  searchParams: Promise<{
    status?: string;
    q?: string;
    ok?: string;
    error?: string;
  }>;
};

type StepRecord = {
  id: string;
  name: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
};

type ApplicationRow = {
  id: string;
  tracking_code: string;
  last_name: string;
  post_name: string;
  first_name: string;
  email: string;
  phone: string;
  province: string;
  city: string;
  status: string;
  current_step_id: string | null;
  created_at: string;
  updated_at: string;
  promoted_user_id: string | null;
  documents_purged_at: string | null;
};

const OK_MESSAGES: Record<string, string> = {
  settings: "Le réglage d’ouverture du recrutement a été mis à jour.",
  step_created: "L’étape a été ajoutée.",
  step_updated: "L’étape a été mise à jour.",
  step_moved: "L’ordre des étapes a été mis à jour.",
};

const ERROR_MESSAGES: Record<string, string> = {
  schema: "Le module de recrutement n’est pas encore activé en base de données (migration 027 à appliquer).",
  settings: "Impossible de modifier l’ouverture du recrutement.",
  step_name: "Le nom de l’étape doit contenir entre 2 et 80 caractères.",
  step_description: "La description de l’étape ne peut pas dépasser 500 caractères.",
  step_create: "Impossible d’ajouter l’étape.",
  step_update: "Impossible de mettre à jour l’étape.",
  step_move: "Impossible de réordonner les étapes.",
};

const STATUS_BADGE: Record<string, string> = {
  submitted: "border-amber-200 bg-amber-50 text-amber-900",
  in_review: "border-sky-200 bg-sky-50 text-sky-800",
  accepted: "border-emerald-200 bg-emerald-50 text-emerald-800",
  rejected: "border-rose-200 bg-rose-50 text-rose-800",
  promoted: "border-zinc-200 bg-zinc-100 text-zinc-800",
};

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("fr-FR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Africa/Kinshasa",
  });
}

function sanitizeSearch(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[%_,()\\+]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

function statusBadge(status: string) {
  const label =
    APPLICATION_STATUS_LABELS[status as ApplicationStatus] ?? status;
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-bold ${
        STATUS_BADGE[status] ?? "border-zinc-200 bg-zinc-50 text-zinc-700"
      }`}
    >
      {label}
    </span>
  );
}

export default async function RecruitmentAdminPage({ searchParams }: RecruitmentAdminPageProps) {
  await io();
  await requireRole(["admin"]);
  const params = await searchParams;
  const statusFilter =
    typeof params.status === "string" &&
    (APPLICATION_STATUSES as readonly string[]).includes(params.status)
      ? params.status
      : "";
  const query = sanitizeSearch(params.q);
  const okMessage = typeof params.ok === "string" ? OK_MESSAGES[params.ok] : undefined;
  const errorMessage =
    typeof params.error === "string" ? ERROR_MESSAGES[params.error] : undefined;

  const admin = createAdminClient();

  const [settingsResult, stepsResult] = await Promise.all([
    admin
      .from("recruitment_settings")
      .select("is_open, updated_at")
      .eq("id", 1)
      .maybeSingle(),
    admin
      .from("recruitment_steps")
      .select("id, name, description, sort_order, is_active")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);

  if (
    settingsResult.error ||
    stepsResult.error
  ) {
    const missing =
      isMissingRecruitmentSchemaError(settingsResult.error) ||
      isMissingRecruitmentSchemaError(stepsResult.error);
    return (
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <section className="rounded-[2rem] bg-gradient-to-br from-[#171511] via-[#211814] to-[#5a211a] p-6 text-white shadow-xl sm:p-8">
          <p className="inline-flex items-center gap-2 rounded-full border border-amber-200/20 bg-white/[0.06] px-3 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-amber-200">
            <BriefcaseBusiness aria-hidden="true" className="size-4" />
            Recrutement
          </p>
          <h1 className="mt-4 text-3xl font-black tracking-[-0.045em] sm:text-4xl">
            Recrutement des Ambassadeurs
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-zinc-300">
            Module de candidatures, suivi et promotion des Ambassadeurs Aviator Music.
          </p>
        </section>
        <section className="rounded-3xl border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-950 sm:p-6">
          <p className="flex items-center gap-2 font-bold">
            <CircleAlert aria-hidden="true" className="size-5 shrink-0" />
            {missing
              ? "Le module de recrutement n’est pas encore activé."
              : "Impossible de charger le module de recrutement."}
          </p>
          <p className="mt-2">
            {missing
              ? "Applique la migration supabase/migrations/027_recruitment.sql dans l’éditeur SQL Supabase, puis recharge cette page."
              : "Vérifier la connexion Supabase et les droits du service role, puis recharge cette page."}
          </p>
        </section>
      </div>
    );
  }

  scheduleRejectedDocumentsPurge();

  const settings = settingsResult.data as { is_open: boolean; updated_at: string } | null;
  const isOpen = settings?.is_open === true;
  const steps = (stepsResult.data ?? []) as StepRecord[];
  const stepNames = new Map(steps.map((step) => [step.id, step.name]));
  const cloudinaryReady = isCloudinaryConfigured();

  const [{ data: allStatuses }, applicationsResult] = await Promise.all([
    admin.from("ambassador_applications").select("status"),
    (() => {
      let listQuery = admin
        .from("ambassador_applications")
        .select(
          "id, tracking_code, last_name, post_name, first_name, email, phone, province, city, status, current_step_id, created_at, updated_at, promoted_user_id, documents_purged_at",
          { count: "exact" },
        );
      if (statusFilter) listQuery = listQuery.eq("status", statusFilter);
      if (query) {
        listQuery = listQuery.or(
          `tracking_code.ilike.%${query}%,email.ilike.%${query}%,phone.ilike.%${query}%,last_name.ilike.%${query}%,post_name.ilike.%${query}%,first_name.ilike.%${query}%`,
        );
      }
      return listQuery
        .order("created_at", { ascending: false })
        .limit(100);
    })(),
  ]);

  const applications = (applicationsResult.data ?? []) as ApplicationRow[];
  const totalApplications = (allStatuses ?? []).length;
  const counts: Record<string, number> = {};
  for (const row of allStatuses ?? []) {
    const status = String(row.status);
    counts[status] = (counts[status] ?? 0) + 1;
  }
  const pendingCount = (counts.submitted ?? 0) + (counts.in_review ?? 0) + (counts.accepted ?? 0);

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <section className="relative isolate overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#171511] via-[#211814] to-[#5a211a] p-6 text-white shadow-xl shadow-zinc-900/10 sm:p-8">
        <div
          aria-hidden="true"
          className="absolute -right-20 -top-28 size-80 rounded-full border border-white/10 bg-white/[0.04]"
        />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-amber-200/20 bg-white/[0.06] px-3 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-amber-200">
              <BriefcaseBusiness aria-hidden="true" className="size-4" />
              Ambassadeurs Aviator Music
            </p>
            <h1 className="mt-4 text-3xl font-black tracking-[-0.045em] sm:text-4xl">
              Recrutement des Ambassadeurs
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-zinc-300">
              Gère l’ouverture du recrutement, les étapes de suivi, les candidatures et la
              promotion des candidats retenus en vendeurs officiels.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-3 text-sm font-semibold">
              <UsersRound aria-hidden="true" className="size-4" />
              {totalApplications} candidatures
            </span>
            <span className="inline-flex items-center gap-2 rounded-xl border border-amber-200/20 bg-amber-400/10 px-4 py-3 text-sm font-semibold text-amber-100">
              <CalendarClock aria-hidden="true" className="size-4" />
              {pendingCount} en cours
            </span>
            <span
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold ${
                isOpen
                  ? "border-emerald-200/20 bg-emerald-400/10 text-emerald-100"
                  : "border-rose-200/20 bg-rose-400/10 text-rose-100"
              }`}
            >
              {isOpen ? (
                <CheckCircle2 aria-hidden="true" className="size-4" />
              ) : (
                <CircleAlert aria-hidden="true" className="size-4" />
              )}
              {isOpen ? "Recrutement ouvert" : "Recrutement fermé"}
            </span>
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

      <div className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr]">
        <section className="rounded-3xl border border-zinc-200/80 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-amber-100 text-amber-900">
              <BriefcaseBusiness aria-hidden="true" className="size-5" />
            </span>
            <div>
              <h2 className="font-bold text-zinc-950">Ouverture du recrutement</h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Contrôlée côté interface et vérifiée côté serveur à chaque candidature.
              </p>
            </div>
          </div>

          <div
            className={`mt-5 rounded-2xl border p-4 ${
              isOpen ? "border-emerald-200 bg-emerald-50" : "border-zinc-200 bg-zinc-50"
            }`}
          >
            <p className="text-sm font-bold text-zinc-950">
              {isOpen ? "Les candidatures sont ouvertes." : "Les candidatures sont fermées."}
            </p>
            <p className="mt-1 text-xs leading-5 text-zinc-600">
              {settings?.updated_at
                ? `Dernière modification : ${formatDate(settings.updated_at)}.`
                : "Aucune modification enregistrée."}{" "}
              {isOpen
                ? "Le formulaire public /recrutement est accessible et POST /api/recruitment/apply accepte les dossiers."
                : "Le formulaire public affiche l’état fermé et toute soumission est refusée."}
            </p>
            <form action={setRecruitmentOpen} className="mt-4">
              <input type="hidden" name="is_open" value={isOpen ? "false" : "true"} />
              <button
                type="submit"
                className={`inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 ${
                  isOpen
                    ? "bg-rose-700 hover:bg-rose-800"
                    : "bg-emerald-700 hover:bg-emerald-800"
                }`}
              >
                <CheckCircle2 aria-hidden="true" className="size-4" />
                {isOpen ? "Fermer le recrutement" : "Ouvrir le recrutement"}
              </button>
            </form>
          </div>

          <div
            className={`mt-4 rounded-2xl border p-4 ${
              cloudinaryReady
                ? "border-emerald-200 bg-emerald-50/60"
                : "border-amber-200 bg-amber-50"
            }`}
          >
            <p className="flex items-center gap-2 text-sm font-bold text-zinc-950">
              <Cloud aria-hidden="true" className="size-4" />
              Stockage privé Cloudinary
            </p>
            <p className="mt-1 text-xs leading-5 text-zinc-600">
              {cloudinaryReady
                ? "Variables Cloudinary détectées : le dépôt et la consultation privée des documents sont opérationnels."
                : "Variables manquantes : configure CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY et CLOUDINARY_API_SECRET (secrets serveur / Worker) avant d’ouvrir le recrutement."}
            </p>
            {!cloudinaryReady ? (
              <p className="mt-2 text-xs leading-5 text-amber-900">
                Tant que Cloudinary n’est pas configuré, la page publique affiche « candidatures
                momentanément indisponibles » et l’API refuse les dépôts.
              </p>
            ) : null}
          </div>
        </section>

        <section className="rounded-3xl border border-zinc-200/80 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-red-50 text-red-700">
              <ListChecks aria-hidden="true" className="size-5" />
            </span>
            <div>
              <h2 className="font-bold text-zinc-950">Étapes du suivi</h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Créer, renommer, réordonner et activer/désactiver les étapes visibles par les
                candidats.
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-3">
            {steps.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-zinc-300 bg-zinc-50 p-4 text-sm text-zinc-600">
                Aucune étape configurée. Ajoute la première étape ci-dessous.
              </p>
            ) : null}
            {steps.map((step, index) => (
              <div key={step.id} className="rounded-2xl border border-zinc-200 bg-zinc-50 p-3 sm:p-4">
                <form action={updateRecruitmentStep} className="grid gap-2.5">
                  <input type="hidden" name="step_id" value={step.id} />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">
                      Étape {index + 1} {step.is_active ? "· active" : "· désactivée"}
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-700">
                      <input
                        type="checkbox"
                        name="is_active"
                        value="true"
                        defaultChecked={step.is_active}
                        className="size-4 accent-zinc-950"
                      />
                      Active
                    </label>
                  </div>
                  <input
                    name="name"
                    defaultValue={step.name}
                    minLength={2}
                    maxLength={80}
                    required
                    aria-label={`Nom de l’étape ${index + 1}`}
                    className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm font-semibold text-zinc-900 shadow-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                  />
                  <textarea
                    name="description"
                    defaultValue={step.description ?? ""}
                    maxLength={500}
                    rows={2}
                    placeholder="Description affichée aux candidats dans le suivi (optionnelle)"
                    aria-label={`Description de l’étape ${index + 1}`}
                    className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-700 shadow-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="submit"
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white transition hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
                    >
                      <Save aria-hidden="true" className="size-3.5" />
                      Enregistrer
                    </button>
                  </div>
                </form>
                <div className="mt-2.5 flex flex-wrap gap-2 border-t border-zinc-200 pt-2.5">
                  <form action={moveRecruitmentStep}>
                    <input type="hidden" name="step_id" value={step.id} />
                    <input type="hidden" name="direction" value="up" />
                    <button
                      type="submit"
                      disabled={index === 0}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ArrowUp aria-hidden="true" className="size-3.5" />
                      Monter
                    </button>
                  </form>
                  <form action={moveRecruitmentStep}>
                    <input type="hidden" name="step_id" value={step.id} />
                    <input type="hidden" name="direction" value="down" />
                    <button
                      type="submit"
                      disabled={index === steps.length - 1}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ArrowDown aria-hidden="true" className="size-3.5" />
                      Descendre
                    </button>
                  </form>
                </div>
              </div>
            ))}
          </div>

          <form
            action={createRecruitmentStep}
            className="mt-5 grid gap-2.5 rounded-2xl border border-dashed border-zinc-300 bg-white p-3 sm:p-4"
          >
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-zinc-500">
              Ajouter une étape
            </p>
            <input
              name="name"
              placeholder="Nom de la nouvelle étape"
              minLength={2}
              maxLength={80}
              required
              className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 shadow-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
            />
            <textarea
              name="description"
              maxLength={500}
              rows={2}
              placeholder="Description affichée aux candidats (optionnelle)"
              className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-700 shadow-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
            />
            <button
              type="submit"
              className="inline-flex h-10 w-fit items-center gap-2 rounded-xl border border-zinc-950 bg-white px-4 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
            >
              <Plus aria-hidden="true" className="size-4" />
              Ajouter l’étape
            </button>
          </form>
        </section>
      </div>

      <section className="rounded-3xl border border-zinc-200/80 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-black tracking-tight text-zinc-950">Candidatures</h2>
            <p className="mt-1 text-xs text-zinc-500">
              {applicationsResult.error
                ? "Impossible de charger les candidatures pour le moment."
                : `${applications.length} candidature(s) affichée(s)${statusFilter || query ? " selon les filtres" : ""}.`}
            </p>
          </div>
          <form method="get" className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <div className="relative">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400"
              />
              <input
                name="q"
                defaultValue={query}
                placeholder="Code, nom, e-mail, téléphone"
                maxLength={60}
                aria-label="Rechercher une candidature"
                className="h-10 w-full rounded-xl border border-zinc-200 bg-white pl-9 pr-3 text-sm text-zinc-900 shadow-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 sm:w-64"
              />
            </div>
            <select
              name="status"
              defaultValue={statusFilter}
              aria-label="Filtrer par statut"
              className="h-10 rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 shadow-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
            >
              <option value="">Tous les statuts</option>
              {EDITABLE_APPLICATION_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {APPLICATION_STATUS_LABELS[status]}
                </option>
              ))}
              <option value="promoted">{APPLICATION_STATUS_LABELS.promoted}</option>
            </select>
            <button
              type="submit"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 text-sm font-semibold text-white transition hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
            >
              Filtrer
            </button>
          </form>
        </div>

        {applicationsResult.error ? (
          <p className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            Erreur de chargement des candidatures. Vérifie la migration 027 et la connexion
            Supabase.
          </p>
        ) : applications.length === 0 ? (
          <p className="mt-5 rounded-2xl border border-dashed border-zinc-300 bg-zinc-50 p-6 text-center text-sm text-zinc-600">
            Aucune candidature à afficher pour ces critères.
          </p>
        ) : (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[860px] border-separate border-spacing-y-2 text-left text-sm">
              <thead>
                <tr className="text-[11px] font-bold uppercase tracking-[0.12em] text-zinc-500">
                  <th className="px-3 py-1.5">Code</th>
                  <th className="px-3 py-1.5">Candidat</th>
                  <th className="px-3 py-1.5">Localisation</th>
                  <th className="px-3 py-1.5">Étape</th>
                  <th className="px-3 py-1.5">Statut</th>
                  <th className="px-3 py-1.5">Reçue le</th>
                  <th className="px-3 py-1.5" />
                </tr>
              </thead>
              <tbody>
                {applications.map((application) => (
                  <tr key={application.id} className="bg-zinc-50 align-middle">
                    <td className="rounded-l-xl px-3 py-3 font-mono text-xs font-bold text-zinc-950">
                      {application.tracking_code}
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-semibold text-zinc-950">
                        {[application.last_name, application.post_name, application.first_name]
                          .filter(Boolean)
                          .join(" ")}
                      </p>
                      <p className="mt-0.5 break-all text-xs text-zinc-500">
                        {application.email} · {application.phone}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-xs text-zinc-600">
                      {application.city}, {application.province}
                    </td>
                    <td className="px-3 py-3 text-xs text-zinc-700">
                      {application.current_step_id
                        ? stepNames.get(application.current_step_id) ?? "Étape supprimée"
                        : "—"}
                    </td>
                    <td className="px-3 py-3">{statusBadge(application.status)}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-xs text-zinc-600">
                      {formatDate(application.created_at)}
                    </td>
                    <td className="rounded-r-xl px-3 py-3 text-right">
                      <Link
                        href={`/admin/recruitment/${application.id}`}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-3 text-xs font-semibold text-white transition hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
                      >
                        Dossier
                        <ArrowRight aria-hidden="true" className="size-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <p className="mt-4 text-xs leading-5 text-zinc-500">
          Les documents des candidatures rejetées sont supprimés automatiquement 30 jours après le
          rejet (purge déclenchée à l’ouverture de cette page et lors des dépôts/suivis). Les
          documents sont consultables uniquement depuis la fiche de chaque candidature.
        </p>
      </section>
    </div>
  );
}

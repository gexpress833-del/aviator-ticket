-- Recrutement des Ambassadeurs (vendeurs) Aviator Music.
-- Les candidatures publiques sont écrites uniquement par le serveur (service role).
-- Les documents sont stockés dans Cloudinary en type "authenticated" et ne sont
-- jamais exposés publiquement : l'admin les consulte via une route serveur protégée.

create or replace function public.touch_recruitment_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

revoke all on function public.touch_recruitment_updated_at()
  from public, anon, authenticated, service_role;

-- Normalisation des numéros congolais (RDC) au format international +243XXXXXXXXX.
-- Utilisée pour l'unicité des profils et la déduplication des candidatures.
create or replace function public.normalize_cd_phone(p_phone text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  digits text;
begin
  if p_phone is null then
    return null;
  end if;

  digits := regexp_replace(p_phone, '[^0-9]', '', 'g');

  if left(digits, 2) = '00' then
    digits := substr(digits, 3);
  end if;
  if left(digits, 3) = '243' then
    digits := substr(digits, 4);
  end if;
  if left(digits, 1) = '0' then
    digits := substr(digits, 2);
  end if;

  if digits ~ '^[89][0-9]{8}$' then
    return '+243' || digits;
  end if;

  return null;
end;
$$;

revoke all on function public.normalize_cd_phone(text)
  from public, anon, authenticated;
grant execute on function public.normalize_cd_phone(text)
  to service_role;

-- Champs de profil complémentaires pour les ambassadeurs promus.
alter table public.profiles
  add column if not exists first_name text,
  add column if not exists post_name text,
  add column if not exists last_name text,
  add column if not exists birth_date date,
  add column if not exists province text,
  add column if not exists city text,
  add column if not exists commune text,
  add column if not exists physical_address text,
  add column if not exists education_level text,
  add column if not exists avatar_public_id text,
  add column if not exists avatar_version integer,
  add column if not exists avatar_format text;

comment on column public.profiles.avatar_public_id is
  'Identifiant Cloudinary (type authenticated) de la photo passeport utilisée comme photo de profil.';

-- Unicité du téléphone limitée aux comptes profiles (jamais aux acheteurs).
update public.profiles
set phone = public.normalize_cd_phone(phone)
where phone is not null
  and public.normalize_cd_phone(phone) is not null
  and phone is distinct from public.normalize_cd_phone(phone);

create unique index if not exists profiles_normalized_phone_unique_idx
  on public.profiles (public.normalize_cd_phone(phone))
  where phone is not null
    and public.normalize_cd_phone(phone) is not null;

create table if not exists public.recruitment_settings (
  id smallint primary key default 1 check (id = 1),
  is_open boolean not null default false,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default timezone('utc', now())
);

insert into public.recruitment_settings (id, is_open)
values (1, false)
on conflict (id) do nothing;

create table if not exists public.recruitment_steps (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  description text check (description is null or char_length(description) <= 500),
  sort_order integer not null default 0 check (sort_order >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists recruitment_steps_order_idx
  on public.recruitment_steps (sort_order, created_at);

insert into public.recruitment_steps (name, description, sort_order, is_active)
select seed.name, seed.description, seed.sort_order, true
from (
  values
    ('Candidature reçue', 'Ta demande a bien été enregistrée.', 1),
    ('Examen du dossier', 'L’équipe Aviator Music vérifie les informations et les documents.', 2),
    ('Entretien', 'Un échange est organisé avec l’équipe pour mieux te connaître.', 3),
    ('Décision finale', 'Validation ou refus de la candidature.', 4)
) as seed(name, description, sort_order)
where not exists (select 1 from public.recruitment_steps);

create table if not exists public.ambassador_applications (
  id uuid primary key default gen_random_uuid(),
  tracking_code text not null unique
    check (tracking_code ~ '^AMB-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$'),
  last_name text not null check (char_length(btrim(last_name)) between 2 and 80),
  post_name text not null check (char_length(btrim(post_name)) between 2 and 80),
  first_name text not null check (char_length(btrim(first_name)) between 2 and 80),
  birth_date date not null,
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  email text not null check (char_length(email) <= 254 and position('@' in email) > 1),
  province text not null check (char_length(btrim(province)) between 2 and 80),
  city text not null check (char_length(btrim(city)) between 2 and 100),
  commune text not null check (char_length(btrim(commune)) between 2 and 100),
  physical_address text not null check (char_length(btrim(physical_address)) between 5 and 200),
  education_level text not null check (
    education_level in (
      'primaire',
      'secondaire',
      'diplome_etat',
      'graduat',
      'licence',
      'master',
      'doctorat',
      'autre'
    )
  ),
  motivation text not null check (char_length(btrim(motivation)) between 80 and 1200),
  charter_version text not null,
  charter_accepted_at timestamptz not null,
  privacy_accepted_at timestamptz not null,
  current_step_id uuid references public.recruitment_steps(id) on delete set null,
  status text not null default 'submitted' check (
    status in ('submitted', 'in_review', 'accepted', 'rejected', 'promoted')
  ),
  admin_notes text check (admin_notes is null or char_length(admin_notes) <= 2000),
  submission_ip_hash text,
  promoted_user_id uuid references public.profiles(id) on delete set null,
  promoted_at timestamptz,
  rejected_at timestamptz,
  documents_purged_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists ambassador_applications_status_idx
  on public.ambassador_applications (status, created_at desc);
create index if not exists ambassador_applications_step_idx
  on public.ambassador_applications (current_step_id);
create index if not exists ambassador_applications_created_at_idx
  on public.ambassador_applications (created_at desc);
create index if not exists ambassador_applications_submission_ip_idx
  on public.ambassador_applications (submission_ip_hash, created_at desc)
  where submission_ip_hash is not null;

-- Une seule candidature active (ou déjà promue) par e-mail et par numéro WhatsApp.
create unique index if not exists ambassador_applications_active_email_idx
  on public.ambassador_applications (lower(email))
  where status in ('submitted', 'in_review', 'accepted', 'promoted');

create unique index if not exists ambassador_applications_active_phone_idx
  on public.ambassador_applications (phone)
  where status in ('submitted', 'in_review', 'accepted', 'promoted');

create table if not exists public.application_documents (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.ambassador_applications(id) on delete cascade,
  document_type text not null check (
    document_type in ('elector_card_front', 'elector_card_back', 'passport_photo')
  ),
  cloudinary_public_id text not null,
  cloudinary_version integer not null default 1,
  cloudinary_format text not null,
  cloudinary_resource_type text not null default 'image',
  mime_type text,
  bytes integer not null check (bytes > 0),
  width integer,
  height integer,
  captured_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  constraint application_documents_unique_type unique (application_id, document_type)
);

create index if not exists application_documents_application_idx
  on public.application_documents (application_id);

create table if not exists public.seller_invites (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.ambassador_applications(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  email text not null,
  token_hash text not null unique check (char_length(token_hash) = 64),
  expires_at timestamptz not null,
  used_at timestamptz,
  revoked_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists seller_invites_application_idx
  on public.seller_invites (application_id, created_at desc);
create index if not exists seller_invites_user_idx
  on public.seller_invites (user_id, created_at desc);

drop trigger if exists recruitment_settings_touch_updated_at
  on public.recruitment_settings;
create trigger recruitment_settings_touch_updated_at
before update on public.recruitment_settings
for each row execute function public.touch_recruitment_updated_at();

drop trigger if exists recruitment_steps_touch_updated_at
  on public.recruitment_steps;
create trigger recruitment_steps_touch_updated_at
before update on public.recruitment_steps
for each row execute function public.touch_recruitment_updated_at();

drop trigger if exists ambassador_applications_touch_updated_at
  on public.ambassador_applications;
create trigger ambassador_applications_touch_updated_at
before update on public.ambassador_applications
for each row execute function public.touch_recruitment_updated_at();

-- RLS verrouillée : aucune lecture/écriture directe pour anon ou authenticated.
-- Toutes les opérations passent par les routes et actions serveur (service role).
do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'recruitment_settings',
    'recruitment_steps',
    'ambassador_applications',
    'application_documents',
    'seller_invites'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format(
      'revoke all on table public.%I from public, anon, authenticated',
      table_name
    );
    execute format('grant all on table public.%I to service_role', table_name);
  end loop;
end;
$$;

comment on table public.recruitment_settings is
  'Interrupteur global du recrutement des ambassadeurs (ligne unique id = 1).';
comment on table public.ambassador_applications is
  'Candidatures ambassadeurs Aviator Music. Aucun compte Auth créé avant promotion.';
comment on table public.seller_invites is
  'Invitations d’activation vendeur : seul le hash SHA-256 du jeton est stocké.';

-- TripOS initial schema (Supabase PostgreSQL)
-- Apply with Supabase CLI or the SQL editor in a disposable development project first.
-- This migration assumes Supabase's `auth` schema and `extensions` schema exist.

create extension if not exists pgcrypto with schema extensions;
create extension if not exists postgis with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create type public.share_platform as enum ('instagram', 'tiktok', 'youtube', 'other');
create type public.analysis_status as enum (
  'received', 'resolving', 'extracting', 'matching',
  'completed', 'partial', 'needs_input', 'failed'
);
create type public.candidate_status as enum ('pending', 'confirmed', 'rejected', 'needs_review');
create type public.confidence_level as enum ('high', 'medium', 'low');
create type public.trip_status as enum ('planning', 'upcoming', 'in_progress', 'completed', 'archived');

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  locale text not null default 'en',
  timezone text not null default 'UTC',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.sources (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  platform public.share_platform not null default 'other',
  source_url text,
  normalized_url text,
  shared_text text,
  source_hash text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  constraint sources_hash_per_user unique (user_id, source_hash)
  -- Media-only shares are supported; the API must validate that referenced assets belong to this user.
);
create index sources_user_created_idx on public.sources(user_id, created_at desc);

create table public.analysis_jobs (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_id uuid not null references public.sources(id) on delete cascade,
  idempotency_key text not null,
  status public.analysis_status not null default 'received',
  stage text,
  attempts integer not null default 0 check (attempts >= 0),
  error_code text,
  error_message text,
  provider_trace jsonb not null default '{}'::jsonb,
  requested_at timestamptz not null default timezone('utc', now()),
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default timezone('utc', now()),
  constraint analysis_job_idempotency unique (user_id, idempotency_key)
);
create index analysis_jobs_user_requested_idx on public.analysis_jobs(user_id, requested_at desc);
create index analysis_jobs_status_requested_idx on public.analysis_jobs(status, requested_at);

create table public.places (
  id uuid primary key default extensions.gen_random_uuid(),
  provider text not null,
  provider_place_id text not null,
  name text not null,
  category text not null default 'other',
  formatted_address text,
  locality text,
  region text,
  country text,
  country_code char(2),
  location extensions.geography(Point, 4326),
  website_url text,
  phone text,
  provider_rating numeric(3,2),
  provider_metadata jsonb not null default '{}'::jsonb,
  verified_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint places_provider_identity unique (provider, provider_place_id)
);
create index places_location_gist_idx on public.places using gist(location);
create index places_name_trgm_idx on public.places using gin (name extensions.gin_trgm_ops);

create table public.analysis_candidates (
  id uuid primary key default extensions.gen_random_uuid(),
  job_id uuid not null references public.analysis_jobs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  matched_place_id uuid references public.places(id) on delete set null,
  name text not null,
  category text not null default 'other',
  city text,
  country text,
  address text,
  confidence numeric(4,3) check (confidence between 0 and 1),
  confidence_level public.confidence_level not null default 'low',
  status public.candidate_status not null default 'pending',
  evidence jsonb not null default '[]'::jsonb,
  candidate_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);
create index candidates_job_idx on public.analysis_candidates(job_id, created_at);
create index candidates_user_idx on public.analysis_candidates(user_id, created_at desc);

create table public.collections (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  description text,
  cover_media_id uuid,
  is_favorite boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);
create index collections_user_updated_idx on public.collections(user_id, updated_at desc);

create table public.collection_places (
  id uuid primary key default extensions.gen_random_uuid(),
  collection_id uuid not null references public.collections(id) on delete cascade,
  place_id uuid not null references public.places(id) on delete restrict,
  note text,
  sort_order integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  constraint collection_place_once unique (collection_id, place_id)
);
create index collection_places_order_idx on public.collection_places(collection_id, sort_order);

create table public.trips (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  destination_city text,
  destination_country text,
  starts_on date,
  ends_on date,
  status public.trip_status not null default 'planning',
  cover_media_id uuid,
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint trip_date_order check (starts_on is null or ends_on is null or ends_on >= starts_on)
);
create index trips_user_dates_idx on public.trips(user_id, starts_on, ends_on);

create table public.trip_days (
  id uuid primary key default extensions.gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  day_number integer not null check (day_number > 0),
  day_date date,
  title text,
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  constraint trip_day_number_once unique (trip_id, day_number)
);

create table public.trip_places (
  id uuid primary key default extensions.gen_random_uuid(),
  trip_day_id uuid not null references public.trip_days(id) on delete cascade,
  place_id uuid not null references public.places(id) on delete restrict,
  sort_order integer not null default 0,
  planned_start_time time,
  planned_duration_minutes integer check (planned_duration_minutes is null or planned_duration_minutes > 0),
  note text,
  created_at timestamptz not null default timezone('utc', now()),
  constraint trip_day_place_once unique (trip_day_id, place_id)
);
create index trip_places_order_idx on public.trip_places(trip_day_id, sort_order);

create table public.media_assets (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_id uuid references public.sources(id) on delete set null,
  bucket text not null default 'tripos-private',
  object_key text not null,
  mime_type text not null,
  byte_size bigint check (byte_size is null or byte_size >= 0),
  sha256 text,
  created_at timestamptz not null default timezone('utc', now()),
  constraint media_object_once unique (bucket, object_key)
);
create index media_assets_user_idx on public.media_assets(user_id, created_at desc);

alter table public.collections
  add constraint collections_cover_media_fk foreign key (cover_media_id)
  references public.media_assets(id) on delete set null;
alter table public.trips
  add constraint trips_cover_media_fk foreign key (cover_media_id)
  references public.media_assets(id) on delete set null;

create table public.subscriptions (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'plus', 'group')),
  status text not null default 'active',
  billing_provider text,
  billing_customer_id text,
  billing_subscription_id text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- Updated-at triggers
create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger analysis_jobs_updated_at before update on public.analysis_jobs for each row execute function public.set_updated_at();
create trigger places_updated_at before update on public.places for each row execute function public.set_updated_at();
create trigger candidates_updated_at before update on public.analysis_candidates for each row execute function public.set_updated_at();
create trigger collections_updated_at before update on public.collections for each row execute function public.set_updated_at();
create trigger trips_updated_at before update on public.trips for each row execute function public.set_updated_at();
create trigger subscriptions_updated_at before update on public.subscriptions for each row execute function public.set_updated_at();

-- Automatically create a profile and free subscription after Auth signup.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name'))
  on conflict (id) do nothing;

  insert into public.subscriptions (user_id, plan, status)
  values (new.id, 'free', 'active')
  on conflict (user_id) do nothing;

  return new;
end;
$$;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Enable RLS on all user-facing tables.
alter table public.profiles enable row level security;
alter table public.sources enable row level security;
alter table public.analysis_jobs enable row level security;
alter table public.analysis_candidates enable row level security;
alter table public.places enable row level security;
alter table public.collections enable row level security;
alter table public.collection_places enable row level security;
alter table public.trips enable row level security;
alter table public.trip_days enable row level security;
alter table public.trip_places enable row level security;
alter table public.media_assets enable row level security;
alter table public.subscriptions enable row level security;

-- Profiles: owner only.
create policy profiles_select_own on public.profiles for select using (auth.uid() = id);
create policy profiles_update_own on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

-- Sources, jobs, candidates and media: owner can read; writes are performed by trusted API service role.
create policy sources_select_own on public.sources for select using (auth.uid() = user_id);
create policy jobs_select_own on public.analysis_jobs for select using (auth.uid() = user_id);
create policy candidates_select_own on public.analysis_candidates for select using (auth.uid() = user_id);
create policy media_select_own on public.media_assets for select using (auth.uid() = user_id);

-- Places are globally readable; only trusted backend/service role may insert or modify them.
create policy places_read_all on public.places for select using (true);

-- Collections: owner-only. The API must validate ownership before linking a global place.
create policy collections_select_own on public.collections for select using (auth.uid() = user_id);
create policy collections_insert_own on public.collections for insert with check (auth.uid() = user_id);
create policy collections_update_own on public.collections for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy collections_delete_own on public.collections for delete using (auth.uid() = user_id);

create policy collection_places_select_own on public.collection_places for select using (
  exists (select 1 from public.collections c where c.id = collection_id and c.user_id = auth.uid())
);
create policy collection_places_insert_own on public.collection_places for insert with check (
  exists (select 1 from public.collections c where c.id = collection_id and c.user_id = auth.uid())
);
create policy collection_places_update_own on public.collection_places for update using (
  exists (select 1 from public.collections c where c.id = collection_id and c.user_id = auth.uid())
) with check (
  exists (select 1 from public.collections c where c.id = collection_id and c.user_id = auth.uid())
);
create policy collection_places_delete_own on public.collection_places for delete using (
  exists (select 1 from public.collections c where c.id = collection_id and c.user_id = auth.uid())
);

-- Trips and child records: ownership is inherited from the parent trip.
create policy trips_select_own on public.trips for select using (auth.uid() = user_id);
create policy trips_insert_own on public.trips for insert with check (auth.uid() = user_id);
create policy trips_update_own on public.trips for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy trips_delete_own on public.trips for delete using (auth.uid() = user_id);

create policy trip_days_select_own on public.trip_days for select using (
  exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid())
);
create policy trip_days_insert_own on public.trip_days for insert with check (
  exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid())
);
create policy trip_days_update_own on public.trip_days for update using (
  exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid())
) with check (
  exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid())
);
create policy trip_days_delete_own on public.trip_days for delete using (
  exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid())
);

create policy trip_places_select_own on public.trip_places for select using (
  exists (
    select 1 from public.trip_days d join public.trips t on t.id = d.trip_id
    where d.id = trip_day_id and t.user_id = auth.uid()
  )
);
create policy trip_places_insert_own on public.trip_places for insert with check (
  exists (
    select 1 from public.trip_days d join public.trips t on t.id = d.trip_id
    where d.id = trip_day_id and t.user_id = auth.uid()
  )
);
create policy trip_places_update_own on public.trip_places for update using (
  exists (
    select 1 from public.trip_days d join public.trips t on t.id = d.trip_id
    where d.id = trip_day_id and t.user_id = auth.uid()
  )
) with check (
  exists (
    select 1 from public.trip_days d join public.trips t on t.id = d.trip_id
    where d.id = trip_day_id and t.user_id = auth.uid()
  )
);
create policy trip_places_delete_own on public.trip_places for delete using (
  exists (
    select 1 from public.trip_days d join public.trips t on t.id = d.trip_id
    where d.id = trip_day_id and t.user_id = auth.uid()
  )
);

create policy subscriptions_select_own on public.subscriptions for select using (auth.uid() = user_id);


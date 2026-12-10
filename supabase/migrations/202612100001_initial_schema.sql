create extension if not exists pgcrypto;

create type public.app_role as enum ('user', 'admin', 'main_admin');
create type public.account_status_value as enum ('active', 'suspended');
create type public.analysis_job_status as enum ('queued', 'running', 'completed', 'failed', 'cancelled');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role public.app_role not null default 'user',
  granted_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.account_status (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status public.account_status_value not null default 'active',
  reason text,
  changed_by uuid references auth.users(id),
  changed_at timestamptz not null default now()
);

create table public.datasets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  processed_from_dataset_id uuid references public.datasets(id) on delete set null,
  is_processed boolean not null default false,
  name text not null,
  original_filename text not null,
  storage_path text not null,
  file_size_bytes bigint not null check (file_size_bytes >= 0),
  row_count bigint,
  column_count integer,
  status text not null default 'uploaded',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.dataset_columns (
  id uuid primary key default gen_random_uuid(),
  dataset_id uuid not null references public.datasets(id) on delete cascade,
  name text not null,
  index integer not null check (index >= 0),
  inferred_type text,
  missing_count bigint not null default 0,
  unique_count bigint,
  unique (dataset_id, name)
);

create table public.analysis_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  dataset_id uuid references public.datasets(id) on delete set null,
  job_type text not null,
  status public.analysis_job_status not null default 'queued',
  parameters jsonb not null default '{}'::jsonb,
  error_message text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz
);

create table public.machine_learning_models (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  dataset_id uuid references public.datasets(id) on delete set null,
  name text not null,
  problem_type text not null check (problem_type in ('regression','classification','clustering')),
  algorithm text not null,
  artifact_path text,
  feature_schema jsonb not null default '[]'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.model_training_runs (
  id uuid primary key default gen_random_uuid(),
  model_id uuid not null references public.machine_learning_models(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  status public.analysis_job_status not null default 'queued',
  metrics jsonb not null default '{}'::jsonb,
  parameters jsonb not null default '{}'::jsonb,
  error_message text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table public.prediction_results (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  model_id uuid not null references public.machine_learning_models(id) on delete cascade,
  input_payload jsonb not null,
  predictions jsonb not null,
  created_at timestamptz not null default now()
);

create table public.visualizations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  dataset_id uuid references public.datasets(id) on delete set null,
  name text not null,
  chart_type text not null,
  configuration jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  dataset_id uuid references public.datasets(id) on delete set null,
  title text not null,
  storage_path text,
  status text not null default 'queued',
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  body text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id),
  action text not null,
  target_type text,
  target_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.application_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

create index datasets_owner_created_idx on public.datasets(owner_id, created_at desc);
create index analysis_jobs_owner_status_idx on public.analysis_jobs(owner_id, status);
create index models_owner_created_idx on public.machine_learning_models(owner_id, created_at desc);
create index notifications_recipient_idx on public.notifications(recipient_id, created_at desc);

create or replace function public.has_role(required public.app_role)
returns boolean language sql security definer set search_path = public as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid()
      and role = required
  ) or exists (
    select 1 from public.user_roles
    where user_id = auth.uid()
      and role = 'main_admin'
  );
$$;

create or replace function public.is_suspended()
returns boolean language sql security definer set search_path = public as $$
  select exists (
    select 1 from public.account_status
    where user_id = auth.uid()
      and status = 'suspended'
  );
$$;

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.account_status enable row level security;
alter table public.datasets enable row level security;
alter table public.dataset_columns enable row level security;
alter table public.analysis_jobs enable row level security;
alter table public.machine_learning_models enable row level security;
alter table public.model_training_runs enable row level security;
alter table public.prediction_results enable row level security;
alter table public.visualizations enable row level security;
alter table public.reports enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;
alter table public.application_settings enable row level security;

create policy profiles_self on public.profiles for all
  using (id = auth.uid()) with check (id = auth.uid());

create policy roles_read_own on public.user_roles for select
  using (user_id = auth.uid() or public.has_role('admin'));

create policy status_read_own on public.account_status for select
  using (user_id = auth.uid() or public.has_role('admin'));

create policy datasets_owner on public.datasets for all
  using (owner_id = auth.uid() and not public.is_suspended())
  with check (owner_id = auth.uid() and not public.is_suspended());

create policy dataset_columns_owner on public.dataset_columns for all
  using (exists (select 1 from public.datasets d where d.id = dataset_id and d.owner_id = auth.uid()))
  with check (exists (select 1 from public.datasets d where d.id = dataset_id and d.owner_id = auth.uid()));

create policy jobs_owner on public.analysis_jobs for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy models_owner on public.machine_learning_models for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy training_owner on public.model_training_runs for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy predictions_owner on public.prediction_results for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy visualizations_owner on public.visualizations for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy reports_owner on public.reports for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy notifications_owner on public.notifications for all
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());

create policy audit_admin_read on public.audit_logs for select
  using (public.has_role('admin'));
create policy settings_admin_read on public.application_settings for select
  using (public.has_role('admin'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('predicta-datasets', 'predicta-datasets', false, 26214400, array['text/csv','application/vnd.ms-excel'])
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('predicta-reports', 'predicta-reports', false, 52428800, array['application/pdf','text/csv','application/json'])
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('predicta-models', 'predicta-models', false, 104857600, array['application/octet-stream'])
on conflict (id) do nothing;

create policy "dataset objects are owner read and write"
on storage.objects for all
using (
  bucket_id = 'predicta-datasets'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'predicta-datasets'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "report objects are owner read and write"
on storage.objects for all
using (
  bucket_id = 'predicta-reports'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'predicta-reports'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "model objects are owner read and write"
on storage.objects for all
using (
  bucket_id = 'predicta-models'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'predicta-models'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do update set email = excluded.email;
  insert into public.user_roles (user_id, role)
  values (new.id, 'user')
  on conflict (user_id) do nothing;
  insert into public.account_status (user_id, status)
  values (new.id, 'active')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_auth_user();

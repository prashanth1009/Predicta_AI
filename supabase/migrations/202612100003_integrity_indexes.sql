create unique index if not exists user_roles_single_main_admin_idx
  on public.user_roles (role)
  where role = 'main_admin';

create index if not exists visualizations_owner_created_idx
  on public.visualizations (owner_id, created_at desc);

create index if not exists reports_owner_created_idx
  on public.reports (owner_id, created_at desc);

create index if not exists training_runs_model_created_idx
  on public.model_training_runs (model_id, created_at desc);

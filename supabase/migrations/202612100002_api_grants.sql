grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on table
  public.profiles,
  public.user_roles,
  public.account_status,
  public.datasets,
  public.dataset_columns,
  public.analysis_jobs,
  public.machine_learning_models,
  public.model_training_runs,
  public.prediction_results,
  public.visualizations,
  public.reports,
  public.notifications,
  public.application_settings
to authenticated, service_role;

grant select on table public.profiles to anon;
grant select on table public.application_settings to anon;

grant select, insert on table public.audit_logs to authenticated, service_role;
grant select, insert, update, delete on table public.audit_logs to service_role;

grant usage, select on all sequences in schema public to authenticated, service_role;
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated, service_role;

alter table public.reports
  add column if not exists started_at timestamptz,
  add column if not exists completed_at timestamptz,
  add column if not exists error_message text,
  add column if not exists attempts integer not null default 0;

create or replace function public.claim_report_jobs(batch_size integer default 5)
returns setof public.reports
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.reports
  set status = 'failed',
      completed_at = now(),
      error_message = 'Report worker retry limit exceeded'
  where status = 'running'
    and started_at < now() - interval '30 minutes'
    and attempts >= 3;

  return query
  with queued as (
    select id
    from public.reports
    where attempts < 3
      and (
        status = 'queued'
        or (status = 'running' and started_at < now() - interval '30 minutes')
      )
    order by created_at
    limit greatest(1, least(batch_size, 50))
    for update skip locked
  )
  update public.reports as report
  set status = 'running',
      started_at = now(),
      attempts = report.attempts + 1,
      error_message = null
  from queued
  where report.id = queued.id
  returning report.*;
end;
$$;

revoke all on function public.claim_report_jobs(integer) from public, anon, authenticated;
grant execute on function public.claim_report_jobs(integer) to service_role;

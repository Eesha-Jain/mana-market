-- Only the server service role may run jobs on behalf of users.
create or replace function public.server_claim_lookup_job(p_upc_cooldown_ms integer default 10000)
returns setof public.lookup_jobs
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_job public.lookup_jobs%rowtype;
begin
  for v_user in
    select j.user_id from public.lookup_jobs j
    left join public.lookup_worker_state s on s.user_id = j.user_id
    where (j.status = 'queued' and j.next_attempt_at <= now())
       or (j.status = 'running' and j.lease_expires_at < now())
    group by j.user_id, s.paused
    having not coalesce(s.paused, false)
    order by max(j.priority) desc, min(j.requested_at)
  loop
    perform set_config('request.jwt.claim.sub', v_user::text, true);
    select * into v_job from public.claim_next_lookup_job(120, p_upc_cooldown_ms) limit 1;
    if found then
      return next v_job;
      return;
    end if;
  end loop;
end;
$$;

create or replace function public.server_finish_lookup_job(
  p_job_id uuid, p_lease_token uuid, p_status text, p_result jsonb,
  p_catalog jsonb, p_error jsonb, p_provider_timings jsonb, p_provider_cooldown_ms integer
) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_user uuid;
begin
  select user_id into v_user from public.lookup_jobs
  where id = p_job_id and status = 'running' and lease_token = p_lease_token;
  if v_user is null then return false; end if;
  perform set_config('request.jwt.claim.sub', v_user::text, true);
  return public.finish_lookup_job(p_job_id, p_lease_token, p_status, p_result,
    p_catalog, p_error, p_provider_timings, p_provider_cooldown_ms);
end;
$$;

revoke all on function public.server_claim_lookup_job(integer) from public, anon, authenticated;
revoke all on function public.server_finish_lookup_job(uuid, uuid, text, jsonb, jsonb, jsonb, jsonb, integer) from public, anon, authenticated;
grant execute on function public.server_claim_lookup_job(integer) to service_role;
grant execute on function public.server_finish_lookup_job(uuid, uuid, text, jsonb, jsonb, jsonb, jsonb, integer) to service_role;

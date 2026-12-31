create table if not exists public.lookup_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  user_item_id uuid not null references public.user_items (id) on delete cascade,
  status text not null default 'queued'
    check (status in ('queued', 'running', 'found', 'ambiguous', 'not_found', 'unavailable', 'cancelled')),
  priority integer not null default 0,
  requested_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  next_attempt_at timestamptz not null default now(),
  attempt_count integer not null default 0,
  lease_token uuid,
  lease_expires_at timestamptz,
  query_snapshot text not null,
  upc_snapshot text,
  sku_snapshot text,
  force_refresh boolean not null default false,
  result jsonb,
  last_error jsonb,
  provider_timings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_items
  add column if not exists lookup_candidates jsonb not null default '[]'::jsonb;

create unique index if not exists lookup_jobs_one_active_per_item
  on public.lookup_jobs (user_item_id)
  where status in ('queued', 'running');

create index if not exists lookup_jobs_claim_order_idx
  on public.lookup_jobs (user_id, priority desc, requested_at asc)
  where status = 'queued';

create index if not exists lookup_jobs_item_history_idx
  on public.lookup_jobs (user_item_id, created_at desc);

create table if not exists public.lookup_worker_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  paused boolean not null default false,
  next_claim_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.lookup_worker_state enable row level security;
drop policy if exists "Users can view own lookup worker state" on public.lookup_worker_state;
create policy "Users can view own lookup worker state"
  on public.lookup_worker_state for select to authenticated
  using (auth.uid() = user_id);

create table if not exists public.lookup_provider_state (
  provider text primary key,
  next_request_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.lookup_provider_state enable row level security;

alter table public.lookup_jobs enable row level security;

drop policy if exists "Users can view own lookup jobs" on public.lookup_jobs;
create policy "Users can view own lookup jobs"
  on public.lookup_jobs for select to authenticated
  using (auth.uid() = user_id);

create or replace function public.enqueue_lookup_jobs(
  p_user_item_ids uuid[],
  p_force boolean default false,
  p_priority integer default 0,
  p_query_overrides jsonb default '{}'::jsonb
)
returns setof public.lookup_jobs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_item public.user_items%rowtype;
  v_job public.lookup_jobs%rowtype;
  v_item_id uuid;
  v_ordinal bigint;
  v_base_priority integer;
begin
  if v_user_id is null then
    raise exception 'Unauthorized';
  end if;

  select coalesce(max(priority), 0) into v_base_priority
  from public.lookup_jobs
  where user_id = v_user_id and status = 'queued';

  for v_item_id, v_ordinal in
    select ui.id, ids.ordinality
    from unnest(coalesce(p_user_item_ids, '{}'::uuid[])) with ordinality as ids(id, ordinality)
    join public.user_items ui on ui.id = ids.id and ui.user_id = v_user_id
  loop
    select * into v_item from public.user_items where id = v_item_id and user_id = v_user_id;
    if not found then
      continue;
    end if;

    if p_force then
      update public.lookup_jobs
      set status = 'cancelled', finished_at = now(), updated_at = now(),
          last_error = jsonb_build_object('reason', 'superseded by a newer user request')
      where user_item_id = v_item.id and user_id = v_user_id
        and status in ('queued', 'running');
    elsif v_item.lookup_status not in ('idle', 'searching') then
      continue;
    end if;

    if p_query_overrides ? v_item.id::text then
      update public.user_items
      set query = p_query_overrides->>v_item.id::text, updated_at = now()
      where id = v_item.id and user_id = v_user_id;
      select * into v_item from public.user_items where id = v_item.id and user_id = v_user_id;
    end if;

    select * into v_job
    from public.lookup_jobs
    where user_item_id = v_item.id and user_id = v_user_id and status = 'queued'
    order by requested_at desc
    limit 1;

    if found and not p_force then
      if p_priority > 0 then
        update public.lookup_jobs
        set priority = v_base_priority + p_priority + cardinality(p_user_item_ids) - v_ordinal + 1,
            requested_at = now() + (v_ordinal * interval '1 millisecond'),
            updated_at = now()
        where id = v_job.id
        returning * into v_job;
      end if;
      return next v_job;
      continue;
    end if;

    if not p_force and exists (
      select 1 from public.lookup_jobs
      where user_item_id = v_item.id and user_id = v_user_id and status = 'running'
    ) then
      continue;
    end if;

    insert into public.lookup_jobs (
      user_id, user_item_id, status, priority, requested_at,
      query_snapshot, upc_snapshot, sku_snapshot, force_refresh
    ) values (
      v_user_id, v_item.id, 'queued',
      case when p_priority > 0
        then v_base_priority + p_priority + cardinality(p_user_item_ids) - v_ordinal + 1
        else 0 end,
      now() + (v_ordinal * interval '1 millisecond'),
      v_item.query, v_item.original_upc, v_item.original_sku, p_force
    ) returning * into v_job;

    update public.user_items
    set lookup_status = 'idle', updated_at = now()
    where id = v_item.id and user_id = v_user_id;

    return next v_job;
  end loop;
end;
$$;

create or replace function public.claim_next_lookup_job(
  p_lease_seconds integer default 90,
  p_upc_cooldown_ms integer default 10000
)
returns setof public.lookup_jobs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_job public.lookup_jobs%rowtype;
  v_next_claim_at timestamptz;
  v_paused boolean;
begin
  if v_user_id is null then
    raise exception 'Unauthorized';
  end if;

  -- Serialize claims across tabs for one user so the app remains a single worker.
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));
  -- Serialize the UPC quota check across all users sharing the configured key.
  perform pg_advisory_xact_lock(hashtextextended('lookup-provider-schedule', 0));

  -- Recover expired claims before selecting the next job.
  with exhausted as (
    update public.lookup_jobs
    set status = 'unavailable', finished_at = now(), lease_token = null,
        lease_expires_at = null, updated_at = now(),
        last_error = jsonb_build_object('reason', 'worker lease expired too many times')
    where user_id = v_user_id and status = 'running'
      and lease_expires_at < now() and attempt_count >= 5
    returning user_item_id
  )
  update public.user_items ui
  set lookup_status = 'unavailable', updated_at = now()
  from exhausted
  where ui.id = exhausted.user_item_id and ui.user_id = v_user_id;

  with recovered as (
    update public.lookup_jobs
    set status = 'queued', lease_token = null, lease_expires_at = null,
        started_at = null, updated_at = now(),
        last_error = jsonb_build_object('reason', 'worker lease expired')
    where user_id = v_user_id and status = 'running'
      and lease_expires_at < now() and attempt_count < 5
    returning user_item_id
  )
  update public.user_items ui
  set lookup_status = 'idle', updated_at = now()
  from recovered
  where ui.id = recovered.user_item_id and ui.user_id = v_user_id;

  if exists (
    select 1 from public.lookup_jobs
    where user_id = v_user_id and status = 'running' and lease_expires_at >= now()
  ) then
    return;
  end if;

  select next_claim_at, paused into v_next_claim_at, v_paused
  from public.lookup_worker_state where user_id = v_user_id;
  if coalesce(v_paused, false) then
    return;
  end if;
  if v_next_claim_at is not null and v_next_claim_at > now() then
    return;
  end if;

  select * into v_job
  from public.lookup_jobs
  where user_id = v_user_id and status = 'queued' and next_attempt_at <= now()
    and (
      upc_snapshot is null or not exists (
        select 1 from public.lookup_provider_state provider
        where provider.provider = 'upcitemdb' and provider.next_request_at > now()
      )
    )
  order by priority desc, requested_at asc, id asc
  limit 1
  for update skip locked;

  if not found then
    return;
  end if;

  if v_job.upc_snapshot is not null then
    insert into public.lookup_provider_state (provider, next_request_at, updated_at)
    values (
      'upcitemdb',
      now() + make_interval(secs => greatest(0, least(p_upc_cooldown_ms, 60_000)) / 1000.0),
      now()
    )
    on conflict (provider) do update set
      next_request_at = excluded.next_request_at,
      updated_at = now();
  end if;

  update public.lookup_jobs
  set status = 'running', started_at = now(), attempt_count = attempt_count + 1,
      lease_token = gen_random_uuid(),
      lease_expires_at = now() + make_interval(secs => greatest(30, least(p_lease_seconds, 300))),
      updated_at = now()
  where id = v_job.id
  returning * into v_job;

  update public.user_items
  set lookup_status = 'searching', updated_at = now()
  where id = v_job.user_item_id and user_id = v_user_id;

  return next v_job;
end;
$$;

create or replace function public.finish_lookup_job(
  p_job_id uuid,
  p_lease_token uuid,
  p_status text,
  p_result jsonb default null,
  p_catalog jsonb default null,
  p_error jsonb default null,
  p_provider_timings jsonb default '{}'::jsonb,
  p_provider_cooldown_ms integer default 0
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_job public.lookup_jobs%rowtype;
  v_catalog_id uuid;
begin
  if v_user_id is null then
    raise exception 'Unauthorized';
  end if;
  if p_status not in ('found', 'ambiguous', 'not_found', 'unavailable') then
    raise exception 'Invalid lookup status';
  end if;
  if p_status = 'found' and p_catalog is null then
    raise exception 'Found lookup requires catalog data';
  end if;

  select * into v_job
  from public.lookup_jobs
  where id = p_job_id and user_id = v_user_id
    and status = 'running' and lease_token = p_lease_token
    and lease_expires_at >= now()
    and query_snapshot = (
      select ui.query from public.user_items ui
      where ui.id = public.lookup_jobs.user_item_id and ui.user_id = v_user_id
    )
    and upc_snapshot is not distinct from (
      select ui.original_upc from public.user_items ui
      where ui.id = public.lookup_jobs.user_item_id and ui.user_id = v_user_id
    )
    and sku_snapshot is not distinct from (
      select ui.original_sku from public.user_items ui
      where ui.id = public.lookup_jobs.user_item_id and ui.user_id = v_user_id
    )
  for update;
  if not found then
    return false;
  end if;

  if p_status = 'found' and p_catalog is not null then
    if nullif(p_catalog->>'upc', '') is not null then
      insert into public.items (upc, asin, title, description, default_category, catalog_snapshot, last_fetched_at, updated_at)
      values (
        nullif(p_catalog->>'upc', ''), nullif(p_catalog->>'asin', ''),
        p_catalog->>'title', coalesce(p_catalog->>'description', ''),
        nullif(p_catalog->>'defaultCategory', ''), coalesce(p_catalog->'catalogSnapshot', '{}'::jsonb), now(), now()
      )
      on conflict (upc) do update set
        asin = excluded.asin, title = excluded.title, description = excluded.description,
        default_category = excluded.default_category, catalog_snapshot = excluded.catalog_snapshot,
        last_fetched_at = now(), updated_at = now()
      returning id into v_catalog_id;
    else
      insert into public.items (upc, asin, title, description, default_category, catalog_snapshot, last_fetched_at, updated_at)
      values (
        null, nullif(p_catalog->>'asin', ''), p_catalog->>'title',
        coalesce(p_catalog->>'description', ''), nullif(p_catalog->>'defaultCategory', ''),
        coalesce(p_catalog->'catalogSnapshot', '{}'::jsonb), now(), now()
      ) returning id into v_catalog_id;
    end if;
  end if;

  update public.lookup_jobs
  set status = p_status, result = p_result, last_error = p_error,
      provider_timings = coalesce(p_provider_timings, '{}'::jsonb),
      finished_at = now(), lease_token = null, lease_expires_at = null,
      updated_at = now()
  where id = v_job.id;

  if p_status = 'found' and v_catalog_id is not null then
    update public.user_items
    set item_id = v_catalog_id, lookup_status = 'found', lookup_candidates = '[]'::jsonb,
        updated_at = now()
    where id = v_job.user_item_id and user_id = v_user_id;
  else
    update public.user_items
    set lookup_status = p_status,
        lookup_candidates = case when p_status = 'ambiguous'
          then coalesce(p_result->'results', '[]'::jsonb) else '[]'::jsonb end,
        updated_at = now()
    where id = v_job.user_item_id and user_id = v_user_id;
  end if;

  insert into public.lookup_worker_state (user_id, next_claim_at, updated_at)
  values (
    v_user_id,
    now() + make_interval(secs => greatest(0, least(p_provider_cooldown_ms, 60_000)) / 1000.0),
    now()
  )
  on conflict (user_id) do update set
    next_claim_at = excluded.next_claim_at,
    updated_at = now();

  return true;
end;
$$;

create or replace function public.set_lookup_queue_paused(p_paused boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Unauthorized';
  end if;
  insert into public.lookup_worker_state (user_id, paused, updated_at)
  values (v_user_id, p_paused, now())
  on conflict (user_id) do update set paused = excluded.paused, updated_at = now();
end;
$$;

create or replace function public.cancel_lookup_jobs_for_item(
  p_user_item_id uuid,
  p_reason text default 'superseded by a user-selected match'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Unauthorized';
  end if;
  update public.lookup_jobs
  set status = 'cancelled', finished_at = now(), updated_at = now(),
      last_error = jsonb_build_object('reason', p_reason)
  where user_id = v_user_id and user_item_id = p_user_item_id
    and status in ('queued', 'running');
  update public.user_items
  set lookup_status = 'idle', lookup_candidates = '[]'::jsonb, updated_at = now()
  where user_id = v_user_id and id = p_user_item_id;
end;
$$;

create or replace function public.enqueue_lookup_after_user_item_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.lookup_status = 'idle' and new.item_id is not null then
    update public.user_items set lookup_status = 'found' where id = new.id;
  elsif new.lookup_status = 'idle' then
    insert into public.lookup_jobs (
      user_id, user_item_id, query_snapshot, upc_snapshot, sku_snapshot
    ) values (
      new.user_id, new.id, new.query, new.original_upc, new.original_sku
    ) on conflict (user_item_id) where status in ('queued', 'running') do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists enqueue_lookup_after_user_item_insert on public.user_items;
create trigger enqueue_lookup_after_user_item_insert
  after insert on public.user_items
  for each row execute function public.enqueue_lookup_after_user_item_insert();

-- Migrate interrupted and queued lookups into the durable queue.
update public.user_items set lookup_status = 'idle', updated_at = now()
where lookup_status = 'searching';

update public.user_items set lookup_status = 'found', updated_at = now()
where lookup_status = 'idle' and item_id is not null;

insert into public.lookup_jobs (user_id, user_item_id, query_snapshot, upc_snapshot, sku_snapshot)
select ui.user_id, ui.id, ui.query, ui.original_upc, ui.original_sku
from public.user_items ui
where ui.lookup_status = 'idle' and ui.item_id is null
  and not exists (
    select 1 from public.lookup_jobs job
    where job.user_item_id = ui.id and job.status in ('queued', 'running')
  );

revoke all on public.lookup_jobs from anon, authenticated;
grant select on public.lookup_jobs to authenticated;
revoke all on public.lookup_worker_state from anon, authenticated;
grant select on public.lookup_worker_state to authenticated;
revoke all on public.lookup_provider_state from anon, authenticated;

revoke all on function public.enqueue_lookup_jobs(uuid[], boolean, integer, jsonb) from public, anon;
revoke all on function public.claim_next_lookup_job(integer, integer) from public, anon;
revoke all on function public.finish_lookup_job(uuid, uuid, text, jsonb, jsonb, jsonb, jsonb, integer) from public, anon;
revoke all on function public.set_lookup_queue_paused(boolean) from public, anon;
revoke all on function public.cancel_lookup_jobs_for_item(uuid, text) from public, anon;
grant execute on function public.enqueue_lookup_jobs(uuid[], boolean, integer, jsonb) to authenticated;
grant execute on function public.claim_next_lookup_job(integer, integer) to authenticated;
grant execute on function public.finish_lookup_job(uuid, uuid, text, jsonb, jsonb, jsonb, jsonb, integer) to authenticated;
grant execute on function public.set_lookup_queue_paused(boolean) to authenticated;
grant execute on function public.cancel_lookup_jobs_for_item(uuid, text) to authenticated;

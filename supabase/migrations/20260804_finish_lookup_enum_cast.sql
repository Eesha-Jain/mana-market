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
    set lookup_status = p_status::public.lookup_status,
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

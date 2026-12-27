-- A minimal, public read model for Mana Market. Private inventory stays in
-- user_items; this table contains only fields intended for public display.
create table if not exists public.marketplace_public_listings (
  item_id uuid primary key references public.user_items (id) on delete cascade,
  seller_id uuid not null references auth.users (id) on delete cascade,
  seller_name text not null,
  title text not null,
  description text not null default '',
  category text,
  condition text,
  quantity integer not null default 1,
  price numeric(12, 2) not null,
  market_price numeric(12, 2),
  image_urls text[] not null default '{}',
  status text not null default 'active' check (status in ('active', 'sold', 'removed')),
  published_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists marketplace_public_listings_active_idx
  on public.marketplace_public_listings (published_at desc)
  where status = 'active';
create index if not exists marketplace_public_listings_seller_idx
  on public.marketplace_public_listings (seller_id, published_at desc)
  where status = 'active';

alter table public.marketplace_public_listings enable row level security;
revoke all on public.marketplace_public_listings from anon, authenticated;
grant select on public.marketplace_public_listings to anon, authenticated;

drop policy if exists "Anyone can read active Mana Market listings"
  on public.marketplace_public_listings;
create policy "Anyone can read active Mana Market listings"
  on public.marketplace_public_listings
  for select
  to anon, authenticated
  using (status = 'active');

-- Refreshes the public projection only when the user explicitly lists an item
-- on Mana Market. The SECURITY DEFINER function is not callable by API roles;
-- it is reached only from owner-controlled table triggers.
create or replace function public.sync_mana_market_public_listing(p_item_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_item public.user_items%rowtype;
  v_title text;
  v_description text;
  v_category text;
  v_market_price numeric(12, 2);
  v_image_urls text[];
  v_seller_name text;
  v_snapshot jsonb := '{}'::jsonb;
  v_market_price_text text;
begin
  select * into v_user_item
  from public.user_items
  where id = p_item_id;

  if not found then
    delete from public.marketplace_public_listings where item_id = p_item_id;
    return;
  end if;

  if v_user_item.workflow_status <> 'listed'
     or coalesce(v_user_item.marketplace_listings #>> '{mana_market,status}', '') <> 'active' then
    delete from public.marketplace_public_listings where item_id = p_item_id;
    return;
  end if;

  select
    i.title,
    i.description,
    i.default_category,
    coalesce(i.catalog_snapshot, '{}'::jsonb)
  into v_title, v_description, v_category, v_snapshot
  from public.items i
  where i.id = v_user_item.item_id;

  select coalesce(nullif(btrim(p.name), ''), 'Mana Market seller')
  into v_seller_name
  from public.profiles p
  where p.id = v_user_item.user_id;
  v_seller_name := coalesce(v_seller_name, 'Mana Market seller');

  v_title := coalesce(nullif(btrim(v_user_item.custom_title), ''), nullif(btrim(v_title), ''), v_user_item.query);
  v_description := coalesce(nullif(btrim(v_user_item.custom_description), ''), v_description, '');
  v_category := coalesce(nullif(btrim(v_user_item.category), ''), v_category);

  v_market_price_text := coalesce(
    nullif(v_snapshot ->> 'marketPrice', ''),
    nullif(v_snapshot ->> 'amazonPrice', ''),
    nullif(v_snapshot ->> 'upcPrice', '')
  );
  if v_market_price_text ~ '^[0-9]+(\.[0-9]+)?$' then
    v_market_price := v_market_price_text::numeric(12, 2);
  else
    v_market_price := null;
  end if;

  if coalesce(cardinality(v_user_item.image_urls), 0) > 0 then
    v_image_urls := v_user_item.image_urls;
  elsif jsonb_typeof(v_snapshot -> 'imageUrls') = 'array' then
    select coalesce(array_agg(value), '{}'::text[])
    into v_image_urls
    from jsonb_array_elements_text(v_snapshot -> 'imageUrls') as image(value);
  else
    v_image_urls := '{}'::text[];
  end if;

  insert into public.marketplace_public_listings (
    item_id, seller_id, seller_name, title, description, category,
    condition, quantity, price, market_price, image_urls, status, updated_at
  ) values (
    v_user_item.id, v_user_item.user_id, v_seller_name, v_title, v_description,
    v_category, v_user_item.condition, v_user_item.quantity, v_user_item.price,
    v_market_price, coalesce(v_image_urls, '{}'::text[]), 'active', now()
  )
  on conflict (item_id) do update set
    seller_id = excluded.seller_id,
    seller_name = excluded.seller_name,
    title = excluded.title,
    description = excluded.description,
    category = excluded.category,
    condition = excluded.condition,
    quantity = excluded.quantity,
    price = excluded.price,
    market_price = excluded.market_price,
    image_urls = excluded.image_urls,
    status = 'active',
    updated_at = now();
end;
$$;

revoke all on function public.sync_mana_market_public_listing(uuid) from public, anon, authenticated;

create or replace function public.sync_mana_market_user_item_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.marketplace_public_listings where item_id = old.id;
    return old;
  end if;
  perform public.sync_mana_market_public_listing(new.id);
  return new;
end;
$$;

drop trigger if exists sync_mana_market_user_item on public.user_items;
create trigger sync_mana_market_user_item
  after insert or update or delete on public.user_items
  for each row execute function public.sync_mana_market_user_item_trigger();

create or replace function public.sync_mana_market_catalog_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item_id uuid;
begin
  for v_item_id in
    select ui.id from public.user_items ui where ui.item_id = new.id
  loop
    perform public.sync_mana_market_public_listing(v_item_id);
  end loop;
  return new;
end;
$$;

drop trigger if exists sync_mana_market_catalog_item on public.items;
create trigger sync_mana_market_catalog_item
  after update of title, description, default_category, catalog_snapshot on public.items
  for each row execute function public.sync_mana_market_catalog_trigger();

create or replace function public.sync_mana_market_profile_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.marketplace_public_listings
  set seller_name = coalesce(nullif(btrim(new.name), ''), 'Mana Market seller'),
      updated_at = now()
  where seller_id = new.id and status = 'active';
  return new;
end;
$$;

drop trigger if exists sync_mana_market_profile on public.profiles;
create trigger sync_mana_market_profile
  after update of name on public.profiles
  for each row execute function public.sync_mana_market_profile_trigger();

revoke all on function public.sync_mana_market_user_item_trigger() from public, anon, authenticated;
revoke all on function public.sync_mana_market_catalog_trigger() from public, anon, authenticated;
revoke all on function public.sync_mana_market_profile_trigger() from public, anon, authenticated;

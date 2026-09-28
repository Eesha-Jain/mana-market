create extension if not exists pgcrypto;

alter table public.items add column if not exists image_back_url text;
alter table public.items add column if not exists scryfall_id text;
alter table public.items add column if not exists mana_cost text;
alter table public.items add column if not exists oracle_text text;
alter table public.items add column if not exists collector_number text;
alter table public.items add column if not exists rarity text;
alter table public.items add column if not exists artist text;

create index if not exists items_sku_idx on public.items (sku);
create index if not exists items_title_idx on public.items (title);
create index if not exists items_scryfall_id_idx on public.items (scryfall_id);
create index if not exists seller_items_seller_id_idx on public.seller_items (seller_id);
create index if not exists seller_items_item_id_idx on public.seller_items (item_id);

create table if not exists public.seller_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  location text,
  bio text,
  avatar_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.item_sources (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items (id) on delete cascade,
  provider text not null,
  source_url text,
  source_label text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.seller_profiles enable row level security;
alter table public.item_sources enable row level security;
alter table public.items enable row level security;
alter table public.seller_items enable row level security;
alter table public.seller_reviews enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'items' and policyname = 'items are readable'
  ) then
    create policy "items are readable"
    on public.items
    for select
    using (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'items' and policyname = 'authenticated users can insert items'
  ) then
    create policy "authenticated users can insert items"
    on public.items
    for insert
    to authenticated
    with check (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'seller_items' and policyname = 'seller items are publicly readable'
  ) then
    create policy "seller items are publicly readable"
    on public.seller_items
    for select
    using (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'seller_items' and policyname = 'seller items are writable by owner'
  ) then
    create policy "seller items are writable by owner"
    on public.seller_items
    for all
    to authenticated
    using (auth.uid() = seller_id)
    with check (auth.uid() = seller_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'seller_reviews' and policyname = 'seller reviews are readable'
  ) then
    create policy "seller reviews are readable"
    on public.seller_reviews
    for select
    using (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'seller_profiles' and policyname = 'seller profiles are readable'
  ) then
    create policy "seller profiles are readable"
    on public.seller_profiles
    for select
    using (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'seller_profiles' and policyname = 'seller profiles are writable by owner'
  ) then
    create policy "seller profiles are writable by owner"
    on public.seller_profiles
    for all
    using (auth.uid() = id)
    with check (auth.uid() = id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'item_sources' and policyname = 'item sources are readable'
  ) then
    create policy "item sources are readable"
    on public.item_sources
    for select
    using (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'item_sources' and policyname = 'item sources are writable by authenticated users'
  ) then
    create policy "item sources are writable by authenticated users"
    on public.item_sources
    for insert
    to authenticated
    with check (auth.uid() = created_by or created_by is null);
  end if;
end $$;
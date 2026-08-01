-- Sync columns the app already expects + item tags + marketplace public view.
-- Safe to re-run (IF NOT EXISTS / IF EXISTS / CREATE OR REPLACE guards).
-- Does NOT drop tables or delete inventory data.

-- ─── Marketplace connections public view (no OAuth secrets) ──────────────────
-- Fixes: Could not find the table 'public.marketplace_connections_public'
create or replace view public.marketplace_connections_public
with (security_invoker = true) as
  select
    id,
    user_id,
    platform,
    token_expires_at,
    account_label,
    scopes,
    is_healthy,
    metadata,
    connected_at,
    updated_at
  from public.marketplace_connections;

grant select on public.marketplace_connections_public to authenticated;

-- Token read/write stays server-only; users may only delete their own row.
drop policy if exists "Users can manage own marketplace connections" on public.marketplace_connections;
drop policy if exists "Users can delete own marketplace connections" on public.marketplace_connections;

create policy "Users can delete own marketplace connections"
  on public.marketplace_connections for delete
  using (auth.uid() = user_id);

-- ─── user_settings columns ───────────────────────────────────────────────────
alter table public.user_settings
  add column if not exists default_category text;

alter table public.user_settings
  add column if not exists ebay_location text,
  add column if not exists ebay_postal_code text,
  add column if not exists ebay_shipping_profile text,
  add column if not exists ebay_return_profile text,
  add column if not exists ebay_payment_profile text;

alter table public.user_settings
  add column if not exists title_template text;

-- ─── user_items columns ──────────────────────────────────────────────────────
alter table public.user_items
  add column if not exists image_urls text[] not null default '{}';

alter table public.user_items
  add column if not exists original_input text;

-- Backfill from legacy single-image column, then drop it
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'user_items'
      and column_name = 'image_url'
  ) then
    update public.user_items
    set image_urls = array[image_url]
    where image_url is not null
      and image_url <> ''
      and (image_urls is null or cardinality(image_urls) = 0);

    alter table public.user_items drop column image_url;
  end if;
end $$;

-- eBay preference enum value (no-op if already present)
do $$
begin
  alter type public.market_price_preference add value if not exists 'ebay';
exception
  when duplicate_object then null;
end $$;

-- ─── Item tags (multi-select groups) ─────────────────────────────────────────
create table if not exists public.item_tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  color text,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create index if not exists item_tags_user_idx
  on public.item_tags (user_id, name);

alter table public.item_tags enable row level security;

drop policy if exists "Users can view own item_tags" on public.item_tags;
create policy "Users can view own item_tags"
  on public.item_tags for select using (auth.uid() = user_id);

drop policy if exists "Users can insert own item_tags" on public.item_tags;
create policy "Users can insert own item_tags"
  on public.item_tags for insert with check (auth.uid() = user_id);

drop policy if exists "Users can update own item_tags" on public.item_tags;
create policy "Users can update own item_tags"
  on public.item_tags for update using (auth.uid() = user_id);

drop policy if exists "Users can delete own item_tags" on public.item_tags;
create policy "Users can delete own item_tags"
  on public.item_tags for delete using (auth.uid() = user_id);

create table if not exists public.user_item_tags (
  user_item_id uuid not null references public.user_items (id) on delete cascade,
  tag_id uuid not null references public.item_tags (id) on delete cascade,
  primary key (user_item_id, tag_id)
);

create index if not exists user_item_tags_tag_idx
  on public.user_item_tags (tag_id);

alter table public.user_item_tags enable row level security;

drop policy if exists "Users can view own user_item_tags" on public.user_item_tags;
create policy "Users can view own user_item_tags"
  on public.user_item_tags for select
  using (
    exists (
      select 1 from public.user_items ui
      where ui.id = user_item_id and ui.user_id = auth.uid()
    )
  );

drop policy if exists "Users can insert own user_item_tags" on public.user_item_tags;
create policy "Users can insert own user_item_tags"
  on public.user_item_tags for insert
  with check (
    exists (
      select 1 from public.user_items ui
      where ui.id = user_item_id and ui.user_id = auth.uid()
    )
    and exists (
      select 1 from public.item_tags t
      where t.id = tag_id and t.user_id = auth.uid()
    )
  );

drop policy if exists "Users can delete own user_item_tags" on public.user_item_tags;
create policy "Users can delete own user_item_tags"
  on public.user_item_tags for delete
  using (
    exists (
      select 1 from public.user_items ui
      where ui.id = user_item_id and ui.user_id = auth.uid()
    )
  );

-- Notify PostgREST to reload schema cache (Supabase)
notify pgrst, 'reload schema';

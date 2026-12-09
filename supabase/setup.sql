-- Price Tracker: saved prices table. Paste this whole file into Supabase > SQL Editor > New query, then press Run.
-- It is safe to run more than once.

create table if not exists history_rows (
  id bigserial primary key,
  restaurant_key text not null,            -- sha1 of the trimmed, lower-case restaurant name (same key the site used before)
  restaurant text not null,                -- the name as first written
  platform text not null default '',       -- 'Glovo', 'Wolt' or '' (very old entries)
  item text not null,
  size text not null,                      -- the category text
  sale_price numeric not null,
  regular_price numeric,
  notes text not null default '',
  popular boolean not null default false,
  is_new boolean not null default false,
  age18 boolean not null default false,
  date text not null,                      -- '2026-11-10' or '2026-11-10 13:00'
  auto boolean not null default false      -- true = made by the automatic fetch (these are cleaned up after N days)
);

-- The same restaurant + app + day + category + item is one entry (case-insensitive).
create unique index if not exists history_rows_unique on history_rows (restaurant_key, platform, date, lower(size), lower(item));
create index if not exists history_rows_date on history_rows (date);

-- Nobody but the site's server (which uses the secret service key) may touch the table.
alter table history_rows enable row level security;

-- Save rows. An automatic fetch (p_auto = true) never overwrites a row somebody saved by hand.
-- Returns { saved, replaced, skipped }.
create or replace function upsert_history(p_rows jsonb, p_auto boolean)
returns jsonb language plpgsql as $$
declare
  r jsonb; first_name text; ins boolean; n_saved int := 0; n_replaced int := 0; n_skipped int := 0;
begin
  for r in select * from jsonb_array_elements(p_rows) loop
    select restaurant into first_name from history_rows where restaurant_key = r->>'restaurant_key' limit 1;
    ins := null;
    insert into history_rows (restaurant_key, restaurant, platform, item, size, sale_price, regular_price, notes, popular, is_new, age18, date, auto)
    values (r->>'restaurant_key', coalesce(first_name, r->>'restaurant'), coalesce(r->>'platform', ''), r->>'item', r->>'size',
            (r->>'sale_price')::numeric, nullif(r->>'regular_price', '')::numeric, coalesce(r->>'notes', ''),
            coalesce((r->>'popular')::boolean, false), coalesce((r->>'isNew')::boolean, false), coalesce((r->>'age18')::boolean, false),
            r->>'date', p_auto)
    on conflict (restaurant_key, platform, date, lower(size), lower(item)) do update set
      sale_price = excluded.sale_price, regular_price = excluded.regular_price, notes = excluded.notes,
      popular = excluded.popular, is_new = excluded.is_new, age18 = excluded.age18, auto = excluded.auto
      where (not p_auto) or history_rows.auto
    returning (xmax = 0) into ins;
    if ins is null then n_skipped := n_skipped + 1;
    elsif ins then n_saved := n_saved + 1;
    else n_saved := n_saved + 1; n_replaced := n_replaced + 1; end if;
  end loop;
  return jsonb_build_object('saved', n_saved, 'replaced', n_replaced, 'skipped', n_skipped);
end $$;

-- Copy old rows in (used once, to move the history from the old storage). Never overwrites anything already there.
create or replace function import_history(p_rows jsonb)
returns integer language plpgsql as $$
declare
  r jsonb; first_name text; got int; total int := 0;
begin
  for r in select * from jsonb_array_elements(p_rows) loop
    select restaurant into first_name from history_rows where restaurant_key = r->>'restaurant_key' limit 1;
    insert into history_rows (restaurant_key, restaurant, platform, item, size, sale_price, regular_price, notes, popular, is_new, age18, date, auto)
    values (r->>'restaurant_key', coalesce(first_name, r->>'restaurant'), coalesce(r->>'platform', ''), r->>'item', r->>'size',
            (r->>'sale_price')::numeric, nullif(r->>'regular_price', '')::numeric, coalesce(r->>'notes', ''),
            coalesce((r->>'popular')::boolean, false), coalesce((r->>'isNew')::boolean, false), coalesce((r->>'age18')::boolean, false),
            r->>'date', coalesce((r->>'auto')::boolean, false))
    on conflict (restaurant_key, platform, date, lower(size), lower(item)) do nothing;
    get diagnostics got = row_count; total := total + got;
  end loop;
  return total;
end $$;

-- Remove automatic rows from days before p_cutoff ('2026-11-01'). Hand-saved rows are never removed.
create or replace function prune_auto(p_cutoff text)
returns integer language plpgsql as $$
declare n int;
begin
  delete from history_rows where auto and left(date, 10) < p_cutoff;
  get diagnostics n = row_count;
  return n;
end $$;

-- Only the server's secret key may call these.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    revoke all on function upsert_history(jsonb, boolean), import_history(jsonb), prune_auto(text) from public, anon, authenticated;
    grant execute on function upsert_history(jsonb, boolean), import_history(jsonb), prune_auto(text) to service_role;
    grant all on history_rows to service_role;
    grant usage, select on sequence history_rows_id_seq to service_role;
  end if;
end $$;

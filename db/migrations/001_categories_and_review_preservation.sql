-- Migration 001: Dynamic categories table + preserve customer reviews on product deletion.
-- Safe, additive, and idempotent. Does NOT drop/recreate existing tables or delete/modify products or orders.
--
-- Reversible rollback SQL (run only if reverting before creating new custom categories):
--   -- drop index if exists categories_name_lower;
--   -- drop index if exists categories_slug_lower;
--   -- drop table if exists categories;
--   -- alter table reviews drop constraint if exists reviews_product_id_fkey;
--   -- alter table reviews add constraint reviews_product_id_fkey foreign key (product_id) references products(id) on delete cascade;
--   -- alter table reviews drop column if exists product_name;
--   -- (note: only restore NOT NULL on reviews.product_id if no reviews have NULL product_id)

begin;

create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null,
  description text not null default '',
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists categories_name_lower on categories (lower(name));
create unique index if not exists categories_slug_lower on categories (lower(slug));

-- Preserve existing hardcoded categories without overwriting any edits.
insert into categories (name, slug, description, position) values
  ('T-shirts', 'tees', '', 0),
  ('Long sleeves', 'long-sleeves', '', 1),
  ('Tanks', 'tanks', '', 2),
  ('Sweatshirts', 'sweatshirts', '', 3),
  ('Hoodies', 'hoodies', '', 4),
  ('Accessories', 'accessories', '', 5)
on conflict do nothing;

-- Also register any non-empty category already referenced by existing products.
insert into categories (name, slug, description, position)
select
  initcap(replace(p.category, '-', ' ')),
  lower(trim(p.category)),
  '',
  coalesce((select max(position) + 1 from categories), 0) + row_number() over (order by p.category) - 1
from (select distinct category from products where trim(category) <> '') p
where not exists (select 1 from categories c where lower(c.slug) = lower(trim(p.category)))
on conflict do nothing;

-- Enable Row Level Security to match all other public tables (server connects as owner).
alter table categories enable row level security;

-- Preserve customer reviews when a product is deleted (keep review + snapshot product name).
alter table reviews alter column product_id drop not null;
alter table reviews add column if not exists product_name text;

update reviews r
set product_name = p.name
from products p
where r.product_id = p.id and (r.product_name is null or r.product_name = '');

do $$ begin
  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.reviews'::regclass
      and conname = 'reviews_product_id_fkey'
      and confdeltype <> 'n'
  ) then
    alter table reviews drop constraint reviews_product_id_fkey;
    alter table reviews
      add constraint reviews_product_id_fkey
      foreign key (product_id) references products(id) on delete set null;
  elsif not exists (
    select 1 from pg_constraint
    where conrelid = 'public.reviews'::regclass
      and conname = 'reviews_product_id_fkey'
  ) then
    alter table reviews
      add constraint reviews_product_id_fkey
      foreign key (product_id) references products(id) on delete set null;
  end if;
end $$;

commit;

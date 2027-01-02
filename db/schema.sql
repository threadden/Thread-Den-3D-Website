-- Thread Den database schema (PostgreSQL 14+). Safe to run more than once.
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text not null,
  phone text,
  password_hash text not null,
  role text not null default 'customer' check (role in ('customer','admin')),
  created_at timestamptz not null default now()
);
create table if not exists sessions (
  id text primary key,                                   -- sha-256 of the cookie token
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists sessions_user on sessions(user_id);
create table if not exists password_resets (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz
);
create table if not exists addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  name text not null, phone text not null,
  line1 text not null, line2 text, city text not null, state text not null, pin text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text not null default '',
  story text not null default '',
  category text not null,
  kind text not null,                                    -- which 3D garment: tee, tank, longsleeve, crewneck, hoodie, tote, custom (GLB), photo (photos with an optional 3D model per colour)
  fabric text not null default '',
  care text not null default '',
  fit text not null default '',
  price integer not null check (price >= 0),             -- paise
  compare_at integer check (compare_at is null or compare_at > price),
  badge text,
  collections text[] not null default '{}',
  featured boolean not null default false,
  status text not null default 'active' check (status in ('active','draft','archived')),
  popularity integer not null default 0,
  print_front jsonb, print_back jsonb,                   -- {url,w,x,y} in metres on the garment
  model_url text,                                        -- uploaded GLB, overrides kind
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists products_status on products(status, category);
create table if not exists product_colors (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  name text not null, hex text not null, ink text not null default '#ECE8DF',
  image_front text, image_back text, model_url text,
  position integer not null default 0,
  unique (product_id, name)
);
create table if not exists product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  url text not null, alt text not null default '', position integer not null default 0
);
create table if not exists variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  color_id uuid not null references product_colors(id) on delete cascade,
  size text not null, sku text not null unique,
  stock integer not null default 0 check (stock >= 0),
  low_stock_at integer not null default 4,
  unique (color_id, size)
);
create index if not exists variants_product on variants(product_id);
create table if not exists coupons (
  code text primary key,
  percent integer not null check (percent between 1 and 90),
  min_order integer not null default 0,
  max_discount integer,
  expires_at timestamptz,
  usage_limit integer, used integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  user_id uuid references users(id) on delete set null,
  access_hash text not null,                             -- lets guests open their own order
  name text not null, email text not null, phone text not null,
  address jsonb not null,
  subtotal integer not null, discount integer not null default 0, shipping integer not null default 0, total integer not null,
  coupon_code text,
  payment_method text not null check (payment_method in ('razorpay','cod')),
  payment_status text not null default 'pending' check (payment_status in ('pending','paid','cod_due','failed','refund_due','refunded')),
  status text not null default 'pending_payment' check (status in ('pending_payment','confirmed','packed','shipped','out_for_delivery','delivered','cancelled','returned')),
  razorpay_order_id text unique, razorpay_payment_id text unique,
  carrier text, tracking_number text,
  stock_released boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orders_user on orders(user_id);
create index if not exists orders_created on orders(created_at desc);
create table if not exists order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  product_id uuid references products(id) on delete set null,
  variant_id uuid references variants(id) on delete set null,
  slug text not null, name text not null, color text not null, size text not null, image text,
  price integer not null, qty integer not null check (qty > 0)
);
create index if not exists order_items_order on order_items(order_id);
create table if not exists order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  status text not null, note text not null default '', created_at timestamptz not null default now()
);
create table if not exists service_requests (              -- cancellations and returns
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  type text not null check (type in ('cancel','return')),
  reason text not null, status text not null default 'open' check (status in ('open','approved','declined')),
  created_at timestamptz not null default now(), resolved_at timestamptz
);
create table if not exists reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  title text not null default '', body text not null, verified boolean not null default false,
  created_at timestamptz not null default now(),
  unique (product_id, user_id)
);
create table if not exists wishlist_items (
  user_id uuid not null references users(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);
create table if not exists newsletter (email text primary key, created_at timestamptz not null default now());
create table if not exists contact_messages (
  id uuid primary key default gen_random_uuid(), name text not null, email text not null, message text not null,
  created_at timestamptz not null default now()
);
create table if not exists email_log (
  id uuid primary key default gen_random_uuid(), recipient text not null, subject text not null, body text not null,
  status text not null, created_at timestamptz not null default now()
);
create table if not exists payment_events (id text primary key, type text not null, created_at timestamptz not null default now());
create table if not exists rate_limits (key text primary key, count integer not null, resets_at timestamptz not null);

-- Added after the first release. Safe to run again.
alter table orders add column if not exists client_ref text;
alter table orders add column if not exists refunded integer not null default 0;
alter table orders add column if not exists alert text;
create unique index if not exists orders_client_ref on orders(client_ref);
alter table reviews add column if not exists hidden boolean not null default false;

-- Photo products, optional colours and AI 3D models. Safe to run again.
alter table products add column if not exists sku text;
alter table products add column if not exists brand text not null default '';
alter table products add column if not exists cost_price integer check (cost_price is null or cost_price >= 0);   -- paise, admins only
alter table products add column if not exists model_tints boolean not null default true;                            -- false: the uploaded GLB has fixed colours
create unique index if not exists products_sku on products(lower(sku)) where sku is not null;
alter table product_colors add column if not exists is_default boolean not null default false;                      -- the hidden row behind a product without colour choices
alter table product_colors add column if not exists model_source text;                                              -- 'ai' or 'upload'
alter table product_colors add column if not exists model_job uuid;                                                 -- the generation this model came from
alter table product_colors add column if not exists model_yaw real not null default 0;                              -- turns the model so its front faces the shopper
alter table product_colors add column if not exists photos_only boolean not null default false;                     -- the admin prefers photos over 3D
alter table product_images add column if not exists color_id uuid references product_colors(id) on delete cascade;  -- null: shown for every colour
alter table product_images add column if not exists angle text not null default 'other';                            -- front, back, left, right, other, detail
alter table product_images add column if not exists original text;                                                  -- the untouched upload, kept privately
create index if not exists product_images_product on product_images(product_id, position);
alter table variants add column if not exists active boolean not null default true;
create table if not exists model_jobs (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  color_id uuid not null references product_colors(id) on delete cascade,
  source text not null default 'ai' check (source in ('ai','upload')),
  provider text not null,
  provider_task text,
  status text not null default 'waiting' check (status in ('waiting','processing','saving','ready','failed','cancelled')),
  approval text not null default 'pending' check (approval in ('pending','approved','rejected')),
  progress integer, ahead integer,                       -- as reported by the provider, never estimated
  photos jsonb not null default '[]',                    -- [{url, angle}] that were sent
  model_url text, bytes integer, triangles integer, yaw real not null default 0,
  error text, error_kind text, can_resume boolean not null default false,
  tries integer not null default 0, credits integer,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(), started_at timestamptz, finished_at timestamptz, decided_at timestamptz,
  next_check timestamptz not null default now(), locked_until timestamptz
);
create index if not exists model_jobs_color on model_jobs(color_id, created_at desc);
create unique index if not exists model_jobs_one_running on model_jobs(color_id) where status in ('waiting','processing','saving');
create unique index if not exists model_jobs_task on model_jobs(provider, provider_task) where provider_task is not null;

-- Invoices. One per order, numbered without gaps for each financial year. Safe to run again.
alter table orders add column if not exists whatsapp_opt_in timestamptz;                                           -- when the customer agreed to WhatsApp messages; null: never
create table if not exists invoice_counters (year text primary key, last integer not null);
create table if not exists invoices (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references orders(id),
  number text not null unique,
  data jsonb not null,                                   -- everything printed on it, as it was on the day: later price, address or tax changes never alter it
  payment_ref text,                                      -- Razorpay payment id, or how cash was collected
  paid_at timestamptz,                                   -- null: cash on delivery, not collected yet
  file text, receipt_file text,                          -- private storage, never public addresses
  created_at timestamptz not null default now()
);
create index if not exists invoices_created on invoices(created_at desc);
create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references invoices(id) on delete cascade,
  channel text not null check (channel in ('email','whatsapp')),
  doc text not null check (doc in ('invoice','receipt')),
  auto boolean not null default true,                    -- false: sent again by an admin
  status text not null default 'queued' check (status in ('queued','sending','accepted','sent','delivered','read','failed','skipped')),
  provider_id text, error text,
  tries integer not null default 0, next_try timestamptz not null default now(), locked_until timestamptz,
  created_at timestamptz not null default now(), sent_at timestamptz, delivered_at timestamptz, read_at timestamptz, failed_at timestamptz
);
create unique index if not exists notifications_once on notifications(invoice_id, channel, doc) where auto;
create unique index if not exists notifications_provider on notifications(provider_id) where provider_id is not null;
create index if not exists notifications_due on notifications(next_try) where status in ('queued','sending');

-- Lookbook pictures, made in the admin. The plus symbols point to products, so names and prices are always the current ones.
create table if not exists looks (
  id uuid primary key default gen_random_uuid(),
  src text not null, w integer not null check (w > 0), h integer not null check (h > 0),
  title text not null default '', line text not null default '', chapter text not null default '', alt text not null default '',
  spots jsonb not null default '[]',                     -- [{x, y, productId, colorId}], x and y in percent of the picture
  position integer not null default 0,
  live boolean not null default false,
  created_at timestamptz not null default now()
);

-- Refund records for idempotent, race-safe Razorpay refund tracking (partial and full). Safe to run again.
create table if not exists order_refunds (
  id text primary key,                                   -- Razorpay refund id (rfnd_...)
  order_id uuid not null references orders(id) on delete cascade,
  payment_id text not null,
  amount integer not null check (amount > 0),            -- paise
  status text not null,                                  -- processed, failed, etc.
  arn text,                                              -- acquirer reference number (ARN/RRN/UTR)
  created_at timestamptz not null default now()
);
create index if not exists order_refunds_order on order_refunds(order_id);

-- Customer reviews moderation & verified guest feedback (QR card workflow). Safe to run again; preserves existing rows.
alter table reviews alter column user_id drop not null;
alter table reviews add column if not exists status text not null default 'pending' check (status in ('pending','approved','rejected'));
alter table reviews add column if not exists guest_name text;
alter table reviews add column if not exists order_id uuid references orders(id) on delete set null;
alter table reviews add column if not exists order_number text;
alter table reviews add column if not exists guest_contact_hash text;
alter table reviews add column if not exists moderated_by uuid references users(id) on delete set null;
alter table reviews add column if not exists moderated_at timestamptz;
alter table reviews add column if not exists updated_at timestamptz not null default now();
create unique index if not exists reviews_product_order_unique on reviews(product_id, order_id) where order_id is not null;
create index if not exists reviews_status_created on reviews(status, created_at desc);
create index if not exists reviews_product_status on reviews(product_id, status, created_at desc);

create table if not exists review_audit_logs (
  id uuid primary key default gen_random_uuid(),
  review_id uuid,                                        -- kept even after review deletion for audit trail
  product_id uuid,
  order_number text,
  admin_id uuid references users(id) on delete set null,
  admin_email text not null,
  action text not null check (action in ('approved','rejected','deleted')),
  previous_status text,
  new_status text,
  created_at timestamptz not null default now()
);
create index if not exists review_audit_logs_created on review_audit_logs(created_at desc);

-- Dynamic product categories & safe product-deletion review preservation. Safe to run again.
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
insert into categories (name, slug, description, position) values
  ('T-shirts', 'tees', '', 0),
  ('Long sleeves', 'long-sleeves', '', 1),
  ('Tanks', 'tanks', '', 2),
  ('Sweatshirts', 'sweatshirts', '', 3),
  ('Hoodies', 'hoodies', '', 4),
  ('Accessories', 'accessories', '', 5)
on conflict do nothing;

alter table reviews alter column product_id drop not null;
alter table reviews add column if not exists product_name text;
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
  end if;
end $$;

-- Supabase exposes public tables over its REST API. Row level security with no policies closes that door;
-- the shop's server connects as the table owner and is unaffected.
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename in
    ('users','sessions','password_resets','addresses','categories','products','product_colors','product_images','variants','coupons','orders','order_items','order_events','service_requests','reviews','review_audit_logs','wishlist_items','newsletter','contact_messages','email_log','payment_events','rate_limits','model_jobs','invoice_counters','invoices','notifications','looks','order_refunds')
  loop execute format('alter table %I enable row level security', t); end loop;
end $$;

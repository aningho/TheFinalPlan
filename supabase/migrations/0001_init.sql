-- TripBroker initial schema: every table, index, RLS policy and helper.
-- Admin access requires role = 'admin' AND MFA-assured session (aal2) via public.is_admin().

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'user' check (role in ('user', 'admin')),
  full_name text,
  phone text,
  saved_travellers jsonb not null default '[]'::jsonb,
  passport_number_enc text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.destinations (
  id uuid primary key default gen_random_uuid(),
  country_code text not null unique,
  name text not null,
  currency text not null,
  default_hubs_hint jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.hubs (
  id uuid primary key default gen_random_uuid(),
  destination_id uuid not null references public.destinations (id) on delete cascade,
  name text not null,
  centre_place_id text,
  centre_lat double precision,
  centre_lng double precision,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index hubs_destination_idx on public.hubs (destination_id);

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  destination_id uuid not null references public.destinations (id) on delete cascade,
  duration_days integer not null check (duration_days > 0),
  mode text not null check (mode in ('normal', 'luxury')),
  status text not null default 'draft' check (status in ('draft', 'review', 'published', 'archived')),
  version integer not null default 1 check (version > 0),
  title text,
  itinerary jsonb,
  price_template jsonb,
  generated_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (destination_id, duration_days, mode, version)
);
create index plans_status_idx on public.plans (status);
create index plans_destination_idx on public.plans (destination_id);

create table public.plan_days (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id) on delete cascade,
  day_number integer not null check (day_number > 0),
  date_offset integer not null default 0 check (date_offset >= 0),
  hub_id uuid references public.hubs (id) on delete set null,
  title text,
  summary text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (plan_id, day_number)
);
create index plan_days_plan_idx on public.plan_days (plan_id);

create table public.plan_items (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id) on delete cascade,
  plan_day_id uuid references public.plan_days (id) on delete cascade,
  day_number integer not null check (day_number > 0),
  position integer not null default 0,
  slot text,
  kind text not null check (kind in ('activity', 'meal', 'transfer', 'hotel')),
  place_id text,
  name text not null,
  notes text,
  hub_id uuid references public.hubs (id) on delete set null,
  meal_type text check (meal_type in ('breakfast', 'lunch', 'dinner')),
  start_time time,
  end_time time,
  price numeric,
  price_currency text,
  price_ref text,
  source text check (source in ('live', 'web', 'estimate')),
  fetched_at timestamptz,
  source_url text,
  needs_verification boolean not null default false,
  reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index plan_items_plan_idx on public.plan_items (plan_id);
create index plan_items_day_idx on public.plan_items (plan_day_id);
create index plan_items_place_idx on public.plan_items (place_id);

create table public.hotels_stay (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id) on delete cascade,
  hub_id uuid references public.hubs (id) on delete set null,
  place_id text,
  hotel_name text,
  check_in_offset integer not null check (check_in_offset >= 0),
  check_out_offset integer not null check (check_out_offset > check_in_offset),
  nightly_price numeric,
  price_currency text,
  source text check (source in ('live', 'web', 'estimate')),
  fetched_at timestamptz,
  source_url text,
  needs_verification boolean not null default false,
  reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index hotels_stay_plan_idx on public.hotels_stay (plan_id);

create table public.transfers (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id) on delete cascade,
  from_hub_id uuid references public.hubs (id) on delete set null,
  to_hub_id uuid references public.hubs (id) on delete set null,
  mode text not null check (mode in ('car', 'bus', 'train', 'flight')),
  distance_km numeric,
  duration_minutes integer,
  price numeric,
  price_currency text,
  source text check (source in ('live', 'web', 'estimate')),
  fetched_at timestamptz,
  source_url text,
  needs_verification boolean not null default false,
  reason text,
  from_day_offset integer,
  to_day_offset integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index transfers_plan_idx on public.transfers (plan_id);

create table public.places_cache (
  place_id text primary key,
  fields jsonb not null,
  fetched_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index places_cache_expires_idx on public.places_cache (expires_at);

create table public.price_refs (
  key text primary key,
  value numeric not null,
  currency text not null,
  source text not null check (source in ('live', 'web', 'estimate')),
  fetched_at timestamptz,
  source_url text,
  needs_verification boolean not null default false,
  reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.settings (
  key text primary key,
  value jsonb not null,
  description text,
  category text not null default 'other' check (category in ('pricing', 'planner', 'places', 'suppliers', 'other')),
  is_public boolean not null default false,
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.settings_history (
  id uuid primary key default gen_random_uuid(),
  key text not null,
  value jsonb not null,
  description text,
  category text,
  is_public boolean,
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  changed_by uuid references public.profiles (id) on delete set null,
  changed_at timestamptz not null default now()
);
create index settings_history_key_idx on public.settings_history (key, changed_at desc);

create table public.supplier_link_templates (
  id uuid primary key default gen_random_uuid(),
  supplier text not null,
  category text not null,
  url_template text not null,
  placeholders text[] not null default '{}',
  verified_on date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (supplier, category)
);

create table public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id)
);

create table public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts (id) on delete cascade,
  plan_id uuid not null references public.plans (id) on delete cascade,
  start_date date,
  travellers jsonb not null default '{"count":1,"details":[]}'::jsonb,
  price_snapshot jsonb,
  added_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index cart_items_cart_idx on public.cart_items (cart_id);

create table public.booking_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  plan_id uuid not null references public.plans (id) on delete restrict,
  plan_version integer not null,
  start_date date not null,
  travellers jsonb not null,
  snapshot jsonb not null,
  total_inr numeric not null,
  status text not null default 'new' check (status in ('new', 'in_progress', 'booked', 'problem', 'completed', 'cancelled')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'partial', 'paid', 'refunded')),
  admin_notes text,
  price_checked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index booking_requests_user_idx on public.booking_requests (user_id);
create index booking_requests_status_idx on public.booking_requests (status);
create index booking_requests_plan_idx on public.booking_requests (plan_id);

create table public.booking_request_items (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.booking_requests (id) on delete cascade,
  plan_item_id uuid,
  kind text not null,
  name text not null,
  supplier_category text,
  supplier text,
  hub_name text,
  city text,
  start_date date,
  details jsonb,
  confirmation_number text,
  actual_price numeric,
  currency text not null default 'INR',
  status text not null default 'pending' check (status in ('pending', 'booked', 'problem')),
  booked_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index booking_request_items_request_idx on public.booking_request_items (request_id);

create table public.booking_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.booking_requests (id) on delete cascade,
  status text not null,
  note text,
  actor uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index booking_events_request_idx on public.booking_events (request_id, created_at);

create table public.vouchers (
  id uuid primary key default gen_random_uuid(),
  request_item_id uuid not null references public.booking_request_items (id) on delete cascade,
  storage_path text not null,
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index vouchers_item_idx on public.vouchers (request_item_id);

create table public.plan_jobs (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid references public.plans (id) on delete set null,
  target jsonb not null,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  step integer not null default 0,
  progress integer not null default 0 check (progress >= 0 and progress <= 100),
  state jsonb not null default '{}'::jsonb,
  error text,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index plan_jobs_status_idx on public.plan_jobs (status, locked_until);

create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  "to" text not null,
  subject text not null,
  body text not null,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed')),
  attempts integer not null default 0,
  send_after timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index email_outbox_due_idx on public.email_outbox (status, send_after);

create table public.usage_log (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  units numeric not null default 1,
  cost_estimate numeric,
  meta jsonb,
  at timestamptz not null default now()
);
create index usage_log_provider_idx on public.usage_log (provider, at desc);

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor uuid references public.profiles (id) on delete set null,
  action text not null,
  entity text not null,
  entity_id text,
  diff jsonb,
  at timestamptz not null default now()
);
create index audit_log_at_idx on public.audit_log (at desc);
create index audit_log_entity_idx on public.audit_log (entity, entity_id);

create table public.fx_rates (
  base text not null,
  quote text not null,
  rate numeric not null,
  fetched_at timestamptz not null default now(),
  primary key (base, quote)
);

-- ---------------------------------------------------------------------------
-- Admin helper (must be created AFTER public.profiles exists: SQL functions
-- resolve table references at CREATE FUNCTION time)
-- ---------------------------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'admin'
      and coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
  );
$$;

grant execute on function public.is_admin() to authenticated, anon;

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array[
    'profiles','destinations','hubs','plans','plan_days','plan_items','hotels_stay',
    'transfers','price_refs','settings','supplier_link_templates','carts','cart_items',
    'booking_requests','booking_request_items','plan_jobs'
  ] loop
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format(
      'create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()',
      t
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- New-user profile + role escalation guard
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

do $$
begin
  if to_regclass('auth.users') is not null then
    execute 'drop trigger if exists on_auth_user_created on auth.users';
    execute 'create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user()';
  end if;
end;
$$;

create or replace function public.prevent_profile_role_change()
returns trigger
language plpgsql
as $$
begin
  -- auth.uid() is null in SQL-editor / service-role contexts (owner bootstrap);
  -- a signed-in user can never change a role unless they are an MFA-verified admin.
  if new.role is distinct from old.role
     and auth.uid() is not null
     and not public.is_admin() then
    raise exception 'Only an admin with MFA may change roles';
  end if;
  return new;
end;
$$;

drop trigger if exists prevent_profile_role_change on public.profiles;
create trigger prevent_profile_role_change
  before update on public.profiles
  for each row execute function public.prevent_profile_role_change();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.destinations enable row level security;
alter table public.hubs enable row level security;
alter table public.plans enable row level security;
alter table public.plan_days enable row level security;
alter table public.plan_items enable row level security;
alter table public.hotels_stay enable row level security;
alter table public.transfers enable row level security;
alter table public.places_cache enable row level security;
alter table public.price_refs enable row level security;
alter table public.settings enable row level security;
alter table public.settings_history enable row level security;
alter table public.supplier_link_templates enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.booking_requests enable row level security;
alter table public.booking_request_items enable row level security;
alter table public.booking_events enable row level security;
alter table public.vouchers enable row level security;
alter table public.plan_jobs enable row level security;
alter table public.email_outbox enable row level security;
alter table public.usage_log enable row level security;
alter table public.audit_log enable row level security;
alter table public.fx_rates enable row level security;

-- profiles: own row, admin all, role change guarded by trigger
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());
create policy profiles_insert_own on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy profiles_restrict_insert_role on public.profiles as restrictive
  for insert to authenticated with check (role = 'user' or public.is_admin());
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_admin_all on public.profiles
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy profiles_restrict_self on public.profiles as restrictive
  for all to authenticated using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- public read tables + admin-only writes
create policy destinations_public_read on public.destinations
  for select to anon, authenticated using (is_active);
create policy destinations_admin_all on public.destinations
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy destinations_admin_write_ins on public.destinations as restrictive
  for insert to authenticated with check (public.is_admin());
create policy destinations_admin_write_upd on public.destinations as restrictive
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy destinations_admin_write_del on public.destinations as restrictive
  for delete to authenticated using (public.is_admin());

create policy hubs_public_read on public.hubs
  for select to anon, authenticated using (true);
create policy hubs_admin_all on public.hubs
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy hubs_admin_write_ins on public.hubs as restrictive
  for insert to authenticated with check (public.is_admin());
create policy hubs_admin_write_upd on public.hubs as restrictive
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy hubs_admin_write_del on public.hubs as restrictive
  for delete to authenticated using (public.is_admin());

create policy plans_public_read on public.plans
  for select to anon, authenticated using (status = 'published');
create policy plans_admin_all on public.plans
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy plans_admin_write_ins on public.plans as restrictive
  for insert to authenticated with check (public.is_admin());
create policy plans_admin_write_upd on public.plans as restrictive
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy plans_admin_write_del on public.plans as restrictive
  for delete to authenticated using (public.is_admin());

create policy plan_days_public_read on public.plan_days
  for select to anon, authenticated using (
    exists (select 1 from public.plans p where p.id = plan_days.plan_id and p.status = 'published')
  );
create policy plan_days_admin_all on public.plan_days
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy plan_days_admin_write_ins on public.plan_days as restrictive
  for insert to authenticated with check (public.is_admin());
create policy plan_days_admin_write_upd on public.plan_days as restrictive
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy plan_days_admin_write_del on public.plan_days as restrictive
  for delete to authenticated using (public.is_admin());

create policy plan_items_public_read on public.plan_items
  for select to anon, authenticated using (
    exists (select 1 from public.plans p where p.id = plan_items.plan_id and p.status = 'published')
  );
create policy plan_items_admin_all on public.plan_items
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy plan_items_admin_write_ins on public.plan_items as restrictive
  for insert to authenticated with check (public.is_admin());
create policy plan_items_admin_write_upd on public.plan_items as restrictive
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy plan_items_admin_write_del on public.plan_items as restrictive
  for delete to authenticated using (public.is_admin());

create policy hotels_stay_public_read on public.hotels_stay
  for select to anon, authenticated using (
    exists (select 1 from public.plans p where p.id = hotels_stay.plan_id and p.status = 'published')
  );
create policy hotels_stay_admin_all on public.hotels_stay
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy hotels_stay_admin_write_ins on public.hotels_stay as restrictive
  for insert to authenticated with check (public.is_admin());
create policy hotels_stay_admin_write_upd on public.hotels_stay as restrictive
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy hotels_stay_admin_write_del on public.hotels_stay as restrictive
  for delete to authenticated using (public.is_admin());

create policy transfers_public_read on public.transfers
  for select to anon, authenticated using (
    exists (select 1 from public.plans p where p.id = transfers.plan_id and p.status = 'published')
  );
create policy transfers_admin_all on public.transfers
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy transfers_admin_write_ins on public.transfers as restrictive
  for insert to authenticated with check (public.is_admin());
create policy transfers_admin_write_upd on public.transfers as restrictive
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy transfers_admin_write_del on public.transfers as restrictive
  for delete to authenticated using (public.is_admin());

-- price_refs: readable by everyone, writes admin only
create policy price_refs_public_read on public.price_refs
  for select to anon, authenticated using (true);
create policy price_refs_admin_all on public.price_refs
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy price_refs_admin_write_ins on public.price_refs as restrictive
  for insert to authenticated with check (public.is_admin());
create policy price_refs_admin_write_upd on public.price_refs as restrictive
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy price_refs_admin_write_del on public.price_refs as restrictive
  for delete to authenticated using (public.is_admin());

-- settings: public rows readable, writes admin only
create policy settings_public_read on public.settings
  for select to anon, authenticated using (is_public);
create policy settings_admin_all on public.settings
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy settings_admin_write_ins on public.settings as restrictive
  for insert to authenticated with check (public.is_admin());
create policy settings_admin_write_upd on public.settings as restrictive
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy settings_admin_write_del on public.settings as restrictive
  for delete to authenticated using (public.is_admin());

-- fx_rates: readable by everyone (served from DB), writes admin only
create policy fx_rates_public_read on public.fx_rates
  for select to anon, authenticated using (true);
create policy fx_rates_admin_all on public.fx_rates
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy fx_rates_admin_write_ins on public.fx_rates as restrictive
  for insert to authenticated with check (public.is_admin());
create policy fx_rates_admin_write_upd on public.fx_rates as restrictive
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy fx_rates_admin_write_del on public.fx_rates as restrictive
  for delete to authenticated using (public.is_admin());

-- carts: owner or admin
create policy carts_admin_all on public.carts
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy carts_owner_select on public.carts
  for select to authenticated using (user_id = auth.uid());
create policy carts_owner_insert on public.carts
  for insert to authenticated with check (user_id = auth.uid());
create policy carts_owner_update on public.carts
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy carts_owner_delete on public.carts
  for delete to authenticated using (user_id = auth.uid());
create policy carts_restrict on public.carts as restrictive
  for all to authenticated using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

create policy cart_items_admin_all on public.cart_items
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy cart_items_owner_select on public.cart_items
  for select to authenticated using (
    exists (select 1 from public.carts c where c.id = cart_items.cart_id and c.user_id = auth.uid())
  );
create policy cart_items_owner_insert on public.cart_items
  for insert to authenticated with check (
    exists (select 1 from public.carts c where c.id = cart_items.cart_id and c.user_id = auth.uid())
  );
create policy cart_items_owner_update on public.cart_items
  for update to authenticated using (
    exists (select 1 from public.carts c where c.id = cart_items.cart_id and c.user_id = auth.uid())
  ) with check (
    exists (select 1 from public.carts c where c.id = cart_items.cart_id and c.user_id = auth.uid())
  );
create policy cart_items_owner_delete on public.cart_items
  for delete to authenticated using (
    exists (select 1 from public.carts c where c.id = cart_items.cart_id and c.user_id = auth.uid())
  );
create policy cart_items_restrict on public.cart_items as restrictive
  for all to authenticated using (
    public.is_admin() or exists (select 1 from public.carts c where c.id = cart_items.cart_id and c.user_id = auth.uid())
  ) with check (
    public.is_admin() or exists (select 1 from public.carts c where c.id = cart_items.cart_id and c.user_id = auth.uid())
  );

-- booking_requests: owners read/insert own; cancel via RPC only; admin all
create policy booking_requests_admin_all on public.booking_requests
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy booking_requests_owner_select on public.booking_requests
  for select to authenticated using (user_id = auth.uid());
create policy booking_requests_owner_insert on public.booking_requests
  for insert to authenticated with check (user_id = auth.uid());
create policy booking_requests_restrict_select on public.booking_requests as restrictive
  for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy booking_requests_restrict_insert on public.booking_requests as restrictive
  for insert to authenticated with check (user_id = auth.uid() or public.is_admin());
create policy booking_requests_restrict_update on public.booking_requests as restrictive
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy booking_requests_restrict_delete on public.booking_requests as restrictive
  for delete to authenticated using (public.is_admin());

create policy booking_request_items_admin_all on public.booking_request_items
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy booking_request_items_owner_select on public.booking_request_items
  for select to authenticated using (
    exists (select 1 from public.booking_requests r where r.id = booking_request_items.request_id and r.user_id = auth.uid())
  );
create policy booking_request_items_restrict on public.booking_request_items as restrictive
  for select to authenticated using (
    public.is_admin() or exists (select 1 from public.booking_requests r where r.id = booking_request_items.request_id and r.user_id = auth.uid())
  );
create policy booking_request_items_admin_write_ins on public.booking_request_items as restrictive
  for insert to authenticated with check (public.is_admin());
create policy booking_request_items_admin_write_upd on public.booking_request_items as restrictive
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy booking_request_items_admin_write_del on public.booking_request_items as restrictive
  for delete to authenticated using (public.is_admin());

create policy booking_events_admin_all on public.booking_events
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy booking_events_owner_select on public.booking_events
  for select to authenticated using (
    exists (select 1 from public.booking_requests r where r.id = booking_events.request_id and r.user_id = auth.uid())
  );
create policy booking_events_restrict_select on public.booking_events as restrictive
  for select to authenticated using (
    public.is_admin() or exists (select 1 from public.booking_requests r where r.id = booking_events.request_id and r.user_id = auth.uid())
  );
create policy booking_events_admin_write_ins on public.booking_events as restrictive
  for insert to authenticated with check (public.is_admin());
create policy booking_events_admin_write_upd on public.booking_events as restrictive
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy booking_events_admin_write_del on public.booking_events as restrictive
  for delete to authenticated using (public.is_admin());

create policy vouchers_admin_all on public.vouchers
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy vouchers_owner_select on public.vouchers
  for select to authenticated using (
    exists (
      select 1
      from public.booking_request_items i
      join public.booking_requests r on r.id = i.request_id
      where i.id = vouchers.request_item_id and r.user_id = auth.uid()
    )
  );
create policy vouchers_restrict_select on public.vouchers as restrictive
  for select to authenticated using (
    public.is_admin() or exists (
      select 1
      from public.booking_request_items i
      join public.booking_requests r on r.id = i.request_id
      where i.id = vouchers.request_item_id and r.user_id = auth.uid()
    )
  );
create policy vouchers_admin_write_ins on public.vouchers as restrictive
  for insert to authenticated with check (public.is_admin());
create policy vouchers_admin_write_upd on public.vouchers as restrictive
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy vouchers_admin_write_del on public.vouchers as restrictive
  for delete to authenticated using (public.is_admin());

-- Admin-only tables: restrictive is_admin() applies to every operation
create policy places_cache_admin_all on public.places_cache
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy places_cache_restrict on public.places_cache as restrictive
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy settings_history_admin_all on public.settings_history
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy settings_history_restrict on public.settings_history as restrictive
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy supplier_link_templates_admin_all on public.supplier_link_templates
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy supplier_link_templates_restrict on public.supplier_link_templates as restrictive
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy plan_jobs_admin_all on public.plan_jobs
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy plan_jobs_restrict on public.plan_jobs as restrictive
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy email_outbox_admin_all on public.email_outbox
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy email_outbox_restrict on public.email_outbox as restrictive
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy usage_log_admin_all on public.usage_log
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy usage_log_restrict on public.usage_log as restrictive
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy audit_log_admin_all on public.audit_log
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy audit_log_restrict on public.audit_log as restrictive
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- RPC: customer cancellation (only own request, only while status = 'new')
-- ---------------------------------------------------------------------------

create or replace function public.cancel_booking_request(p_request_id uuid)
returns public.booking_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  req public.booking_requests;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  select * into req
  from public.booking_requests
  where id = p_request_id and user_id = auth.uid()
  for update;

  if not found then
    raise exception 'request not found';
  end if;
  if req.status <> 'new' then
    raise exception 'only new requests can be cancelled';
  end if;

  update public.booking_requests
    set status = 'cancelled'
    where id = p_request_id
    returning * into req;

  insert into public.booking_events (request_id, status, note, actor)
  values (p_request_id, 'cancelled', 'Cancelled by customer', auth.uid());

  insert into public.audit_log (actor, action, entity, entity_id, diff)
  values (auth.uid(), 'booking_request.cancel', 'booking_requests', p_request_id::text,
          jsonb_build_object('status', 'cancelled'));

  return req;
end;
$$;

grant execute on function public.cancel_booking_request(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Grants (RLS remains the access boundary)
-- ---------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;
grant select on all tables in schema public to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant usage on schema public to service_role';
    execute 'grant all on all tables in schema public to service_role';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Storage bucket + policies for vouchers (Supabase Storage)
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    execute $sql$insert into storage.buckets (id, name, public)
      values ('vouchers', 'vouchers', false)
      on conflict (id) do nothing$sql$;
    execute $sql$drop policy if exists vouchers_admin_write on storage.objects$sql$;
    execute $sql$create policy vouchers_admin_write on storage.objects
      for insert to authenticated with check (bucket_id = 'vouchers' and public.is_admin())$sql$;
    execute $sql$drop policy if exists vouchers_admin_read on storage.objects$sql$;
    execute $sql$create policy vouchers_admin_read on storage.objects
      for select to authenticated using (bucket_id = 'vouchers' and public.is_admin())$sql$;
    execute $sql$drop policy if exists vouchers_owner_read on storage.objects$sql$;
    execute $sql$create policy vouchers_owner_read on storage.objects
      for select to authenticated using (
        bucket_id = 'vouchers' and exists (
          select 1
          from public.vouchers v
          join public.booking_request_items i on i.id = v.request_item_id
          join public.booking_requests r on r.id = i.request_id
          where v.storage_path = storage.objects.name and r.user_id = auth.uid()
        )
      )$sql$;
  end if;
end;
$$;

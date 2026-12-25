-- Allows the user site (anon/authenticated, no service role) to read the
-- Places display cache and FX rates, and to refresh them through rate-limited
-- security-definer RPCs. Writes to the tables themselves stay admin-only.

drop policy if exists places_cache_restrict on public.places_cache;
drop policy if exists places_cache_public_read on public.places_cache;

create policy places_cache_public_read on public.places_cache
  for select to anon, authenticated using (true);

create policy places_cache_admin_write_ins on public.places_cache as restrictive
  for insert to authenticated with check (public.is_admin());
create policy places_cache_admin_write_upd on public.places_cache as restrictive
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy places_cache_admin_write_del on public.places_cache as restrictive
  for delete to authenticated using (public.is_admin());

-- Stores a hydrated Places record for the TTL from settings (never a client value).
create or replace function public.store_place_cache(p_place_id text, p_fields jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ttl_hours numeric;
begin
  if p_place_id is null or length(p_place_id) = 0 or length(p_place_id) > 300 or p_fields is null then
    raise exception 'invalid place cache entry';
  end if;
  if pg_column_size(p_fields) > 20000 then
    raise exception 'place cache entry too large';
  end if;

  select coalesce(nullif(value #>> '{}', '')::numeric, 24)
    into ttl_hours
    from public.settings
    where key = 'places_cache_ttl_hours';
  ttl_hours := coalesce(greatest(ttl_hours, 1), 24);

  insert into public.places_cache (place_id, fields, fetched_at, expires_at)
  values (p_place_id, p_fields, now(), now() + make_interval(hours => ttl_hours::int))
  on conflict (place_id) do update
    set fields = excluded.fields,
        fetched_at = excluded.fetched_at,
        expires_at = excluded.expires_at;
end;
$$;

grant execute on function public.store_place_cache(text, jsonb) to anon, authenticated;

-- Stores an FX rate at most once per 24 hours; fresh stored rates are kept.
create or replace function public.store_fx_rate(
  p_base text,
  p_quote text,
  p_rate numeric,
  p_fetched_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_base is null or p_quote is null or p_rate is null or p_rate <= 0 then
    raise exception 'invalid fx rate';
  end if;

  insert into public.fx_rates (base, quote, rate, fetched_at)
  values (upper(p_base), upper(p_quote), p_rate, coalesce(p_fetched_at, now()))
  on conflict (base, quote) do update
    set rate = excluded.rate,
        fetched_at = excluded.fetched_at
    where public.fx_rates.fetched_at <= now() - interval '24 hours';
end;
$$;

grant execute on function public.store_fx_rate(text, text, numeric, timestamptz) to anon, authenticated;

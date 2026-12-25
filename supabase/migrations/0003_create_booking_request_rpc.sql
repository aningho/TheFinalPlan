-- Atomic customer booking request creation: inserts the request, its booking
-- items, a timeline event, an audit row and queues the admin notification
-- emails — all scoped to auth.uid(). Customers cannot insert request items
-- directly (RLS keeps that admin-only), so this RPC is the only path.

create or replace function public.create_booking_request(
  p_cart_item_id uuid,
  p_plan_id uuid,
  p_plan_version integer,
  p_start_date date,
  p_travellers jsonb,
  p_snapshot jsonb,
  p_total_inr numeric,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  request_id uuid;
  item jsonb;
  admin_email text;
  destination_label text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if p_plan_id is null or p_start_date is null then
    raise exception 'plan and start date are required';
  end if;
  if p_total_inr is null or p_total_inr < 0 then
    raise exception 'invalid total';
  end if;

  insert into public.booking_requests (
    user_id, plan_id, plan_version, start_date, travellers, snapshot, total_inr, status, payment_status
  )
  values (
    auth.uid(), p_plan_id, coalesce(p_plan_version, 1), p_start_date,
    coalesce(p_travellers, '{"count":1,"details":[]}'::jsonb),
    coalesce(p_snapshot, '{}'::jsonb),
    p_total_inr, 'new', 'unpaid'
  )
  returning id into request_id;

  for item in select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    insert into public.booking_request_items (
      request_id, plan_item_id, kind, name, supplier_category, supplier,
      hub_name, city, start_date, details
    )
    values (
      request_id,
      nullif(item ->> 'plan_item_id', '')::uuid,
      coalesce(nullif(item ->> 'kind', ''), 'activity'),
      coalesce(nullif(item ->> 'name', ''), 'Item'),
      nullif(item ->> 'supplier_category', ''),
      nullif(item ->> 'supplier', ''),
      nullif(item ->> 'hub_name', ''),
      nullif(item ->> 'city', ''),
      nullif(item ->> 'start_date', '')::date,
      coalesce(item -> 'details', '{}'::jsonb)
    );
  end loop;

  insert into public.booking_events (request_id, status, note, actor)
  values (request_id, 'new', 'Request submitted by customer', auth.uid());

  insert into public.audit_log (actor, action, entity, entity_id, diff)
  values (auth.uid(), 'booking_request.created', 'booking_requests', request_id::text,
          jsonb_build_object('total_inr', p_total_inr, 'plan_id', p_plan_id));

  destination_label := coalesce(nullif(p_snapshot ->> 'destinationName', ''), 'your destination');

  for admin_email in
    select u.email::text
    from auth.users u
    join public.profiles p on p.id = u.id
    where p.role = 'admin' and u.email is not null
  loop
    insert into public.email_outbox ("to", subject, body, status, send_after)
    values (
      admin_email,
      format('New booking request — %s — %s', destination_label, p_start_date),
      format(
        'A new request is waiting in the admin console.%sRequest: %s%sStart date: %s%sQuoted total: INR %s%sOpen the admin console to see traveller details and booking items.',
        E'\n', request_id, E'\n', p_start_date, E'\n', round(p_total_inr), E'\n'
      ),
      'queued',
      now()
    );
  end loop;

  if p_cart_item_id is not null then
    delete from public.cart_items ci
    using public.carts c
    where ci.id = p_cart_item_id
      and ci.cart_id = c.id
      and c.user_id = auth.uid();
  end if;

  return request_id;
end;
$$;

grant execute on function public.create_booking_request(
  uuid, uuid, integer, date, jsonb, jsonb, numeric, jsonb
) to authenticated;

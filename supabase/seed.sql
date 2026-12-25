-- TripBroker seed data: data only, no logic. Every value here is a placeholder and
-- every setting starts unreviewed (reviewed_at = null) until the owner reviews it.

-- ---------------------------------------------------------------------------
-- One destination (Vietnam). Adding another country later is rows only.
-- ---------------------------------------------------------------------------

insert into public.destinations (country_code, name, currency, default_hubs_hint, is_active)
values (
  'VN',
  'Vietnam',
  'VND',
  '[
    {"name": "Hanoi", "centre_place_id": null},
    {"name": "Ha Long Bay", "centre_place_id": null},
    {"name": "Ninh Binh", "centre_place_id": null},
    {"name": "Hue", "centre_place_id": null},
    {"name": "Hoi An", "centre_place_id": null},
    {"name": "Ho Chi Minh City", "centre_place_id": null}
  ]'::jsonb,
  true
)
on conflict (country_code) do nothing;

-- ---------------------------------------------------------------------------
-- Six plan shells: 3 durations x 2 modes, all draft.
-- ---------------------------------------------------------------------------

insert into public.plans (destination_id, duration_days, mode, status, version)
select d.id, v.duration_days, v.mode, 'draft', 1
from public.destinations d
cross join (
  values
    (6, 'normal'),
    (6, 'luxury'),
    (9, 'normal'),
    (9, 'luxury'),
    (15, 'normal'),
    (15, 'luxury')
) as v(duration_days, mode)
where d.country_code = 'VN'
on conflict (destination_id, duration_days, mode, version) do nothing;

-- ---------------------------------------------------------------------------
-- Settings (PLACEHOLDER values, all unreviewed)
-- ---------------------------------------------------------------------------

insert into public.settings (key, value, description, category, is_public, reviewed_at) values

  -- Pricing settings
  ('safety_buffer_pct', '10'::jsonb, 'Percentage added to the subtotal as a safety buffer.', 'pricing', true, null),
  ('service_fee_inr', '3000'::jsonb, 'Service fee amount in INR, applied according to fee_mode.', 'pricing', true, null),
  ('fee_mode', '"per_person"'::jsonb, 'Service fee mode: per_person or per_booking.', 'pricing', true, null),
  ('quote_validity_hours', '48'::jsonb, 'Hours for which a quoted price stays valid.', 'pricing', true, null),
  ('price_change_alert_pct', '5'::jsonb, 'Alert when a re-checked price differs by more than this percent.', 'pricing', true, null),
  ('room_capacity', '2'::jsonb, 'People sharing one room when estimating rooms needed.', 'pricing', true, null),
  ('hotel_nightly_estimate', '{"normal": 2500, "luxury": 12000}'::jsonb, 'Estimated hotel price per room per night in INR, by mode.', 'pricing', true, null),
  ('meal_cost_estimate', '{"normal": {"breakfast": 200, "lunch": 400, "dinner": 600}, "luxury": {"breakfast": 600, "lunch": 1200, "dinner": 2000}}'::jsonb, 'Estimated meal price per person in INR, by mode and meal type.', 'pricing', true, null),
  ('local_transport_per_day', '{"normal": 400, "luxury": 1500}'::jsonb, 'Estimated local transport per person per day in INR, by mode.', 'pricing', true, null),
  ('intercity_transfer_cost_per_km', '{"car": 12, "bus": 2.5, "train": 3.5, "flight": 8}'::jsonb, 'Estimated inter-city transfer price per person per km in INR, by vehicle type.', 'pricing', true, null),
  ('activity_default_ticket_estimate', '{"normal": 500, "luxury": 1800}'::jsonb, 'Default ticket price per person in INR, by mode.', 'pricing', true, null),

  -- Planner settings
  ('transfer_mode_thresholds', '[{"mode": "car", "max_km": 80}, {"mode": "bus", "max_km": 250}, {"mode": "train", "max_km": 600}, {"mode": "flight", "max_km": 20000}]'::jsonb, 'Pick the first transfer mode whose max_km is >= the hub distance.', 'planner', true, null),
  ('plan_hub_count', '{"6": 2, "9": 4, "15": 6}'::jsonb, 'How many hubs a plan of each duration visits.', 'planner', true, null),
  ('max_activities_per_day', '{"normal": 3, "luxury": 4}'::jsonb, 'Maximum activity items per day, by mode.', 'planner', true, null),
  ('day_start_time', '"09:00"'::jsonb, 'Default day start time (HH:MM).', 'planner', true, null),
  ('day_end_time', '"21:00"'::jsonb, 'Default day end time (HH:MM).', 'planner', true, null),
  ('meal_slot_times', '{"breakfast": "08:00", "lunch": "12:30", "dinner": "19:00"}'::jsonb, 'Default meal slot times (HH:MM).', 'planner', true, null),
  ('place_query_templates', '["best attractions in {destination}", "top rated restaurants in {destination}", "best hotels in {destination}"]'::jsonb, 'Places search queries for the planner; {destination} is replaced with the destination name.', 'planner', false, null),
  ('cluster_radius_km', '30'::jsonb, 'Places within this radius can join the same cluster.', 'planner', false, null),
  ('cluster_min_places', '2'::jsonb, 'Minimum places for a cluster to count as a hub candidate.', 'planner', false, null),
  ('places_max_requests_per_job', '6'::jsonb, 'Maximum Google Places search requests for one plan job.', 'places', false, null),
  ('activity_visit_minutes', '90'::jsonb, 'Default minutes spent at one activity stop.', 'planner', false, null),
  ('activity_travel_buffer_minutes', '15'::jsonb, 'Default minutes allowed between two activity stops.', 'planner', false, null),

  -- Cache setting
  ('places_cache_ttl_hours', '24'::jsonb, 'Hours a hydrated Google Places cache entry stays fresh (confirm against Google terms).', 'places', false, null)

on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Supplier link templates (best-known shapes; all unverified until TEST LINKED)
-- ---------------------------------------------------------------------------

insert into public.supplier_link_templates (supplier, category, url_template, placeholders, verified_on, notes) values
  (
    'Booking.com',
    'hotels',
    'https://www.booking.com/searchresults.html?ss={city}&checkin={checkin}&checkout={checkout}&group_adults={adults}&no_rooms={rooms}',
    array['city', 'checkin', 'checkout', 'adults', 'rooms'],
    null,
    'Placeholder shape; verify each placeholder against the live site.'
  ),
  (
    'Agoda',
    'hotels',
    'https://www.agoda.com/search?city={city}&checkIn={checkin}&checkOut={checkout}&adults={adults}&rooms={rooms}',
    array['city', 'checkin', 'checkout', 'adults', 'rooms'],
    null,
    'Placeholder shape; verify each placeholder against the live site.'
  ),
  (
    'Google Flights',
    'flights',
    'https://www.google.com/travel/flights?q=Flights%20to%20{to}%20from%20{from}%20on%20{date}',
    array['from', 'to', 'date'],
    null,
    'Uses the free-text flight query; dates are YYYY-MM-DD once filled.'
  ),
  (
    'Vietnam Railways',
    'trains',
    'https://dsvn.vn/#/tim-kiem?from={from}&to={to}&date={date}',
    array['from', 'to', 'date'],
    null,
    'Unverified hash-route shape; test before use.'
  ),
  (
    'Baolau',
    'trains',
    'https://www.baolau.com/en/booking/?from={from}&to={to}&date={date}',
    array['from', 'to', 'date'],
    null,
    'Unverified search shape; test before use.'
  ),
  (
    '12Go',
    'trains',
    'https://12go.asia/en/travel/{from}/{to}?date={date}',
    array['from', 'to', 'date'],
    null,
    'Unverified slug shape; confirm city slugs before use.'
  ),
  (
    '12Go',
    'buses',
    'https://12go.asia/en/travel/{from}/{to}?date={date}',
    array['from', 'to', 'date'],
    null,
    'Unverified slug shape; confirm city slugs before use.'
  ),
  (
    'Klook',
    'activities',
    'https://www.klook.com/en-US/search/?query={city}',
    array['city'],
    null,
    'City search shape; verify the query parameter before use.'
  ),
  (
    'Viator',
    'activities',
    'https://www.viator.com/searchResults/all?text={city}',
    array['city'],
    null,
    'City search shape; verify the query parameter before use.'
  ),
  (
    'GetYourGuide',
    'activities',
    'https://www.getyourguide.com/s/?q={city}',
    array['city'],
    null,
    'City search shape; verify the query parameter before use.'
  )
on conflict (supplier, category) do nothing;

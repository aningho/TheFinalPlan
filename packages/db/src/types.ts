/*
 * Row shapes for the tables in supabase/migrations, kept in one place so query
 * helpers and mappers share the same column names.
 */
import type {
  BookingStatus,
  PaymentStatus,
  PlanMode,
  PlanStatus,
  SettingRecord,
  SourceTag,
} from "@tripbroker/core";

export type DestinationRow = {
  id: string;
  country_code: string;
  name: string;
  currency: string;
  default_hubs_hint: unknown;
  is_active: boolean;
};

export type HubRow = {
  id: string;
  destination_id: string;
  name: string;
  centre_place_id: string | null;
  centre_lat: number | null;
  centre_lng: number | null;
  notes: string | null;
};

export type PlanRow = {
  id: string;
  destination_id: string;
  duration_days: number;
  mode: PlanMode;
  status: PlanStatus;
  version: number;
  title: string | null;
  itinerary: unknown;
  price_template: unknown;
  generated_at: string | null;
  published_at: string | null;
  destinations?: DestinationEmbed | DestinationEmbed[] | null;
};

export type DestinationEmbed = {
  name: string;
  country_code: string;
  currency: string;
};

export type PlanDayRow = {
  id: string;
  plan_id: string;
  day_number: number;
  date_offset: number;
  hub_id: string | null;
  title: string | null;
  summary: string | null;
};

export type PlanItemRow = {
  id: string;
  plan_id: string;
  plan_day_id: string | null;
  day_number: number;
  position: number;
  slot: string | null;
  kind: "activity" | "meal" | "transfer" | "hotel";
  place_id: string | null;
  name: string;
  notes: string | null;
  hub_id: string | null;
  meal_type: "breakfast" | "lunch" | "dinner" | null;
  start_time: string | null;
  end_time: string | null;
  price: number | string | null;
  price_currency: string | null;
  price_ref: string | null;
  source: SourceTag | null;
  fetched_at: string | null;
  source_url: string | null;
  needs_verification: boolean | null;
  reason: string | null;
};

export type HotelStayRow = {
  id: string;
  plan_id: string;
  hub_id: string | null;
  place_id: string | null;
  hotel_name: string | null;
  check_in_offset: number;
  check_out_offset: number;
  nightly_price: number | string | null;
  price_currency: string | null;
  source: SourceTag | null;
  fetched_at: string | null;
  source_url: string | null;
  needs_verification: boolean | null;
  reason: string | null;
};

export type TransferRow = {
  id: string;
  plan_id: string;
  from_hub_id: string | null;
  to_hub_id: string | null;
  mode: "car" | "bus" | "train" | "flight";
  distance_km: number | string | null;
  duration_minutes: number | null;
  price: number | string | null;
  price_currency: string | null;
  source: SourceTag | null;
  fetched_at: string | null;
  source_url: string | null;
  needs_verification: boolean | null;
  reason: string | null;
  from_day_offset: number | null;
  to_day_offset: number | null;
};

export type BookingRequestRow = {
  id: string;
  user_id: string;
  plan_id: string;
  plan_version: number;
  start_date: string;
  travellers: unknown;
  snapshot: unknown;
  total_inr: number | string;
  status: BookingStatus;
  payment_status: PaymentStatus;
  admin_notes: string | null;
  price_checked_at: string | null;
  created_at: string;
  updated_at: string;
};

export type BookingRequestItemRow = {
  id: string;
  request_id: string;
  plan_item_id: string | null;
  kind: string;
  name: string;
  supplier_category: string | null;
  supplier: string | null;
  hub_name: string | null;
  city: string | null;
  start_date: string | null;
  details: unknown;
  confirmation_number: string | null;
  actual_price: number | string | null;
  currency: string;
  status: "pending" | "booked" | "problem";
  booked_at: string | null;
  notes: string | null;
};

export type BookingEventRow = {
  id: string;
  request_id: string;
  status: string;
  note: string | null;
  actor: string | null;
  created_at: string;
};

export type VoucherRow = {
  id: string;
  request_item_id: string;
  storage_path: string;
  uploaded_by: string | null;
  created_at: string;
};

export type PlanJobRow = {
  id: string;
  plan_id: string | null;
  target: unknown;
  status: "queued" | "running" | "done" | "failed";
  step: number;
  progress: number;
  state: unknown;
  error: string | null;
  locked_until: string | null;
  created_at: string;
  updated_at: string;
};

export type EmailOutboxRow = {
  id: string;
  to: string;
  subject: string;
  body: string;
  status: "queued" | "sent" | "failed";
  attempts: number;
  send_after: string;
  last_error: string | null;
  created_at: string;
  sent_at: string | null;
};

export type SupplierTemplateRow = {
  id: string;
  supplier: string;
  category: string;
  url_template: string;
  placeholders: string[];
  verified_on: string | null;
  notes: string | null;
};

export type { SettingRecord };

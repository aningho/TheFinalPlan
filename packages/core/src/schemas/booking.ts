/*
 * Booking request, supplier template and settings-row schemas shared by the
 * API routes, admin actions and database mappers.
 */
import { z } from "zod";
import { isoDateSchema, priceBreakdownSchema, travellersSchema } from "./plan";

export const bookingStatusSchema = z.enum([
  "new",
  "in_progress",
  "booked",
  "problem",
  "completed",
  "cancelled",
]);
export type BookingStatus = z.infer<typeof bookingStatusSchema>;

export const paymentStatusSchema = z.enum(["unpaid", "partial", "paid", "refunded"]);
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;

export const bookingItemStatusSchema = z.enum(["pending", "booked", "problem"]);
export type BookingItemStatus = z.infer<typeof bookingItemStatusSchema>;

export const bookingSnapshotSchema = z.object({
  planId: z.string(),
  planVersion: z.number().int().positive(),
  planTitle: z.string().nullable().optional(),
  destinationName: z.string().nullable().optional(),
  mode: z.enum(["normal", "luxury"]),
  durationDays: z.number().int().positive(),
  startDate: isoDateSchema,
  travellers: travellersSchema,
  price: priceBreakdownSchema,
  captured_at: z.string(),
});
export type BookingSnapshot = z.infer<typeof bookingSnapshotSchema>;

export const settingRecordSchema = z.object({
  key: z.string(),
  value: z.unknown(),
  description: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  is_public: z.boolean().optional(),
  reviewed_at: z.string().nullable().optional(),
  reviewed_by: z.string().nullable().optional(),
  updated_at: z.string().optional(),
});
export type SettingRecord = z.infer<typeof settingRecordSchema>;

export const supplierTemplateSchema = z.object({
  id: z.string(),
  supplier: z.string(),
  category: z.string(),
  url_template: z.string(),
  placeholders: z.array(z.string()),
  verified_on: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
});
export type SupplierTemplate = z.infer<typeof supplierTemplateSchema>;

export const supplierLinkParamsSchema = z.object({
  checkin: isoDateSchema.optional(),
  checkout: isoDateSchema.optional(),
  adults: z.coerce.number().int().min(1).optional(),
  rooms: z.coerce.number().int().min(1).optional(),
  hotel_name: z.string().min(1).optional(),
  city: z.string().min(1).optional(),
  from: z.string().min(1).optional(),
  to: z.string().min(1).optional(),
  date: isoDateSchema.optional(),
});
export type SupplierLinkParams = z.infer<typeof supplierLinkParamsSchema>;

export const settingsMapSchema = z.record(z.string(), z.unknown());
export type SettingsMap = z.infer<typeof settingsMapSchema>;

export const emailMessageSchema = z.object({
  to: z.string().email(),
  subject: z.string().min(1).max(300),
  body: z.string().min(1),
});
export type EmailMessage = z.infer<typeof emailMessageSchema>;

export const usageEntrySchema = z.object({
  provider: z.string().min(1),
  units: z.number().nonnegative(),
  cost: z.number().nonnegative().nullable().optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
});
export type UsageEntry = z.infer<typeof usageEntrySchema>;

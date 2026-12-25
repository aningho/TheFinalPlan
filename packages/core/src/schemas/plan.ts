/*
 * Plan, itinerary, pricing-breakdown and traveller schemas. These are shared
 * by the database mapper, the planner engine, the pricing engine and both apps.
 */
import { z } from "zod";
import { taggedMoneySchema, taggedNumberSchema } from "./tags";

export const planModeSchema = z.enum(["normal", "luxury"]);
export type PlanMode = z.infer<typeof planModeSchema>;

export const planStatusSchema = z.enum(["draft", "review", "published", "archived"]);
export type PlanStatus = z.infer<typeof planStatusSchema>;

export const planItemKindSchema = z.enum(["activity", "meal", "transfer", "hotel"]);
export type PlanItemKind = z.infer<typeof planItemKindSchema>;

export const mealTypeSchema = z.enum(["breakfast", "lunch", "dinner"]);
export type MealType = z.infer<typeof mealTypeSchema>;

export const transferModeSchema = z.enum(["car", "bus", "train", "flight"]);
export type TransferMode = z.infer<typeof transferModeSchema>;

export const hhmmSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Expected HH:MM");
export const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD");

export const travellerSchema = z.object({
  full_name: z.string().trim().min(1).max(120),
  date_of_birth: isoDateSchema.nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
});
export type Traveller = z.infer<typeof travellerSchema>;

export const travellersSchema = z.object({
  count: z.number().int().min(1).max(20),
  details: z.array(travellerSchema).max(20).default([]),
});
export type Travellers = z.infer<typeof travellersSchema>;

export const planItemSchema = z.object({
  id: z.string().optional(),
  dayNumber: z.number().int().min(1),
  position: z.number().int().min(0).default(0),
  slot: z.string().nullable().optional(),
  kind: planItemKindSchema,
  placeId: z.string().nullable().optional(),
  name: z.string().min(1),
  notes: z.string().nullable().optional(),
  hubId: z.string().nullable().optional(),
  hubName: z.string().nullable().optional(),
  mealType: mealTypeSchema.nullable().optional(),
  startTime: hhmmSchema.nullable().optional(),
  endTime: hhmmSchema.nullable().optional(),
  price: taggedMoneySchema.nullable().optional(),
  priceRef: z.string().nullable().optional(),
});
export type PlanItem = z.infer<typeof planItemSchema>;

export const planDaySchema = z.object({
  id: z.string().optional(),
  dayNumber: z.number().int().min(1),
  dateOffset: z.number().int().min(0).default(0),
  hubId: z.string().nullable().optional(),
  hubName: z.string().nullable().optional(),
  title: z.string().nullable().optional(),
  summary: z.string().nullable().optional(),
  items: z.array(planItemSchema).default([]),
});
export type PlanDay = z.infer<typeof planDaySchema>;

export const hotelStaySchema = z.object({
  id: z.string().optional(),
  hubId: z.string().nullable().optional(),
  hubName: z.string().nullable().optional(),
  placeId: z.string().nullable().optional(),
  hotelName: z.string().nullable().optional(),
  checkInOffset: z.number().int().min(0),
  checkOutOffset: z.number().int().min(1),
  nightlyPrice: taggedMoneySchema.nullable().optional(),
});
export type HotelStay = z.infer<typeof hotelStaySchema>;

export const transferSchema = z.object({
  id: z.string().optional(),
  fromHubId: z.string().nullable().optional(),
  toHubId: z.string().nullable().optional(),
  fromHubName: z.string().nullable().optional(),
  toHubName: z.string().nullable().optional(),
  mode: transferModeSchema,
  distanceKm: z.number().nonnegative().nullable().optional(),
  durationMinutes: z.number().int().nonnegative().nullable().optional(),
  price: taggedMoneySchema.nullable().optional(),
  fromDayOffset: z.number().int().min(0).nullable().optional(),
  toDayOffset: z.number().int().min(0).nullable().optional(),
});
export type Transfer = z.infer<typeof transferSchema>;

export const priceCategorySchema = z.enum([
  "hotels",
  "intercity_transport",
  "activities",
  "food",
  "local_transport",
]);
export type PriceCategory = z.infer<typeof priceCategorySchema>;

export const priceLineSchema = z.object({
  category: priceCategorySchema,
  label: z.string(),
  detail: z.string().nullable().optional(),
  amount: taggedNumberSchema,
});
export type PriceLine = z.infer<typeof priceLineSchema>;

export const priceBreakdownSchema = z.object({
  lines: z.array(priceLineSchema),
  subtotal: taggedNumberSchema,
  buffer: taggedNumberSchema,
  fee: taggedNumberSchema,
  total: taggedNumberSchema,
  currency: z.literal("INR"),
  computed_at: z.string().optional(),
  valid_until: z.string().nullable().optional(),
  travellers: z.number().int().positive().optional(),
  settings_reviewed: z.boolean().optional(),
});
export type PriceBreakdown = z.infer<typeof priceBreakdownSchema>;

export const planContentSchema = z.object({
  title: z.string().nullable().optional(),
  days: z.array(planDaySchema).default([]),
  hotelsStay: z.array(hotelStaySchema).default([]),
  transfers: z.array(transferSchema).default([]),
});
export type PlanContent = z.infer<typeof planContentSchema>;

export const tripPlanSchema = z.object({
  id: z.string(),
  destinationId: z.string(),
  destinationName: z.string().nullable().optional(),
  countryCode: z.string().nullable().optional(),
  currency: z.string().optional(),
  durationDays: z.number().int().positive(),
  mode: planModeSchema,
  status: planStatusSchema,
  version: z.number().int().positive(),
  title: z.string().nullable().optional(),
  days: z.array(planDaySchema).default([]),
  hotelsStay: z.array(hotelStaySchema).default([]),
  transfers: z.array(transferSchema).default([]),
  priceTemplate: priceBreakdownSchema.nullable().optional(),
  generatedAt: z.string().nullable().optional(),
  publishedAt: z.string().nullable().optional(),
});
export type TripPlan = z.infer<typeof tripPlanSchema>;

/** A compact plan summary for the home cards and compare table. */
export const planCardSchema = z.object({
  id: z.string(),
  destinationId: z.string(),
  destinationName: z.string(),
  countryCode: z.string(),
  durationDays: z.number().int().positive(),
  mode: planModeSchema,
  version: z.number().int().positive(),
  status: planStatusSchema,
  title: z.string().nullable().optional(),
  hubCount: z.number().int().nonnegative(),
  nights: z.number().int().nonnegative(),
  fromPriceInr: z.number().nonnegative().nullable(),
  quoteValidUntil: z.string().nullable().optional(),
});
export type PlanCard = z.infer<typeof planCardSchema>;

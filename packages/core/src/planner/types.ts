/*
 * Shared pure types for the planner algorithms. They contain no destination,
 * city or pricing data by design.
 */
import type { LatLng } from "./geo";
import type { PlanItem } from "../schemas/plan";

export type PlannerPlace = {
  id: string;
  lat: number;
  lng: number;
  rating?: number | null;
  userRatingCount?: number | null;
  types?: string[];
  primaryType?: string | null;
  openMinutes?: number | null;
  closeMinutes?: number | null;
};

export type Cluster = {
  id: string;
  memberIds: string[];
  centre: LatLng;
  weight: number;
};

export type PlannerHub = {
  id: string;
  name: string;
  centre: LatLng;
  centrePlaceId: string | null;
  placeIds: string[];
  weight: number;
};

export type DayPlan = {
  dayNumber: number;
  dateOffset: number;
  hubId: string | null;
  hubName: string | null;
  title: string | null;
  summary: string | null;
  items: PlanItem[];
};

export type { PlanItem };

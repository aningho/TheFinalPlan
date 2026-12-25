/*
 * Chooses a transfer mode from the editable distance thresholds setting.
 */
import type { TransferMode } from "../schemas/plan";

export function chooseTransferMode(
  distanceKm: number,
  thresholds: Array<{ mode: TransferMode; max_km: number }>,
): TransferMode {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) {
    throw new Error("Transfer distance must be a non-negative number");
  }
  if (thresholds.length === 0) {
    throw new Error("No transfer mode thresholds are configured");
  }
  const sorted = [...thresholds].sort((a, b) => a.max_km - b.max_km);
  const match = sorted.find((threshold) => distanceKm <= threshold.max_km);
  return match ? match.mode : sorted[sorted.length - 1].mode;
}

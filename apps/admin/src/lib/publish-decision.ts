/*
 * Pure publish decision helper used by the admin publish action and its unit
 * test: server-side publish must fail until every pricing setting is reviewed.
 */
import { evaluatePublishGuard, type SettingRecord } from "@tripbroker/core";

export function decidePublish(input: {
  planStatus: string;
  settings: SettingRecord[];
}): { allowed: boolean; message: string } {
  if (input.planStatus === "published") {
    return { allowed: false, message: "This plan version is already published." };
  }
  if (input.planStatus === "archived") {
    return { allowed: false, message: "Archived plans cannot be published. Regenerate a new version." };
  }
  const guard = evaluatePublishGuard(input.settings);
  if (!guard.allowed) {
    return { allowed: false, message: guard.reason ?? "Pricing settings must be reviewed." };
  }
  return { allowed: true, message: "" };
}

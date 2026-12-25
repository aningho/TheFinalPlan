/*
 * Single Indian-rupee formatter using Intl.NumberFormat('en-IN'), shared by
 * the UI package, pricing displays and notification templates.
 */
export function formatInr(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Math.round(Number.isFinite(amount) ? amount : 0));
}

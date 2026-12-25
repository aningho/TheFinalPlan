/*
 * Indian-rupee money formatting plus source badge when tagged. Uses the shared
 * core formatter so every screen and email agrees.
 */
import type { Tagged } from "@tripbroker/core";
import { formatInr } from "@tripbroker/core";
import { SourceBadge } from "./SourceBadge";

export { formatInr };

export function Money({
  amount,
  showBadge = false,
  className,
}: {
  amount: number | Tagged<number>;
  showBadge?: boolean;
  className?: string;
}) {
  const numeric = typeof amount === "number" ? amount : amount.value;
  const tag = typeof amount === "number" ? null : amount;
  return (
    <span className={className}>
      {formatInr(numeric)}
      {showBadge && tag ? <SourceBadge value={tag} className="ml-1.5 align-middle" /> : null}
    </span>
  );
}

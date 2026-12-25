/*
 * Shared server-safe price breakdown table with source badges, used on the
 * booking confirmation page and the request detail page.
 */
import type { PriceBreakdown } from "@tripbroker/core";
import { Money, SourceBadge } from "@tripbroker/ui";

export function PriceTable({ breakdown }: { breakdown: PriceBreakdown }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px] text-left text-sm">
        <thead>
          <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
            <th className="py-2 pr-3">Category</th>
            <th className="py-2 pr-3">Amount</th>
            <th className="py-2 pr-3">Source</th>
            <th className="py-2">Why</th>
          </tr>
        </thead>
        <tbody>
          {breakdown.lines.map((line) => (
            <tr key={line.category} className="border-b border-line/60">
              <td className="py-2 pr-3 font-medium">{line.label}</td>
              <td className="py-2 pr-3">{Money({ amount: line.amount })}</td>
              <td className="py-2 pr-3">
                <SourceBadge value={line.amount} />
              </td>
              <td className="py-2 text-xs text-muted">{line.amount.reason || line.detail || "—"}</td>
            </tr>
          ))}
          <tr className="border-b border-line/60">
            <td className="py-2 pr-3 font-medium">Subtotal</td>
            <td className="py-2 pr-3">{Money({ amount: breakdown.subtotal })}</td>
            <td className="py-2 pr-3">
              <SourceBadge value={breakdown.subtotal} />
            </td>
            <td className="py-2 text-xs text-muted" />
          </tr>
          <tr className="border-b border-line/60">
            <td className="py-2 pr-3 font-medium">Safety buffer</td>
            <td className="py-2 pr-3">{Money({ amount: breakdown.buffer })}</td>
            <td className="py-2 pr-3">
              <SourceBadge value={breakdown.buffer} />
            </td>
            <td className="py-2 text-xs text-muted">{breakdown.buffer.reason}</td>
          </tr>
          <tr className="border-b border-line/60">
            <td className="py-2 pr-3 font-medium">Service fee</td>
            <td className="py-2 pr-3">{Money({ amount: breakdown.fee })}</td>
            <td className="py-2 pr-3">
              <SourceBadge value={breakdown.fee} />
            </td>
            <td className="py-2 text-xs text-muted">{breakdown.fee.reason}</td>
          </tr>
          <tr>
            <td className="py-2 pr-3 text-base font-semibold">Total</td>
            <td className="py-2 pr-3 text-base font-semibold">
              {Money({ amount: breakdown.total })}
            </td>
            <td className="py-2 pr-3">
              <SourceBadge value={breakdown.total} />
            </td>
            <td className="py-2 text-xs text-muted" />
          </tr>
        </tbody>
      </table>
    </div>
  );
}

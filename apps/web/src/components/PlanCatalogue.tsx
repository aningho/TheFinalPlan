"use client";

/*
 * Home catalogue: all published plan cards (3 durations x 2 modes), a
 * Normal/Luxury switch that highlights the selected mode, and a compare table
 * of duration vs mode (hubs, days, from-price). Luxury cards use navy + gold.
 */
import { useMemo, useState } from "react";
import Link from "next/link";
import { formatInr, type PlanCard } from "@tripbroker/core";
import { Badge } from "@tripbroker/ui";

function priceLabel(card: PlanCard | undefined): string {
  if (!card || card.fromPriceInr === null) return "Price not available";
  return `From ${formatInr(card.fromPriceInr)}`;
}

export function PlanCatalogue({ cards }: { cards: PlanCard[] }) {
  const [mode, setMode] = useState<"normal" | "luxury">("normal");

  const sortedCards = useMemo(
    () =>
      [...cards].sort(
        (a, b) =>
          a.durationDays - b.durationDays || a.mode.localeCompare(b.mode) || a.version - b.version,
      ),
    [cards],
  );
  const durations = useMemo(
    () => [...new Set(cards.map((card) => card.durationDays))].sort((a, b) => a - b),
    [cards],
  );
  const byKey = useMemo(
    () => new Map(cards.map((card) => [`${card.durationDays}:${card.mode}`, card])),
    [cards],
  );

  return (
    <section id="plans" className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-ink">Ready-made trips</h2>
          <p className="mt-1 text-sm text-muted">
            Pick a duration and a mode. A real person books every hotel, transfer and activity for
            you after you send a request.
          </p>
        </div>
        <div
          role="group"
          aria-label="Trip mode"
          className="inline-flex rounded-pill border border-line bg-surface p-1"
        >
          {(["normal", "luxury"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
              className={`min-h-touch rounded-pill px-4 text-sm font-semibold transition-colors ${
                mode === value
                  ? value === "luxury"
                    ? "bg-luxury text-luxury-gold"
                    : "bg-primary text-primary-foreground"
                  : "text-muted hover:bg-primary-soft"
              }`}
            >
              {value === "normal" ? "Normal" : "Luxury"}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {sortedCards.map((card) => {
          const isLuxury = card.mode === "luxury";
          const selected = card.mode === mode;
          return (
            <Link
              key={card.id}
              href={`/plans/${card.id}`}
              className={`block rounded-card border p-5 shadow-sm transition-shadow hover:shadow-md ${
                isLuxury
                  ? "border-luxury bg-luxury text-white"
                  : "border-line bg-surface text-ink"
              } ${selected ? "ring-2 ring-accent ring-offset-2 ring-offset-background" : ""}`}
              aria-label={`${card.destinationName} ${card.durationDays} day ${card.mode} plan`}
            >
              <div className="flex items-start justify-between gap-2">
                <h3
                  className={`text-lg font-semibold ${isLuxury ? "text-luxury-gold" : "text-ink"}`}
                >
                  {card.destinationName || "Destination"}
                </h3>
                <Badge tone={isLuxury ? "navy" : "teal"}>
                  {isLuxury ? "Luxury" : "Normal"}
                </Badge>
              </div>
              <p className={`mt-1 text-sm ${isLuxury ? "text-luxury-gold" : "text-muted"}`}>
                {card.durationDays} days · {card.nights} nights
              </p>
              <p className={`mt-3 text-sm ${isLuxury ? "text-white/90" : "text-ink"}`}>
                {card.hubCount} hub{card.hubCount === 1 ? "" : "s"}
              </p>
              <p className={`mt-2 text-xl font-semibold ${isLuxury ? "text-luxury-gold" : "text-primary"}`}>
                {priceLabel(card)}
              </p>
              <p
                className={`mt-3 text-sm font-semibold underline-offset-4 ${
                  isLuxury ? "text-luxury-gold" : "text-primary"
                }`}
              >
                View day-by-day plan →
              </p>
            </Link>
          );
        })}
      </div>
      {sortedCards.length < 6 ? (
        <p className="text-xs text-muted">
          Only {sortedCards.length} of the six plan shells are published right now. The owner
          publishes each plan version from the admin console.
        </p>
      ) : null}

      <div className="rounded-card border border-line bg-surface p-5 shadow-sm">
        <h2 className="text-xl font-semibold text-ink">Compare durations and modes</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                <th className="py-2 pr-4">Duration</th>
                <th className="py-2 pr-4">Days</th>
                <th className="py-2 pr-4">Normal · hubs</th>
                <th className="py-2 pr-4">Normal · from</th>
                <th className="py-2 pr-4">Luxury · hubs</th>
                <th className="py-2">Luxury · from</th>
              </tr>
            </thead>
            <tbody>
              {durations.map((duration) => {
                const normal = byKey.get(`${duration}:normal`);
                const luxury = byKey.get(`${duration}:luxury`);
                return (
                  <tr key={duration} className="border-b border-line/60 last:border-b-0">
                    <td className="py-2 pr-4 font-semibold text-ink">{duration} days</td>
                    <td className="py-2 pr-4">{duration}</td>
                    <td className="py-2 pr-4">{normal ? normal.hubCount : "Not available"}</td>
                    <td className="py-2 pr-4">{normal ? priceLabel(normal) : "Not available"}</td>
                    <td className="py-2 pr-4">{luxury ? luxury.hubCount : "Not available"}</td>
                    <td className="py-2">{luxury ? priceLabel(luxury) : "Not available"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

"use client";

/*
 * Plan detail client: day-by-day timeline (no map), hotels per night,
 * transfers, meal slots, weather (only when enabled), a budget table with
 * source badges, a date picker and traveller stepper that recompute the price
 * with priceItinerary on the client, quote validity, and Add to cart.
 */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  addDays,
  priceItinerary,
  readNumberSetting,
  type FxRateInput,
  type PlanItem,
  type PriceBreakdown,
  type SettingsMap,
  type TripPlan,
} from "@tripbroker/core";
import { Alert, Badge, Button, Card, Input, Label, Money, SourceBadge } from "@tripbroker/ui";
import { formatDateTime, humanize } from "@/lib/display";
import type { HydratedPlace } from "@/lib/hydrate";

type WeatherDay = {
  dayNumber: number;
  dateISO: string;
  forecast: {
    tempMaxC: number | null;
    tempMinC: number | null;
    precipitationMm: number | null;
    kind: "forecast" | "archive_average";
    fetched_at: string;
  } | null;
};

type WeatherResponse = {
  enabled: boolean;
  attribution?: string;
  days?: WeatherDay[];
};

const KIND_LABELS: Record<string, string> = {
  activity: "Activity",
  meal: "Meal",
  transfer: "Transfer",
  hotel: "Hotel",
};

function itemDisplay(item: PlanItem, hydrated: Record<string, HydratedPlace>) {
  if (item.placeId) {
    const place = hydrated[item.placeId];
    if (place) {
      const meta = [
        place.address,
        place.rating ? `Rating ${place.rating} (${place.userRatingCount ?? 0})` : null,
      ]
        .filter(Boolean)
        .join(" · ");
      return { name: place.name, meta: meta || null };
    }
    return { name: "Place details unavailable", meta: null };
  }
  if (item.kind === "meal") return { name: item.name, meta: "Restaurant not selected" };
  return { name: item.name, meta: null };
}

function PriceBreakdownView({
  breakdown,
  planCurrency,
}: {
  breakdown: PriceBreakdown;
  planCurrency: string;
}) {
  const showFxAttribution = (planCurrency ?? "INR").toUpperCase() !== "INR";
  return (
    <div className="space-y-3">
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
      <p className="text-xs text-muted">
        Source badges: Live = official API, Web = found online and needs verification, Estimate =
        computed from editable settings. Hover or focus a badge for its explanation.
      </p>
      {showFxAttribution ? (
        <p className="text-xs text-muted">
          Prices in {planCurrency} are converted using{" "}
          <a
            href="https://www.exchangerate-api.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary underline"
          >
            Rates By Exchange Rate API
          </a>
          .
        </p>
      ) : null}
    </div>
  );
}

export function PlanDetailClient({
  plan,
  settings,
  fxRate,
  hydrated,
  attribution,
  weatherEnabled,
  serverNow,
}: {
  plan: TripPlan;
  settings: SettingsMap;
  fxRate: FxRateInput | null;
  hydrated: Record<string, HydratedPlace>;
  attribution: string;
  weatherEnabled: boolean;
  serverNow: string;
}) {
  const router = useRouter();
  const todayISO = serverNow.slice(0, 10);
  const [startDate, setStartDate] = useState("");
  const [travellersCount, setTravellersCount] = useState(1);
  const [cartMessage, setCartMessage] = useState<string | null>(null);
  const [added, setAdded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [weather, setWeather] = useState<{ start: string; data: WeatherResponse } | null>(null);

  const isLuxury = plan.mode === "luxury";

  const priceResult = useMemo(() => {
    try {
      const breakdown = priceItinerary(
        plan,
        startDate || todayISO,
        { count: travellersCount, details: [] },
        settings,
        fxRate,
      );
      return { breakdown, error: null as string | null };
    } catch (error) {
      return {
        breakdown: null as PriceBreakdown | null,
        error: error instanceof Error ? error.message : "Could not compute the price.",
      };
    }
  }, [plan, startDate, travellersCount, settings, fxRate, todayISO]);

  const validityHours = useMemo(() => {
    try {
      return readNumberSetting(settings, "quote_validity_hours");
    } catch {
      return null;
    }
  }, [settings]);

  const validUntil = validityHours
    ? new Date(Date.parse(serverNow) + validityHours * 3_600_000).toISOString()
    : null;

  useEffect(() => {
    if (!weatherEnabled || !startDate) return;
    let cancelled = false;
    fetch(`/api/plans/${plan.id}/weather?start=${encodeURIComponent(startDate)}`)
      .then((response) => response.json())
      .then((data: WeatherResponse) => {
        if (!cancelled) setWeather({ start: startDate, data });
      })
      .catch(() => {
        if (!cancelled) setWeather({ start: startDate, data: { enabled: true, days: [] } });
      });
    return () => {
      cancelled = true;
    };
  }, [weatherEnabled, startDate, plan.id, plan.version]);

  const activeWeather = weather && weather.start === startDate ? weather.data : null;

  async function addToCart() {
    setCartMessage(null);
    if (!startDate) {
      setCartMessage("Pick a start date first.");
      return;
    }
    if (!priceResult.breakdown) {
      setCartMessage(priceResult.error ?? "Price not available.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planId: plan.id,
          startDate,
          travellers: { count: travellersCount, details: [] },
          priceSnapshot: priceResult.breakdown,
        }),
      });
      if (response.status === 401) {
        router.push(`/login?next=${encodeURIComponent(`/plans/${plan.id}`)}`);
        return;
      }
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setCartMessage(data.error ?? "Could not add this plan to the cart.");
        return;
      }
      setAdded(true);
      setCartMessage("Added to your cart.");
      router.refresh();
    } catch {
      setCartMessage("Network error while adding to the cart.");
    } finally {
      setBusy(false);
    }
  }

  const anyPlace = plan.days.some((day) => day.items.some((item) => item.placeId)) ||
    plan.hotelsStay.some((stay) => stay.placeId);

  return (
    <div className="space-y-8">
      <Card
        className={
          isLuxury ? "border-luxury bg-luxury text-white" : "border-line bg-primary-soft"
        }
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p
              className={`text-xs font-semibold uppercase tracking-wide ${
                isLuxury ? "text-luxury-gold" : "text-primary"
              }`}
            >
              {plan.destinationName ?? "Destination"} · {plan.durationDays} days
            </p>
            <h1
              className={`mt-2 text-3xl font-semibold sm:text-4xl ${
                isLuxury ? "text-luxury-gold" : "text-ink"
              }`}
            >
              {plan.title ?? `${plan.durationDays}-day ${humanize(plan.mode)} trip`}
            </h1>
            <p className={`mt-2 text-sm ${isLuxury ? "text-white/80" : "text-muted"}`}>
              Version {plan.version} · {plan.days.length} days ·{" "}
              {plan.hotelsStay.length} hotel stay{plan.hotelsStay.length === 1 ? "" : "s"} ·{" "}
              {plan.transfers.length} inter-city transfer{plan.transfers.length === 1 ? "" : "s"}
            </p>
          </div>
          <Badge tone={isLuxury ? "navy" : "teal"}>{isLuxury ? "Luxury" : "Normal"}</Badge>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card className="space-y-4">
            <h2 className="text-xl font-semibold text-ink">Choose dates and travellers</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="plan-start-date">Start date</Label>
                <Input
                  id="plan-start-date"
                  type="date"
                  min={todayISO}
                  value={startDate}
                  onChange={(event) => {
                    setStartDate(event.target.value);
                    setAdded(false);
                  }}
                />
              </div>
              <div>
                <Label htmlFor="plan-travellers">Travellers</Label>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    aria-label="Remove one traveller"
                    disabled={travellersCount <= 1}
                    onClick={() => {
                      setTravellersCount((count) => Math.max(1, count - 1));
                      setAdded(false);
                    }}
                  >
                    −
                  </Button>
                  <span
                    id="plan-travellers"
                    aria-live="polite"
                    className="min-w-10 text-center text-lg font-semibold text-ink"
                  >
                    {travellersCount}
                  </span>
                  <Button
                    variant="secondary"
                    aria-label="Add one traveller"
                    disabled={travellersCount >= 20}
                    onClick={() => {
                      setTravellersCount((count) => Math.min(20, count + 1));
                      setAdded(false);
                    }}
                  >
                    +
                  </Button>
                </div>
              </div>
            </div>
            <p className="text-xs text-muted">
              {validUntil
                ? `Quote valid until ${formatDateTime(validUntil)} (${validityHours} h from this page load).`
                : "Quote validity is not available (quote_validity_hours setting missing)."}
            </p>
          </Card>

          <Card className="space-y-3">
            <h2 className="text-xl font-semibold text-ink">Day-by-day timeline</h2>
            {plan.days.length === 0 ? (
              <p className="text-sm text-muted">This plan has no days yet.</p>
            ) : (
              plan.days.map((day) => {
                const dateISO = startDate ? addDays(startDate, day.dateOffset) : null;
                return (
                  <div key={day.dayNumber} className="rounded-lg border border-line p-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-base font-semibold text-ink">
                        Day {day.dayNumber}: {day.title ?? "Open day"}
                      </h3>
                      <span className="text-xs text-muted">
                        {day.hubName ?? "On your own"}
                        {dateISO ? ` · ${dateISO}` : ""}
                      </span>
                    </div>
                    {day.summary ? <p className="mt-1 text-sm text-muted">{day.summary}</p> : null}
                    {day.items.length === 0 ? (
                      <p className="mt-2 text-sm text-muted">No scheduled items.</p>
                    ) : (
                      <ul className="mt-3 space-y-2">
                        {day.items.map((item, index) => {
                          const display = itemDisplay(item, hydrated);
                          return (
                            <li
                              key={item.id ?? `${day.dayNumber}-${index}`}
                              className="rounded-md bg-background px-3 py-2 text-sm"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div>
                                  <span className="mr-2 font-mono text-xs text-muted">
                                    {item.startTime ?? "--:--"}
                                    {item.endTime ? `–${item.endTime}` : ""}
                                  </span>
                                  <Badge tone="neutral" className="mr-2">
                                    {KIND_LABELS[item.kind] ?? item.kind}
                                  </Badge>
                                  <span className="font-medium text-ink">{display.name}</span>
                                  {display.meta ? (
                                    <p className="mt-1 text-xs text-muted">{display.meta}</p>
                                  ) : null}
                                  {item.notes ? (
                                    <p className="mt-1 text-xs text-muted">{item.notes}</p>
                                  ) : null}
                                </div>
                                {item.price ? <Money amount={item.price} showBadge /> : null}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                );
              })
            )}
            {anyPlace ? (
              <p className="text-xs text-muted">
                {attribution}. Place names, addresses and ratings are display fields fetched for
                this page and cached briefly.
              </p>
            ) : null}
          </Card>

          <Card className="space-y-3">
            <h2 className="text-xl font-semibold text-ink">Hotels per night</h2>
            {plan.hotelsStay.length === 0 ? (
              <p className="text-sm text-muted">No hotel stays in this plan.</p>
            ) : (
              <ul className="space-y-2">
                {plan.hotelsStay.map((stay, index) => {
                  const place = stay.placeId ? hydrated[stay.placeId] : undefined;
                  const name = stay.placeId
                    ? place?.name ?? "Place details unavailable"
                    : stay.hotelName ?? "Hotel details unavailable";
                  const checkin = startDate ? addDays(startDate, stay.checkInOffset) : null;
                  const checkout = startDate ? addDays(startDate, stay.checkOutOffset) : null;
                  return (
                    <li key={stay.id ?? index} className="rounded-md bg-background px-3 py-2 text-sm">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <span className="font-medium text-ink">{name}</span>
                          <p className="text-xs text-muted">
                            {stay.hubName ?? "Hub"} · night {stay.checkInOffset + 1}–{stay.checkOutOffset}
                            {checkin && checkout ? ` (${checkin} → ${checkout})` : ""} ·{" "}
                            {stay.checkOutOffset - stay.checkInOffset} night(s)
                          </p>
                        </div>
                        {stay.nightlyPrice ? (
                          <Money amount={stay.nightlyPrice} showBadge />
                        ) : (
                          <span className="text-xs text-muted">Nightly rate estimated in the breakdown</span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card className="space-y-3">
            <h2 className="text-xl font-semibold text-ink">Inter-city transfers</h2>
            {plan.transfers.length === 0 ? (
              <p className="text-sm text-muted">No inter-city transfers in this plan.</p>
            ) : (
              <ul className="space-y-2">
                {plan.transfers.map((transfer, index) => (
                  <li key={transfer.id ?? index} className="rounded-md bg-background px-3 py-2 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <span className="font-medium text-ink">
                          {transfer.fromHubName ?? "Hub"} → {transfer.toHubName ?? "Hub"}
                        </span>
                        <p className="text-xs text-muted">
                          {humanize(transfer.mode)}
                          {transfer.distanceKm != null ? ` · ${transfer.distanceKm} km` : ""}
                          {transfer.durationMinutes != null
                            ? ` · about ${transfer.durationMinutes} min`
                            : ""}
                          {startDate && transfer.fromDayOffset != null
                            ? ` · ${addDays(startDate, transfer.fromDayOffset)}`
                            : ""}
                        </p>
                      </div>
                      {transfer.price ? (
                        <Money amount={transfer.price} showBadge />
                      ) : (
                        <span className="text-xs text-muted">Price estimated in the breakdown</span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {weatherEnabled ? (
            <Card className="space-y-3">
              <h2 className="text-xl font-semibold text-ink">Weather</h2>
              {!startDate ? (
                <p className="text-sm text-muted">Pick a start date to load weather.</p>
              ) : !activeWeather || activeWeather.enabled === false ? (
                <p className="text-sm text-muted">Weather is not available right now.</p>
              ) : (activeWeather.days ?? []).length === 0 ? (
                <p className="text-sm text-muted">Weather data could not be loaded for these dates.</p>
              ) : (
                <>
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {(activeWeather.days ?? []).map((day) => (
                      <li key={day.dayNumber} className="rounded-md bg-background px-3 py-2 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-ink">
                            Day {day.dayNumber} · {day.dateISO}
                          </span>
                          {day.forecast ? (
                            <SourceBadge
                              value={{ source: "live", fetched_at: day.forecast.fetched_at }}
                            />
                          ) : (
                            <Badge tone="neutral">Not available</Badge>
                          )}
                        </div>
                        {day.forecast ? (
                          <p className="mt-1 text-xs text-muted">
                            {day.forecast.tempMinC ?? "—"}–{day.forecast.tempMaxC ?? "—"} °C ·{" "}
                            {day.forecast.precipitationMm ?? "—"} mm rain ·{" "}
                            {day.forecast.kind === "forecast" ? "Forecast" : "5-year average"}
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-muted">
                    {activeWeather.attribution ?? "Weather data by Open-Meteo.com (CC BY 4.0)"}
                  </p>
                </>
              )}
            </Card>
          ) : null}
        </div>

        <aside className="space-y-6">
          <Card className="space-y-4 lg:sticky lg:top-4">
            <h2 className="text-lg font-semibold text-ink">Price for {travellersCount} traveller{travellersCount === 1 ? "" : "s"}</h2>
            {priceResult.breakdown ? (
              <>
                <p className="text-3xl font-semibold text-primary">
                  <Money amount={priceResult.breakdown.total} />
                </p>
                <div className="space-y-1 text-sm text-muted">
                  <p>
                    Includes hotels, inter-city transport, activities, food and local transport,
                    plus buffer and service fee.
                  </p>
                  <p>
                    {startDate ? `Start date: ${startDate}` : "Pick a start date to continue."}
                  </p>
                </div>
                <Button onClick={addToCart} disabled={busy} className="w-full">
                  {busy ? "Adding…" : "Add to cart"}
                </Button>
                {cartMessage ? (
                  <Alert tone={added ? "success" : "warning"}>
                    {cartMessage}
                    {added ? (
                      <>
                        {" "}
                        <Link href="/cart" className="font-semibold underline">
                          Open cart
                        </Link>
                      </>
                    ) : null}
                  </Alert>
                ) : null}
              </>
            ) : (
              <Alert tone="danger">
                Price not available: {priceResult.error ?? "pricing settings are incomplete."}
              </Alert>
            )}
          </Card>

          {priceResult.breakdown ? (
            <Card className="space-y-3">
              <h2 className="text-lg font-semibold text-ink">Budget breakdown</h2>
              <PriceBreakdownView
                breakdown={priceResult.breakdown}
                planCurrency={plan.currency ?? "INR"}
              />
            </Card>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

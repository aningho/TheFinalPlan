/*
 * Request detail: traveller details with copy buttons, per-item prefilled
 * supplier links (with unverified-template warning), verify price, mark as
 * booked (confirmation + actual price + voucher upload), report problem,
 * re-check prices, send final itinerary, manual status/payment dropdowns,
 * status timeline and voucher links.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  bookingSnapshotSchema,
  decryptPassport,
  readNumberSetting,
  travellersSchema,
  type SettingsMap,
} from "@tripbroker/core";
import {
  getBookingEvents,
  getBookingRequest,
  getBookingRequestItems,
  getProfile,
  getSettingsMap,
  getSupplierTemplates,
  getVouchersForRequest,
} from "@tripbroker/db";
import {
  Alert,
  Badge,
  Card,
  Input,
  Label,
  Money,
  PageHeader,
  Select,
  Textarea,
} from "@tripbroker/ui";
import { requireAdminPage } from "@/lib/auth";
import { formatDateOnly, formatDateTime, humanize, statusTone } from "@/lib/display";
import { ActionForm } from "@/components/ActionForm";
import { CopyButton } from "@/components/CopyButton";
import { PrefilledLinkPanel } from "@/components/PrefilledLinkPanel";
import {
  markItemBookedAction,
  recheckRequestPricesAction,
  reportItemProblemAction,
  saveRequestNotesAction,
  sendFinalItineraryAction,
  updatePaymentStatusAction,
  updateRequestStatusAction,
  verifyItemPriceAction,
} from "@/app/actions";

export const dynamic = "force-dynamic";

const STATUSES = ["new", "in_progress", "booked", "problem", "completed", "cancelled"];
const PAYMENT_STATUSES = ["unpaid", "partial", "paid", "refunded"];

function asString(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number") return String(value);
  return undefined;
}

function compactParams(input: Record<string, string | number | undefined>): Record<string, string | number> {
  const output: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || value === "") continue;
    output[key] = value;
  }
  return output;
}

export default async function AdminRequestDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireAdminPage();
  const admin = ctx.admin;

  const request = await getBookingRequest(admin, id);
  if (!request) notFound();

  const [items, events, voucherRows, templates, settingsMap, profile] = await Promise.all([
    getBookingRequestItems(admin, id),
    getBookingEvents(admin, id),
    getVouchersForRequest(admin, id),
    getSupplierTemplates(admin),
    getSettingsMap(admin),
    getProfile(admin, request.user_id),
  ]);

  let requesterEmail: string | null = null;
  try {
    const { data } = await admin.auth.admin.getUserById(request.user_id);
    requesterEmail = data.user?.email ?? null;
  } catch {
    requesterEmail = null;
  }

  const snapshotResult = bookingSnapshotSchema.safeParse(request.snapshot);
  const travellersResult = travellersSchema.safeParse(request.travellers);
  const snapshot = snapshotResult.success ? snapshotResult.data : null;
  const travellers = travellersResult.success ? travellersResult.data : null;

  let roomCapacity = 2;
  try {
    roomCapacity = readNumberSetting(settingsMap as SettingsMap, "room_capacity");
  } catch {
    roomCapacity = 2;
  }
  const rooms = Math.max(1, Math.ceil((travellers?.count ?? 1) / roomCapacity));

  let passportDisplay = "Not saved";
  const profileTyped = profile as {
    full_name?: string | null;
    phone?: string | null;
    passport_number_enc?: string | null;
  } | null;
  if (profileTyped?.passport_number_enc) {
    const secret = process.env.PASSPORT_ENC_KEY?.trim();
    if (!secret) {
      passportDisplay = "Not available (PASSPORT_ENC_KEY is not set)";
    } else {
      try {
        passportDisplay = await decryptPassport(profileTyped.passport_number_enc, secret);
      } catch {
        passportDisplay = "Not available (could not decrypt)";
      }
    }
  }

  const vouchersByItem = new Map<string, Array<{ id: string; path: string; url: string | null }>>();
  for (const voucher of voucherRows) {
    let url: string | null = null;
    try {
      const { data } = await admin.storage.from("vouchers").createSignedUrl(voucher.storage_path, 3600);
      url = data?.signedUrl ?? null;
    } catch {
      url = null;
    }
    const list = vouchersByItem.get(voucher.request_item_id) ?? [];
    list.push({ id: voucher.id, path: voucher.storage_path, url });
    vouchersByItem.set(voucher.request_item_id, list);
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/requests" className="text-sm font-medium text-primary underline">
          ← All requests
        </Link>
      </div>

      <PageHeader
        title={`Request ${request.id.slice(0, 8)}`}
        description={`Created ${formatDateTime(request.created_at)} · plan version ${request.plan_version} · last price check ${formatDateTime(request.price_checked_at)}`}
        actions={
          <>
            <Badge tone={statusTone(request.status)}>{humanize(request.status)}</Badge>
            <Badge tone={statusTone(request.payment_status)}>
              {humanize(request.payment_status)}
            </Badge>
            <CopyButton value={request.id} label="Copy request id" />
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold text-ink">Customer</h2>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">Email:</span>
            <span className="font-medium">{requesterEmail ?? "Not available"}</span>
            {requesterEmail ? <CopyButton value={requesterEmail} label="Copy email" /> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">Name:</span>
            <span className="font-medium">{profileTyped?.full_name || snapshot?.travellers.details[0]?.full_name || "Not available"}</span>
            {profileTyped?.full_name ? <CopyButton value={profileTyped.full_name} label="Copy name" /> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">Phone:</span>
            <span className="font-medium">{profileTyped?.phone || "Not available"}</span>
            {profileTyped?.phone ? <CopyButton value={profileTyped.phone} label="Copy phone" /> : null}
          </div>
          <div className="text-sm">
            <span className="text-muted">Passport number (admin only):</span>{" "}
            <span className="font-medium">{passportDisplay}</span>
          </div>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-lg font-semibold text-ink">Travellers</h2>
          {!travellers ? (
            <Alert tone="warning">Traveller data could not be read.</Alert>
          ) : (
            <>
              <p className="text-sm text-muted">Count: {travellers.count}</p>
              {travellers.details.length === 0 ? (
                <p className="text-sm text-muted">No traveller names were supplied.</p>
              ) : (
                <ul className="space-y-2">
                  {travellers.details.map((traveller, index) => (
                    <li key={`${traveller.full_name}-${index}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-background px-3 py-2 text-sm">
                      <div>
                        <span className="font-medium">{traveller.full_name}</span>
                        {traveller.date_of_birth ? (
                          <span className="ml-2 text-xs text-muted">DOB {traveller.date_of_birth}</span>
                        ) : null}
                        {traveller.notes ? (
                          <p className="text-xs text-muted">{traveller.notes}</p>
                        ) : null}
                      </div>
                      <CopyButton value={traveller.full_name} label="Copy" />
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </Card>

        <Card className="space-y-2">
          <h2 className="text-lg font-semibold text-ink">Plan snapshot</h2>
          {snapshot ? (
            <>
              <p className="text-sm">
                <span className="text-muted">Plan:</span> {snapshot.planTitle ?? "Not available"}
              </p>
              <p className="text-sm">
                <span className="text-muted">Destination:</span>{" "}
                {snapshot.destinationName ?? "Not available"}
              </p>
              <p className="text-sm">
                <span className="text-muted">Mode / duration:</span> {humanize(snapshot.mode)} ·{" "}
                {snapshot.durationDays} days
              </p>
              <p className="text-sm">
                <span className="text-muted">Start date:</span> {formatDateOnly(snapshot.startDate)}
              </p>
              <p className="text-sm">
                <span className="text-muted">Quoted total:</span>{" "}
                <Money amount={snapshot.price.total} showBadge />
              </p>
              <p className="text-xs text-muted">Snapshot captured {formatDateTime(snapshot.captured_at)}</p>
            </>
          ) : (
            <Alert tone="warning">Snapshot data could not be read.</Alert>
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold text-ink">Status (manual)</h2>
          <ActionForm action={updateRequestStatusAction} submitLabel="Update status">
            <input type="hidden" name="requestId" value={request.id} />
            <div>
              <Label htmlFor="request-status">Status</Label>
              <Select id="request-status" name="status" defaultValue={request.status}>
                {STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {humanize(status)}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="request-status-note">Note for timeline / customer email</Label>
              <Input id="request-status-note" name="note" />
            </div>
          </ActionForm>
          <p className="text-xs text-muted">
            Status changes write booking_events + audit_log and queue a status email to the
            customer.
          </p>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-lg font-semibold text-ink">Payment (manual only)</h2>
          <ActionForm action={updatePaymentStatusAction} submitLabel="Set payment status">
            <input type="hidden" name="requestId" value={request.id} />
            <div>
              <Label htmlFor="payment-status">Payment status</Label>
              <Select id="payment-status" name="paymentStatus" defaultValue={request.payment_status}>
                {PAYMENT_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {humanize(status)}
                  </option>
                ))}
              </Select>
            </div>
          </ActionForm>
          <p className="text-xs text-muted">No payment gateway; this is a record only.</p>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-lg font-semibold text-ink">Admin notes</h2>
          <ActionForm action={saveRequestNotesAction} submitLabel="Save notes">
            <input type="hidden" name="requestId" value={request.id} />
            <Textarea name="adminNotes" rows={4} defaultValue={request.admin_notes ?? ""} />
          </ActionForm>
        </Card>
      </div>

      <div className="flex flex-wrap gap-4">
        <Card className="min-w-64 flex-1 space-y-2">
          <h2 className="text-base font-semibold text-ink">Re-check prices</h2>
          <p className="text-xs text-muted">
            Recomputes the quote from the current plan version and reviewed settings; a big change
            queues an alert email.
          </p>
          <ActionForm action={recheckRequestPricesAction} submitLabel="Re-check prices" buttonVariant="secondary">
            <input type="hidden" name="requestId" value={request.id} />
          </ActionForm>
        </Card>
        <Card className="min-w-64 flex-1 space-y-2">
          <h2 className="text-base font-semibold text-ink">Send final itinerary</h2>
          <p className="text-xs text-muted">Queues the final itinerary email to the customer.</p>
          <ActionForm action={sendFinalItineraryAction} submitLabel="Queue final itinerary email">
            <input type="hidden" name="requestId" value={request.id} />
          </ActionForm>
        </Card>
      </div>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-ink">Booking items</h2>
        {items.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">
              No booking items were attached to this request. Ask the customer to resend the
              request, or add items by hand in the database.
            </p>
          </Card>
        ) : (
          items.map((item) => {
            const details =
              item.details && typeof item.details === "object"
                ? (item.details as Record<string, unknown>)
                : {};
            const categoryTemplates = templates.filter(
              (template) => template.category === item.supplier_category,
            );
            const params = compactParams({
              city: asString(details.city) ?? item.city ?? item.hub_name ?? undefined,
              checkin: asString(details.checkin) ?? item.start_date ?? undefined,
              checkout: asString(details.checkout),
              adults: travellers?.count,
              rooms,
              hotel_name: asString(details.hotel_name),
              from: asString(details.from),
              to: asString(details.to),
              date: asString(details.date) ?? item.start_date ?? undefined,
            });
            const vouchers = vouchersByItem.get(item.id) ?? [];

            return (
              <Card key={item.id} className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold text-ink">
                      {item.name}{" "}
                      <span className="text-sm font-normal text-muted">({humanize(item.kind)})</span>
                    </h3>
                    <p className="mt-1 text-xs text-muted">
                      Supplier category: {item.supplier_category || "Not available"}
                      {item.city ? ` · City: ${item.city}` : ""}
                      {item.start_date ? ` · Date: ${formatDateOnly(item.start_date)}` : ""}
                    </p>
                  </div>
                  <Badge tone={statusTone(item.status)}>{humanize(item.status)}</Badge>
                </div>

                {item.confirmation_number ? (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-muted">Confirmation:</span>
                    <span className="font-mono font-semibold">{item.confirmation_number}</span>
                    <CopyButton value={item.confirmation_number} label="Copy confirmation" />
                  </div>
                ) : null}
                {item.actual_price !== null && item.actual_price !== undefined ? (
                  <p className="text-sm">
                    <span className="text-muted">Actual price:</span>{" "}
                    <Money amount={Number(item.actual_price)} />
                  </p>
                ) : null}
                {item.booked_at ? (
                  <p className="text-xs text-muted">Booked {formatDateTime(item.booked_at)}</p>
                ) : null}

                <div className="rounded-lg border border-line bg-background p-3">
                  <h4 className="mb-2 text-sm font-semibold text-ink">Supplier page</h4>
                  <PrefilledLinkPanel templates={categoryTemplates} params={params} />
                </div>

                {vouchers.length > 0 ? (
                  <div className="space-y-1">
                    <h4 className="text-sm font-semibold text-ink">Vouchers</h4>
                    <ul className="space-y-1 text-sm">
                      {vouchers.map((voucher) => (
                        <li key={voucher.id} className="flex flex-wrap items-center gap-2">
                          <code className="rounded bg-background px-1 py-0.5 text-xs">{voucher.path}</code>
                          {voucher.url ? (
                            <a
                              href={voucher.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-semibold text-primary underline"
                            >
                              Open voucher (1 h link)
                            </a>
                          ) : (
                            <span className="text-xs text-muted">Link unavailable</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className="grid gap-4 lg:grid-cols-3">
                  <div className="rounded-lg border border-line p-3">
                    <h4 className="mb-2 text-sm font-semibold text-ink">Verify on page</h4>
                    <ActionForm action={verifyItemPriceAction} submitLabel="Verify on page" buttonVariant="secondary" compact>
                      <input type="hidden" name="itemId" value={item.id} />
                      <input type="hidden" name="requestId" value={request.id} />
                      <div>
                        <Label htmlFor={`verify-price-${item.id}`}>Real price (INR)</Label>
                        <Input
                          id={`verify-price-${item.id}`}
                          name="actualPrice"
                          type="number"
                          min="0"
                          step="0.01"
                          required
                          defaultValue={item.actual_price ?? ""}
                        />
                      </div>
                      <div>
                        <Label htmlFor={`verify-note-${item.id}`}>Note</Label>
                        <Input id={`verify-note-${item.id}`} name="note" />
                      </div>
                    </ActionForm>
                  </div>

                  <div className="rounded-lg border border-line p-3">
                    <h4 className="mb-2 text-sm font-semibold text-ink">Mark as booked</h4>
                    <ActionForm action={markItemBookedAction} submitLabel="Mark as booked" compact>
                      <input type="hidden" name="itemId" value={item.id} />
                      <input type="hidden" name="requestId" value={request.id} />
                      <div>
                        <Label htmlFor={`confirmation-${item.id}`}>Confirmation number</Label>
                        <Input
                          id={`confirmation-${item.id}`}
                          name="confirmationNumber"
                          required
                          defaultValue={item.confirmation_number ?? ""}
                        />
                      </div>
                      <div>
                        <Label htmlFor={`book-price-${item.id}`}>Actual price (INR)</Label>
                        <Input
                          id={`book-price-${item.id}`}
                          name="actualPrice"
                          type="number"
                          min="0"
                          step="0.01"
                          required
                          defaultValue={item.actual_price ?? ""}
                        />
                      </div>
                      <div>
                        <Label htmlFor={`voucher-${item.id}`}>Voucher file (PDF or image)</Label>
                        <Input
                          id={`voucher-${item.id}`}
                          name="voucher"
                          type="file"
                          accept=".pdf,image/*"
                          className="py-1.5"
                        />
                      </div>
                      <div>
                        <Label htmlFor={`book-note-${item.id}`}>Note</Label>
                        <Input id={`book-note-${item.id}`} name="note" />
                      </div>
                    </ActionForm>
                  </div>

                  <div className="rounded-lg border border-line p-3">
                    <h4 className="mb-2 text-sm font-semibold text-ink">Report a problem</h4>
                    <ActionForm action={reportItemProblemAction} submitLabel="Report problem" buttonVariant="danger" compact>
                      <input type="hidden" name="itemId" value={item.id} />
                      <input type="hidden" name="requestId" value={request.id} />
                      <div>
                        <Label htmlFor={`problem-note-${item.id}`}>What went wrong?</Label>
                        <Input id={`problem-note-${item.id}`} name="note" required />
                      </div>
                    </ActionForm>
                  </div>
                </div>

                {item.notes ? (
                  <p className="whitespace-pre-line text-xs text-muted">Notes: {item.notes}</p>
                ) : null}
              </Card>
            );
          })
        )}
      </section>

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold text-ink">Status timeline</h2>
        {events.length === 0 ? (
          <p className="text-sm text-muted">No events recorded yet.</p>
        ) : (
          <ol className="space-y-2 border-l-2 border-line pl-4">
            {events.map((event) => (
              <li key={event.id} className="text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={statusTone(event.status)}>{humanize(event.status)}</Badge>
                  <span className="text-xs text-muted">{formatDateTime(event.created_at)}</span>
                </div>
                {event.note ? <p className="mt-1 text-ink">{event.note}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}

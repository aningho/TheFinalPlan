/*
 * Destinations admin: add/edit destinations. Adding a new country is data only
 * (country code, name, currency, hub hints) — no code change.
 */
import { getDestinations } from "@tripbroker/db";
import { Alert, Badge, Button, Card, Input, Label, PageHeader, Textarea } from "@tripbroker/ui";
import { requireAdminPage } from "@/lib/auth";
import { ActionForm } from "@/components/ActionForm";
import { saveDestinationAction } from "@/app/actions";

export const dynamic = "force-dynamic";

type DestinationRecord = {
  id: string;
  country_code: string;
  name: string;
  currency: string;
  default_hubs_hint: unknown;
  is_active: boolean;
};

function hubsToText(raw: unknown): string {
  if (!Array.isArray(raw)) return "";
  return raw
    .map((item) => {
      if (typeof item === "string") return item;
      if (item && typeof item === "object" && "name" in item) {
        return String((item as { name: unknown }).name ?? "");
      }
      return "";
    })
    .filter(Boolean)
    .join("\n");
}

function DestinationForm({ destination }: { destination?: DestinationRecord }) {
  const prefix = destination?.id ?? "new";
  return (
    <ActionForm
      action={saveDestinationAction}
      submitLabel={destination ? "Save destination" : "Add destination"}
    >
      {destination ? <input type="hidden" name="id" value={destination.id} /> : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <Label htmlFor={`country-${prefix}`}>Country code</Label>
          <Input
            id={`country-${prefix}`}
            name="country_code"
            required
            placeholder="CC"
            defaultValue={destination?.country_code ?? ""}
            maxLength={3}
          />
        </div>
        <div>
          <Label htmlFor={`name-${prefix}`}>Name</Label>
          <Input
            id={`name-${prefix}`}
            name="name"
            required
            placeholder="Destination name"
            defaultValue={destination?.name ?? ""}
          />
        </div>
        <div>
          <Label htmlFor={`currency-${prefix}`}>Currency</Label>
          <Input
            id={`currency-${prefix}`}
            name="currency"
            required
            placeholder="CUR"
            defaultValue={destination?.currency ?? ""}
            maxLength={3}
          />
        </div>
      </div>
      <div>
        <Label htmlFor={`hubs-${prefix}`}>
          Default hub hints (one per line; used to name planner hubs)
        </Label>
        <Textarea
          id={`hubs-${prefix}`}
          name="hubs"
          rows={4}
          defaultValue={hubsToText(destination?.default_hubs_hint)}
        />
      </div>
      <label className="flex min-h-touch items-center gap-2 text-sm text-ink">
        <input type="checkbox" name="is_active" defaultChecked={destination?.is_active ?? true} />
        Active (visible to the user site)
      </label>
    </ActionForm>
  );
}

export default async function AdminDestinationsPage() {
  const ctx = await requireAdminPage();
  const rows = (await getDestinations(ctx.admin)) as DestinationRecord[];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Destinations"
        description="Each destination is one row here. Adding another country later is rows only — no code change."
      />
      <Alert tone="info">
        Hub hints are only name suggestions for the planner: hub coordinates and centre place ids
        come from the fetched Places pool.
      </Alert>
      {rows.map((destination) => (
        <Card key={destination.id} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-ink">
              {destination.name} <span className="text-sm font-normal text-muted">({destination.country_code})</span>
            </h2>
            <Badge tone={destination.is_active ? "teal" : "neutral"}>
              {destination.is_active ? "Active" : "Inactive"}
            </Badge>
          </div>
          <DestinationForm destination={destination} />
        </Card>
      ))}
      <Card className="space-y-3">
        <h2 className="text-lg font-semibold text-ink">Add a destination</h2>
        <DestinationForm />
      </Card>
      <Card>
        <p className="text-sm text-muted">
          After adding a destination, seed the six plan shell rows (6/9/15 days × Normal/Luxury)
          and review the pricing/planner settings for it.
        </p>
        <div className="mt-3">
          <Button variant="ghost" disabled>
            Info only
          </Button>
        </div>
      </Card>
    </div>
  );
}

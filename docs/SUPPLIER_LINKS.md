# Supplier links — templates, placeholders and verification

The owner books every hotel, transfer and activity by hand. TripBroker only builds a **prefilled
supplier page** from an editable template so the admin can open the right page faster.

## Where templates live

- Table `supplier_link_templates` (`supplier`, `category`, `url_template`, `placeholders`,
  `verified_on`, `notes`), seeded by `supabase/seed.sql` with `verified_on = null`.
- Edited in **Admin → Settings → Supplier link templates** (supplier, category, template, notes).
- No supplier URL is hardcoded in application code.

## Placeholder rules (`buildSupplierLink`)

`packages/core/src/links/build-supplier-link.ts`:

1. Replaces every `{placeholder}` with `encodeURIComponent(value.trim())`.
2. **Throws** if a placeholder has no value, is empty, or any `{` / `}` remains in the result.
3. Rejects templates with no placeholders and URLs that are not `https`.
4. `templatePlaceholders()` lists placeholders sorted and unique.
5. `buildSampleSupplierLink(template, todayISO)` builds the admin TEST LINK with sample values.

Allowed placeholder names:

`{checkin} {checkout} {adults} {rooms} {hotel_name} {city} {from} {to} {date}`

## Seeded templates (all `verified_on = null`)

| Supplier | Category | Template | Placeholders |
|---|---|---|---|
| Booking.com | hotels | `https://www.booking.com/searchresults.html?ss={city}&checkin={checkin}&checkout={checkout}&group_adults={adults}&no_rooms={rooms}` | city, checkin, checkout, adults, rooms |
| Agoda | hotels | `https://www.agoda.com/search?city={city}&checkIn={checkin}&checkOut={checkout}&adults={adults}&rooms={rooms}` | city, checkin, checkout, adults, rooms |
| Google Flights | flights | `https://www.google.com/travel/flights?q=Flights%20to%20{to}%20from%20{from}%20on%20{date}` | from, to, date |
| Vietnam Railways | trains | `https://dsvn.vn/#/tim-kiem?from={from}&to={to}&date={date}` | from, to, date |
| Baolau | trains | `https://www.baolau.com/en/booking/?from={from}&to={to}&date={date}` | from, to, date |
| 12Go | trains | `https://12go.asia/en/travel/{from}/{to}?date={date}` | from, to, date |
| 12Go | buses | `https://12go.asia/en/travel/{from}/{to}?date={date}` | from, to, date |
| Klook | activities | `https://www.klook.com/en-US/search/?query={city}` | city |
| Viator | activities | `https://www.getyourguide.com/s/?q={city}` — see seed for exact rows | city |
| GetYourGuide | activities | `https://www.getyourguide.com/s/?q={city}` | city |

These are **best-known shapes only**. URL formats change; `verified_on = null` tells the admin
they must be tested.

## How the admin verifies a template

1. Admin → Settings → Supplier link templates.
2. Edit the template if needed and press **TEST LINK**. The button builds a sample URL from the
   current textarea value (`buildSampleSupplierLink` with dates 30–33 days from today and sample
   city/origin/destination). Unknown placeholders or invalid URLs show an inline error.
3. Open the test link in a new tab and confirm the supplier site fills the search correctly
   (correct path, query parameter names, date format).
4. Press **Mark verified today** → sets `verified_on` to today's date (the server re-validates the
   template with the sample builder before saving).

## How prefilled links work on a request

Booking request items are seeded when the customer sends a request
(`apps/web/src/lib/request-items.ts`):

- **Hotels** (`category = hotels`): `city`, `checkin`, `checkout`, `adults`, `rooms`.
- **Transfers** (`category = flights / trains / buses`): `from`, `to`, `date` (car transfers use
  the `buses` template category).
- **Activities** (`category = activities`): `city`, `date`.

On the admin request detail page, each item shows a supplier template picker for its category, an
amber warning when the chosen template is unverified, and **Open prefilled page** (opens in a new
tab). The link is built in the browser with `buildSupplierLink`; if a required value is missing the
item shows an error instead of a broken URL.

## Tests

- `packages/core/__tests__/supplier-links.test.ts` checks placeholder extraction, URL encoding,
  missing/empty values, non-https/malformed templates, and every seeded template fills without
  leaving `{...}` behind.
- Optionally run against a live site with the TEST LINK button before marking a template verified.

/*
 * Supplier link builder: substitutes {placeholders}, URL-encodes every value,
 * and throws if anything remains unfilled. Templates and params are data from
 * the database / request; nothing is guessed here.
 */
export class SupplierLinkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SupplierLinkError";
  }
}

const PLACEHOLDER_PATTERN = /\{([a-zA-Z0-9_]+)\}/g;

/** All placeholder names used by a template, sorted and unique. */
export function templatePlaceholders(template: string): string[] {
  const names = new Set<string>();
  for (const match of template.matchAll(PLACEHOLDER_PATTERN)) {
    names.add(match[1]);
  }
  return [...names].sort();
}

/** True only once an admin has tested and dated a supplier template. */
export function isTemplateVerified(template: { verified_on?: string | null }): boolean {
  return Boolean(template.verified_on);
}

/**
 * Builds a supplier URL from a template and params. Throws on any missing or
 * empty value, any leftover placeholder, or a non-https result.
 */
export function buildSupplierLink(
  template: string,
  params: Record<string, string | number | null | undefined>,
): string {
  if (typeof template !== "string" || template.trim() === "") {
    throw new SupplierLinkError("Supplier link template is empty");
  }

  const seen = new Set<string>();
  const replaced = template.replace(PLACEHOLDER_PATTERN, (_match, name: string) => {
    seen.add(name);
    const value = params[name];
    if (value === undefined || value === null || String(value).trim() === "") {
      throw new SupplierLinkError(`Missing value for placeholder {${name}}`);
    }
    return encodeURIComponent(String(value).trim());
  });

  if (/[{}]/.test(replaced)) {
    throw new SupplierLinkError("Template contains an unfilled or malformed placeholder");
  }
  if (seen.size === 0) {
    throw new SupplierLinkError("Template has no placeholders to fill");
  }

  let url: URL;
  try {
    url = new URL(replaced);
  } catch {
    throw new SupplierLinkError("Template did not produce a valid URL");
  }
  if (url.protocol !== "https:") {
    throw new SupplierLinkError("Supplier links must use https");
  }
  return url.toString();
}

/** Sample values used by the admin TEST LINK action; dates come from the caller. */
export function sampleLinkParams(todayISO: string): Record<string, string> {
  const plus = (days: number) => {
    const [year, month, day] = todayISO.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day + days));
    return date.toISOString().slice(0, 10);
  };
  return {
    checkin: plus(30),
    checkout: plus(33),
    adults: "2",
    rooms: "1",
    hotel_name: "Sample Hotel",
    city: "Sample City",
    from: "Sample Origin",
    to: "Sample Destination",
    date: plus(30),
  };
}

/**
 * Builds a test URL for an admin template. Unknown placeholders throw so the
 * TEST LINK button surfaces them instead of silently hiding them.
 */
export function buildSampleSupplierLink(template: string, todayISO: string): string {
  return buildSupplierLink(template, sampleLinkParams(todayISO));
}

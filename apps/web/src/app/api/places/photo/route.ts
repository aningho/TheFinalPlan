/*
 * Server-side Google Places photo proxy. Keeps the API key on the server and
 * streams the image bytes through the PlacesProvider adapter; never scrapes.
 */
import type { NextRequest } from "next/server";
import { createPlacesProviderFromEnv } from "@tripbroker/core/providers";

export const dynamic = "force-dynamic";

const PHOTO_NAME_PATTERN = /^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/;

export async function GET(request: NextRequest) {
  const name = request.nextUrl.searchParams.get("name") ?? "";
  if (!PHOTO_NAME_PATTERN.test(name)) {
    return Response.json({ error: "invalid photo name" }, { status: 400 });
  }
  const widthParam = Number(request.nextUrl.searchParams.get("w") ?? "800");
  const width = Math.min(1600, Math.max(100, Number.isFinite(widthParam) ? widthParam : 800));

  const provider = createPlacesProviderFromEnv(process.env);
  if (!provider?.fetchPhoto) {
    return Response.json({ error: "places_not_configured" }, { status: 503 });
  }

  try {
    const photo = await provider.fetchPhoto(name, width);
    if (!photo) return new Response("Not found", { status: 404 });
    return new Response(photo.body, {
      status: 200,
      headers: {
        "Content-Type": photo.contentType,
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch {
    return new Response("Upstream error", { status: 502 });
  }
}

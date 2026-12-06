import { placesConfig } from "@/lib/places/env";
import { PLACES_FIELD_MASK, searchText } from "@/lib/places/google-client";

async function main(): Promise<void> {
  const config = placesConfig();
  if (!config.apiKey) {
    console.error("GOOGLE_PLACES_API_KEY is not set. Add it to .env.local first.");
    process.exitCode = 1;
    return;
  }

  const query = process.argv.slice(2).join(" ").trim() || "top tourist attractions in Jaipur";

  console.log(`Query: ${query}`);
  console.log(`Field mask: ${PLACES_FIELD_MASK}`);
  console.log(`Daily limit: ${config.dailyLimit}; this probe makes one request.`);

  const result = await searchText({ textQuery: query, regionCode: "IN" });
  console.log(`Usable tourist places: ${result.places.length}`);
  console.log(`nextPageToken: ${result.nextPageToken ? "present" : "absent"}`);
  console.log(JSON.stringify(result.places.slice(0, 5), null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

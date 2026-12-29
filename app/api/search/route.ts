import { NextResponse } from "next/server";
import { askNominatim } from "@/lib/nominatim";
import { fromThisSite } from "@/lib/same-origin";
import { inServiceArea } from "@/lib/service-area";
import { SEARCH_COUNTRY_CODES } from "@/lib/service-area-shape";

// Prefer results around Philadelphia without excluding other places.
const PHILADELPHIA_VIEWBOX = "-75.30,40.14,-74.95,39.86";

type NominatimResult = {
  display_name: string;
  lat: string;
  lon: string;
  category?: string;
  type?: string;
  addresstype?: string;
  place_rank?: number;
  // [south, north, west, east], as strings.
  boundingbox?: string[];
};

// The search text arrives in the request body, not the URL, so an address
// someone looks up never lands in request logs. Never log it here either.
export async function POST(request: Request) {
  // Only the app's own pages: every call goes on to Nominatim in our name.
  if (!fromThisSite(request)) return new NextResponse(null, { status: 403 });

  const body: unknown = await request.json().catch(() => null);
  const raw = (body as { q?: unknown } | null)?.q;
  const query = typeof raw === "string" ? raw.trim().slice(0, 200) : "";

  if (!query) {
    return NextResponse.json([]);
  }

  try {
    const rawResults = await askNominatim<NominatimResult[]>("search", {
      q: query,
      format: "jsonv2",
      limit: "5",
      addressdetails: "0",
      // Only the places ICEPik covers (lib/service-area-shape.ts).
      countrycodes: SEARCH_COUNTRY_CODES.join(","),
      viewbox: PHILADELPHIA_VIEWBOX,
    });

    // What kind of place each result is, and how big, so the app can tell a
    // city or a park from an address before putting a pin there.
    // Only places ICEPik covers (lib/service-area.ts): the search's country
    // codes let American Samoa through.
    const covered = rawResults.filter((item) => inServiceArea({ lat: Number(item.lat), lng: Number(item.lon) }));
    const results = covered.map((item) => ({
      display_name: item.display_name,
      lat: item.lat,
      lon: item.lon,
      category: typeof item.category === "string" ? item.category : null,
      type: typeof item.type === "string" ? item.type : null,
      addresstype: typeof item.addresstype === "string" ? item.addresstype : null,
      place_rank: typeof item.place_rank === "number" ? item.place_rank : null,
      boundingbox:
        Array.isArray(item.boundingbox) && item.boundingbox.length === 4
          ? item.boundingbox.map(String)
          : null,
    }));

    return NextResponse.json(results);
  } catch {
    return NextResponse.json(
      { error: "Search service unavailable" },
      { status: 502 },
    );
  }
}

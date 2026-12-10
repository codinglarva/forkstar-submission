import type { ExternalSearchPlace } from "@/components/restaurant-search";
import { privateJson } from "@/lib/data/http";

const searchEndpoint = "https://naverapihub.apigw.ntruss.com/search/v1/local";
const coordinateScale = 10_000_000;
const titleEntities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  "#39": "'",
  nbsp: " ",
};

type NaverPlace = Partial<Record<"title" | "roadAddress" | "address" | "mapx" | "mapy" | "link", unknown>>;

function readText(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function readCoordinate(value: unknown) {
  if (typeof value === "number") return value;
  const text = readText(value);
  return text ? Number(text) : Number.NaN;
}

function toSearchPlace(value: unknown): ExternalSearchPlace | null {
  if (!value || typeof value !== "object") return null;
  const place = value as NaverPlace;
  const name = readText(place.title)
    .replace(/<\/?b>/gi, "")
    .replace(/&(amp|lt|gt|quot|apos|#39|nbsp);/g, (_, entity: string) => titleEntities[entity])
    .trim();
  const address = readText(place.roadAddress) || readText(place.address);
  const x = readCoordinate(place.mapx);
  const y = readCoordinate(place.mapy);

  if (!name || !address || !Number.isFinite(x) || !Number.isFinite(y) || (x === 0 && y === 0)) return null;

  const scale = Math.abs(x) > 180 || Math.abs(y) > 90 ? coordinateScale : 1;
  const longitude = x / scale;
  const latitude = y / scale;
  if (Math.abs(longitude) > 180 || Math.abs(latitude) > 90) return null;

  return { name, address, latitude, longitude, sourceUrl: readText(place.link) || null };
}

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q")?.trim();
  if (!query) return privateJson({ error: "search_query_required" }, 400);

  const clientId = process.env.NAVER_SEARCH_CLIENT_ID?.trim();
  const clientSecret = process.env.NAVER_SEARCH_CLIENT_SECRET?.trim();
  const unavailable = () => privateJson({ error: "external_search_unavailable" }, 503);
  if (!clientId || !clientSecret) return unavailable();

  const url = new URL(searchEndpoint);
  url.searchParams.set("query", query);
  url.searchParams.set("display", "5");

  try {
    const response = await fetch(url, {
      headers: {
        "X-NCP-APIGW-API-KEY-ID": clientId,
        "X-NCP-APIGW-API-KEY": clientSecret,
      },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(6_000)]),
    });
    if (!response.ok) return unavailable();

    const payload: { items?: unknown } | null = await response.json();
    if (!payload || !Array.isArray(payload.items)) return unavailable();

    const results = payload.items.map(toSearchPlace).filter((place) => place !== null);
    return privateJson({ results });
  } catch {
    return unavailable();
  }
}

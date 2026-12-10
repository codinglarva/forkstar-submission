import type { CreateCollectionPlaceRequest, CreateCollectionPlaceResponse } from "@/lib/contracts";
import { privateJson } from "@/lib/data/http";
import { isUuid } from "@/lib/data/ids";
import { getSignedInUserId } from "@/lib/data/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";

function parsePlace(input: unknown): CreateCollectionPlaceRequest | null {
  if (!input || typeof input !== "object") return null;

  const place = input as Partial<Record<keyof CreateCollectionPlaceRequest, unknown>>;
  if (place.confirmed !== true) return null;
  if (typeof place.name !== "string" || typeof place.address !== "string") return null;
  if (place.neighborhood != null && typeof place.neighborhood !== "string") return null;

  const name = place.name.trim();
  const address = place.address.trim();
  const neighborhood = place.neighborhood?.trim() || null;
  if (!name || name.length > 100 || !address || address.length > 300) return null;
  if (neighborhood && neighborhood.length > 100) return null;

  const { latitude, longitude } = place;
  if (typeof latitude !== "number" || !Number.isFinite(latitude) || Math.abs(latitude) > 90) return null;
  if (typeof longitude !== "number" || !Number.isFinite(longitude) || Math.abs(longitude) > 180) return null;

  return { name, address, neighborhood, latitude, longitude, confirmed: true };
}

export async function POST(request: Request, { params }: { params: Promise<{ collectionId: string }> }) {
  const { collectionId } = await params;
  if (!isUuid(collectionId)) return privateJson({ error: "invalid_collection_id" }, 400);

  const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") return privateJson({ error: "invalid_place_request" }, 400);

  const place = parsePlace(await request.json().catch(() => null));
  if (!place) return privateJson({ error: "invalid_place_request" }, 400);

  try {
    const supabase = await createServerSupabaseClient(request);
    if (!(await getSignedInUserId(supabase))) {
      return privateJson({ error: "sign_in_required" }, 401);
    }

    const { data, error } = await supabase
      .rpc("add_public_collection_place", {
        p_collection_id: collectionId,
        p_name: place.name,
        p_address: place.address,
        p_neighborhood: place.neighborhood,
        p_latitude: place.latitude,
        p_longitude: place.longitude,
        p_confirmed: place.confirmed,
      })
      .single()
      .overrideTypes<{ place_id: string; created: boolean }, { merge: false }>();

    if (error?.code === "42501") return privateJson({ error: "collection_owner_required" }, 403);
    if (error?.code === "P0002") return privateJson({ error: "collection_not_found" }, 404);
    if (error?.code === "22023") return privateJson({ error: "invalid_place_request" }, 400);
    if (error) throw error;
    if (!data) throw new Error("Place registration returned no record");

    return privateJson<CreateCollectionPlaceResponse>({ placeId: data.place_id }, data.created ? 201 : 200);
  } catch (error) {
    console.error("Unable to add place to collection", error);
    return privateJson({ error: "place_save_failed" }, 500);
  }
}

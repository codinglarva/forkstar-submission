import "server-only";

import type { CreateForkRequest, ForkRecord, SavedSpot } from "@/lib/contracts";
import type { createServerSupabaseClient } from "@/lib/supabase/server";
import { toPlaceSummary, type PlaceRow } from "./collections";

interface ForkRow {
  place_id: string;
  saved_at: string;
}

function toForkRecord(row: ForkRow): ForkRecord {
  return { placeId: row.place_id, savedAt: new Date(row.saved_at).toISOString() };
}

export async function createFork(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  { collectionId, placeId }: CreateForkRequest,
): Promise<ForkRecord | null> {
  const { data, error } = await supabase
    .rpc("create_fork", { p_collection_id: collectionId, p_place_id: placeId })
    .maybeSingle()
    .overrideTypes<ForkRow | null, { merge: false }>();
  if (error) throw error;

  return data ? toForkRecord(data) : null;
}

export async function getSavedSpots(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  userId: string,
): Promise<SavedSpot[]> {
  const { data, error } = await supabase
    .from("forks")
    .select(`place_id, saved_at, place:places(
      id, name, latitude, longitude,
      pins:collection_places!inner(collection:collections!inner(is_public))
    )`)
    .eq("user_id", userId)
    .eq("place.pins.collection.is_public", true)
    .limit(1, { referencedTable: "place.pins" })
    .order("saved_at", { ascending: false })
    .order("place_id")
    .overrideTypes<(ForkRow & { place: PlaceRow | null })[], { merge: false }>();
  if (error) throw error;

  return data.map((row) => ({
    ...toForkRecord(row),
    place: row.place ? toPlaceSummary(row.place) : null,
  }));
}

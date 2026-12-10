import "server-only";

import type { PlaceSummary, PublicCollection, PublicEvaluation, VisitStatus } from "@/lib/contracts";
import type { createServerSupabaseClient } from "@/lib/supabase/server";

export interface PlaceRow {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
}

interface PublicCollectionRow {
  id: string;
  title: string;
  owner_id?: string;
  pins: {
    visit_status: VisitStatus;
    stars: PublicEvaluation["stars"] | null;
    note: string | null;
    place: PlaceRow & {
      address: string | null;
      neighborhood: string | null;
      forks?: { saved_at: string }[];
    };
  }[];
}

export function toPlaceSummary(row: PlaceRow): PlaceSummary {
  return {
    placeId: row.id,
    name: row.name,
    latitude: row.latitude,
    longitude: row.longitude,
  };
}

export async function getPublicCollection(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  collectionId: string,
  userId: string | null,
): Promise<PublicCollection | null> {
  const ownerColumn = userId ? ", owner_id" : "";
  const forkColumns = userId ? ", forks(saved_at)" : "";
  let query = supabase
    .from("collections")
    .select(`id, title${ownerColumn}, pins:collection_places(
      visit_status, stars, note,
      place:places!inner(id, name, latitude, longitude, address, neighborhood${forkColumns})
    )`)
    .eq("id", collectionId)
    .eq("is_public", true)
    .order("position", { referencedTable: "pins" })
    .order("place_id", { referencedTable: "pins" });

  if (userId) {
    query = query.eq("pins.place.forks.user_id", userId);
  }

  const { data, error } = await query
    .maybeSingle()
    .overrideTypes<PublicCollectionRow | null, { merge: false }>();
  if (error) throw error;
  if (!data) return null;

  return {
    id: data.id,
    title: data.title,
    canAddPlace: userId !== null && data.owner_id === userId,
    pins: data.pins.map(({ place, visit_status, stars, note }) => {
      const savedAt = place.forks?.[0]?.saved_at;
      return {
        ...toPlaceSummary(place),
        address: place.address,
        neighborhood: place.neighborhood,
        visitStatus: visit_status,
        evaluation: visit_status === "visited" && stars !== null ? { stars, note } : null,
        forkState: savedAt
          ? { status: "saved", savedAt: new Date(savedAt).toISOString() }
          : { status: userId ? "not-saved" : "signed-out" },
      };
    }),
  };
}

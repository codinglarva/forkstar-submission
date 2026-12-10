import { getPublicCollection } from "@/lib/data/collections";
import { privateJson } from "@/lib/data/http";
import { isUuid } from "@/lib/data/ids";
import { getSignedInUserId } from "@/lib/data/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ collectionId: string }> },
) {
  const { collectionId } = await params;
  if (!isUuid(collectionId)) return privateJson({ error: "invalid_collection_id" }, 400);

  try {
    const supabase = await createServerSupabaseClient(request);
    const userId = await getSignedInUserId(supabase);
    const collection = await getPublicCollection(supabase, collectionId, userId);
    return collection ? privateJson(collection) : privateJson({ error: "collection_not_found" }, 404);
  } catch (error) {
    console.error("Unable to read collection", error);
    return privateJson({ error: "collection_read_failed" }, 500);
  }
}

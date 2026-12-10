import type { CreateForkRequest } from "@/lib/contracts";
import { createFork, getSavedSpots } from "@/lib/data/forks";
import { privateJson } from "@/lib/data/http";
import { isUuid } from "@/lib/data/ids";
import { getSignedInUserId } from "@/lib/data/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  try {
    const supabase = await createServerSupabaseClient(request);
    const userId = await getSignedInUserId(supabase);
    if (!userId) return privateJson({ error: "sign_in_required" }, 401);

    return privateJson(await getSavedSpots(supabase, userId));
  } catch (error) {
    console.error("Unable to read saved spots", error);
    return privateJson({ error: "fork_list_failed" }, 500);
  }
}

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    return privateJson({ error: "invalid_fork_request" }, 400);
  }

  let body: Partial<CreateForkRequest> | null;
  try {
    body = await request.json();
  } catch {
    return privateJson({ error: "invalid_fork_request" }, 400);
  }

  const collectionId = body?.collectionId;
  const placeId = body?.placeId;
  if (!isUuid(collectionId) || !isUuid(placeId)) {
    return privateJson({ error: "invalid_fork_request" }, 400);
  }

  try {
    const supabase = await createServerSupabaseClient(request);
    if (!(await getSignedInUserId(supabase))) {
      return privateJson({ error: "sign_in_required" }, 401);
    }

    const fork = await createFork(supabase, { collectionId, placeId });
    return fork ? privateJson(fork) : privateJson({ error: "pin_not_found" }, 404);
  } catch (error) {
    console.error("Unable to create fork", error);
    return privateJson({ error: "fork_save_failed" }, 500);
  }
}

import "server-only";

import { isAuthSessionMissingError } from "@supabase/supabase-js";
import type { createServerSupabaseClient } from "@/lib/supabase/server";

export async function getSignedInUserId(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
): Promise<string | null> {
  const { data: { user }, error } = await supabase.auth.getUser();

  if (
    error &&
    !isAuthSessionMissingError(error) &&
    error.status !== 401 &&
    error.status !== 403 &&
    error.code !== "refresh_token_not_found" &&
    error.code !== "refresh_token_already_used"
  ) {
    throw error;
  }

  return user && !user.is_anonymous ? user.id : null;
}

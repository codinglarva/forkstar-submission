import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { isUuid } from "@/lib/data/ids";
import { forkReturnCookie, forkReturnCookieOptions } from "@/lib/supabase/fork-return";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: NextRequest) {
  const { searchParams, origin, protocol } = request.nextUrl;
  const collectionId = searchParams.get("collectionId");
  const placeId = searchParams.get("placeId");
  const forkReturn = isUuid(collectionId) && isUuid(placeId)
    ? `${collectionId.toLowerCase()}:${placeId.toLowerCase()}`
    : null;

  if ((collectionId !== null || placeId !== null) && !forkReturn) {
    return Response.json({ error: "Invalid collectionId or placeId" }, { status: 400, headers });
  }

  const supabase = await createServerSupabaseClient(request);
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: new URL("/auth/callback", origin).href,
    },
  });

  if (error || !data.url) {
    return Response.json({ error: "Could not start sign-in" }, { status: 502, headers });
  }

  const cookieStore = await cookies();
  const cookieOptions = forkReturnCookieOptions(protocol === "https:");
  cookieStore.set(
    forkReturnCookie,
    forkReturn ?? "",
    forkReturn ? cookieOptions : { ...cookieOptions, maxAge: 0 },
  );

  return new Response(null, {
    status: 303,
    headers: { ...headers, Location: data.url },
  });
}

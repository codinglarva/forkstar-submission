import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { isUuid } from "@/lib/data/ids";
import { forkReturnCookie, forkReturnCookieOptions } from "@/lib/supabase/fork-return";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams, protocol } = request.nextUrl;
  const code = searchParams.get("code");
  const cookieStore = await cookies();
  const [collectionId, placeId, ...extra] =
    cookieStore.get(forkReturnCookie)?.value.split(":") ?? [];

  cookieStore.set(forkReturnCookie, "", {
    ...forkReturnCookieOptions(protocol === "https:"),
    maxAge: 0,
  });

  let location = "/";
  if (code) {
    const supabase = await createServerSupabaseClient(request);
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error && data.session && extra.length === 0 && isUuid(collectionId) && isUuid(placeId)) {
      location = `/collections/${collectionId.toLowerCase()}?pin=${placeId.toLowerCase()}&intent=fork`;
    }
  }

  return new Response(null, {
    status: 303,
    headers: {
      Location: location,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

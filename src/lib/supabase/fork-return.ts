export const forkReturnCookie = "forkstar-fork-return";

export function forkReturnCookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure,
    path: "/auth",
    maxAge: 10 * 60,
  };
}

/* Every page and API (except the login page, the login API and static assets) requires a valid signed session. */
import { next } from "@vercel/functions";
import { currentUser } from "./lib/session.js";

export const config = { matcher: ["/((?!login|track|api/login|api/track|api/gps|assets/|favicon).*)"] };

export default async function middleware(request) {
  if (await currentUser(request)) return next({ headers: { "x-robots-tag": "noindex" } });
  const url = new URL(request.url);
  if (url.pathname.startsWith("/api/"))
    return new Response(JSON.stringify({ ok: false, error: "unauthorized" }), { status: 401, headers: { "content-type": "application/json" } });
  return Response.redirect(new URL("/login", request.url), 302);
}

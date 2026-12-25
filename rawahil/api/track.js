/* Public shipment tracking: returns only customer-safe fields. */
import { json } from "../lib/session.js";
import { rpc } from "../lib/db.js";
export async function GET(request) {
  const t = (new URL(request.url).searchParams.get("t") || "").trim().toUpperCase();
  if (!/^(TRK|SHP)-\d{3,6}$/.test(t)) return json({ ok: false, error: "bad_number" }, 400);
  const out = await rpc("track", { ticket: t });
  return json(out, out.ok ? 200 : 404, { "cache-control": "public, max-age=20" });
}

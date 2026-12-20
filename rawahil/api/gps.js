/* GPS tracker ingest. Devices POST JSON (single object or array) with header x-device-key. See docs/gps-api.md */
import { json } from "../lib/session.js";
import { rpc } from "../lib/db.js";
export async function POST(request) {
  if (!process.env.GPS_DEVICE_KEY || request.headers.get("x-device-key") !== process.env.GPS_DEVICE_KEY) return json({ ok: false, error: "unauthorized" }, 401);
  let b; try { b = await request.json(); } catch { return json({ ok: false, error: "bad_json" }, 400); }
  const list = (Array.isArray(b) ? b : [b]).slice(0, 200), res = [];
  for (const p of list) {
    if (!/^TRK-\d+$/.test(p?.ticket_id || "") || typeof p.lat !== "number" || typeof p.lng !== "number") { res.push({ ticket_id: p?.ticket_id, ok: false }); continue; }
    res.push({ ticket_id: p.ticket_id, ...(await rpc("gps", p)) });
  }
  return json({ ok: res.every((r) => r.ok), results: res });
}

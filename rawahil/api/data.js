import { currentUser, json } from "../lib/session.js";
import { rpc, notifyNow } from "../lib/db.js";
const USER = new Set(["fleet", "register", "update_status"]), ADMIN = new Set(["settings_get", "settings_set", "test_alert", "delete_samples", "pending_count"]);
const STATUSES = new Set(["moving", "stopped", "loading", "atDock", "delayed", "delivered"]);

export async function POST(request) {
  const u = await currentUser(request); if (!u) return json({ ok: false, error: "unauthorized" }, 401);
  let b = {}; try { b = await request.json(); } catch {}
  const { action, ...data } = b;
  if (!USER.has(action) && !(ADMIN.has(action) && u.role === "admin")) return json({ ok: false, error: "forbidden" }, 403);
  if (action === "update_status" && data.status && !STATUSES.has(data.status)) return json({ ok: false, error: "bad_status" }, 400);
  if (action === "register") {
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(String(data.vin || "").toUpperCase())) return json({ ok: false, error: "bad_vin" }, 400);
    if (!data.plate || !data.origin || !data.dest || data.origin === data.dest) return json({ ok: false, error: "bad_input" }, 400);
  }
  const out = await rpc(action, { ...data, by: u.name });
  let emailed = null;
  if (out.ok && ((action === "update_status" && out.event && out.event.notified === false) || action === "test_alert")) emailed = await notifyNow();
  return json({ ...out, emailed }, out.ok ? 200 : 400);
}

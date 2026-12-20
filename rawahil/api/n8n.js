/* Server-side proxy to the n8n webhook. The webhook URL and API key live only in Vercel env vars. */
import { currentUser, json } from "../lib/session.js";
const ACTIONS = new Set(["register_vehicle", "ai_query", "send_alert", "gps_update", "fleet_snapshot"]);

export async function GET(request) {
  const u = await currentUser(request); if (!u || u.role !== "admin") return json({ ok: false }, 401);
  const url = process.env.N8N_WEBHOOK_URL || "";
  let host = ""; try { host = new URL(url).host; } catch {}
  return json({ ok: true, configured: Boolean(url && process.env.N8N_API_KEY), host, path: url ? new URL(url).pathname.replace(/[^/]{4}(?=[^/]*$)/, "••••") : "" });
}

export async function POST(request) {
  const u = await currentUser(request); if (!u) return json({ ok: false, error: "unauthorized" }, 401);
  const { N8N_WEBHOOK_URL, N8N_API_KEY } = process.env;
  if (!N8N_WEBHOOK_URL || !N8N_API_KEY) return json({ ok: false, error: "n8n_not_configured" }, 503);
  let body = {}; try { body = await request.json(); } catch {}
  if (!ACTIONS.has(body.action)) return json({ ok: false, error: "unknown_action" }, 400);
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 28000);
  try {
    const r = await fetch(N8N_WEBHOOK_URL, { method: "POST", signal: ctl.signal,
      headers: { "content-type": "application/json", "x-api-key": N8N_API_KEY },
      body: JSON.stringify({ ...body, requested_by: u.email, sent_at: new Date().toISOString(), source: "rawahil-web" }) });
    clearTimeout(t);
    const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 2000) }; }
    return json(Array.isArray(data) ? data[0] ?? {} : data, r.ok ? 200 : 502);
  } catch (e) { clearTimeout(t); return json({ ok: false, error: e.name === "AbortError" ? "timeout" : "unreachable" }, 504); }
}

/* Calls the single guarded Postgres function rw_api(). The DB key never reaches the browser. */
export async function rpc(action, data = {}) {
  const { SUPABASE_URL, SUPABASE_KEY, RW_DB_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_KEY || !RW_DB_KEY) return { ok: false, error: "db_not_configured" };
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/rw_api`, { method: "POST", signal: AbortSignal.timeout(12000),
      headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${SUPABASE_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ p_key: RW_DB_KEY, p_action: action, p_data: data }) });
    const out = await r.json().catch(() => ({}));
    return r.ok ? out : { ok: false, error: out.message || "db_error" };
  } catch { return { ok: false, error: "db_unreachable" }; }
}
/* Wakes the n8n alert workflow so emails go out immediately instead of at the next 15-minute run. */
export async function notifyNow() {
  const { N8N_NOTIFY_URL, N8N_API_KEY } = process.env; if (!N8N_NOTIFY_URL) return false;
  try { const r = await fetch(N8N_NOTIFY_URL, { method: "POST", headers: { "content-type": "application/json", "x-api-key": N8N_API_KEY || "" }, body: "{}", signal: AbortSignal.timeout(6000) }); return r.ok; }
  catch { return false; }
}

import { sign, json, COOKIE } from "../lib/session.js";
const sha256 = async (s) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");

export async function POST(request) {
  let b = {}; try { b = await request.json(); } catch {}
  const email = String(b.email || "").trim().toLowerCase(), password = String(b.password || "");
  const { ADMIN_EMAIL = "", ADMIN_PASSWORD_SHA256 = "", ADMIN_NAME = "مدير العمليات", SESSION_SECRET } = process.env;
  const ok = SESSION_SECRET && email === ADMIN_EMAIL.toLowerCase() && (await sha256(password)) === ADMIN_PASSWORD_SHA256.toLowerCase();
  await new Promise((r) => setTimeout(r, 350 + Math.random() * 250)); // slows down guessing
  if (!ok) return json({ ok: false, error: "invalid_credentials" }, 401);
  const user = { email, name: ADMIN_NAME, role: "admin" };
  const token = await sign({ ...user, exp: Date.now() + 12 * 3600 * 1000 }, SESSION_SECRET);
  return json({ ok: true, user }, 200, { "set-cookie": `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=43200` });
}

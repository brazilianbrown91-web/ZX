import { currentUser, json } from "../lib/session.js";
export async function GET(request) {
  const u = await currentUser(request);
  return u ? json({ ok: true, user: { email: u.email, name: u.name, role: u.role } }) : json({ ok: false }, 401);
}

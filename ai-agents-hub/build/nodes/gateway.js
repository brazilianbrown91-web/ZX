__CONFIG__
const req = $input.first().json;
const b = req.body && typeof req.body === 'object' ? req.body : {};
const route = String(b.route || '');
const cfg = { API_BASE: CONFIG.API_BASE, MODEL: CONFIG.MODEL, TELEGRAM_CHAT_ID: CONFIG.TELEGRAM_CHAT_ID,
  COMPANY_NAME: CONFIG.COMPANY_NAME, SIGNATURE: CONFIG.SIGNATURE, CURRENCY: CONFIG.CURRENCY };
const respond = (code, response) => [{ json: { route: 'respond', code, response } }];
const clip = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

if (String(CONFIG.ADMIN_PASS).startsWith('CHANGE_ME') || String(CONFIG.ACCESS_KEY).startsWith('CHANGE_ME'))
  return respond(503, { ok: false, error: 'النظام غير مهيأ: غيّر ADMIN_PASS و ACCESS_KEY في عقدة Gateway داخل n8n' });
if (route === 'login') {
  const ok = typeof b.username === 'string' && typeof b.password === 'string' &&
    b.username.trim() === CONFIG.ADMIN_USER && b.password === CONFIG.ADMIN_PASS;
  return ok
    ? respond(200, { ok: true, token: CONFIG.ACCESS_KEY, name: CONFIG.ADMIN_USER, company: CONFIG.COMPANY_NAME })
    : respond(401, { ok: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
}
if (!b.token || b.token !== CONFIG.ACCESS_KEY) return respond(401, { ok: false, error: 'انتهت الجلسة، سجّل الدخول من جديد' });
if (route === 'ping') return respond(200, { ok: true, company: CONFIG.COMPANY_NAME, model: CONFIG.MODEL });

const ROUTES = ['email_fetch', 'email_triage', 'email_draft', 'email_send', 'report', 'sheet'];
if (!ROUTES.includes(route)) return respond(400, { ok: false, error: 'مسار غير معروف: ' + route });

const e = b.email && typeof b.email === 'object' ? b.email : {};
const email = {
  from: clip(e.from, 300), to: clip(e.to, 300), subject: clip(e.subject, 500), body: clip(e.body, 20000),
  thread: clip(e.thread, 15000), date: clip(e.date, 60), message_id: clip(e.message_id, 200), thread_id: clip(e.thread_id, 200),
};
const draft = b.draft && typeof b.draft === 'object'
  ? { to: clip(b.draft.to, 300), subject: clip(b.draft.subject, 500), body: clip(b.draft.body, 20000),
      message_id: clip(b.draft.message_id, 200), thread_id: clip(b.draft.thread_id, 200) }
  : null;
return [{ json: {
  route, source: 'webhook', _cfg: cfg, email, draft, approved: b.approved === true,
  limit: Math.min(Math.max(parseInt(b.limit, 10) || 10, 1), 25),
  input: b.input && typeof b.input === 'object' ? b.input : {},
} }];

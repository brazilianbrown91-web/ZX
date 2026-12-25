const g = $('Email · Approval Guard').first().json;
const r = $input.first().json;
if (r && r.draft && r.valid !== undefined) return [{ json: { response: { ok: false, error: 'Gmail غير مربوط بعد — اربط حساب Gmail في n8n وفعّل عقد Gmail. لم يُرسل شيء.' } } }];
if (r.error) return [{ json: { response: { ok: false, error: 'فشل Gmail: ' + String(r.error.message || r.error).slice(0, 200) } } }];
return [{ json: { response: { ok: true, data: { action: g.route === 'email_send' ? 'sent' : 'drafted', to: g.draft.to, id: r.id || null } } } }];

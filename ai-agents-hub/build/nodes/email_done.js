const g = $('Email · Approval Guard').first().json;
const r = $input.first().json;
if (r.error) return [{ json: { response: { ok: false, error: 'فشل Gmail: ' + String(r.error.message || r.error).slice(0, 200) } } }];
return [{ json: { response: { ok: true, data: { action: g.route === 'email_send' ? 'sent' : 'drafted', to: g.draft.to, id: r.id || null } } } }];

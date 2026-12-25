const items = $input.all().map((i) => i.json);
if (items.length === 1 && items[0].route && items[0]._cfg) {
  return [{ json: { response: { ok: false, error: 'Gmail غير مربوط بعد — اربط حساب Gmail في n8n وفعّل عقدة Gmail · Get Unread. تقدر تلصق الرسالة يدوياً الحين.' } } }];
}
if (items.length === 1 && items[0].error) {
  return [{ json: { response: { ok: false, error: 'تعذّر قراءة Gmail: ' + String(items[0].error.message || items[0].error).slice(0, 200) } } }];
}
const pick = (v) => (v && typeof v === 'object' ? v.text || (v.value && v.value[0] && v.value[0].address) || '' : v || '');
const list = items.filter((m) => m && (m.id || m.threadId)).map((m) => ({
  message_id: m.id || '', thread_id: m.threadId || '', from: pick(m.from) || m.From || '', to: pick(m.to) || m.To || '',
  subject: m.subject || m.Subject || '(بدون موضوع)', date: m.date || '',
  body: String(m.text || m.textPlain || m.snippet || '').slice(0, 20000), snippet: String(m.snippet || m.text || '').slice(0, 160),
}));
return [{ json: { response: { ok: true, data: { emails: list } } } }];

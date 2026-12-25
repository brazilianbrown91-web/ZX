__CONFIG__
// يحوّل رسائل Gmail Trigger إلى نفس شكل مدخلات الويب هوك
const cfg = { API_BASE: CONFIG.API_BASE, MODEL: CONFIG.MODEL, TELEGRAM_CHAT_ID: CONFIG.TELEGRAM_CHAT_ID,
  COMPANY_NAME: CONFIG.COMPANY_NAME, SIGNATURE: CONFIG.SIGNATURE, CURRENCY: CONFIG.CURRENCY };
return $input.all().map(({ json: m }) => {
  const from = (m.from && (m.from.text || (m.from.value && m.from.value[0] && m.from.value[0].address))) || m.From || '';
  const to = (m.to && m.to.text) || m.To || '';
  return { json: { route: 'email_triage', source: 'auto', _cfg: cfg, email: {
    from: String(from).slice(0, 300), to: String(to).slice(0, 300), subject: String(m.subject || m.Subject || '').slice(0, 500),
    body: String(m.text || m.textPlain || m.snippet || '').slice(0, 20000), thread: '',
    date: String(m.date || '').slice(0, 60), message_id: m.id || '', thread_id: m.threadId || '' } } };
});

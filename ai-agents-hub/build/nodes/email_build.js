const SYSTEM = __SYSTEM__;
const SCHEMA = __SCHEMA__;
return $input.all().map(({ json: j }) => {
  const e = j.email || {}; const c = j._cfg;
  const user = [
    'received_at: ' + (e.date || '[MISSING_DATA]'),
    'company_context: الشركة ' + c.COMPANY_NAME + '. لا توجد سياسات أسعار أو خصومات معتمدة ما لم تُذكر في المحادثة.',
    'signature:\n' + c.SIGNATURE, '',
    '=== الرسالة الواردة ===',
    'From: ' + (e.from || '[MISSING_DATA]'), 'To: ' + (e.to || ''), 'Subject: ' + (e.subject || '(بدون موضوع)'), '',
    e.body || '[MISSING_DATA: نص الرسالة فارغ]', '',
    '=== سياق المحادثة السابق ===', e.thread || 'لا يوجد',
  ].join('\n');
  return { json: { ...j, payload: {
    model: c.MODEL, temperature: 0.2, max_completion_tokens: 4000,
    messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }],
    response_format: { type: 'json_schema', json_schema: { name: 'email_agent', strict: true, schema: SCHEMA } },
  } } };
});

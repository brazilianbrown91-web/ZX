// يجلب البرومبت والمخطط من GitHub (تحديثهما هناك يحدّث الوكيل فوراً)
const BASE = 'https://raw.githubusercontent.com/brazilianbrown91-web/ZX/main/ai-agents-hub/';
const fetchText = async (p) => {
  const r = await this.helpers.httpRequest({ method: 'GET', url: BASE + p + '?v=' + Math.floor(Date.now() / 300000), json: false, timeout: 20000 });
  return typeof r === 'string' ? r : JSON.stringify(r);
};
const SYSTEM = await fetchText('prompts/email-agent.md');
const SCHEMA = JSON.parse(await fetchText('schemas/email-agent.schema.json'));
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

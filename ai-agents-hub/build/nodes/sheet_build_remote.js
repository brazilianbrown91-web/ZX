// يجلب البرومبت والمخطط من GitHub (تحديثهما هناك يحدّث الوكيل فوراً)
const BASE = 'https://raw.githubusercontent.com/brazilianbrown91-web/ZX/main/ai-agents-hub/';
const fetchText = async (p) => {
  const r = await this.helpers.httpRequest({ method: 'GET', url: BASE + p + '?v=' + Math.floor(Date.now() / 300000), json: false, timeout: 20000 });
  return typeof r === 'string' ? r : JSON.stringify(r);
};
const SYSTEM = await fetchText('prompts/sheets-agent.md');
const SCHEMA = JSON.parse(await fetchText('schemas/sheets-agent.schema.json'));
const j = $input.first().json; const c = j._cfg; const i = j.input || {};
const user = [
  'نوع المدخل المقترح من المستخدم: ' + (i.kind || 'auto (اكتشفه أنت)'),
  'المنصة المستهدفة target: ' + (['excel', 'google_sheets', 'both'].includes(i.target) ? i.target : 'both'),
  'لغة الواجهة locale: ' + (i.language === 'en' ? 'en' : 'ar'),
  'العملة: ' + (i.currency || c.CURRENCY),
  'عدد الصفوف المطلوب تجهيزها rows_to_prepare: ' + Math.min(Math.max(parseInt(i.rows, 10) || 200, 20), 2000),
  'اسم الشركة: ' + c.COMPANY_NAME,
  '', '=== وصف الاحتياج ===', i.description ? String(i.description).slice(0, 8000) : '[MISSING_DATA: لا يوجد وصف]',
  '', '=== عينة البيانات (قد تكون فارغة) ===', i.sample ? String(i.sample).slice(0, 40000) : 'لا توجد عينة — لا تخترع بيانات',
].join('\n');
return [{ json: { ...j, payload: {
  model: c.MODEL, temperature: 0.1, max_completion_tokens: 16000,
  messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }],
  response_format: { type: 'json_schema', json_schema: { name: 'sheet_builder', strict: true, schema: SCHEMA } },
} } }];

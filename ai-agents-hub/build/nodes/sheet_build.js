const SYSTEM = __SYSTEM__;
const SCHEMA = __SCHEMA__;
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

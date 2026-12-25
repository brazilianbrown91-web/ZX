const SYSTEM = __SYSTEM__;
const SCHEMA = __SCHEMA__;
const j = $input.first().json; const c = j._cfg; const i = j.input || {};
const s = (v, n) => (typeof v === 'string' && v.trim() ? v.slice(0, n) : '[MISSING_DATA]');
const user = [
  'نوع الفترة period_type: ' + s(i.period_type, 20),
  'تسمية الفترة: ' + s(i.period_label, 100),
  'اسم الشركة: ' + (i.company && i.company.trim() ? i.company.slice(0, 120) : c.COMPANY_NAME),
  'الجمهور المستهدف: ' + s(i.audience, 200),
  'القالب/الأسلوب: ' + s(i.template, 100),
  'لغة التقرير: ' + (i.language === 'en' ? 'en' : 'ar'),
  'التصنيف: ' + (['public', 'internal', 'confidential'].includes(i.classification) ? i.classification : 'internal'),
  'العملة الافتراضية إن لم تذكر في البيانات: ' + (i.currency || c.CURRENCY),
  'الأهداف المعتمدة (إن وجدت):\n' + (i.targets ? String(i.targets).slice(0, 8000) : '[MISSING_DATA]'),
  'ملاحظات وسياق إضافي:\n' + (i.notes ? String(i.notes).slice(0, 6000) : 'لا يوجد'),
  '', '=== البيانات الخام ===', i.data ? String(i.data).slice(0, 60000) : '[MISSING_DATA: لم تُرفق بيانات]',
].join('\n');
return [{ json: { ...j, payload: {
  model: c.MODEL, temperature: 0.2, max_completion_tokens: 16000,
  messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }],
  response_format: { type: 'json_schema', json_schema: { name: 'executive_report', strict: true, schema: SCHEMA } },
} } }];

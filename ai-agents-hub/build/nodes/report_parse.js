const src = $('Report · Build').first().json; const r = $input.first().json;
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
let data = null, err = null;
if (r.error) err = 'تعذّر الاتصال بالنموذج: ' + String(r.error.message || JSON.stringify(r.error)).slice(0, 300);
else { const m = r.choices && r.choices[0] && r.choices[0].message;
  if (!m) err = 'رد فارغ من النموذج'; else if (m.refusal) err = 'النموذج رفض الطلب: ' + m.refusal;
  else { try { data = JSON.parse(m.content); } catch (x) { err = 'مخرجات JSON غير صالحة'; } } }
const fixes = [];
if (data) {
  data.requires_approval = true;
  // إعادة حساب الانحراف والحالة حتمياً (لا نثق بحساب النموذج)
  for (const k of data.kpis) {
    const a = typeof k.actual === 'number' ? k.actual : null, t = typeof k.target === 'number' ? k.target : null;
    const v = a !== null && t !== null && t !== 0 ? Math.round(((a - t) / Math.abs(t)) * 1000) / 10 : null;
    if (v !== k.variance_pct) fixes.push('صُحح انحراف «' + k.name + '» من ' + k.variance_pct + ' إلى ' + v);
    k.variance_pct = v;
    if (a === null) k.status = 'no_data';
    else if (t !== null && t !== 0) {
      const ratio = k.direction === 'lower_is_better' ? t / (a || 1e-9) : a / t;
      const st = a === 0 && k.direction === 'lower_is_better' ? 'on_track' : ratio >= 0.98 ? 'on_track' : ratio >= 0.9 ? 'at_risk' : 'off_track';
      if (st !== k.status) fixes.push('صُححت حالة «' + k.name + '»');
      k.status = st;
    }
    if (typeof k.previous === 'number' && a !== null) k.trend = a > k.previous ? 'up' : a < k.previous ? 'down' : 'flat';
  }
  data.data_quality_score = Math.max(0, Math.min(100, Math.round(Number(data.data_quality_score) || 0)));
  data.system_checks = fixes;
}
const m = data && data.report_meta;
return [{ json: {
  chat_id: src._cfg.TELEGRAM_CHAT_ID,
  telegram_text: err ? '⚠️ <b>وكيل التقارير — فشل التوليد</b>\n' + esc(err)
    : '📊 <b>وكيل التقارير — تقرير جديد بانتظار الاعتماد</b>\n' + esc(m.title) + '\nالفترة: ' + esc(m.period_label) +
      '\n\n💡 ' + esc(data.executive_summary.headline) + '\n\nمؤشرات: ' + data.kpis.length + ' | مخاطر: ' + data.risks.length +
      ' | جودة البيانات: ' + data.data_quality_score + '/100' +
      (data.missing_data.length ? '\n🧩 بيانات ناقصة: ' + esc(data.missing_data.map((x) => x.field).join('، ')) : ''),
  response: err ? { ok: false, error: err } : { ok: true, data },
} }];

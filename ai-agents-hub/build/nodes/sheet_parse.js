const src = $('Sheet · Build').first().json; const r = $input.first().json;
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
let data = null, err = null;
if (r.error) err = 'تعذّر الاتصال بالنموذج: ' + String(r.error.message || JSON.stringify(r.error)).slice(0, 300);
else { const m = r.choices && r.choices[0] && r.choices[0].message;
  if (!m) err = 'رد فارغ من النموذج'; else if (m.refusal) err = 'النموذج رفض الطلب: ' + m.refusal;
  else { try { data = JSON.parse(m.content); } catch (x) { err = 'مخرجات JSON غير صالحة'; } } }

// ===== فاحص الصيغ (Formula Linter) =====
const KNOWN = new Set(('SUM SUMIFS SUMIF AVERAGE AVERAGEIFS AVERAGEIF COUNT COUNTA COUNTBLANK COUNTIF COUNTIFS MAX MIN MAXIFS MINIFS ROUND ROUNDUP ROUNDDOWN ' +
  'SUMPRODUCT ABS MOD INT IF IFS IFERROR IFNA AND OR NOT SWITCH XLOOKUP XMATCH INDEX MATCH TRIM CLEAN PROPER UPPER LOWER LEFT RIGHT MID LEN ' +
  'SUBSTITUTE TEXTJOIN CONCAT CONCATENATE SEARCH FIND EXACT TEXT VALUE TODAY NOW DATE YEAR MONTH DAY EDATE EOMONTH WEEKDAY WEEKNUM ' +
  'NETWORKDAYS NETWORKDAYS.INTL WORKDAY WORKDAY.INTL ISNUMBER ISBLANK ISERROR ISTEXT UNIQUE FILTER SORT SORTBY LARGE SMALL RANK.EQ RANK ' +
  'COUNTUNIQUE ROWS COLUMNS ROW COLUMN N T REPT CHAR HYPERLINK LET MEDIAN STDEV.S PERCENTILE.INC YEARFRAC DAYS TRUE FALSE').split(/\s+/));
const BANNED = { INDIRECT: 'متطايرة', OFFSET: 'متطايرة', DATEDIF: 'غير موثقة', VLOOKUP: 'استخدم XLOOKUP' };
const colNum = (L) => L.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const colLetter = (n) => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const checks = [];
const lint = (f, where, sheet, names) => {
  if (typeof f !== 'string' || !f.trim()) return;
  if (!f.startsWith('=')) checks.push({ level: 'error', where, message: 'الصيغة لا تبدأ بـ =' });
  const noStr = f.replace(/"[^"]*"/g, '""');
  if ((f.match(/"/g) || []).length % 2) checks.push({ level: 'error', where, message: 'علامات اقتباس غير متوازنة' });
  let depth = 0; for (const ch of noStr) { if (ch === '(') depth++; if (ch === ')') depth--; if (depth < 0) break; }
  if (depth !== 0) checks.push({ level: 'error', where, message: 'أقواس غير متوازنة' });
  for (const m of noStr.matchAll(/([A-Z][A-Z0-9.]*)\(/g)) {
    const fn = m[1].replace(/^_XLFN\./, '');
    if (BANNED[fn]) checks.push({ level: 'warning', where, message: 'دالة غير مستحسنة ' + fn + ' (' + BANNED[fn] + ')' });
    else if (!KNOWN.has(fn)) checks.push({ level: 'warning', where, message: 'دالة غير معروفة للفاحص: ' + fn });
  }
  for (const m of noStr.matchAll(/'?([A-Za-z\u0600-\u06FF_][\w\u0600-\u06FF ]*)'?!/g)) {
    if (!names.has(m[1].trim())) checks.push({ level: 'error', where, message: 'مرجع لورقة غير موجودة: ' + m[1] });
  }
  if (sheet) {
    const local = noStr.replace(/'?[A-Za-z\u0600-\u06FF_][\w\u0600-\u06FF ]*'?!\$?[A-Z]{1,3}\$?\d*(:\$?[A-Z]{1,3}\$?\d*)?/g, '');
    for (const m of local.matchAll(/(?<![A-Z_.])\$?([A-Z]{1,3})\$?(\d+|\{r\})(?![A-Z(])/g)) {
      if (colNum(m[1]) > sheet.columns.length && sheet.role !== 'dashboard' && sheet.role !== 'checks' && sheet.role !== 'settings')
        checks.push({ level: 'warning', where, message: 'مرجع لعمود خارج أعمدة الورقة: ' + m[1] });
    }
  }
};
if (data) {
  data.requires_approval = true;
  const names = new Set(data.sheets.map((s) => s.name));
  for (const sh of data.sheets) {
    sh.rows_to_prepare = Math.min(Math.max(Math.round(sh.rows_to_prepare) || 0, 0), 2000);
    sh.columns.forEach((col, idx) => {
      const want = colLetter(idx + 1);
      if (col.letter !== want) { checks.push({ level: 'warning', where: sh.name + '!' + col.letter, message: 'ترتيب الحرف صُحح إلى ' + want }); col.letter = want; }
      if (col.formula) lint(col.formula, sh.name + '!' + col.letter, sh, names);
      if (col.type === 'formula' && !col.formula) checks.push({ level: 'error', where: sh.name + '!' + col.letter, message: 'عمود محسوب بلا صيغة' });
    });
    sh.sample_rows = sh.sample_rows.map((row) => { const r = row.slice(0, sh.columns.length); while (r.length < sh.columns.length) r.push(''); return r; });
    for (const sc of sh.summary_cells) lint(sc.formula, sh.name + '!' + sc.cell, null, names);
    for (const cf of sh.conditional_formats) if (cf.rule === 'expression') lint(cf.formula, sh.name + ' تنسيق ' + cf.range, sh, names);
  }
  data.quality_checks = checks;
}
const w = data && data.workbook;
const errs = checks.filter((c) => c.level === 'error').length;
return [{ json: {
  chat_id: src._cfg.TELEGRAM_CHAT_ID,
  telegram_text: err ? '⚠️ <b>وكيل الجداول — فشل التوليد</b>\n' + esc(err)
    : '📗 <b>وكيل الجداول — ملف جديد جاهز للمراجعة</b>\n' + esc(w.title) + '\nالأوراق: ' + data.sheets.map((s) => esc(s.name)).join('، ') +
      '\nالدوال: ' + data.function_dictionary.length + ' | فحص الصيغ: ' + (errs ? '❌ ' + errs + ' أخطاء' : '✅ سليم') +
      (data.missing_data.length ? '\n🧩 ناقص: ' + esc(data.missing_data.slice(0, 5).join('، ')) : ''),
  response: err ? { ok: false, error: err } : { ok: true, data },
} }];

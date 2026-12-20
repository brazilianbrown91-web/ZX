/* يبني ملف Excel حقيقي (.xlsx) من مواصفة وكيل الجداول باستخدام ExcelJS */
(function (root) {
  // Excel يحتاج بادئة _xlfn للدوال الحديثة وإلا يظهر #NAME?
  const XLFN = ['XLOOKUP', 'XMATCH', 'IFS', 'SWITCH', 'MAXIFS', 'MINIFS', 'TEXTJOIN', 'CONCAT', 'IFNA', 'UNIQUE', 'SORTBY',
    'SEQUENCE', 'LET', 'RANK.EQ', 'STDEV.S', 'PERCENTILE.INC', 'NETWORKDAYS.INTL', 'WORKDAY.INTL', 'DAYS'];
  const XLWS = ['FILTER', 'SORT'];
  function toXlsxFormula(f) {
    let s = String(f || '').trim().replace(/^=/, '');
    // نتجنب التعديل داخل النصوص بين علامات الاقتباس
    return s.split(/("[^"]*")/).map((part) => {
      if (part.startsWith('"')) return part;
      part = part.replace(/(^|[^A-Za-z0-9_.])(FILTER|SORT)\(/g, (m, p, fn) => p + '_xlfn._xlws.' + fn + '(');
      const re = new RegExp('(^|[^A-Za-z0-9_.])(' + XLFN.map((x) => x.replace('.', '\\.')).join('|') + ')\\(', 'g');
      return part.replace(re, (m, p, fn) => p + '_xlfn.' + fn + '(');
    }).join('');
  }
  const argb = (hex, fb) => {
    const h = String(hex || fb || '#000000').replace('#', '').trim();
    return /^[0-9a-fA-F]{6}$/.test(h) ? 'FF' + h.toUpperCase() : 'FF' + String(fb || '#000000').replace('#', '').toUpperCase();
  };
  const colLetter = (n) => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const safeName = (n, used) => {
    let s = String(n || 'Sheet').replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 31).trim() || 'Sheet';
    let k = s, i = 2; while (used.has(k)) k = s.slice(0, 28) + ' ' + i++;
    used.add(k); return k;
  };
  function convert(v, type) {
    if (v === null || v === undefined) return null;
    const s = String(v).trim();
    if (s === '') return null;
    if (['number', 'currency', 'percent'].includes(type)) {
      const n = Number(s.replace(/[,\s٬]/g, '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace('%', ''));
      if (!isNaN(n)) return type === 'percent' && s.includes('%') ? n / 100 : n;
      return s;
    }
    if (type === 'date') {
      const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
      return s;
    }
    if (type === 'boolean') return /^(true|yes|نعم|1)$/i.test(s);
    return s;
  }
  const STYLE = (p) => ({
    success: { fill: argb(p.success, '#DCEFE3'), font: 'FF1E5631' },
    warning: { fill: argb(p.warning, '#FBEBC8'), font: 'FF7A4B00' },
    danger: { fill: argb(p.danger, '#F6D5D3'), font: 'FF8A1C14' },
    info: { fill: argb(p.secondary, '#E3ECF5'), font: 'FF1F3B5C' },
    muted: { fill: 'FFF0F0F0', font: 'FF555555' },
  });

  async function build(ExcelJS, spec) {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'AI Agents Hub'; wb.created = new Date();
    wb.calcProperties = { fullCalcOnLoad: true };
    const P = spec.palette || {}; const ST = STYLE(P);
    const rtl = !!(spec.workbook && spec.workbook.rtl);
    const used = new Set();
    const thin = { style: 'thin', color: { argb: 'FFDADFE3' } };
    const border = { top: thin, left: thin, bottom: thin, right: thin };
    const font = rtl ? 'Arial' : 'Calibri';

    for (const sh of spec.sheets || []) {
      const cols = sh.columns || [];
      const ws = wb.addWorksheet(safeName(sh.name, used), {
        properties: { tabColor: { argb: argb(sh.role === 'data' ? P.primary : P.secondary, '#1F4E5F') } },
        views: [{ state: sh.freeze_rows || sh.freeze_cols ? 'frozen' : 'normal', xSplit: sh.freeze_cols || 0, ySplit: sh.freeze_rows || 0, rightToLeft: rtl, showGridLines: sh.role !== 'dashboard' }],
      });
      if (cols.length) {
        ws.columns = cols.map((c) => ({ width: Math.max(8, Math.min(60, Number(c.width) || 14)) }));
        const hdr = ws.getRow(1);
        cols.forEach((c, i) => {
          const cell = hdr.getCell(i + 1);
          cell.value = c.header;
          cell.font = { name: font, bold: true, size: 11, color: { argb: argb(P.primary_text, '#FFFFFF') } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(P.primary, '#1F4E5F') } };
          cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
          cell.border = border;
          if (c.note) cell.note = c.note;
        });
        hdr.height = 30;
        const n = Math.max(Number(sh.rows_to_prepare) || 0, (sh.sample_rows || []).length);
        for (let r = 2; r <= n + 1; r++) {
          const sample = (sh.sample_rows || [])[r - 2] || [];
          const row = ws.getRow(r);
          cols.forEach((c, i) => {
            const cell = row.getCell(i + 1);
            if (c.formula) cell.value = { formula: toXlsxFormula(c.formula.replace(/\{r\}/g, r)) };
            else { const v = convert(sample[i], c.type); if (v !== null) cell.value = v; }
            if (c.number_format) cell.numFmt = c.number_format;
            cell.font = { name: font, size: 10.5, color: { argb: c.formula ? 'FF3D4752' : 'FF1B2330' } };
            cell.border = border;
            const isNum = ['number', 'currency', 'percent'].includes(c.type) || /0/.test(c.number_format || '');
            cell.alignment = { vertical: 'middle', horizontal: isNum ? 'right' : c.type === 'date' ? 'center' : rtl ? 'right' : 'left', readingOrder: rtl ? 'rtl' : 'ltr' };
            if (c.formula) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: r % 2 ? 'FFF1F3F4' : 'FFEDEFF1' } };
            else if (r % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(P.band_fill, '#F6F8F9') } };
            const v = c.validation || {};
            if (v.type && v.type !== 'none') {
              const dv = { allowBlank: !c.required, showErrorMessage: true, errorStyle: 'stop', error: v.error_message || 'قيمة غير صالحة', errorTitle: 'تحقق الإدخال' };
              if (v.type === 'list') {
                const src = v.list_source ? String(v.list_source).replace(/^=/, '') : '"' + (v.values || []).join(',').replace(/"/g, '') + '"';
                Object.assign(dv, { type: 'list', formulae: [src] });
              } else if (v.type === 'text_length') {
                Object.assign(dv, { type: 'textLength', operator: 'between', formulae: [v.min ?? 0, v.max ?? 255] });
              } else if (v.type === 'date') {
                Object.assign(dv, { type: 'date', operator: 'greaterThan', formulae: [new Date(Date.UTC(2000, 0, 1))] });
              } else {
                const t = v.type === 'whole' ? 'whole' : 'decimal';
                if (v.min != null && v.max != null) Object.assign(dv, { type: t, operator: 'between', formulae: [v.min, v.max] });
                else if (v.min != null) Object.assign(dv, { type: t, operator: 'greaterThanOrEqual', formulae: [v.min] });
                else if (v.max != null) Object.assign(dv, { type: t, operator: 'lessThanOrEqual', formulae: [v.max] });
                else Object.assign(dv, { type: t, operator: 'greaterThanOrEqual', formulae: [-1e15] });
              }
              cell.dataValidation = dv;
            }
          });
        }
        if (sh.autofilter) ws.autoFilter = { from: 'A1', to: colLetter(cols.length) + '1' };
      } else {
        ws.getColumn(1).width = 32; ws.getColumn(2).width = 22;
      }

      if ((sh.summary_cells || []).length) {
        if (!cols.length) {
          const t = ws.getCell('A1');
          t.value = sh.description || sh.name;
          t.font = { name: font, bold: true, size: 14, color: { argb: argb(P.primary, '#1F4E5F') } };
          ws.getRow(1).height = 28;
        }
        for (const sc of sh.summary_cells) {
          try {
            const lc = ws.getCell(sc.label_cell);
            lc.value = sc.label;
            lc.font = { name: font, bold: true, size: 11, color: { argb: 'FF1B2330' } };
            lc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(P.secondary, '#E8EFF1') } };
            lc.border = border; lc.alignment = { vertical: 'middle', horizontal: rtl ? 'right' : 'left' };
            const vc = ws.getCell(sc.cell);
            vc.value = { formula: toXlsxFormula(sc.formula) };
            vc.numFmt = sc.number_format || 'General';
            vc.font = { name: font, bold: true, size: 12, color: { argb: argb(P.primary, '#1F4E5F') } };
            vc.border = border; vc.alignment = { vertical: 'middle', horizontal: 'right' };
            ws.getRow(lc.row).height = 24;
          } catch (e) { /* خلية غير صالحة — تُتجاهل */ }
        }
      }

      for (const cf of sh.conditional_formats || []) {
        const s = ST[cf.style] || ST.info;
        const style = { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: s.fill } }, font: { color: { argb: s.font } } };
        let rule;
        if (cf.rule === 'expression') rule = { type: 'expression', formulae: [toXlsxFormula(String(cf.formula).replace(/\{r\}/g, '2'))], style };
        else {
          const op = { greater_than: 'greaterThan', less_than: 'lessThan', equal: 'equal' }[cf.rule];
          const val = isNaN(Number(cf.value)) ? '"' + String(cf.value).replace(/"/g, '') + '"' : String(cf.value);
          rule = { type: 'cellIs', operator: op, formulae: [val], style };
        }
        try { ws.addConditionalFormatting({ ref: cf.range, rules: [rule] }); } catch (e) { /* نطاق غير صالح */ }
      }
    }

    // ورقة تعليمات داخل الملف
    const info = wb.addWorksheet(safeName('README', used), { views: [{ rightToLeft: rtl }] });
    info.getColumn(1).width = 110;
    const lines = [(spec.workbook && spec.workbook.title) || 'Workbook', (spec.workbook && spec.workbook.purpose) || '', '',
      'خطوات الإدخال:', ...(spec.entry_steps || []).map((s, i) => (i + 1) + '. ' + s), '',
      'قاموس الدوال:', ...(spec.function_dictionary || []).map((f) => '• ' + f.function + ' — ' + f.used_in + ': ' + f.why), '',
      'بيانات ناقصة:', ...(spec.missing_data || []).map((m) => '• ' + m)];
    lines.forEach((t, i) => {
      const c = info.getCell('A' + (i + 1)); c.value = t;
      c.font = { name: font, size: i === 0 ? 15 : 11, bold: i === 0 || /:$/.test(t), color: { argb: i === 0 ? argb(P.primary, '#1F4E5F') : 'FF1B2330' } };
      c.alignment = { wrapText: true, horizontal: rtl ? 'right' : 'left', readingOrder: rtl ? 'rtl' : 'ltr' };
    });
    return wb;
  }

  root.XlsxBuilder = { build, toXlsxFormula, colLetter };
  if (typeof module !== 'undefined') module.exports = root.XlsxBuilder;
})(typeof window !== 'undefined' ? window : globalThis);

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const LBL = { urgent: '🔴 عاجل', follow_up: '🟠 متابعة', info: '🔵 معلومة', ignore: '⚪ تجاهل', fraud: '⛔ احتيال' };
const srcAll = $('Email · Build').all();
return $input.all().map(({ json: r }, i) => {
  const src = srcAll[i] ? srcAll[i].json : srcAll[0].json;
  let data = null, err = null;
  if (r.error) err = 'تعذّر الاتصال بالنموذج: ' + (r.error.message || r.error.description || JSON.stringify(r.error)).slice(0, 300);
  else {
    const m = r.choices && r.choices[0] && r.choices[0].message;
    if (!m) err = 'رد فارغ من النموذج';
    else if (m.refusal) err = 'النموذج رفض الطلب: ' + m.refusal;
    else { try { data = JSON.parse(m.content); } catch (x) { err = 'مخرجات JSON غير صالحة'; } }
  }
  if (data) {
    data.requires_approval = true;
    data.confidence = Math.max(0, Math.min(1, Number(data.confidence) || 0));
    if (data.confidence < 0.7 && !data.escalation.needs_human) {
      data.escalation = { needs_human: true, level: 'review', reason: data.escalation.reason || 'ثقة الوكيل منخفضة (' + Math.round(data.confidence * 100) + '%)' };
    }
    if (data.category === 'fraud') {
      data.escalation = { needs_human: true, level: 'human_only', reason: data.escalation.reason || 'اشتباه احتيال' };
    }
    if (data.escalation.needs_human && data.escalation.level === 'none') data.escalation.level = 'review';
    if (data.escalation.level === 'human_only') { data.reply.needed = false; data.reply.body = ''; }
    if (!data.reply.to && src.email.from) { const mm = String(src.email.from).match(/[^\s<>"]+@[^\s<>"]+/); data.reply.to = mm ? mm[0] : ''; }
  }
  const escalate = err ? true : !!data.escalation.needs_human;
  const e = src.email || {};
  const telegram_text = err
    ? '⚠️ <b>وكيل البريد — فشل التحليل</b>\nالموضوع: ' + esc(e.subject) + '\nمن: ' + esc(e.from) + '\nالخطأ: ' + esc(err) + '\n\n👤 يلزم تدخل بشري.'
    : '🚨 <b>وكيل البريد — يحتاج تدخل بشري</b>\n' +
      'التصنيف: ' + (LBL[data.category] || data.category) + ' | ' + data.priority + '\n' +
      'من: ' + esc(e.from) + '\nالموضوع: ' + esc(e.subject) + '\n\n' +
      '📝 <b>الملخص:</b> ' + esc(data.summary) + '\n' +
      '❗ <b>السبب:</b> ' + esc(data.escalation.reason) + '\n' +
      (data.fraud_signals.length ? '🕵️ مؤشرات احتيال: ' + esc(data.fraud_signals.join('، ')) + '\n' : '') +
      (data.missing_data.length ? '🧩 بيانات ناقصة: ' + esc(data.missing_data.join('، ')) + '\n' : '') +
      '\nالمستوى: ' + (data.escalation.level === 'human_only' ? 'إنسان فقط — لم تُكتب مسودة' : 'مراجعة المسودة قبل الاعتماد');
  return { json: {
    source: src.source, email: e, data, escalate, chat_id: src._cfg.TELEGRAM_CHAT_ID, telegram_text: telegram_text.slice(0, 3900),
    draft_ready_text: data && data.reply.needed
      ? '✉️ <b>وكيل البريد — مسودة رد جاهزة للاعتماد</b>\nإلى: ' + esc(data.reply.to) + '\nالموضوع: ' + esc(data.reply.subject) + '\nالتصنيف: ' + (LBL[data.category] || '') + '\n\nراجعها في Gmail ← المسودات.'
      : '',
    response: err ? { ok: false, error: err } : { ok: true, data, escalated: escalate },
  } };
});

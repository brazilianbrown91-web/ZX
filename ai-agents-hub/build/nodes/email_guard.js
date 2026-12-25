// حارس الاعتماد البشري: لا إرسال ولا مسودة بدون بيانات مكتملة
const j = $input.first().json; const d0 = j.draft || {};
const d = { to: String(d0.to || ''), subject: String(d0.subject || ''), body: String(d0.body || ''), message_id: String(d0.message_id || ''), thread_id: String(d0.thread_id || '') };
const errors = [];
if (!d.to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.to.replace(/.*<|>.*/g, '').trim())) errors.push('بريد المستلم غير صالح');
if (!d.subject) errors.push('الموضوع فارغ');
if (!d.body || d.body.trim().length < 5) errors.push('نص الرد فارغ');
if (j.route === 'email_send') {
  if (j.approved !== true) errors.push('الإرسال يتطلب اعتماداً صريحاً من الأدمن');
  if (/\[MISSING_DATA/i.test(d.body)) errors.push('المسودة تحتوي [MISSING_DATA] — أكمل البيانات قبل الإرسال');
}
const to = d.to.replace(/.*<|>.*/g, '').trim();
return [{ json: { ...j, draft: { ...d, to }, valid: errors.length === 0, has_message: !!d.message_id,
  log_text: '✅ <b>وكيل البريد — تم الإرسال بعد اعتماد الأدمن</b>\nإلى: ' + to.replace(/</g, '&lt;') + '\nالموضوع: ' + String(d.subject).replace(/</g, '&lt;'),
  response: errors.length ? { ok: false, error: errors.join(' • ') } : null } }];

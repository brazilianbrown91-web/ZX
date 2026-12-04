/**
 * Mailer.gs — يرسل إيميلات نظام الفواتير من Gmail حقك
 * ─────────────────────────────────────────────────
 *  • type = 'otp'     ← للموظف: رمز تحقق مؤقت وقت تسجيل الدخول (بعد ما يدخل رقمه الوظيفي)
 *  • type = 'welcome' ← للموظف: رقمه الوظيفي ورابط الصفحة (لما المدير يضيفه)
 *  • type = 'pin'     ← (احتياطي) الرقم الوظيفي + رمز سري
 * Supabase يرسل الطلب لهذا السكربت (pg_net)، والسكربت يرسل الإيميل.
 *
 * التركيب (مرة وحدة):
 *  1) script.google.com ← New project ← الصق هذا الملف كامل.
 *  2) شغّل supabase.sql في Supabase، وانسخ قيمة mailer_secret من النتيجة،
 *     والصقها مكان SECRET تحت.
 *  3) شغّل الدالة testMail() مرة وحدة ← وافق على الصلاحيات ← تأكد إن الإيميل وصل.
 *  4) Deploy ← New deployment ← النوع Web app
 *       Execute as: Me   |   Who has access: Anyone
 *     ← انسخ رابط /exec
 *  5) في Supabase ← SQL Editor ← New query:
 *       insert into public.app_config (key, value) values ('mailer_url', 'رابط /exec هنا')
 *       on conflict (key) do update set value = excluded.value;
 *
 *  لو عدّلت هذا الملف بعدين: Deploy ← Manage deployments ← ✏️ ← Version: New version
 */

const MAILER = {
  SECRET: 'الصق_mailer_secret_هنا',          // من نتيجة supabase.sql
  TEST_TO: 'brazilianbrown91@gmail.com',      // يوصله الإيميل التجريبي من testMail()
  ALLOWED_DOMAINS: [],                        // اختياري: ['company.com'] = ما يرسل إلا لهذي النطاقات (فاضي = أي إيميل)
  APP_NAME: 'رفع الفواتير',
  TTL_MIN: 10,                                // نفس صلاحية الرمز في supabase.sql
  MAX_AGE_SEC: 300                            // يرفض الطلبات الأقدم من 5 دقائق
};

function doPost(e) {
  try {
    const d = JSON.parse((e && e.postData && e.postData.contents) || '{}');

    if (!MAILER.SECRET || MAILER.SECRET.indexOf('الصق') === 0) return out_('not configured');
    if (!safeEqual_(String(d.secret || ''), MAILER.SECRET)) return out_('forbidden');
    if (Math.abs(Date.now() / 1000 - Number(d.ts || 0)) > MAILER.MAX_AGE_SEC) return out_('expired');

    const to = String(d.to || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(to)) return out_('bad recipient');
    if (MAILER.ALLOWED_DOMAINS.length && MAILER.ALLOWED_DOMAINS.map(function (x) { return x.toLowerCase(); }).indexOf(to.split('@')[1]) === -1) {
      return out_('recipient not allowed');
    }

    const type = d.type === 'pin' || d.type === 'welcome' ? d.type : 'otp';
    const code = type === 'welcome' ? '' : String(type === 'pin' ? d.pin : d.code || '');
    if (type !== 'welcome' && !/^\d{6}$/.test(code)) return out_('bad code');

    // نفس الطلب ما يرسل مرتين (لو انعاد الطلب)
    const cache = CacheService.getScriptCache();
    const key = 'sent_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, type + ':' + code + ':' + d.jobNo + ':' + d.ts));
    if (cache.get(key)) return out_('duplicate');
    cache.put(key, '1', 900);

    const info = {
      jobNo: clip_(d.jobNo, 10), name: clip_(d.name, 80), dept: clip_(d.dept, 80),
      device: clip_(d.device, 60) || 'متصفح ويب', ip: clip_(d.ip, 45), time: clip_(d.time, 40),
      url: /^https:\/\/[^\s"'<>]+$/.test(String(d.url || '')) ? String(d.url).slice(0, 200) : ''
    };
    if (type === 'otp') sendOtp_(to, code, info); else sendCredentials_(to, code, info);
    return out_('sent');
  } catch (err) {
    console.error(err);
    return out_('error');
  }
}

function doGet() {
  return out_('Mailer يعمل ✓ — المتبقي من حصة الإيميل اليوم: ' + MailApp.getRemainingDailyQuota());
}

/** للتجربة من المحرر: يرسل الإيميلين التجريبيين (بيانات الدخول + رمز التحقق) */
function testMail() {
  const info = {
    jobNo: '1001', name: 'أحمد محمد', dept: 'المبيعات', device: 'Chrome · iPhone', ip: '203.0.113.7',
    time: Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyyy/MM/dd — hh:mm a'),
    url: 'https://brazilianbrown91-web.github.io/ZX/'
  };
  sendCredentials_(MAILER.TEST_TO, '', info);   // ترحيب
  sendOtp_(MAILER.TEST_TO, '482917', info);
  Logger.log('تم الإرسال إلى ' + MAILER.TEST_TO + ' — المتبقي اليوم: ' + MailApp.getRemainingDailyQuota());
}

/* ───────────────────────── الإيميل ───────────────────────── */

function sendOtp_(to, code, info) {
  MailApp.sendEmail({
    to: to,
    subject: 'رمز التحقق: ' + code + ' — ' + MAILER.APP_NAME,
    name: MAILER.APP_NAME,
    htmlBody: buildOtpEmail_(code, info),
    body:
      'رمز التحقق: ' + code + '\n' +
      'الموظف: ' + info.name + ' (' + info.jobNo + ')\n' +
      'الجهاز: ' + info.device + '\n' +
      'الوقت: ' + info.time + '\n\n' +
      'الرمز صالح لمدة ' + MAILER.TTL_MIN + ' دقائق. إذا ما طلبت هذا الرمز تجاهل الرسالة.'
  });
}

function sendCredentials_(to, pin, info) {
  MailApp.sendEmail({
    to: to,
    subject: (pin ? 'بيانات دخولك — ' : 'أهلاً بك في ') + MAILER.APP_NAME,
    name: MAILER.APP_NAME,
    htmlBody: buildCredentialsEmail_(pin, info),
    body:
      'أهلاً ' + info.name + '،\n\n' +
      'الرقم الوظيفي: ' + info.jobNo + '\n' +
      (pin ? 'الرمز السري: ' + pin + '\n' : '') +
      (info.url ? 'رابط رفع الفواتير: ' + info.url + '\n' : '') + '\n' +
      'وقت الدخول: أدخل رقمك الوظيفي، ويوصلك رمز تحقق على هذا الإيميل.'
  });
}

const esc_ = function (s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
};
const F_ = "Tahoma, Arial, 'Segoe UI', sans-serif";

function digitBoxes_(code, size) {
  const w = size === 'sm' ? 36 : 44, fs = size === 'sm' ? 22 : 26;
  return '<table class="dg" role="presentation" dir="ltr" border="0" cellpadding="0" cellspacing="0" style="direction:ltr;border-collapse:separate;"><tr>' +
    String(code).split('').map(function (d, i, arr) {
      return '<td width="' + w + '" align="center" style="width:' + w + 'px;padding:12px 0;background-color:#1b1f2a;border:1px solid #2a3040;border-radius:10px;' +
        "font-family:'Courier New',Courier,monospace;font-size:" + fs + 'px;font-weight:bold;color:#ffffff;">' + esc_(d) + '</td>' +
        (i < arr.length - 1 ? '<td width="8" style="width:8px;font-size:0;line-height:0;">&nbsp;</td>' : '');
    }).join('') + '</tr></table>';
}

function infoRow_(k, v) {
  return '<tr><td style="border:1px solid #252b38;padding:9px 12px;color:#7e879c;width:34%;">' + k + '</td>' +
    '<td style="border:1px solid #252b38;padding:9px 12px;color:#e6e8f0;">' + v + '</td></tr>';
}

function buildCredentialsEmail_(pin, info) {
  const label = function (t) {
    return '<div style="font-family:' + F_ + ';font-size:13px;color:#7e879c;padding:18px 0 10px;">' + t + '</div>';
  };
  const button = info.url
    ? '<tr><td align="center" style="padding:26px 20px 6px;">' +
        '<a href="' + esc_(info.url) + '" style="display:inline-block;background-color:#2f6fed;color:#ffffff;font-family:' + F_ + ';font-size:15px;font-weight:bold;text-decoration:none;padding:13px 28px;border-radius:10px;">افتح صفحة رفع الفواتير</a>' +
      '</td></tr>'
    : '';
  return layout_({
    preheader: 'رقمك الوظيفي لنظام رفع الفواتير.',
    icon: pin ? '&#128273;' : '&#128075;',
    title: 'أهلاً ' + esc_(info.name),
    subtitle: 'تم تسجيلك في نظام رفع الفواتير.',
    body:
      '<tr><td align="center" style="padding:8px 20px 0;">' +
        label('رقمك الوظيفي') + digitBoxes_(info.jobNo, 'sm') +
        (pin ? label('الرمز السري') + digitBoxes_(pin, 'sm') : '') +
      '</td></tr>' + button +
      '<tr><td class="px" style="padding:22px 40px 10px;">' +
        '<div style="font-family:' + F_ + ';font-size:13px;line-height:1.8;color:#7e879c;text-align:right;">' +
          '• وقت الدخول: أدخل رقمك الوظيفي، ويوصلك رمز تحقق من 6 أرقام على هذا الإيميل.<br>' +
          '• لا تشارك رمز التحقق مع أي أحد — الإدارة ما راح تطلبه منك.' +
        '</div>' +
      '</td></tr>',
    footer: 'وصلتك هذه الرسالة لأن الإدارة أضافتك لنظام رفع الفواتير.'
  });
}

function buildOtpEmail_(code, info) {
  return layout_({
    preheader: 'أدخل الرمز المكوّن من 6 أرقام للمتابعة.',
    icon: '&#128272;',
    title: 'تحقق من هويتك',
    subtitle: 'أدخل هذا الرمز في الصفحة اللي بدأت منها تسجيل الدخول.<br>الرمز صالح لمدة ' + MAILER.TTL_MIN + ' دقائق.',
    body:
      '<tr><td align="center" style="padding:22px 20px 8px;">' + digitBoxes_(code) + '</td></tr>' +
      '<tr><td class="px" style="padding:26px 40px 10px;">' +
        '<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="font-family:' + F_ + ';font-size:14px;line-height:1.5;">' +
          infoRow_('الموظف', esc_(info.name) + ' <span style="color:#7e879c;">(' + esc_(info.jobNo) + ')</span>') +
          (info.dept ? infoRow_('القسم', esc_(info.dept)) : '') +
          infoRow_('الجهاز', '<span dir="ltr">' + esc_(info.device) + '</span>') +
          (info.ip && info.ip !== 'unknown' ? infoRow_('عنوان IP', '<span dir="ltr">' + esc_(info.ip) + '</span>') : '') +
          infoRow_('الوقت', '<span dir="ltr">' + esc_(info.time) + '</span>') +
        '</table>' +
        '<div style="font-family:' + F_ + ';font-size:13px;line-height:1.7;color:#7e879c;padding-top:14px;text-align:right;">إذا ما طلبت هذا الرمز، تجاهل الرسالة — ولا تشارك الرمز مع أي أحد.</div>' +
      '</td></tr>',
    footer: 'وصلتك هذه الرسالة لأن تسجيل دخول احتاج تحقق.'
  });
}

function layout_(o) {
  const F = F_;
  return '' +
'<!doctype html>' +
'<html lang="ar" dir="rtl"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
'<meta http-equiv="X-UA-Compatible" content="IE=edge"><title>' + esc_(MAILER.APP_NAME) + '</title>' +
'<style>body{margin:0;padding:0;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}table,td{border-collapse:collapse}' +
'@media only screen and (max-width:479px){.px{padding-left:20px!important;padding-right:20px!important}.dg td[width="44"]{width:38px!important;font-size:22px!important}}</style>' +
'</head>' +
'<body dir="rtl" style="margin:0;padding:0;word-spacing:normal;background-color:#0b0d12;">' +
'<div style="display:none;font-size:1px;color:#0b0d12;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">' + o.preheader + '</div>' +
'<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="background-color:#0b0d12;">' +
'<tr><td align="center" style="padding:32px 12px;">' +

  '<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#12151d;border-radius:18px;border-collapse:separate;overflow:hidden;">' +

  '<tr><td class="px" style="padding:24px 36px;">' +
    '<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0"><tr>' +
      '<td align="right" style="font-family:' + F + ';font-size:18px;font-weight:bold;color:#ffffff;">' + esc_(MAILER.APP_NAME) + '</td>' +
      '<td align="left" style="font-family:' + F + ';font-size:12px;letter-spacing:1px;color:#7e879c;">حماية الحساب</td>' +
    '</tr></table>' +
  '</td></tr>' +

  '<tr><td class="px" align="center" style="padding:26px 44px 8px;">' +
    '<table role="presentation" border="0" cellpadding="0" cellspacing="0" style="border-collapse:separate;"><tr>' +
      '<td align="center" valign="middle" width="56" height="56" style="width:56px;height:56px;background-color:#1b1f2a;border:1px solid #2a3040;border-radius:28px;font-size:26px;line-height:56px;">' + o.icon + '</td>' +
    '</tr></table>' +
    '<div style="font-family:' + F + ';font-size:26px;font-weight:bold;line-height:1.3;color:#ffffff;padding:18px 0 8px;">' + o.title + '</div>' +
    '<div style="font-family:' + F + ';font-size:15px;line-height:1.8;color:#9aa2b6;">' + o.subtitle + '</div>' +
  '</td></tr>' +

  o.body +

  '<tr><td align="center" style="background-color:#0f121a;padding:24px 40px 28px;font-family:' + F + ';font-size:11px;line-height:1.8;color:#646c80;">' +
    esc_(MAILER.APP_NAME) + ' · ' + o.footer +
  '</td></tr>' +

  '</table>' +
'</td></tr></table>' +
'</body></html>';
}

/* ───────────────────────── أدوات ───────────────────────── */

function out_(msg) {
  return ContentService.createTextOutput(String(msg)).setMimeType(ContentService.MimeType.TEXT);
}

function clip_(v, n) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F]+/g, ' ').trim().slice(0, n);
}

function safeEqual_(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

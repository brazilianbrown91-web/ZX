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
  APP_NAME: 'رفع الفواتير',                    // الاسم الافتراضي (اسم الشركة الفعلي يجي من Supabase: company_name)
  LOGO_URL: 'https://brazilianbrown91-web.github.io/ZX/v2/logo.png',   // الافتراضي (الفعلي من Supabase: logo_url)
  TTL_MIN: 5,                                 // نفس صلاحية الرمز في supabase.sql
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
      url: safeUrl_(d.url),
      company: clip_(d.company, 60) || MAILER.APP_NAME,
      logo: safeUrl_(d.logo) || MAILER.LOGO_URL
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
    url: 'https://brazilianbrown91-web.github.io/ZX/',
    company: MAILER.APP_NAME, logo: MAILER.LOGO_URL
  };
  sendCredentials_(MAILER.TEST_TO, '', info);   // ترحيب
  sendOtp_(MAILER.TEST_TO, '482917', info);
  Logger.log('تم الإرسال إلى ' + MAILER.TEST_TO + ' — المتبقي اليوم: ' + MailApp.getRemainingDailyQuota());
}

/* ───────────────────────── الإيميل ───────────────────────── */

function sendOtp_(to, code, info) {
  MailApp.sendEmail({
    to: to,
    subject: 'رمز التحقق: ' + code + ' — ' + info.company,
    name: info.company,
    htmlBody: buildOtpEmail_(code, info),
    body:
      info.company + '\n\n' +
      'مرحباً ' + info.name + '،\n' +
      'رمز التحقق: ' + code + '\n' +
      'الرقم الوظيفي: ' + info.jobNo + '\n' +
      'وقت الطلب: ' + info.time + '\n\n' +
      'الرمز صالح لمدة ' + MAILER.TTL_MIN + ' دقائق. إذا لم تقم بطلب هذا الرمز فتجاهل هذه الرسالة ولا تشاركه مع أي جهة.'
  });
}

function sendCredentials_(to, pin, info) {
  MailApp.sendEmail({
    to: to,
    subject: (pin ? 'بيانات دخولك — ' : 'مرحباً بك في ') + info.company,
    name: info.company,
    htmlBody: buildCredentialsEmail_(pin, info),
    body:
      'مرحباً ' + info.name + '،\n\n' +
      'رقمك الوظيفي: ' + info.jobNo + '\n' +
      (pin ? 'الرمز السري: ' + pin + '\n' : '') +
      (info.url ? 'رابط رفع الفواتير: ' + info.url + '\n' : '') + '\n' +
      'عند الدخول: أدخل رقمك الوظيفي، وسيصلك رمز تحقق على هذا البريد.'
  });
}

const esc_ = function (s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
};
const FONT_ = "'IBM Plex Sans Arabic', Tahoma, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif";
const MONO_ = "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Courier New', monospace";

/** رمز التحقق — قالب «بوابة الهوية والوصول الآمن» */
function buildOtpEmail_(code, info) {
  return shell_(info, {
    title: 'رمز التحقق الأمني',
    preheader: info.company + ': رمز التحقق الخاص بك هو ' + code + ' — صالح لمدة ' + MAILER.TTL_MIN + ' دقائق.',
    badge: 'تحقق ثنائي آمن',
    eyebrow: 'إشعار مصادقة الدخول',
    heading: 'مرحباً ' + esc_(info.name) + '،',
    intro: 'تم إنشاء طلب دخول مرتبط بالرقم الوظيفي <strong style="color:#0b192c;font-weight:600;">' + esc_(info.jobNo) +
           '</strong>. استخدم رمز التحقق التالي لإتمام عملية الدخول إلى حسابك:',
    boxLabel: 'رمز التحقق لمرة واحدة',
    boxValue: code,
    boxNote: 'ينتهي خلال <strong style="color:#334155;">' + MAILER.TTL_MIN + ' دقائق</strong>',
    meta: [['الرقم الوظيفي:', info.jobNo], ['وقت الطلب:', info.time]],
    note: 'إذا لم تقم بطلب هذا الرمز، فلا تشاركه مع أي جهة وتجاهل هذه الرسالة، أو أبلغ فريق أمن المعلومات فوراً لتأمين حسابك.'
  });
}

/** رسالة الترحيب (والرمز السري في الوضع الاحتياطي) — نفس القالب */
function buildCredentialsEmail_(pin, info) {
  return shell_(info, {
    title: 'مرحباً بك',
    preheader: info.company + ': رقمك الوظيفي ' + info.jobNo + ' — ادخل به لرفع فواتيرك.',
    badge: 'حساب جديد',
    eyebrow: 'تم تفعيل حسابك',
    heading: 'مرحباً ' + esc_(info.name) + '،',
    intro: 'تمت إضافتك إلى نظام رفع الفواتير في <strong style="color:#0b192c;font-weight:600;">' + esc_(info.company) +
           '</strong>. هذا رقمك الوظيفي اللي تدخل فيه:',
    boxLabel: pin ? 'الرقم الوظيفي / الرمز السري' : 'رقمك الوظيفي',
    boxValue: pin ? info.jobNo + ' / ' + pin : info.jobNo,
    boxNote: pin ? 'احتفظ بالرمز لنفسك' : 'عند الدخول يوصلك <strong style="color:#334155;">رمز تحقق</strong> على هذا البريد',
    button: info.url ? { href: info.url, text: 'افتح صفحة رفع الفواتير' } : null,
    meta: info.dept ? [['القسم:', info.dept], ['تاريخ الإضافة:', info.time]] : [['تاريخ الإضافة:', info.time]],
    note: 'لن نطلب منك أبداً مشاركة رمز التحقق مع أي شخص، بما في ذلك الإدارة.'
  });
}

/** الهيكل المشترك للقالب */
function shell_(info, o) {
  const company = esc_(info.company);
  const logo = info.logo
    ? '<img src="' + esc_(info.logo) + '" alt="' + company + '" width="34" height="34" style="display:block;width:34px;height:34px;border-radius:8px;border:0;outline:none;text-decoration:none;">'
    : '<div style="width:34px;height:34px;border-radius:8px;background-color:#0b192c;color:#ffffff;font-weight:700;font-size:16px;line-height:34px;text-align:center;">' +
        esc_(String(info.company).trim().charAt(0)) + '</div>';

  const meta = (o.meta || []).map(function (m, i, arr) {
    return '<td class="meta-stack" ' + (i === arr.length - 1 && arr.length > 1 ? 'align="left" ' : '') +
      'style="font-size:12px;color:#64748b;' + (i < arr.length - 1 ? 'padding-left:12px;' : '') + '">' +
      '<span style="color:#94a3b8;">' + esc_(m[0]) + '</span> ' +
      '<strong style="color:#334155;' + (/^[\d\s\/:—APM]+$/.test(String(m[1])) ? 'direction:ltr;unicode-bidi:isolate;' : '') + '">' + esc_(m[1]) + '</strong></td>';
  }).join('');

  const button = o.button
    ? '<table border="0" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 22px 0;"><tr><td align="center">' +
        '<a href="' + esc_(o.button.href) + '" style="display:inline-block;background-color:#1d4ed8;color:#ffffff;font-family:' + FONT_ + ';font-size:14px;font-weight:600;text-decoration:none;padding:12px 26px;border-radius:10px;">' +
        esc_(o.button.text) + '</a></td></tr></table>'
    : '';

  return '' +
'<!DOCTYPE html>' +
'<html lang="ar" dir="rtl"><head>' +
'<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">' +
'<meta http-equiv="X-UA-Compatible" content="IE=edge"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">' +
'<title>' + esc_(o.title) + ' | ' + company + '</title>' +
'<style>' +
"@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap');" +
'body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}table,td{mso-table-lspace:0pt;mso-table-rspace:0pt}' +
'img{-ms-interpolation-mode:bicubic;border:0;outline:none;text-decoration:none}' +
'body{margin:0!important;padding:0!important;width:100%!important;background-color:#eef2f6;font-family:' + FONT_ + '}' +
'@media screen and (max-width:600px){.wrapper-padding{padding:20px 12px!important}.card-padding{padding:28px 20px!important}' +
'.header-padding{padding:24px 20px!important}.otp-digits{font-size:30px!important;letter-spacing:8px!important}' +
'.meta-stack{display:block!important;width:100%!important;text-align:right!important;padding-bottom:8px!important}}' +
'</style></head>' +
'<body style="margin:0;padding:0;background-color:#eef2f6;direction:rtl;">' +

'<div style="display:none;max-height:0px;overflow:hidden;mso-hide:all;">' + esc_(o.preheader) + '</div>' +

'<table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color:#eef2f6;" class="wrapper-padding"><tr>' +
'<td align="center" style="padding:40px 16px;">' +

  '<table border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width:580px;background-color:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #dce3ec;box-shadow:0 10px 30px rgba(11,25,44,0.06);">' +

  // الشريط العلوي
  '<tr><td bgcolor="#1d4ed8" style="height:4px;background-color:#1d4ed8;background:linear-gradient(90deg,#0b192c 0%,#1d4ed8 55%,#0ea5e9 100%);font-size:0;line-height:0;">&nbsp;</td></tr>' +

  // الترويسة + الشعار
  '<tr><td class="header-padding" style="padding:28px 36px;border-bottom:1px solid #edf2f7;background-color:#ffffff;">' +
    '<table border="0" cellpadding="0" cellspacing="0" width="100%"><tr>' +
      '<td align="right" valign="middle">' +
        '<table border="0" cellpadding="0" cellspacing="0"><tr>' +
          '<td valign="middle" style="padding-left:10px;">' + logo + '</td>' +
          '<td valign="middle" style="font-family:' + FONT_ + ';">' +
            '<div style="font-size:15px;font-weight:700;color:#0b192c;line-height:1.2;">' + company + '</div>' +
            '<div style="font-size:11px;font-weight:500;color:#64748b;margin-top:2px;">بوابة الهوية والوصول الآمن</div>' +
          '</td>' +
        '</tr></table>' +
      '</td>' +
      '<td align="left" valign="middle">' +
        '<span style="display:inline-block;background-color:#f0f7ff;color:#1d4ed8;border:1px solid #bfdbfe;font-family:' + FONT_ + ';font-size:11px;font-weight:600;padding:5px 10px;border-radius:999px;">' + esc_(o.badge) + '</span>' +
      '</td>' +
    '</tr></table>' +
  '</td></tr>' +

  // المحتوى
  '<tr><td class="card-padding" style="padding:36px 36px 32px 36px;text-align:right;font-family:' + FONT_ + ';">' +
    '<p style="margin:0 0 10px 0;font-size:13px;font-weight:600;color:#1d4ed8;letter-spacing:0.2px;">' + esc_(o.eyebrow) + '</p>' +
    '<h1 style="margin:0 0 16px 0;font-size:22px;font-weight:700;color:#0b192c;line-height:1.35;">' + o.heading + '</h1>' +
    '<p style="margin:0 0 24px 0;font-size:15px;line-height:1.75;color:#475569;">' + o.intro + '</p>' +

    '<table border="0" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 26px 0;"><tr>' +
      '<td align="center" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:24px 20px;">' +
        '<div style="font-size:12px;font-weight:600;color:#64748b;margin-bottom:10px;">' + esc_(o.boxLabel) + '</div>' +
        '<div class="otp-digits" style="font-family:' + MONO_ + ';font-size:36px;font-weight:700;color:#0b192c;letter-spacing:12px;line-height:1.2;direction:ltr;unicode-bidi:isolate;user-select:all;">' + esc_(o.boxValue) + '</div>' +
        '<div style="margin-top:12px;font-size:12px;color:#64748b;">' + o.boxNote + '</div>' +
      '</td>' +
    '</tr></table>' +

    button +

    (meta ? '<table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color:#f8fafc;border-radius:10px;margin-bottom:22px;border:1px solid #edf2f7;"><tr><td style="padding:14px 16px;">' +
      '<table border="0" cellpadding="0" cellspacing="0" width="100%"><tr>' + meta + '</tr></table></td></tr></table>' : '') +

    '<table border="0" cellpadding="0" cellspacing="0" width="100%"><tr>' +
      '<td style="border-right:3px solid #1d4ed8;padding-right:14px;font-size:13px;line-height:1.7;color:#475569;">' + esc_(o.note) + '</td>' +
    '</tr></table>' +
  '</td></tr>' +

  // التذييل
  '<tr><td style="background-color:#f8fafc;padding:22px 36px;border-top:1px solid #edf2f7;text-align:center;font-family:' + FONT_ + ';">' +
    '<p style="margin:0 0 6px 0;font-size:12px;font-weight:600;color:#475569;">' + company + '</p>' +
    '<p style="margin:0;font-size:11px;line-height:1.7;color:#94a3b8;">رسالة نظام آلية — يرجى عدم الرد على هذا البريد الإلكتروني.<br>&copy; ' +
      new Date().getFullYear() + ' ' + company + '. جميع الحقوق محفوظة.</p>' +
  '</td></tr>' +

  '</table>' +
'</td></tr></table>' +
'</body></html>';
}

/* ───────────────────────── أدوات ───────────────────────── */

function out_(msg) {
  return ContentService.createTextOutput(String(msg)).setMimeType(ContentService.MimeType.TEXT);
}

function safeUrl_(v) {
  const u = String(v || '').trim();
  return /^https:\/\/[^\s"'<>]+$/.test(u) ? u.slice(0, 300) : '';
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

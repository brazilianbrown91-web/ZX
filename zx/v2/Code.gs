/**
 * نظام الفواتير (الإصدار 2) — Google Apps Script Web App
 * ──────────────────────────────────────────────────────────
 *   صفحة الموظفين :  رابط ‎/exec
 *   لوحة الإدارة  :  رابط ‎/exec?page=admin
 *
 * التخزين بدون Google Sheets — كل شيء داخل مجلد "نظام الفواتير" في Drive:
 *   employees.json        ← قائمة الموظفين (تُدار من لوحة الإدارة)
 *   data/2026-11.json     ← سجل فواتير كل شهر
 *   files/2026-11/…       ← مرفقات الفواتير
 *
 * الإعداد مرة واحدة:
 *  1) script.google.com ← New project، وأنشئ 3 ملفات:
 *       Code.gs   +   ملف HTML اسمه Index   +   ملف HTML اسمه Admin
 *     (الاسم داخل Apps Script بدون ‎.html — لازم يطابق حرفياً)
 *  2) شغّل الدالة setup() ووافق على الصلاحيات، ثم افتح سجل التنفيذ (Execution log)
 *     وانسخ كلمة مرور الإدارة المؤقتة.
 *  3) Deploy ← New deployment ← Web app
 *       Execute as: Me
 *       Who has access: Anyone within <شركتك>  (الأفضل أمنياً)  أو  Anyone
 *  4) افتح ‎/exec?page=admin ← سجّل الدخول ← غيّر كلمة المرور ← أضف الموظفين.
 *
 * نسيت كلمة مرور الإدارة؟ شغّل resetAdminPassword() من المحرر وشوف السجل.
 */

const CONFIG = {
  APP_FOLDER_NAME: 'نظام الفواتير',
  TIMEZONE: 'Asia/Riyadh',
  MAX_FILE_MB: 10,
  MIN_TEXT_LENGTH: 5,
  MAX_TEXT_LENGTH: 5000,
  MAX_ADMIN_NOTE: 1000,
  MAX_AMOUNT: 1e9,
  EMP_SESSION_HOURS: 12,
  ADMIN_SESSION_HOURS: 8,
  CACHE_SECONDS: 300,
  MAX_JSON_BYTES: 9 * 1024 * 1024,      // حد Drive لكتابة ملف نصي 10MB
  FILE_TYPES: {
    'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png',
    'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif'
  },
  STATUSES: { new: 'جديدة', approved: 'معتمدة', rejected: 'مرفوضة' }
};

/** حدود المحاولات الخاطئة (حماية من التخمين) */
const LIMITS_ = {
  lookup: { max: 5, blockMin: 15, gMax: 60, gWindowMin: 10, gBlockMin: 30, label: 'التحقق من الأرقام الوظيفية' },
  admin:  { max: 5, blockMin: 15, gMax: 20, gWindowMin: 30, gBlockMin: 30, label: 'تسجيل دخول الإدارة' }
};

/** ذاكرة مؤقتة داخل نفس التنفيذ */
const MEMO_ = {};

/* ═════════════════════════ Web entry ═════════════════════════ */

function doGet(e) {
  const isAdmin = !!(e && e.parameter && e.parameter.page === 'admin');
  return HtmlService.createHtmlOutputFromFile(isAdmin ? 'Admin' : 'Index')
    .setTitle(isAdmin ? 'إدارة الفواتير' : 'رفع الفواتير')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/**
 * API للصفحات المستضافة خارج Apps Script (مثل GitHub Pages).
 * الطلب: POST نص JSON  {"fn":"lookupEmployee","args":["1001","<cid>"]}
 * الرد : JSON بنفس شكل رد google.script.run
 * ملاحظة: لازم يكون النشر  Who has access: Anyone  عشان المتصفح يقدر يوصل له من رابط GitHub.
 */
const PUBLIC_API_ = {
  lookupEmployee: lookupEmployee,
  resumeSession: resumeSession,
  submitInvoice: submitInvoice,
  adminLogin: adminLogin,
  adminPing: adminPing,
  adminOverview: adminOverview,
  adminUpdateInvoice: adminUpdateInvoice,
  adminDeleteInvoice: adminDeleteInvoice,
  adminListEmployees: adminListEmployees,
  adminSaveEmployee: adminSaveEmployee,
  adminDeleteEmployee: adminDeleteEmployee,
  adminImportEmployees: adminImportEmployees,
  adminChangePassword: adminChangePassword,
  adminSecurityLog: adminSecurityLog,
  adminClearSecurityLog: adminClearSecurityLog
};

function doPost(e) {
  let out;
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const fn = String(body.fn || '');
    const args = Array.isArray(body.args) ? body.args.slice(0, 5) : [];
    out = Object.prototype.hasOwnProperty.call(PUBLIC_API_, fn)
      ? PUBLIC_API_[fn].apply(null, args)
      : fail_('طلب غير معروف');
  } catch (err) {
    console.error(err);
    out = fail_('طلب غير صالح');
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/* ═════════════════════════ Setup (run once) ═════════════════════════ */

function setup() {
  const root = appFolder_();
  subFolder_(root, 'data');
  subFolder_(root, 'files');

  if (!findFile_(root, 'employees.json')) {
    const now = new Date().toISOString();
    writeJson_(root, 'employees.json', {
      employees: {
        '1001': { jobNo: '1001', name: 'أحمد محمد', dept: 'المبيعات', active: true, createdAt: now, updatedAt: now },
        '1002': { jobNo: '1002', name: 'سارة علي', dept: 'المحاسبة', active: true, createdAt: now, updatedAt: now }
      }
    });
  }
  secret_();

  if (!PropertiesService.getScriptProperties().getProperty('ADMIN_HASH')) {
    const pw = randomPassword_();
    setAdminPassword_(pw);
    Logger.log('🔑 كلمة مرور الإدارة المؤقتة: ' + pw + '   ← غيّرها من لوحة الإدارة');
  } else {
    Logger.log('كلمة مرور الإدارة مضبوطة مسبقاً (للطوارئ: resetAdminPassword)');
  }
  invalidateEmployees_();
  Logger.log('📁 مجلد البيانات: ' + root.getUrl());
  Logger.log('تم الإعداد ✓ — الآن انشر السكربت كـ Web app');
}

/** للطوارئ فقط: يولّد كلمة مرور جديدة للإدارة ويطبعها في السجل */
function resetAdminPassword() {
  const pw = randomPassword_();
  setAdminPassword_(pw);
  logSecurity_('admin_reset', 'تمت إعادة تعيين كلمة مرور الإدارة من المحرر');
  Logger.log('🔑 كلمة مرور الإدارة الجديدة: ' + pw);
}

/* ═════════════════════════ API الموظفين ═════════════════════════ */

function lookupEmployee(rawJobNo, rawCid) {
  try {
    const cid = clientId_(rawCid);
    const blocked = rateBlocked_('lookup', cid);
    if (blocked) return fail_(blocked, 'BLOCKED');

    const jobNo = normalizeDigits_(rawJobNo);
    if (!/^\d{4}$/.test(jobNo)) return fail_('الرقم الوظيفي لازم يكون 4 أرقام');

    const emp = findEmployee_(jobNo);
    if (!emp) {
      const left = rateFail_('lookup', cid);
      if (left === 0) return fail_(rateBlocked_('lookup', cid) || 'محاولات كثيرة، حاول لاحقاً', 'BLOCKED');
      return fail_('الرقم الوظيفي غير موجود أو غير مفعّل' + (left <= 2 ? ' (باقي ' + left + ' محاولة)' : ''));
    }
    rateReset_('lookup', cid);
    return employeeSession_(emp);
  } catch (e) {
    console.error(e);
    return fail_('تعذر التحقق الآن، حاول مرة ثانية');
  }
}

/** استعادة جلسة محفوظة — يتأكد من جديد إن الموظف ما زال مفعّلاً */
function resumeSession(token) {
  try {
    const s = verify_(token, 'emp');
    if (!s) return fail_('انتهت الجلسة، أدخل رقمك الوظيفي', 'SESSION');
    const emp = findEmployee_(s.j);
    if (!emp) return fail_('الرقم الوظيفي لم يعد مفعّلاً', 'SESSION');
    return employeeSession_(emp, token);
  } catch (e) {
    console.error(e);
    return fail_('تعذر التحقق الآن، حاول مرة ثانية');
  }
}

function submitInvoice(payload) {
  const lock = LockService.getScriptLock();
  let pendingFile = null;   // يُحذف تلقائياً لو فشل الحفظ بعد رفعه
  try {
    if (!payload || typeof payload !== 'object') return fail_('بيانات غير صالحة');

    const sess = verify_(payload.token, 'emp');
    if (!sess) return fail_('انتهت الجلسة، أدخل رقمك الوظيفي من جديد', 'SESSION');
    const emp = findEmployee_(sess.j);
    if (!emp) return fail_('الرقم الوظيفي لم يعد مفعّلاً', 'SESSION');

    const mode = payload.mode === 'file' ? 'file' : 'text';
    const invoiceNo = cleanLine_(normalizeDigits_(payload.invoiceNo)).slice(0, 60);
    const invoiceKey = invoiceKey_(invoiceNo);
    const text = cleanText_(payload.text).slice(0, CONFIG.MAX_TEXT_LENGTH);

    const amount = parseAmount_(payload.amount);
    if (Number.isNaN(amount)) return fail_('المبلغ غير صحيح');

    if (mode === 'text' && text.length < CONFIG.MIN_TEXT_LENGTH) {
      return fail_('الصق نص الفاتورة (على الأقل ' + CONFIG.MIN_TEXT_LENGTH + ' أحرف)');
    }

    let blob = null, fileMeta = null;
    if (mode === 'file') {
      const f = payload.file;
      if (!f || typeof f.data !== 'string' || !f.data) return fail_('اختر ملف الفاتورة');
      const maxBytes = CONFIG.MAX_FILE_MB * 1024 * 1024;
      if (f.data.length > Math.ceil(maxBytes * 4 / 3) + 16) return fail_('حجم الملف أكبر من ' + CONFIG.MAX_FILE_MB + ' ميجابايت');
      let bytes;
      try { bytes = Utilities.base64Decode(f.data); } catch (_) { return fail_('الملف تالف، جرّب ملف ثاني'); }
      if (bytes.length > maxBytes) return fail_('حجم الملف أكبر من ' + CONFIG.MAX_FILE_MB + ' ميجابايت');
      const type = sniffType_(bytes);   // نعتمد على محتوى الملف الفعلي، مو على كلام المتصفح
      if (!type) return fail_('نوع الملف غير مدعوم أو الملف تالف (PDF أو صورة فقط)');
      blob = Utilities.newBlob(bytes, type, safeFileName_(f.name, type));
      fileMeta = { type: type, size: bytes.length };
    }

    if (!lock.tryLock(20000)) return fail_('النظام مشغول، حاول بعد ثواني');

    const now = new Date();
    const month = monthKey_(now);
    const data = readMonth_(month);

    // منع تكرار نفس رقم الفاتورة لنفس الموظف في نفس الشهر (بدون حذف أصفار البداية)
    if (invoiceKey && data.invoices.some(function (r) { return r.jobNo === emp.jobNo && r.invoiceKey === invoiceKey; })) {
      return fail_('رقم الفاتورة ' + invoiceNo + ' مرفوع مسبقاً هذا الشهر');
    }

    // عدّاد ثابت لا يرجع للخلف حتى لو انحذفت فواتير ← رقم المرجع ما يتكرر أبداً
    const seq = (Number(data.seq) || 0) + 1;
    const ref = 'INV-' + month.replace('-', '') + '-' + String(seq).padStart(4, '0');

    if (blob) {
      blob.setName(ref + '_' + emp.jobNo + '_' + blob.getName());
      pendingFile = subFolder_(subFolder_(appFolder_(), 'files'), month).createFile(blob);
      pendingFile.setDescription(emp.name + ' — ' + emp.jobNo + (invoiceNo ? ' — فاتورة ' + invoiceNo : ''));
      fileMeta.id = pendingFile.getId();
      fileMeta.name = pendingFile.getName();
      fileMeta.url = pendingFile.getUrl();
    }

    const iso = now.toISOString();
    data.invoices.push({
      id: ref,
      createdAt: iso,
      jobNo: emp.jobNo,
      name: emp.name,
      dept: emp.dept,
      mode: mode,
      invoiceNo: invoiceNo,
      invoiceKey: invoiceKey,
      amount: amount,
      text: text,
      file: fileMeta,
      status: 'new',
      adminNote: '',
      updatedAt: iso
    });
    data.seq = seq;
    writeMonth_(month, data);
    pendingFile = null;   // تم الحفظ بنجاح

    return { ok: true, ref: ref, name: emp.name, time: formatDateTime_(now) };
  } catch (e) {
    console.error(e);
    return fail_((e && e.userMessage) || 'صار خطأ أثناء الحفظ، حاول مرة ثانية');
  } finally {
    if (pendingFile) { try { pendingFile.setTrashed(true); } catch (_) {} }
    try { lock.releaseLock(); } catch (_) {}
  }
}

/* ═════════════════════════ API الإدارة ═════════════════════════ */

function adminLogin(password, rawCid) {
  try {
    const cid = clientId_(rawCid);
    const blocked = rateBlocked_('admin', cid);
    if (blocked) return fail_(blocked, 'BLOCKED');

    const p = PropertiesService.getScriptProperties();
    const salt = p.getProperty('ADMIN_SALT');
    const hash = p.getProperty('ADMIN_HASH');
    if (!salt || !hash) return fail_('النظام غير مُعدّ بعد — شغّل setup() من المحرر');

    const okPw = typeof password === 'string' && password.length > 0 && password.length <= 200 &&
      safeEqual_(hashPassword_(password, salt), hash);
    if (!okPw) {
      const left = rateFail_('admin', cid);
      if (left === 0) return fail_(rateBlocked_('admin', cid) || 'محاولات كثيرة، حاول لاحقاً', 'BLOCKED');
      return fail_('كلمة المرور غير صحيحة' + (left <= 2 ? ' (باقي ' + left + ' محاولة)' : ''));
    }
    rateReset_('admin', cid);
    return { ok: true, token: adminToken_() };
  } catch (e) {
    console.error(e);
    return fail_('تعذر تسجيل الدخول الآن');
  }
}

/** يتحقق من جلسة الإدارة بدون ما يرجّع بيانات */
function adminPing(token) {
  return withAdmin_(token, function () { return { ok: true }; });
}

function adminOverview(token, month) {
  return withAdmin_(token, function () {
    const current = monthKey_(new Date());
    const months = listMonths_();
    if (months.indexOf(current) === -1) months.push(current);
    months.sort().reverse();
    const m = isMonth_(month) ? month : current;
    const data = readMonth_(m);
    const dayAgo = Date.now() - 24 * 3600e3;
    return {
      ok: true,
      month: m,
      months: months,
      invoices: data.invoices.slice().reverse(),
      statuses: CONFIG.STATUSES,
      appUrl: appUrl_(),
      securityRecent: securityLog_().filter(function (x) { return Date.parse(x.at) > dayAgo; }).length
    };
  });
}

function adminUpdateInvoice(token, month, id, changes) {
  return withAdmin_(token, function () {
    return withLock_(function () {
      if (!isMonth_(month)) throw userError_('شهر غير صالح');
      changes = changes || {};
      const data = readMonth_(month);
      const rec = data.invoices.filter(function (r) { return r.id === id; })[0];
      if (!rec) throw userError_('الفاتورة غير موجودة');
      if (changes.status !== undefined) {
        if (!Object.prototype.hasOwnProperty.call(CONFIG.STATUSES, changes.status)) throw userError_('حالة غير صالحة');
        rec.status = changes.status;
      }
      if (changes.adminNote !== undefined) rec.adminNote = cleanText_(changes.adminNote).slice(0, CONFIG.MAX_ADMIN_NOTE);
      rec.updatedAt = new Date().toISOString();
      writeMonth_(month, data);
      return { ok: true, invoice: rec };
    });
  });
}

/** الحذف ينقل المرفق لسلة مهملات Drive (يمكن استرجاعه 30 يوم) */
function adminDeleteInvoice(token, month, id) {
  return withAdmin_(token, function () {
    return withLock_(function () {
      if (!isMonth_(month)) throw userError_('شهر غير صالح');
      const data = readMonth_(month);
      const idx = data.invoices.findIndex(function (r) { return r.id === id; });
      if (idx === -1) throw userError_('الفاتورة غير موجودة');
      const rec = data.invoices[idx];
      if (rec.file && rec.file.id) {
        try { DriveApp.getFileById(rec.file.id).setTrashed(true); } catch (e) { console.warn(e); }
      }
      data.invoices.splice(idx, 1);
      writeMonth_(month, data);
      return { ok: true };
    });
  });
}

function adminListEmployees(token) {
  return withAdmin_(token, function () {
    const all = readEmployeesDoc_().employees;
    const list = Object.keys(all).map(function (k) { return all[k]; })
      .sort(function (a, b) { return a.jobNo < b.jobNo ? -1 : a.jobNo > b.jobNo ? 1 : 0; });
    return { ok: true, employees: list };
  });
}

/** إضافة أو تعديل موظف. originalJobNo = الرقم القديم عند التعديل (فاضي عند الإضافة) */
function adminSaveEmployee(token, emp, originalJobNo) {
  return withAdmin_(token, function () {
    return withLock_(function () {
      const e = validateEmployee_(emp);
      const doc = readEmployeesDoc_();
      const all = doc.employees;
      const orig = originalJobNo ? normalizeDigits_(originalJobNo) : '';
      if (orig && !all[orig]) throw userError_('الموظف غير موجود');
      if (e.jobNo !== orig && all[e.jobNo]) throw userError_('الرقم الوظيفي ' + e.jobNo + ' مستخدم لموظف آخر');
      const now = new Date().toISOString();
      const prev = orig ? all[orig] : null;
      if (orig && orig !== e.jobNo) delete all[orig];
      all[e.jobNo] = {
        jobNo: e.jobNo, name: e.name, dept: e.dept, active: e.active,
        createdAt: prev ? prev.createdAt : now, updatedAt: now
      };
      saveEmployeesDoc_(doc);
      return { ok: true, employee: all[e.jobNo] };
    });
  });
}

function adminDeleteEmployee(token, jobNo) {
  return withAdmin_(token, function () {
    return withLock_(function () {
      const id = normalizeDigits_(jobNo);
      const doc = readEmployeesDoc_();
      if (!doc.employees[id]) throw userError_('الموظف غير موجود');
      delete doc.employees[id];
      saveEmployeesDoc_(doc);
      return { ok: true };
    });
  });
}

/**
 * استيراد جماعي: كل سطر = الرقم، الاسم، القسم، نشط(اختياري)
 * الفواصل المقبولة: Tab (نسخ من Excel/Sheets) أو , أو ، أو ; أو ؛
 */
function adminImportEmployees(token, text) {
  return withAdmin_(token, function () {
    return withLock_(function () {
      const lines = String(text || '').split(/\r?\n/).slice(0, 5000);
      const doc = readEmployeesDoc_();
      const all = doc.employees;
      const now = new Date().toISOString();
      let added = 0, updated = 0;
      const errors = [];
      lines.forEach(function (line, i) {
        if (!line.trim()) return;
        const parts = line.split(/\t|,|،|;|؛/).map(function (s) { return s.trim(); });
        const jobNo = normalizeDigits_(parts[0]);
        if (!/^\d{4}$/.test(jobNo)) {
          if (i === 0 && !/\d/.test(parts[0])) return;   // سطر العناوين
          errors.push('سطر ' + (i + 1) + ': رقم وظيفي غير صالح "' + parts[0].slice(0, 20) + '"');
          return;
        }
        const name = cleanLine_(parts[1] || '').slice(0, 80);
        if (name.length < 2) { errors.push('سطر ' + (i + 1) + ': الاسم ناقص'); return; }
        const dept = cleanLine_(parts[2] || '').slice(0, 80);
        const active = parts.length > 3 && parts[3] !== '' ? !/^(false|no|0|لا|غير نشط|موقوف)$/i.test(parts[3]) : true;
        const prev = all[jobNo];
        all[jobNo] = { jobNo: jobNo, name: name, dept: dept, active: active, createdAt: prev ? prev.createdAt : now, updatedAt: now };
        if (prev) updated++; else added++;
      });
      if (added || updated) saveEmployeesDoc_(doc);
      return { ok: true, added: added, updated: updated, errorCount: errors.length, errors: errors.slice(0, 20) };
    });
  });
}

function adminChangePassword(token, oldPw, newPw) {
  return withAdmin_(token, function () {
    const p = PropertiesService.getScriptProperties();
    if (!safeEqual_(hashPassword_(String(oldPw || ''), p.getProperty('ADMIN_SALT')), p.getProperty('ADMIN_HASH'))) {
      throw userError_('كلمة المرور الحالية غير صحيحة');
    }
    if (typeof newPw !== 'string' || newPw.length < 8 || newPw.length > 200) {
      throw userError_('كلمة المرور الجديدة لازم تكون 8 أحرف على الأقل');
    }
    setAdminPassword_(newPw);   // يلغي كل الجلسات القديمة
    logSecurity_('password_changed', 'تم تغيير كلمة مرور الإدارة');
    return { ok: true, token: adminToken_() };
  });
}

function adminSecurityLog(token) {
  return withAdmin_(token, function () { return { ok: true, events: securityLog_() }; });
}

function adminClearSecurityLog(token) {
  return withAdmin_(token, function () {
    PropertiesService.getScriptProperties().deleteProperty('SECURITY_LOG');
    return { ok: true };
  });
}

/* ═════════════════════════ الموظفين (تخزين) ═════════════════════════ */

function readEmployeesDoc_() {
  const d = readJson_(appFolder_(), 'employees.json', null);
  return d && d.employees && typeof d.employees === 'object' ? d : { employees: {} };
}

function saveEmployeesDoc_(doc) {
  writeJson_(appFolder_(), 'employees.json', doc);
  invalidateEmployees_();
}

function findEmployee_(jobNo) {
  const map = getEmployees_();
  return Object.prototype.hasOwnProperty.call(map, jobNo) ? map[jobNo] : null;
}

/** الموظفين المفعّلين فقط — مع كاش مقسّم لأجزاء (ما ينهار مع آلاف الموظفين) */
function getEmployees_() {
  if (MEMO_.employees) return MEMO_.employees;
  const hit = cacheGetBig_('employees_v2');
  if (hit) {
    try { return (MEMO_.employees = JSON.parse(hit)); } catch (_) {}
  }
  const all = readEmployeesDoc_().employees;
  const active = {};
  Object.keys(all).forEach(function (k) {
    const e = all[k];
    if (e && e.active !== false && /^\d{4}$/.test(e.jobNo) && e.name) {
      active[e.jobNo] = { jobNo: e.jobNo, name: e.name, dept: e.dept || '' };
    }
  });
  cachePutBig_('employees_v2', JSON.stringify(active), CONFIG.CACHE_SECONDS);
  return (MEMO_.employees = active);
}

function invalidateEmployees_() {
  delete MEMO_.employees;
  try { CacheService.getScriptCache().remove('employees_v2:n'); } catch (_) {}
}

function validateEmployee_(emp) {
  if (!emp || typeof emp !== 'object') throw userError_('بيانات غير صالحة');
  const jobNo = normalizeDigits_(emp.jobNo);
  if (!/^\d{4}$/.test(jobNo)) throw userError_('الرقم الوظيفي لازم يكون 4 أرقام');
  const name = cleanLine_(emp.name || '').slice(0, 80);
  if (name.length < 2) throw userError_('اكتب اسم الموظف');
  const dept = cleanLine_(emp.dept || '').slice(0, 80);
  return { jobNo: jobNo, name: name, dept: dept, active: emp.active !== false };
}

function employeeSession_(emp, token) {
  return {
    ok: true, jobNo: emp.jobNo, name: emp.name, dept: emp.dept,
    token: token || sign_({ t: 'emp', j: emp.jobNo, x: Date.now() + CONFIG.EMP_SESSION_HOURS * 3600e3 })
  };
}

/* ═════════════════════════ الفواتير (تخزين) ═════════════════════════ */

function readMonth_(month) {
  const d = readJson_(subFolder_(appFolder_(), 'data'), month + '.json', null);
  return d && Array.isArray(d.invoices) ? d : { month: month, seq: 0, invoices: [] };
}

function writeMonth_(month, data) {
  writeJson_(subFolder_(appFolder_(), 'data'), month + '.json', data);
}

function listMonths_() {
  const it = subFolder_(appFolder_(), 'data').getFiles();
  const out = [];
  while (it.hasNext()) {
    const f = it.next();
    const m = /^(\d{4}-\d{2})\.json$/.exec(f.getName());
    if (m && !f.isTrashed() && out.indexOf(m[1]) === -1) out.push(m[1]);
  }
  return out;
}

/* ═════════════════════════ Drive helpers ═════════════════════════ */

function appFolder_() {
  if (MEMO_.root) return MEMO_.root;
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('APP_FOLDER_ID');
  let root = null;
  if (id) {
    try { root = DriveApp.getFolderById(id); } catch (_) { root = null; }
  }
  if (root && root.isTrashed()) {
    // كان المجلد في سلة المهملات ← نرجّعه بدل ما نحفظ بيانات داخل مجلد محذوف
    root.setTrashed(false);
    logSecurity_('folder_restored', 'مجلد البيانات كان في سلة المهملات وتمت استعادته تلقائياً');
  }
  if (!root) {
    if (id) logSecurity_('folder_missing', 'مجلد البيانات السابق غير موجود — تم إنشاء مجلد جديد');
    root = DriveApp.createFolder(CONFIG.APP_FOLDER_NAME);
    props.setProperty('APP_FOLDER_ID', root.getId());
  }
  return (MEMO_.root = root);
}

function subFolder_(parent, name) {
  const key = 'f:' + parent.getId() + '/' + name;
  if (MEMO_[key]) return MEMO_[key];
  const it = parent.getFoldersByName(name);
  let trashed = null, found = null;
  while (it.hasNext()) {
    const f = it.next();
    if (!f.isTrashed()) { found = f; break; }
    if (!trashed) trashed = f;
  }
  if (!found && trashed) { trashed.setTrashed(false); found = trashed; }
  if (!found) found = parent.createFolder(name);
  return (MEMO_[key] = found);
}

function findFile_(folder, name) {
  const it = folder.getFilesByName(name);
  let trashed = null;
  while (it.hasNext()) {
    const f = it.next();
    if (!f.isTrashed()) return f;
    if (!trashed) trashed = f;
  }
  if (trashed) { trashed.setTrashed(false); return trashed; }   // استرجاع ملف بيانات محذوف بالغلط
  return null;
}

function readJson_(folder, name, fallback) {
  const f = findFile_(folder, name);
  if (!f) return fallback;
  const txt = f.getBlob().getDataAsString('UTF-8');
  if (!txt) return fallback;
  return JSON.parse(txt);
}

function writeJson_(folder, name, obj) {
  const txt = JSON.stringify(obj);
  if (txt.length * 3 > CONFIG.MAX_JSON_BYTES &&
      Utilities.newBlob(txt).getBytes().length > CONFIG.MAX_JSON_BYTES) {
    throw userError_('وصل سجل البيانات للحد الأقصى — تواصل مع مسؤول النظام');
  }
  const f = findFile_(folder, name);
  if (f) f.setContent(txt);
  else folder.createFile(name, txt, 'application/json');
}

/* ═════════════════════════ Cache helpers ═════════════════════════ */

function cacheGetBig_(key) {
  try {
    const c = CacheService.getScriptCache();
    const n = Number(c.get(key + ':n') || 0);
    if (!n) return null;
    const keys = [];
    for (let i = 0; i < n; i++) keys.push(key + ':' + i);
    const got = c.getAll(keys);
    let s = '';
    for (let i = 0; i < n; i++) {
      if (got[keys[i]] == null) return null;
      s += got[keys[i]];
    }
    return s;
  } catch (e) {
    console.warn(e);
    return null;
  }
}

function cachePutBig_(key, str, ttl) {
  try {
    const size = 30000, obj = {};
    let n = 0;
    for (let i = 0; i < str.length; i += size) obj[key + ':' + (n++)] = str.slice(i, i + size);
    obj[key + ':n'] = String(n || 1);
    if (!n) obj[key + ':0'] = str;
    CacheService.getScriptCache().putAll(obj, ttl);
  } catch (e) {
    console.warn('cache skipped: ' + e);   // الكاش اختياري — النظام يكمل بدونه
  }
}

/* ═════════════════════════ Security helpers ═════════════════════════ */

function clientId_(raw) {
  const s = String(raw || '');
  return /^[a-z0-9]{12,64}$/i.test(s) ? s.toLowerCase() : 'anon';
}

function rateBlocked_(scope, cid) {
  const c = CacheService.getScriptCache();
  const now = Date.now();
  const g = Number(c.get('rl:' + scope + ':gblock') || 0);
  if (g > now) return 'تم إيقاف ' + LIMITS_[scope].label + ' مؤقتاً بسبب محاولات كثيرة، حاول بعد ' + minutesLeft_(g) + ' دقيقة';
  const b = Number(c.get('rl:' + scope + ':block:' + cid) || 0);
  if (b > now) return 'محاولات خاطئة كثيرة، حاول بعد ' + minutesLeft_(b) + ' دقيقة';
  return '';
}

/** يسجّل محاولة خاطئة ويرجّع عدد المحاولات المتبقية لهذا الجهاز */
function rateFail_(scope, cid) {
  const L = LIMITS_[scope];
  const c = CacheService.getScriptCache();
  const now = Date.now();

  const n = Number(c.get('rl:' + scope + ':fail:' + cid) || 0) + 1;
  if (n >= L.max) {
    c.put('rl:' + scope + ':block:' + cid, String(now + L.blockMin * 60e3), L.blockMin * 60);
    c.remove('rl:' + scope + ':fail:' + cid);
    if (scope === 'admin') logSecurity_('admin_block', 'تم حظر جهاز مؤقتاً بعد ' + L.max + ' محاولات دخول خاطئة للإدارة');
  } else {
    c.put('rl:' + scope + ':fail:' + cid, String(n), L.blockMin * 60);
  }

  const g = Number(c.get('rl:' + scope + ':gfail') || 0) + 1;
  if (g >= L.gMax) {
    c.put('rl:' + scope + ':gblock', String(now + L.gBlockMin * 60e3), L.gBlockMin * 60);
    c.remove('rl:' + scope + ':gfail');
    logSecurity_(scope + '_flood', 'محاولات خاطئة كثيرة (' + L.label + ') — تم الإيقاف ' + L.gBlockMin + ' دقيقة');
  } else {
    c.put('rl:' + scope + ':gfail', String(g), L.gWindowMin * 60);
  }
  return n >= L.max ? 0 : L.max - n;
}

function rateReset_(scope, cid) {
  try { CacheService.getScriptCache().remove('rl:' + scope + ':fail:' + cid); } catch (_) {}
}

function minutesLeft_(until) {
  return Math.max(1, Math.ceil((until - Date.now()) / 60e3));
}

function logSecurity_(type, msg) {
  try {
    const list = securityLog_();
    list.unshift({ at: new Date().toISOString(), type: type, msg: msg });
    PropertiesService.getScriptProperties().setProperty('SECURITY_LOG', JSON.stringify(list.slice(0, 30)));
  } catch (e) {
    console.error(e);
  }
}

function securityLog_() {
  try {
    const v = JSON.parse(PropertiesService.getScriptProperties().getProperty('SECURITY_LOG') || '[]');
    return Array.isArray(v) ? v : [];
  } catch (_) {
    return [];
  }
}

function secret_() {
  if (MEMO_.secret) return MEMO_.secret;
  const p = PropertiesService.getScriptProperties();
  let s = p.getProperty('TOKEN_SECRET');
  if (!s) {
    s = Utilities.getUuid() + Utilities.getUuid();
    p.setProperty('TOKEN_SECRET', s);
  }
  return (MEMO_.secret = s);
}

/** توكن موقّع HMAC-SHA256: لا يمكن تزويره بدون السر المخزّن في الخادم */
function sign_(obj) {
  const body = Utilities.base64EncodeWebSafe(JSON.stringify(obj), Utilities.Charset.UTF_8);
  const sig = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(body, secret_()));
  return body + '.' + sig;
}

function verify_(token, type) {
  if (typeof token !== 'string' || token.length > 2000) return null;
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const expected = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(parts[0], secret_()));
  if (!safeEqual_(expected, parts[1])) return null;
  let obj;
  try {
    obj = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString('UTF-8'));
  } catch (_) {
    return null;
  }
  if (!obj || obj.t !== type || typeof obj.x !== 'number' || obj.x < Date.now()) return null;
  return obj;
}

function withAdmin_(token, fn) {
  try {
    const s = verify_(token, 'adm');
    if (!s || s.v !== adminVersion_()) return fail_('انتهت الجلسة، سجّل الدخول من جديد', 'AUTH');
    return fn();
  } catch (e) {
    console.error(e);
    return fail_((e && e.userMessage) || ('صار خطأ في الخادم: ' + ((e && e.message) || e)));
  }
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw userError_('النظام مشغول، حاول بعد ثواني');
  try { return fn(); } finally { lock.releaseLock(); }
}

function adminToken_() {
  return sign_({ t: 'adm', v: adminVersion_(), x: Date.now() + CONFIG.ADMIN_SESSION_HOURS * 3600e3 });
}

function adminVersion_() {
  return Number(PropertiesService.getScriptProperties().getProperty('ADMIN_VERSION') || 1);
}

function setAdminPassword_(pw) {
  const salt = Utilities.getUuid().replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperties({
    ADMIN_SALT: salt,
    ADMIN_HASH: hashPassword_(pw, salt),
    ADMIN_VERSION: String(adminVersion_() + 1)
  });
}

function hashPassword_(pw, salt) {
  let h = String(salt) + ':' + pw;
  for (let i = 0; i < 300; i++) {
    h = bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + '|' + pw + '|' + salt, Utilities.Charset.UTF_8));
  }
  return h;
}

function bytesToHex_(bytes) {
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

function safeEqual_(a, b) {
  a = String(a); b = String(b);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

function randomPassword_() {
  const hex = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  return hex.slice(0, 4) + '-' + hex.slice(4, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16);
}

/* ═════════════════════════ General helpers ═════════════════════════ */

function appUrl_() {
  try { return ScriptApp.getService().getUrl() || ''; } catch (_) { return ''; }
}

function monthKey_(d) {
  return Utilities.formatDate(d, CONFIG.TIMEZONE, 'yyyy-MM');
}

function isMonth_(m) {
  return typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
}

/** تاريخ ووقت بصيغة عربية: 2026/11/30 — 03:45 م */
function formatDateTime_(d) {
  const tz = CONFIG.TIMEZONE;
  const H = Number(Utilities.formatDate(d, tz, 'H'));
  return Utilities.formatDate(d, tz, 'yyyy/MM/dd') + ' — ' + Utilities.formatDate(d, tz, 'hh:mm') + (H < 12 ? ' ص' : ' م');
}

function normalizeDigits_(v) {
  return String(v == null ? '' : v)
    .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
    .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); })
    .trim();
}

/** سطر واحد: يحذف كل رموز التحكم */
function cleanLine_(s) {
  return String(s == null ? '' : s).replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** نص متعدد الأسطر: يحتفظ بالسطور الجديدة والـ Tab فقط */
function cleanText_(s) {
  return String(s == null ? '' : s)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
}

/** مفتاح مقارنة رقم الفاتورة: بدون مسافات وبدون فرق بين الحروف الكبيرة والصغيرة */
function invoiceKey_(invoiceNo) {
  return String(invoiceNo || '').replace(/\s+/g, '').toUpperCase();
}

/** يرجّع: null (فاضي) أو رقم أو NaN (غير صالح) */
function parseAmount_(v) {
  const s = normalizeDigits_(v).replace(/٫/g, '.').replace(/[,،٬\s]/g, '');
  if (!s) return null;
  if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
  const n = Number(s);
  if (!isFinite(n) || n > CONFIG.MAX_AMOUNT) return NaN;
  return Math.round(n * 100) / 100;
}

/** يتعرف على نوع الملف من أول بايتات (Magic bytes) */
function sniffType_(bytes) {
  if (!bytes || bytes.length < 12) return '';
  const b = function (i) { return bytes[i] & 0xff; };
  const ascii = function (from, to) {
    let s = '';
    for (let i = from; i < to && i < bytes.length; i++) s += String.fromCharCode(b(i));
    return s;
  };
  if (ascii(0, Math.min(1024, bytes.length)).indexOf('%PDF-') !== -1) return 'application/pdf';
  if (b(0) === 0xFF && b(1) === 0xD8 && b(2) === 0xFF) return 'image/jpeg';
  if (b(0) === 0x89 && ascii(1, 4) === 'PNG') return 'image/png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(4, 8) === 'ftyp') {
    const brand = ascii(8, 12);
    if (/^(heic|heix|hevc|hevx|heim|heis)$/.test(brand)) return 'image/heic';
    if (/^(mif1|msf1|heif)$/.test(brand)) return 'image/heif';
  }
  return '';
}

function safeFileName_(name, type) {
  let base = String(name || 'invoice').replace(/\.[^.]+$/, '');
  base = base.replace(/[\\/:*?"<>|#%\u0000-\u001F]+/g, '_').trim().slice(0, 80) || 'invoice';
  return base + '.' + (CONFIG.FILE_TYPES[type] || 'bin');
}

function userError_(msg) {
  const e = new Error(msg);
  e.userMessage = msg;
  return e;
}

function fail_(message, code) {
  return { ok: false, message: message, code: code || '' };
}

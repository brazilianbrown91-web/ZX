# نظام رفع الفواتير

نظام بسيط لرفع فواتير الموظفين ومراجعتها، يشتغل على **Google Apps Script** بدون Google Sheets.

| الملف | الوصف |
|---|---|
| `Code.gs` | الخادم (Apps Script): التحقق من الموظفين، حفظ الفواتير في Drive، API لوحة الإدارة |
| `Index.html` | صفحة الموظفين: إدخال الرقم الوظيفي ← رفع الفاتورة (ملف PDF/صورة أو نص) |
| `Admin.html` | لوحة الإدارة: مراجعة واعتماد الفواتير، إدارة الموظفين، التصدير CSV، سجل الأمان |
| `config.js` | إعدادات الاتصال (Supabase أو Apps Script) |
| `supabase.sql` | قاعدة بيانات Supabase: الجداول + الدوال + الحماية + تخزين المرفقات |

## ✅ المستخدم حالياً: صفحات GitHub + قاعدة بيانات Supabase
1. Supabase ← **SQL Editor** ← **New query** ← الصق `supabase.sql` كامل ← **Run**.
2. Supabase ← **Authentication** ← **Users** ← **Add user** ← **Create new user**
   ← اكتب إيميلك وكلمة مرور ← فعّل **Auto Confirm User** ← **Create user**.
3. افتح لوحة الإدارة `…/ZX/v2/Admin.html` وسجل دخول بنفس الإيميل وكلمة المرور.
   **أول حساب يسجل دخول يصير هو المسؤول**، وبعده ما أحد ثاني يقدر.
4. (مستحسن) Authentication ← **Sign In / Providers** ← أوقف **Allow new users to sign up**.
5. أضف الموظفين من تبويب «الموظفين».

## بديل: صفحات GitHub + خادم Apps Script
الموظفين يفتحون رابط GitHub، والبيانات كلها تنحفظ في Google Drive حقك ← تشتغل من أي جهاز.

1. سوِّ خطوات القسم التالي (1 إلى 4) لنشر `Code.gs` على Apps Script.
   ⚠️ في **Who has access** اختر **Anyone** (لازم، عشان صفحات GitHub تقدر توصل للخادم).
2. انسخ رابط الـ Web app اللي ينتهي بـ `/exec`.
3. في GitHub افتح `v2/config.js` ← اضغط ✏️ ← الصق الرابط:
   ```js
   window.INVOICE_API_URL = 'https://script.google.com/macros/s/AKfy.../exec';
   ```
   ← **Commit changes**. انتظر دقيقة لين ينشر GitHub Pages.
4. الروابط:
   - الموظفين: `https://<حسابك>.github.io/ZX/`
   - الإدارة: `https://<حسابك>.github.io/ZX/v2/Admin.html`

> لو عدّلت `Code.gs` بعدين: **Deploy ← Manage deployments ← ✏️ ← Version: New version** عشان يبقى نفس الرابط.

## طرق التشغيل

### 1) على Google Apps Script (للاستخدام الفعلي من أي جهاز)
1. افتح [script.google.com](https://script.google.com) ← **New project**.
2. أنشئ 3 ملفات والصق المحتوى:
   - `Code.gs`
   - ملف HTML باسم **`Index`** (بدون ‎.html)
   - ملف HTML باسم **`Admin`** (بدون ‎.html)
3. شغّل الدالة `setup()` ووافق على الصلاحيات، ثم انسخ **كلمة مرور الإدارة المؤقتة** من سجل التنفيذ (Execution log).
4. **Deploy ← New deployment ← Web app**
   - Execute as: **Me**
   - Who has access: **Anyone within <شركتك>** (الأفضل) أو **Anyone**
5. الروابط:
   - صفحة الموظفين: `…/exec`
   - لوحة الإدارة: `…/exec?page=admin`
6. من لوحة الإدارة: غيّر كلمة المرور وأضف الموظفين (أو استوردهم بالنسخ واللصق من Excel/Sheets).

> نسيت كلمة مرور الإدارة؟ شغّل `resetAdminPassword()` من المحرر وشوف السجل.

**التخزين:** مجلد «نظام الفواتير» في Google Drive:
```
employees.json        قائمة الموظفين
data/2026-11.json     فواتير كل شهر
files/2026-11/…       المرفقات
```

### 2) محلياً بدون أي خادم (للتجربة على جهاز واحد)
لو `config.js` فاضي، افتح `Admin.html` و `Index.html` مباشرة في المتصفح (Chrome أو Edge).
الصفحتين مربوطتين عن طريق قاعدة بيانات المتصفح (IndexedDB)، وأي فاتورة يرفعها الموظف تظهر في لوحة الإدارة فوراً.

> ⚠️ الوضع المحلي يشتغل فقط على **نفس الجهاز ونفس المتصفح**، ومسح بيانات المتصفح يمسح الفواتير.

## الأمان
- رمز جلسة موقّع (HMAC-SHA256) لكل موظف ولكل جلسة إدارة.
- حظر مؤقت بعد 5 محاولات خاطئة لكل جهاز، وإيقاف عام عند كثرة المحاولات + سجل أمان.
- كلمة مرور الإدارة مخزنة كـ hash مع salt، وتغييرها يلغي كل الجلسات.
- نوع الملف يتحدد من محتواه الفعلي (magic bytes) مو من اسمه.
- منع حقن المعادلات عند التصدير CSV.

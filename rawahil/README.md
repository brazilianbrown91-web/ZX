# رواحل · Rawahil — برج التحكم اللوجستي

لوحة تحكم لمراقبة الشاحنات والأرصفة والرافعات في مركز لوجستي، فيها مشهد ثلاثي الأبعاد حي (three.js)، ونظام تذاكر `TRK-####`، ومساعد ذكاء اصطناعي يعمل عبر **n8n**.
مكتوبة بـ HTML/CSS/JS بدون أطر عمل، وتعمل على Vercel مجاناً.

## الحماية
- الدخول يُتحقق منه على الخادم (`/api/login`)، والجلسة ملف تعريف موقّع (HMAC) بخاصية HttpOnly ومدته 12 ساعة.
- `middleware.js` يفحص الجلسة قبل تحميل أي صفحة أو استدعاء API، فما تفتح أي صفحة بمجرد تعديل شيء في المتصفح.
- رابط n8n ومفتاحه موجودين في متغيرات بيئة Vercel فقط. المتصفح يكلم `/api/n8n`، والخادم يضيف المفتاح ويوصل الطلب.

## متغيرات البيئة (Vercel → Settings → Environment Variables)
| المتغير | الوصف |
|---|---|
| `ADMIN_EMAIL` | بريد حساب المدير |
| `ADMIN_PASSWORD_SHA256` | بصمة SHA-256 لكلمة المرور |
| `ADMIN_NAME` | الاسم الظاهر |
| `SESSION_SECRET` | سر عشوائي طويل لتوقيع الجلسات |
| `N8N_WEBHOOK_URL` | رابط Production Webhook في n8n |
| `N8N_API_KEY` | المفتاح اللي تتحقق منه عقدة *Auth & validate* في n8n |

لتوليد بصمة كلمة مرور جديدة: `node -e "console.log(require('crypto').createHash('sha256').update('PASSWORD').digest('hex'))"`

## الهيكل
```
api/            login · logout · me · n8n (proxy)
lib/session.js  توقيع الجلسات والتحقق منها
middleware.js   حماية كل الصفحات
assets/js/      core · dashboard · scene3d (المشهد ثلاثي الأبعاد)
n8n/            workflow قابل للاستيراد
docs/gps-api.md صيغة بيانات GPS
```

## n8n
Webhook واحد يُوجَّه حسب `action`: `ai_query`، `register_vehicle`، `send_alert`، `gps_update`، `fleet_snapshot`.
رد المساعد ثابت (Structured Output): `ticket_id`، `answer`، `risk_level`، `eta_minutes`، `recommended_actions[]`.
أي إرسال (تنبيه، ملاحظة، إيقاف رافعة) يعرض البيانات ويطلب موافقة المستخدم قبل التنفيذ.

## ملاحظات
- بيانات الشاحنات الحالية نموذجية لين يتم ربط أجهزة GPS (راجع `docs/gps-api.md`).
- صفحة إدارة الربط مع n8n غير مرتبطة من أي مكان في الواجهة، ومحمية بالجلسة وصلاحية المدير.

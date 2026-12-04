// npm run doctor — يفحص الأدوات المطلوبة ويطبع طريقة إصلاح أي نقص
import { doctor } from "../server/lib/doctor.ts";

const checks = await doctor();
let missingRequired = false;
console.log("\n🩺 فحص محرر الريلز\n");
for (const c of checks) {
  const mark = c.ok ? "✅" : c.required ? "❌" : "⚠️ ";
  console.log(`${mark} ${c.label}: ${c.detail}`);
  if (!c.ok && c.fix) console.log(`     ← ${c.fix}`);
  if (!c.ok && c.required) missingRequired = true;
}
console.log(
  missingRequired
    ? "\n❌ ينقص شيء أساسي — أصلحه ثم أعد: npm run doctor\n"
    : "\n✅ جاهز — شغّل: npm run dev  ثم افتح http://localhost:5173\n",
);
process.exit(missingRequired ? 1 : 0);

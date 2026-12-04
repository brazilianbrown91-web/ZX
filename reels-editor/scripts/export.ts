// npm run export  — يصدّر workspace/project.json إلى MP4 ‏1080x1920
// يتطلب أن يكون الخادم شغّالاً (npm run dev أو npm start) لأن صفحة العرض تُفتح منه.
// RENDER_URL يحدد عنوان الواجهة (افتراضياً http://localhost:5173/)
import { exportVideo } from "../server/lib/export.ts";
import { PROJECT_FILE, readJson } from "../server/lib/paths.ts";
import { normalizeProject, type Project } from "../shared/types.ts";

const raw = readJson<Project>(PROJECT_FILE);
if (!raw) {
  console.error("✖ لا يوجد project.json — افتح المحرر واحفظ المشروع أولاً");
  process.exit(1);
}
try {
  const out = await exportVideo(normalizeProject(raw), {
    renderUrl: process.env.RENDER_URL ?? "http://localhost:5173/",
    output: process.argv[2],
    onProgress: (p) => process.stderr.write(`\r${p.message}            `),
  });
  console.log(`\n✔ ${out}`);
} catch (e) {
  console.error("\n✖", (e as Error).message);
  process.exit(1);
}

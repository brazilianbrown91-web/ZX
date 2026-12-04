// npm run sample [-- --force]
// يجهّز مشروعاً تجريبياً: فيديو 9:16 اصطناعي (28 ث) + تفريغ ورسومات وعبارات جاهزة من workspace/sample
import fs from "node:fs";
import path from "node:path";
import { run } from "../server/lib/run.ts";
import { PROJECT_FILE, WORKSPACE } from "../server/lib/paths.ts";

const force = process.argv.includes("--force");
const video = path.join(WORKSPACE, "reel.mp4");

if (fs.existsSync(video) && !force) {
  console.error("✖ workspace/reel.mp4 موجود. استخدم --force لاستبدال المشروع الحالي بالتجريبي.");
  process.exit(1);
}

console.log("… إنشاء فيديو تجريبي 1080x1920");
await run("ffmpeg", [
  "-y",
  "-f", "lavfi", "-i", "gradients=s=1080x1920:d=28:speed=0.02:c0=0x203040:c1=0x604020,format=yuv420p",
  "-f", "lavfi", "-i", "sine=f=220:d=28",
  "-vf", "drawbox=x=340:y=520:w=400:h=520:color=0xd0a080@0.9:t=fill",
  "-c:v", "libx264", "-c:a", "aac", "-shortest", video,
]);
for (const f of ["transcript.json", "overlays.json", "phrases.json"]) {
  fs.copyFileSync(path.join(WORKSPACE, "sample", f), path.join(WORKSPACE, f));
}
fs.rmSync(PROJECT_FILE, { force: true });
console.log("✔ جاهز — شغّل npm run dev وافتح http://localhost:5173");

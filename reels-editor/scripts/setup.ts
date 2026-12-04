// npm run setup — يثبّت faster-whisper ومتصفح التصدير ثم يشغّل الفحص
import { spawnSync } from "node:child_process";
import path from "node:path";
import { ROOT } from "../server/lib/paths.ts";
import { doctor } from "../server/lib/doctor.ts";

const sh = (cmd: string, args: string[]) => {
  console.log(`\n$ ${cmd} ${args.join(" ")}`);
  const r = spawnSync(cmd, args, { stdio: "inherit", cwd: ROOT, shell: process.platform === "win32" });
  return r.status === 0;
};

const before = await doctor();
const failed = (id: string) => before.find((c) => c.id === id && !c.ok);

if (failed("whisper") && (process.env.WHISPER_ENGINE ?? "faster-whisper") === "faster-whisper") {
  const py = process.env.PYTHON ?? (process.platform === "win32" ? "python" : "python3");
  if (!sh(py, ["-m", "pip", "install", "-r", path.join("scripts", "requirements.txt")]))
    console.log("⚠️  تعذّر تثبيت faster-whisper تلقائياً — ثبّته يدوياً (قد تحتاج: pip install --user ...)");
}
if (failed("browser") && !process.env.PUPPETEER_EXECUTABLE_PATH) {
  sh("npx", ["puppeteer", "browsers", "install", "chrome"]);
}

sh(process.execPath, [path.join(ROOT, "node_modules/tsx/dist/cli.mjs"), "scripts/doctor.ts"]);

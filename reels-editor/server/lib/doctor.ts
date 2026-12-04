import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { run } from "./run.ts";
import { WORKSPACE } from "./paths.ts";

export interface Check {
  id: string;
  label: string;
  ok: boolean;
  required: boolean; // بدونها لا يعمل شيء أساسي
  detail: string;
  fix?: string;
}

const python = () => process.env.PYTHON ?? (process.platform === "win32" ? "python" : "python3");

async function tryRun(cmd: string, args: string[]): Promise<string | null> {
  try {
    return await run(cmd, args);
  } catch {
    return null;
  }
}

/** فحص كل ما يحتاجه المحرر — يُستخدم من npm run doctor ومن الواجهة */
export async function doctor(): Promise<Check[]> {
  const checks: Check[] = [];
  const isMac = process.platform === "darwin";
  const isWin = process.platform === "win32";

  const major = Number(process.versions.node.split(".")[0]);
  checks.push({
    id: "node",
    label: "Node.js 20+",
    ok: major >= 20,
    required: true,
    detail: `v${process.versions.node}`,
    fix: "ثبّت Node.js 20 أو أحدث من https://nodejs.org",
  });

  for (const tool of ["ffmpeg", "ffprobe"]) {
    const out = await tryRun(tool, ["-version"]);
    checks.push({
      id: tool,
      label: tool,
      ok: !!out,
      required: true,
      detail: out ? out.split("\n")[0].slice(0, 60) : "غير موجود في PATH",
      fix: isMac ? "brew install ffmpeg" : isWin ? "winget install ffmpeg (ثم أعد فتح الطرفية)" : "sudo apt install ffmpeg",
    });
  }

  // التفريغ
  const engine = process.env.WHISPER_ENGINE ?? "faster-whisper";
  if (engine === "whisper.cpp") {
    const bin = process.env.WHISPER_CPP_BIN ?? "whisper-cli";
    const model = process.env.WHISPER_CPP_MODEL;
    const binOk = !!(await tryRun(bin, ["--help"]));
    checks.push({
      id: "whisper",
      label: "whisper.cpp",
      ok: binOk && !!model && fs.existsSync(model),
      required: false,
      detail: !binOk ? `${bin} غير موجود` : !model ? "WHISPER_CPP_MODEL غير معيّن" : fs.existsSync(model) ? path.basename(model) : `النموذج غير موجود: ${model}`,
      fix: "عيّن WHISPER_CPP_BIN و WHISPER_CPP_MODEL (ملف ggml-medium.bin مثلاً)",
    });
  } else {
    const ver = await tryRun(python(), ["-c", "import faster_whisper,sys;print(faster_whisper.__version__)"]);
    const pyOk = !!(await tryRun(python(), ["--version"]));
    checks.push({
      id: "whisper",
      label: "faster-whisper (التفريغ)",
      ok: !!ver,
      required: false,
      detail: ver ? `v${ver.trim()} · نموذج ${process.env.WHISPER_MODEL ?? "small"}` : pyOk ? "غير مثبّت" : `${python()} غير موجود`,
      fix: pyOk ? `${python()} -m pip install -r scripts/requirements.txt` : "ثبّت Python 3.9+ من https://python.org ثم: npm run setup",
    });
  }

  // متصفح التصدير
  let chrome = process.env.PUPPETEER_EXECUTABLE_PATH ?? "";
  if (!chrome) {
    try {
      const { default: puppeteer } = await import("puppeteer");
      chrome = await puppeteer.executablePath();
    } catch {
      chrome = "";
    }
  }
  checks.push({
    id: "browser",
    label: "متصفح التصدير (Puppeteer)",
    ok: !!chrome && fs.existsSync(chrome),
    required: true,
    detail: chrome && fs.existsSync(chrome) ? path.basename(path.dirname(chrome)) || chrome : "Chromium غير منزّل",
    fix: "npx puppeteer browsers install chrome  (أو عيّن PUPPETEER_EXECUTABLE_PATH لمتصفح Chrome عندك)",
  });

  // Claude
  const profileDir = path.join(os.homedir(), ".config", "anthropic");
  const hasKey = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  const hasProfile = fs.existsSync(profileDir) && fs.readdirSync(profileDir).length > 0;
  checks.push({
    id: "claude",
    label: "Claude API (اقتراح الرسومات)",
    ok: hasKey || hasProfile,
    required: false,
    detail: hasKey ? "مفتاح من متغيرات البيئة" : hasProfile ? "ملف ant auth login" : "لا توجد صلاحية",
    fix: "ant auth login   (أو عيّن ANTHROPIC_API_KEY ثم أعد تشغيل الخادم)",
  });

  // الخط الإيموجي يؤثر على أيقونات الرسومات في التصدير (لينكس فقط)
  if (process.platform === "linux") {
    const fc = await tryRun("fc-list", [":", "family"]);
    const emoji = !!fc && /emoji/i.test(fc);
    checks.push({
      id: "emoji",
      label: "خط الإيموجي",
      ok: emoji,
      required: false,
      detail: emoji ? "موجود" : "غير موجود — الأيقونات ستظهر مربعات في التصدير",
      fix: "sudo apt install fonts-noto-color-emoji",
    });
  }

  const video = fs.readdirSync(WORKSPACE).find((f) => /^reel\.(mp4|mov|webm|m4v|mkv)$/i.test(f));
  checks.push({
    id: "video",
    label: "الفيديو",
    ok: !!video,
    required: false,
    detail: video ? `workspace/${video}` : "لا يوجد reel.mp4 بعد",
    fix: "ارفعه من زر ⬆ فيديو، أو ضعه في workspace/reel.mp4، أو جرّب: npm run sample",
  });

  return checks;
}

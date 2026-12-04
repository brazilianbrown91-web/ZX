import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import puppeteer from "puppeteer";
import { run } from "./run.ts";
import { EXPORT_DIR, FRAMES_DIR, WORKSPACE, inWorkspace } from "./paths.ts";
import type { Project } from "../../shared/types.ts";

export const OUT_W = 1080;
export const OUT_H = 1920;

export interface ExportProgress {
  stage: "frames" | "render" | "encode" | "done" | "error" | "cancelled";
  frame: number;
  total: number;
  message: string;
  output?: string;
}

export interface ExportOptions {
  /** عنوان صفحة المحرر (Vite أو dist المبني) — تُفتح بـ ?render=1 */
  renderUrl: string;
  onProgress?: (p: ExportProgress) => void;
  signal?: { cancelled: boolean };
  output?: string;
}

/**
 * التصدير: ffmpeg يستخرج إطارات الفيديو كصور → Puppeteer يفتح صفحة العرض
 * ويصوّر كل إطار بعد رسم الترجمة والرسومات فوقه → ffmpeg يجمعها مع الصوت الأصلي إلى MP4 ‏1080x1920.
 * (استخدام صور بدل <video> يجعل كل إطار دقيقاً ولا يعتمد على دعم H.264 في Chromium.)
 */
export async function exportVideo(project: Project, opts: ExportOptions): Promise<string> {
  const report = opts.onProgress ?? (() => {});
  const signal = opts.signal ?? { cancelled: false };
  const fps = project.fps || 30;
  const src = inWorkspace(project.video.src);
  if (!fs.existsSync(src)) throw new Error(`الفيديو غير موجود: ${src}`);

  // 1) إطارات المصدر (مع كاش حسب الملف و fps)
  const stat = fs.statSync(src);
  const key = `${path.basename(src).replace(/\W+/g, "_")}_${stat.size}_${Math.round(stat.mtimeMs)}_${fps}`;
  const framesDir = path.join(FRAMES_DIR, key);
  const doneMarker = path.join(framesDir, ".complete");
  if (!fs.existsSync(doneMarker)) {
    fs.rmSync(FRAMES_DIR, { recursive: true, force: true }); // نحتفظ بكاش واحد فقط
    fs.mkdirSync(framesDir, { recursive: true });
    report({ stage: "frames", frame: 0, total: 0, message: "استخراج إطارات الفيديو…" });
    await run("ffmpeg", [
      "-y", "-i", src,
      "-vf", `fps=${fps},scale=${OUT_W}:${OUT_H}:force_original_aspect_ratio=increase,crop=${OUT_W}:${OUT_H}`,
      "-q:v", "2",
      path.join(framesDir, "%06d.jpg"),
    ]);
    fs.writeFileSync(doneMarker, "");
  }
  const total = fs.readdirSync(framesDir).filter((f) => f.endsWith(".jpg")).length;
  if (!total) throw new Error("لم تُستخرج أي إطارات من الفيديو");
  const framesUrl = `/media/${path.relative(WORKSPACE, framesDir).split(path.sep).join("/")}/`;

  // 2) المتصفح
  fs.mkdirSync(EXPORT_DIR, { recursive: true });
  const output = opts.output ?? path.join(EXPORT_DIR, `reel-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}.mp4`);
  const browser = await puppeteer.launch({
    headless: true,
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none", "--force-color-profile=srgb"],
  });

  // 3) المُرمِّز: صور JPEG من stdin + صوت الفيديو الأصلي
  const vol = project.audio.muted ? 0 : project.audio.volume;
  const ffArgs = [
    "-y",
    "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(fps), "-i", "-",
    "-i", src,
    "-map", "0:v:0", "-map", "1:a:0?",
    "-c:v", "libx264", "-preset", process.env.X264_PRESET ?? "medium", "-crf", "18",
    "-pix_fmt", "yuv420p", "-r", String(fps),
    "-c:a", "aac", "-b:a", "192k", "-af", `volume=${vol}`,
    "-movflags", "+faststart",
    "-shortest",
    output,
  ];
  const ff = spawn("ffmpeg", ffArgs, { stdio: ["pipe", "ignore", "pipe"] });
  let ffErr = "";
  ff.stderr.on("data", (d) => (ffErr = (ffErr + d).slice(-4000)));
  const ffDone = new Promise<void>((resolve, reject) => {
    ff.on("error", reject);
    ff.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg فشل:\n${ffErr}`))));
  });
  ffDone.catch(() => {}); // يُنتظر لاحقاً؛ هذا يمنع انهيار الخادم إن فشل ffmpeg قبل ذلك
  ff.stdin.on("error", () => {}); // يُعالج عبر ffDone

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: OUT_W, height: OUT_H, deviceScaleFactor: 1 });
    page.on("pageerror", (e) => console.error("[render page]", e));
    const url = new URL(opts.renderUrl);
    url.searchParams.set("render", "1");
    await page.goto(url.toString(), { waitUntil: "networkidle0", timeout: 60000 });
    await page.waitForFunction("window.__renderReady === true", { timeout: 60000 });
    await page.evaluate((u) => (window as any).__setFramesUrl(u), framesUrl);

    for (let i = 0; i < total; i++) {
      if (signal.cancelled) throw new Error("__cancelled__");
      await page.evaluate((n) => (window as any).__renderFrame(n), i);
      const buf = await page.screenshot({
        type: "jpeg",
        quality: 92,
        optimizeForSpeed: true,
      });
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
      if (i % 5 === 0 || i === total - 1)
        report({ stage: "render", frame: i + 1, total, message: `تصوير الإطارات ${i + 1}/${total}` });
    }
    ff.stdin.end();
    report({ stage: "encode", frame: total, total, message: "ترميز MP4…" });
    await ffDone;
  } catch (e) {
    ff.stdin.destroy();
    ff.kill("SIGKILL");
    fs.rmSync(output, { force: true });
    throw e;
  } finally {
    await browser.close();
  }
  report({ stage: "done", frame: total, total, message: "تم التصدير", output });
  return output;
}

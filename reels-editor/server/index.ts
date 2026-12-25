import express from "express";
import fs from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import {
  API_PORT, OVERLAYS_FILE, PHRASES_FILE, PROJECT_FILE, ROOT, TRANSCRIPT_FILE, WORKSPACE,
  inWorkspace, readJson, writeJson,
} from "./lib/paths.ts";
import { probeVideo } from "./lib/run.ts";
import { transcribe } from "./lib/transcribe.ts";
import { suggestOverlays } from "./lib/suggest.ts";
import { exportVideo, type ExportProgress } from "./lib/export.ts";
import {
  normalizeOverlay, normalizeProject, uid,
  type Overlay, type Phrase, type Project, type Transcript,
} from "../shared/types.ts";

const app = express();
app.use(express.json({ limit: "50mb" }));

// ---------- وظائف طويلة (تفريغ/اقتراح/تصدير) ----------
type JobKind = "transcribe" | "suggest" | "export";
interface Job {
  id: string;
  kind: JobKind;
  status: "running" | "done" | "error" | "cancelled";
  log: string[];
  progress?: ExportProgress;
  result?: unknown;
  error?: string;
  signal: { cancelled: boolean };
}
const jobs = new Map<string, Job>();
const running = new Map<JobKind, Job>();

function startJob(kind: JobKind, fn: (job: Job) => Promise<unknown>): Job {
  const prev = running.get(kind);
  if (prev && prev.status === "running") return prev;
  const job: Job = { id: uid("job"), kind, status: "running", log: [], signal: { cancelled: false } };
  jobs.set(job.id, job);
  running.set(kind, job);
  fn(job)
    .then((result) => {
      job.result = result;
      job.status = "done";
    })
    .catch((e: Error) => {
      if (e.message === "__cancelled__") {
        job.status = "cancelled";
      } else {
        job.status = "error";
        job.error = e.message;
        console.error(`[${kind}]`, e);
      }
    });
  return job;
}
const pushLog = (job: Job) => (s: string) => {
  if (!s) return;
  job.log.push(s);
  if (job.log.length > 200) job.log.splice(0, job.log.length - 200);
};
const publicJob = ({ signal: _s, ...j }: Job) => j;

// ---------- المشروع ----------
async function bootstrapProject(): Promise<Project> {
  const saved = readJson<Project>(PROJECT_FILE);
  const p = normalizeProject(saved);
  if (!saved) {
    // مشروع جديد: نلتقط transcript.json و overlays.json إن وُجدا
    const t = readJson<Transcript>(TRANSCRIPT_FILE);
    if (t) {
      p.words = t.words.map((w) => ({ ...w, id: uid("w") }));
      p.language = t.language || p.language;
    }
    const ov = readJson<Partial<Overlay>[]>(OVERLAYS_FILE);
    if (Array.isArray(ov)) p.overlays = ov.map(normalizeOverlay);
    const ph = readJson<Partial<Phrase>[]>(PHRASES_FILE);
    if (Array.isArray(ph)) p.phrases = normalizeProject({ phrases: ph as Phrase[] }).phrases;
  }
  const video = path.join(WORKSPACE, p.video.src);
  if (fs.existsSync(video) && !p.video.duration) {
    try {
      Object.assign(p.video, await probeVideo(video));
    } catch (e) {
      console.warn("ffprobe:", (e as Error).message);
    }
  }
  return p;
}

app.get("/api/project", async (_req, res) => {
  const p = await bootstrapProject();
  const hasVideo = fs.existsSync(path.join(WORKSPACE, p.video.src));
  res.json({ project: p, hasVideo, saved: fs.existsSync(PROJECT_FILE) });
});

app.put("/api/project", (req, res) => {
  const p = normalizeProject(req.body as Project);
  p.updatedAt = new Date().toISOString();
  writeJson(PROJECT_FILE, p);
  res.json({ ok: true, updatedAt: p.updatedAt });
});

// رفع فيديو جديد (يستبدل reel.mp4)
app.post("/api/upload", async (req, res) => {
  try {
    const name = "reel" + (path.extname(String(req.query.name ?? "")).toLowerCase() || ".mp4");
    const dest = inWorkspace(name);
    await pipeline(req, fs.createWriteStream(dest));
    const meta = await probeVideo(dest);
    res.json({ src: name, ...meta });
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

// ملفات JSON الخام (للاستيراد من مخرجات السكربتات)
app.get("/api/files/:name", (req, res) => {
  const map: Record<string, string> = { transcript: TRANSCRIPT_FILE, overlays: OVERLAYS_FILE, phrases: PHRASES_FILE };
  const file = map[req.params.name];
  const data = file && readJson(file);
  if (!data) return res.status(404).json({ error: "الملف غير موجود" });
  res.json(data);
});

// ---------- التفريغ ----------
app.post("/api/transcribe", (req, res) => {
  const { src = "reel.mp4", language, model } = req.body ?? {};
  const job = startJob("transcribe", (job) =>
    transcribe(inWorkspace(src), TRANSCRIPT_FILE, { language, model, onLog: pushLog(job) }),
  );
  res.json(publicJob(job));
});

// ---------- اقتراح الرسومات بـ Claude ----------
app.post("/api/suggest", (req, res) => {
  const body = req.body as { words?: Transcript["words"]; language?: string } | undefined;
  const job = startJob("suggest", async (job) => {
    const transcript: Transcript | null = body?.words?.length
      ? { language: body.language ?? "ar", words: body.words.map(({ w, start, end }) => ({ w, start, end })) }
      : readJson<Transcript>(TRANSCRIPT_FILE);
    if (!transcript) throw new Error("لا يوجد تفريغ — شغّل التفريغ أولاً");
    const s = await suggestOverlays(transcript, pushLog(job));
    writeJson(OVERLAYS_FILE, s.overlays);
    writeJson(PHRASES_FILE, s.phrases);
    pushLog(job)(`تم: ${s.overlays.length} رسمة، ${s.phrases.length} عبارة`);
    return s;
  });
  res.json(publicJob(job));
});

// ---------- التصدير ----------
const PROD = process.argv.includes("--prod");
const hasDist = () => PROD && fs.existsSync(path.join(ROOT, "dist/index.html"));
const renderUrl = () =>
  process.env.RENDER_URL ?? (hasDist() ? `http://127.0.0.1:${API_PORT}/` : "http://127.0.0.1:5173/");

app.post("/api/export", (req, res) => {
  const project = req.body?.project ? normalizeProject(req.body.project) : normalizeProject(readJson(PROJECT_FILE));
  writeJson(PROJECT_FILE, project); // صفحة العرض تقرأ المشروع المحفوظ
  const job = startJob("export", async (job) => {
    const out = await exportVideo(project, {
      renderUrl: renderUrl(),
      signal: job.signal,
      onProgress: (p) => {
        job.progress = p;
        if (p.stage !== "render") pushLog(job)(p.message);
      },
    });
    return { output: out, url: `/media/${path.relative(WORKSPACE, out).split(path.sep).join("/")}` };
  });
  res.json(publicJob(job));
});

app.get("/api/jobs/:id", (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: "غير موجود" });
  res.json(publicJob(job));
});

app.post("/api/jobs/:id/cancel", (req, res) => {
  const job = jobs.get(req.params.id);
  if (job) job.signal.cancelled = true;
  res.json({ ok: true });
});

// ---------- ملفات العمل (الفيديو، الإطارات، المخرجات) ----------
app.use("/media", express.static(WORKSPACE, { acceptRanges: true }));

// نسخة مبنية من الواجهة (npm start) — تُستخدم أيضاً لصفحة التصدير
if (hasDist()) {
  app.use(express.static(path.join(ROOT, "dist")));
  app.get(/^(?!\/api|\/media).*/, (_req, res) => res.sendFile(path.join(ROOT, "dist/index.html")));
}

const server = app.listen(API_PORT, "127.0.0.1", () => {
  console.log(`🎬 خادم المحرر: http://127.0.0.1:${API_PORT}  (مجلد العمل: ${WORKSPACE})`);
  if (!hasDist()) console.log(`   الواجهة (Vite): http://localhost:5173`);
});
server.on("error", (e: NodeJS.ErrnoException) => {
  if (e.code === "EADDRINUSE") {
    console.error(`\n❌ المنفذ ${API_PORT} مستخدم من برنامج ثاني (غالباً نسخة قديمة من المحرر ما زالت شغالة).`);
    console.error("   سكّر نوافذ الأوامر الثانية، أو شغّل بمنفذ آخر:  set API_PORT=5190 && npm run dev\n");
  } else if (e.code === "EACCES") {
    console.error(`\n❌ ويندوز يمنع استخدام المنفذ ${API_PORT} (محجوز لـ Hyper-V/WSL).`);
    console.error("   شغّل بمنفذ آخر:  set API_PORT=5190 && npm run dev\n");
  } else {
    console.error("\n❌ تعذّر تشغيل خادم المحرر:", e.message, "\n");
  }
  process.exit(1);
});

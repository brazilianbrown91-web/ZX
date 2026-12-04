import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { run } from "./run.ts";
import { ROOT, writeJson } from "./paths.ts";
import type { Transcript } from "../../shared/types.ts";

export interface TranscribeOptions {
  language?: string; // "ar" أو "auto"
  model?: string; // faster-whisper: tiny/base/small/medium/large-v3
  engine?: "faster-whisper" | "whisper.cpp";
  onLog?: (line: string) => void;
}

/**
 * يفرّغ الفيديو ويكتب transcript.json بتوقيت كل كلمة.
 * المحرك الافتراضي faster-whisper (بايثون). لاستخدام whisper.cpp عيّن:
 *   WHISPER_ENGINE=whisper.cpp  WHISPER_CPP_BIN=/path/whisper-cli  WHISPER_CPP_MODEL=/path/ggml-small.bin
 */
export async function transcribe(input: string, output: string, opts: TranscribeOptions = {}): Promise<Transcript> {
  const engine = opts.engine ?? (process.env.WHISPER_ENGINE as TranscribeOptions["engine"]) ?? "faster-whisper";
  const language = opts.language ?? process.env.WHISPER_LANG ?? "ar";
  const log = opts.onLog ?? (() => {});
  if (!fs.existsSync(input)) throw new Error(`الملف غير موجود: ${input}`);

  let transcript: Transcript;
  if (engine === "whisper.cpp") {
    transcript = await withWhisperCpp(input, language, log);
  } else {
    const py = process.env.PYTHON ?? (process.platform === "win32" ? "python" : "python3");
    const model = opts.model ?? process.env.WHISPER_MODEL ?? "small";
    const tmp = path.join(os.tmpdir(), `transcript-${Date.now()}.json`);
    log(`faster-whisper (${model}) …`);
    await run(py, [path.join(ROOT, "scripts/whisper_fw.py"), input, tmp, "--model", model, "--lang", language], {
      onStderr: (s) => log(s.trim()),
    });
    transcript = JSON.parse(fs.readFileSync(tmp, "utf8"));
    fs.rmSync(tmp, { force: true });
  }

  transcript.words = cleanWords(transcript.words);
  writeJson(output, transcript);
  log(`تم: ${transcript.words.length} كلمة → ${output}`);
  return transcript;
}

async function withWhisperCpp(input: string, language: string, log: (s: string) => void): Promise<Transcript> {
  const bin = process.env.WHISPER_CPP_BIN ?? "whisper-cli";
  const model = process.env.WHISPER_CPP_MODEL;
  if (!model) throw new Error("عيّن WHISPER_CPP_MODEL لمسار نموذج ggml (مثل ggml-small.bin)");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wcpp-"));
  const wav = path.join(dir, "audio.wav");
  log("استخراج الصوت 16kHz …");
  await run("ffmpeg", ["-y", "-i", input, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav]);
  log("whisper.cpp …");
  const base = path.join(dir, "out");
  // -ml 1 + -sow: كل مقطع = كلمة واحدة بتوقيتها
  await run(bin, ["-m", model, "-f", wav, "-l", language, "-ml", "1", "-sow", "-oj", "-of", base], {
    onStderr: (s) => log(s.trim()),
  });
  const j = JSON.parse(fs.readFileSync(base + ".json", "utf8"));
  const words = (j.transcription ?? []).map((seg: { text: string; offsets: { from: number; to: number } }) => ({
    w: String(seg.text).trim(),
    start: seg.offsets.from / 1000,
    end: seg.offsets.to / 1000,
  }));
  fs.rmSync(dir, { recursive: true, force: true });
  return { language: j.result?.language ?? language, words };
}

function cleanWords(words: Transcript["words"]): Transcript["words"] {
  const out = words
    .map((w) => ({ w: w.w.trim(), start: Math.max(0, +w.start), end: +w.end }))
    .filter((w) => w.w && !/^[\s.,،؟?!…-]+$/.test(w.w) && Number.isFinite(w.start));
  // ضمان ترتيب وعدم تداخل
  out.sort((a, b) => a.start - b.start);
  for (let i = 0; i < out.length; i++) {
    if (out[i].end <= out[i].start) out[i].end = out[i].start + 0.12;
    if (i + 1 < out.length && out[i].end > out[i + 1].start) out[i].end = Math.max(out[i].start + 0.05, out[i + 1].start);
    out[i].start = +out[i].start.toFixed(3);
    out[i].end = +out[i].end.toFixed(3);
  }
  return out;
}

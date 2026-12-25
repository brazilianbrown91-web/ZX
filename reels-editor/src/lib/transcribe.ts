import type { Transcript } from "../../shared/types";

export const WHISPER_MODELS = [
  { id: "onnx-community/whisper-base_timestamped", label: "سريع (base · ~150MB)" },
  { id: "onnx-community/whisper-small_timestamped", label: "متوازن (small · ~400MB) — مُستحسن للعربي" },
  { id: "onnx-community/whisper-large-v3-turbo_timestamped", label: "دقيق (large-v3-turbo · ~1GB، يحتاج WebGPU)" },
];
export const DEFAULT_WHISPER = WHISPER_MODELS[1].id;

export type TranscribeProgress =
  | { stage: "audio" }
  | { stage: "download"; progress: number; loaded: number; total: number }
  | { stage: "ready"; device: string }
  | { stage: "transcribe" };

/** يفك صوت الفيديو إلى 16kHz أحادي (المتصفح يعيد التشكيل تلقائياً) */
export async function decodeAudio(blob: Blob, sampleRate?: number): Promise<AudioBuffer> {
  const buf = await blob.arrayBuffer();
  const ctx = new OfflineAudioContext(1, 1, sampleRate ?? 48000);
  return ctx.decodeAudioData(buf);
}

function toMono16k(audio: AudioBuffer): Float32Array {
  const ch = audio.numberOfChannels;
  const out = new Float32Array(audio.length);
  for (let c = 0; c < ch; c++) {
    const d = audio.getChannelData(c);
    for (let i = 0; i < d.length; i++) out[i] += d[i] / ch;
  }
  return out;
}

let worker: Worker | null = null;

/** تفريغ بتوقيت كل كلمة — بالكامل داخل المتصفح */
export async function transcribe(
  video: Blob,
  opts: { model: string; language: string },
  onProgress: (p: TranscribeProgress) => void,
): Promise<Transcript> {
  onProgress({ stage: "audio" });
  let audio: AudioBuffer;
  try {
    audio = await decodeAudio(video, 16000);
  } catch {
    throw new Error("تعذّر قراءة صوت الفيديو — جرّب ملف MP4 (H.264/AAC)");
  }
  const samples = toMono16k(audio);

  worker ??= new Worker(new URL("./whisper.worker.ts", import.meta.url), { type: "module" });
  const w = worker;
  const words = await new Promise<Transcript["words"]>((resolve, reject) => {
    w.onmessage = (e: MessageEvent) => {
      const m = e.data;
      if (m.type === "progress") onProgress(m);
      else if (m.type === "done") resolve(m.words);
      else if (m.type === "error") reject(new Error(`Whisper: ${m.message}`));
    };
    w.onerror = (e) => reject(new Error(`Whisper: ${e.message}`));
    w.postMessage({ audio: samples, model: opts.model, language: opts.language }, [samples.buffer]);
  });
  return { language: opts.language, words: cleanWords(words) };
}

export function cleanWords(words: Transcript["words"]): Transcript["words"] {
  const out = words
    .map((w) => ({ w: w.w.trim(), start: Math.max(0, +w.start), end: +w.end }))
    .filter((w) => w.w && !/^[\s.,،؟?!…-]+$/.test(w.w) && Number.isFinite(w.start));
  out.sort((a, b) => a.start - b.start);
  for (let i = 0; i < out.length; i++) {
    if (!(out[i].end > out[i].start)) out[i].end = out[i].start + 0.12;
    if (i + 1 < out.length && out[i].end > out[i + 1].start) out[i].end = Math.max(out[i].start + 0.05, out[i + 1].start);
    out[i].start = +out[i].start.toFixed(3);
    out[i].end = +out[i].end.toFixed(3);
  }
  return out;
}

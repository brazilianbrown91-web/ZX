/// <reference lib="webworker" />
// تفريغ Whisper داخل المتصفح (transformers.js) — يعمل في Worker حتى لا تتجمد الواجهة
import { pipeline } from "@huggingface/transformers";

type Req = { audio: Float32Array; model: string; language: string };
type Asr = (audio: Float32Array, opts: Record<string, unknown>) => Promise<{ text: string; chunks?: { text: string; timestamp: [number, number | null] }[] }>;

const LANGS: Record<string, string> = { ar: "arabic", en: "english", fr: "french", tr: "turkish", ur: "urdu", fa: "persian" };
let cached: { model: string; asr: Asr } | null = null;

async function getAsr(model: string): Promise<Asr> {
  if (cached?.model === model) return cached.asr;
  const webgpu = !!(navigator as Navigator & { gpu?: unknown }).gpu;
  const asr = (await pipeline("automatic-speech-recognition", model, {
    device: webgpu ? "webgpu" : "wasm",
    dtype: webgpu ? { encoder_model: "fp32", decoder_model_merged: "q4" } : { encoder_model: "q8", decoder_model_merged: "q8" },
    progress_callback: (p: { status: string; progress?: number; loaded?: number; total?: number }) => {
      if (p.status === "progress_total")
        postMessage({ type: "progress", stage: "download", progress: p.progress ?? 0, loaded: p.loaded ?? 0, total: p.total ?? 0 });
    },
  })) as unknown as Asr;
  cached = { model, asr };
  postMessage({ type: "progress", stage: "ready", device: webgpu ? "WebGPU" : "WASM" });
  return asr;
}

self.onmessage = async (e: MessageEvent<Req>) => {
  try {
    const { audio, model, language } = e.data;
    const asr = await getAsr(model);
    postMessage({ type: "progress", stage: "transcribe" });
    const lang = language === "auto" ? undefined : LANGS[language] ?? language;
    const out = await asr(audio, {
      return_timestamps: "word",
      chunk_length_s: 30,
      stride_length_s: 5,
      task: "transcribe",
      ...(lang ? { language: lang } : {}),
    });
    const words = (out.chunks ?? []).map((c) => ({
      w: c.text.trim(),
      start: c.timestamp[0] ?? 0,
      end: c.timestamp[1] ?? (c.timestamp[0] ?? 0) + 0.3,
    }));
    postMessage({ type: "done", words });
  } catch (err) {
    postMessage({ type: "error", message: (err as Error).message ?? String(err) });
  }
};

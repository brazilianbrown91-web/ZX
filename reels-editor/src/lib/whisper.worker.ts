/// <reference lib="webworker" />
// تفريغ Whisper داخل المتصفح (transformers.js) — يعمل في Worker حتى لا تتجمد الواجهة
import { pipeline } from "@huggingface/transformers";

type Req = { audio: Float32Array; model: string; language: string };
type Asr = (audio: Float32Array, opts: Record<string, unknown>) => Promise<{ text: string; chunks?: { text: string; timestamp: [number, number | null] }[] }>;

const LANGS: Record<string, string> = { ar: "arabic", en: "english", fr: "french", tr: "turkish", ur: "urdu", fa: "persian" };
let cached: { model: string; asr: Asr } | null = null;

/** WebGPU فقط إذا فيه كرت شاشة فعلي متاح — بعض الأجهزة تعلن الدعم بدون محوّل */
async function hasWebGpu(): Promise<boolean> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  if (!gpu) return false;
  try {
    return !!(await gpu.requestAdapter());
  } catch {
    return false;
  }
}

async function load(model: string, device: "webgpu" | "wasm"): Promise<Asr> {
  return (await pipeline("automatic-speech-recognition", model, {
    device,
    dtype: device === "webgpu" ? { encoder_model: "fp32", decoder_model_merged: "q4" } : { encoder_model: "q8", decoder_model_merged: "q8" },
    progress_callback: (p: { status: string; progress?: number; loaded?: number; total?: number }) => {
      if (p.status === "progress_total")
        postMessage({ type: "progress", stage: "download", progress: p.progress ?? 0, loaded: p.loaded ?? 0, total: p.total ?? 0 });
    },
  })) as unknown as Asr;
}

async function getAsr(model: string): Promise<Asr> {
  if (cached?.model === model) return cached.asr;
  let device: "webgpu" | "wasm" = (await hasWebGpu()) ? "webgpu" : "wasm";
  let asr: Asr;
  try {
    asr = await load(model, device);
  } catch (e) {
    if (device !== "webgpu") throw e;
    device = "wasm"; // رجوع تلقائي للمعالج إذا فشل كرت الشاشة
    asr = await load(model, device);
  }
  cached = { model, asr };
  postMessage({ type: "progress", stage: "ready", device: device === "webgpu" ? "WebGPU" : "WASM" });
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

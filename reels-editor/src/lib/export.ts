// التصدير داخل المتصفح: mediabunny يفك إطارات الفيديو الأصلي (WebCodecs) → نرسم كل إطار على Canvas
// بنفس رسّام المعاينة → يُرمَّز إلى MP4 ‏1080x1920 مع الصوت الأصلي. بدون خادم.
import {
  ALL_FORMATS, AudioBufferSource, BlobSource, BufferTarget, CanvasSink, CanvasSource, Input, Mp4OutputFormat, Output,
  QUALITY_HIGH, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec,
} from "mediabunny";
import type { Project } from "../../shared/types";
import { H, W, drawFrame, loadFonts } from "../render/draw";
import { decodeAudio } from "./transcribe";

export interface ExportProgress {
  frame: number;
  total: number;
  message: string;
}

export function canExport(): boolean {
  return typeof VideoEncoder !== "undefined" && typeof VideoDecoder !== "undefined";
}

export async function exportMp4(
  project: Project,
  video: Blob,
  onProgress: (p: ExportProgress) => void,
  signal: { cancelled: boolean },
): Promise<Blob> {
  if (!canExport()) throw new Error("متصفحك ما يدعم التصدير. استخدم Chrome أو Edge (نسخة حديثة) على الكمبيوتر.");
  const fps = project.fps || 30;
  onProgress({ frame: 0, total: 0, message: "تجهيز الخطوط والفيديو…" });
  await loadFonts(project);

  const input = new Input({ source: new BlobSource(video), formats: ALL_FORMATS });
  const vTrack = await input.getPrimaryVideoTrack();
  if (!vTrack) throw new Error("ما لقيت مسار فيديو في الملف");
  const duration = (await input.computeDuration()) || project.video.duration;
  const total = Math.max(1, Math.floor(duration * fps));
  const sink = new CanvasSink(vTrack, { width: W, height: H, fit: "cover" });

  const videoCodec = await getFirstEncodableVideoCodec(["avc", "hevc", "vp9", "av1"], { width: W, height: H });
  if (!videoCodec) throw new Error("المتصفح ما يقدر يرمّز فيديو بهذا المقاس. جرّب Chrome أو Edge.");

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
  const vSource = new CanvasSource(canvas, { codec: videoCodec, quality: QUALITY_HIGH });
  output.addVideoTrack(vSource, { frameRate: fps });

  // الصوت الأصلي مع مستوى الصوت المختار
  let audio: AudioBuffer | null = null;
  let aSource: AudioBufferSource | null = null;
  const vol = project.audio.muted ? 0 : project.audio.volume;
  try {
    audio = await decodeAudio(video, 48000);
  } catch {
    audio = null; // فيديو بدون صوت
  }
  if (audio) {
    const audioCodec = await getFirstEncodableAudioCodec(["aac", "opus"], {
      numberOfChannels: audio.numberOfChannels,
      sampleRate: audio.sampleRate,
    });
    if (audioCodec) {
      if (vol !== 1) {
        for (let c = 0; c < audio.numberOfChannels; c++) {
          const d = audio.getChannelData(c);
          for (let i = 0; i < d.length; i++) d[i] = Math.max(-1, Math.min(1, d[i] * vol));
        }
      }
      aSource = new AudioBufferSource({ codec: audioCodec, quality: QUALITY_HIGH });
      output.addAudioTrack(aSource);
    }
  }

  await output.start();
  const cancel = async () => {
    await output.cancel().catch(() => {});
    throw new Error("__cancelled__");
  };

  const audioTask = (async () => {
    if (aSource && audio) await aSource.add(audio);
    aSource?.close();
  })();

  const videoTask = (async () => {
    function* stamps() {
      for (let i = 0; i < total; i++) yield i / fps + 1e-4;
    }
    let i = 0;
    for await (const frame of sink.canvasesAtTimestamps(stamps())) {
      if (signal.cancelled) return cancel();
      const t = i / fps;
      drawFrame(ctx, project, t, frame ? { image: frame.canvas, width: W, height: H } : { image: null, width: 0, height: 0 });
      await vSource.add(t, 1 / fps);
      i++;
      if (i % 5 === 0 || i === total) onProgress({ frame: i, total, message: `رسم الإطارات ${i}/${total}` });
    }
    vSource.close();
  })();

  await Promise.all([videoTask, audioTask]);
  onProgress({ frame: total, total, message: "إنهاء الملف…" });
  await output.finalize();
  if (!target.buffer) throw new Error("فشل إنشاء الملف");
  return new Blob([target.buffer], { type: "video/mp4" });
}

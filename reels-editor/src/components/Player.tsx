import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Project } from "../../shared/types";
import { clock, useTime } from "../lib/clock";
import { fmtTime } from "../lib/anim";
import { H, W, drawFrame } from "../render/draw";

interface Props {
  project: Project;
  videoRef: RefObject<HTMLVideoElement | null>;
  videoUrl: string;
  duration: number;
  playing: boolean;
  onTogglePlay: () => void;
  onSeek: (t: number) => void;
  onToggleCaptions: () => void;
}

export function Player({ project, videoRef, videoUrl, duration, playing, onTogglePlay, onSeek, onToggleCaptions }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const projectRef = useRef(project);
  const [scale, setScale] = useState(0.3);
  projectRef.current = project;

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setScale(Math.max(0.1, Math.min(r.width / W, r.height / H)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // الرسم: عند تغيّر الزمن أو المشروع أو وصول إطار فيديو جديد
  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const ctx = canvas.getContext("2d")!;
    let raf = 0;
    const draw = () => {
      raf = 0;
      const ready = video.readyState >= 2;
      drawFrame(ctx, projectRef.current, clock.get(), {
        image: ready ? video : null,
        width: video.videoWidth,
        height: video.videoHeight,
      });
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };
    const unsub = clock.subscribe(schedule);
    const evs = ["seeked", "loadeddata", "playing"];
    evs.forEach((e) => video.addEventListener(e, schedule));
    // الخطوط قد تصل بعد أول رسم
    document.fonts.ready.then(schedule);
    document.fonts.addEventListener("loadingdone", schedule);
    schedule();
    return () => {
      unsub();
      evs.forEach((e) => video.removeEventListener(e, schedule));
      document.fonts.removeEventListener("loadingdone", schedule);
      cancelAnimationFrame(raf);
    };
  }, [videoRef, videoUrl]);

  // إعادة الرسم عند أي تعديل في المشروع
  useEffect(() => {
    clock.notify();
  }, [project]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = Math.min(1, project.audio.volume);
    v.muted = project.audio.muted;
  }, [project.audio, videoRef]);

  const step = 1 / (project.fps || 30);
  return (
    <div className="player">
      <div className="player-box" ref={boxRef}>
        <div className="player-frame" style={{ width: W * scale, height: H * scale }}>
          <canvas ref={canvasRef} width={W} height={H} style={{ width: W * scale, height: H * scale, display: "block" }} />
          <div className="player-click" onClick={onTogglePlay} />
        </div>
        {/* مصدر الإطارات فقط — يُرسم على الـ canvas */}
        <video ref={videoRef} src={videoUrl} playsInline preload="auto" className="video-source" />
      </div>

      <div className="player-controls">
        <button className="ctl" title="رجوع 5 ثوانٍ" onClick={() => onSeek(clock.get() - 5)}>⏪</button>
        <button className="ctl" title="إطار سابق (,)" onClick={() => onSeek(clock.get() - step)}>⏮</button>
        <button className="ctl ctl-main" title="تشغيل/إيقاف (مسافة)" onClick={onTogglePlay}>
          {playing ? "⏸" : "▶"}
        </button>
        <button className="ctl" title="إطار تالٍ (.)" onClick={() => onSeek(clock.get() + step)}>⏭</button>
        <button className="ctl" title="تقديم 5 ثوانٍ" onClick={() => onSeek(clock.get() + 5)}>⏩</button>
        <TimeCounter duration={duration} />
        <button className={`chip ${project.captionsEnabled ? "on" : ""}`} onClick={onToggleCaptions} title="إظهار/إخفاء الترجمة">
          CC
        </button>
      </div>
    </div>
  );
}

function TimeCounter({ duration }: { duration: number }) {
  const t = useTime();
  return (
    <div className="time-counter" dir="ltr">
      <span>{fmtTime(t)}</span>
      <span className="muted"> / {fmtTime(duration)}</span>
    </div>
  );
}

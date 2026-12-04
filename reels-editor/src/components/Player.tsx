import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Project } from "../../shared/types";
import { clock, useTime } from "../lib/clock";
import { fmtTime } from "../lib/anim";
import { Composition, STAGE_H, STAGE_W } from "./Composition";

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
  const [scale, setScale] = useState(0.3);

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setScale(Math.max(0.1, Math.min(r.width / STAGE_W, r.height / STAGE_H)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // مستوى الصوت في المعاينة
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
        <div className="player-frame" style={{ width: STAGE_W * scale, height: STAGE_H * scale }}>
          <div style={{ position: "absolute", top: 0, left: 0, transform: `scale(${scale})`, transformOrigin: "top left", width: STAGE_W, height: STAGE_H }}>
            <LiveStage project={project} videoRef={videoRef} videoUrl={videoUrl} />
          </div>
          <div className="player-click" onClick={onTogglePlay} />
        </div>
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
        <button
          className={`chip ${project.captionsEnabled ? "on" : ""}`}
          onClick={onToggleCaptions}
          title="إظهار/إخفاء الترجمة"
        >
          CC
        </button>
      </div>
    </div>
  );
}

function LiveStage({ project, videoRef, videoUrl }: { project: Project; videoRef: RefObject<HTMLVideoElement | null>; videoUrl: string }) {
  const t = useTime();
  return (
    <Composition
      project={project}
      t={t}
      media={<video ref={videoRef} src={videoUrl} playsInline preload="auto" className="media-fill" />}
    />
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

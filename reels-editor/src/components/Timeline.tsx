import { memo, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { OVERLAY_LABELS, type Project, type Selection, type TrackKind } from "../../shared/types";
import { useTime } from "../lib/clock";

interface Props {
  project: Project;
  duration: number;
  selection: Selection | null;
  playing: boolean;
  onSelect: (s: Selection | null) => void;
  onSeek: (t: number) => void;
  /** تغيير التوقيت أثناء السحب (بدون تاريخ) */
  onRetime: (kind: TrackKind, id: string, start: number, end: number) => void;
  onDragStart: () => void;
  onAdd: (kind: "overlay" | "phrase", at: number) => void;
}

const LABEL_W = 92;
const SNAP = 0.02;
const round = (x: number) => Math.round(x / SNAP) * SNAP;

type DragMode = "move" | "start" | "end";

export function Timeline(props: Props) {
  const { project, duration, selection, onSelect, onSeek, onAdd } = props;
  const [zoom, setZoom] = useState(90); // بكسل لكل ثانية
  const scrollRef = useRef<HTMLDivElement>(null);
  const total = Math.max(duration, ...project.overlays.map((o) => o.end), ...project.phrases.map((p) => p.end), 5) + 2;
  const width = total * zoom;

  const timeAt = (clientX: number) => {
    const el = scrollRef.current!;
    const r = el.getBoundingClientRect();
    return Math.max(0, (clientX - r.left - LABEL_W + el.scrollLeft) / zoom);
  };

  // سحب المسطرة لتحريك المؤشر
  const scrub = (e: RPointerEvent) => {
    (e.target as Element).setPointerCapture(e.pointerId);
    onSeek(timeAt(e.clientX));
    const move = (ev: PointerEvent) => onSeek(timeAt(ev.clientX));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  // تكبير بعجلة الفأرة مع Ctrl
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const h = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom((z) => Math.min(400, Math.max(20, z * (e.deltaY < 0 ? 1.15 : 0.87))));
    };
    el.addEventListener("wheel", h, { passive: false });
    return () => el.removeEventListener("wheel", h);
  }, []);

  const tracks: { kind: TrackKind; label: string; color: string }[] = [
    { kind: "word", label: "ترجمة", color: "#5b8cff" },
    { kind: "overlay", label: "رسومات", color: "#f5a524" },
    { kind: "phrase", label: "عبارات", color: "#c45bff" },
  ];

  return (
    <div className="timeline">
      <div className="timeline-toolbar">
        <span className="muted">التايم لاين</span>
        <span className="spacer" />
        <span className="muted small">نقرتان على مسار الرسومات/العبارات = إضافة · Ctrl+عجلة = تكبير</span>
        <label className="zoom">
          🔍
          <input type="range" min={20} max={400} value={zoom} onChange={(e) => setZoom(+e.target.value)} />
        </label>
      </div>
      <div className="timeline-scroll" ref={scrollRef} dir="ltr">
        <div className="timeline-inner" style={{ width: width + LABEL_W }}>
          <div className="tl-row tl-ruler-row">
            <div className="tl-label" />
            <Ruler total={total} zoom={zoom} onPointerDown={scrub} />
          </div>
          {tracks.map((tr) => (
            <div className="tl-row" key={tr.kind}>
              <div className="tl-label" style={{ borderInlineStartColor: tr.color }}>
                {tr.label}
              </div>
              <div
                className="tl-lane"
                style={{ width }}
                onPointerDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  onSelect(null);
                  onSeek(timeAt(e.clientX));
                }}
                onDoubleClick={(e) => {
                  if (e.target !== e.currentTarget || tr.kind === "word") return;
                  onAdd(tr.kind, timeAt(e.clientX));
                }}
              >
                <Items {...props} kind={tr.kind} zoom={zoom} color={tr.color} timeAt={timeAt} selection={selection} />
              </div>
            </div>
          ))}
          <Playhead zoom={zoom} scrollRef={scrollRef} playing={props.playing} />
        </div>
      </div>
    </div>
  );
}

const Ruler = memo(function Ruler({ total, zoom, onPointerDown }: { total: number; zoom: number; onPointerDown: (e: RPointerEvent) => void }) {
  const major = zoom >= 60 ? 1 : zoom >= 30 ? 2 : 5;
  const minor = zoom >= 150 ? 0.1 : zoom >= 60 ? 0.5 : major / 2;
  const ticks = [];
  for (let s = 0; s <= total + 1e-6; s = +(s + minor).toFixed(3)) {
    const isMajor = Math.abs(s / major - Math.round(s / major)) < 1e-6;
    ticks.push(
      <div key={s} className={`tick ${isMajor ? "major" : ""}`} style={{ left: s * zoom }}>
        {isMajor && <span>{s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}` : `${Math.round(s)}s`}</span>}
      </div>,
    );
  }
  return (
    <div className="tl-ruler" style={{ width: total * zoom }} onPointerDown={onPointerDown}>
      {ticks}
    </div>
  );
});

interface ItemsProps extends Props {
  kind: TrackKind;
  zoom: number;
  color: string;
  timeAt: (x: number) => number;
}

function Items({ project, kind, zoom, color, selection, onSelect, onSeek, onRetime, onDragStart }: ItemsProps) {
  const list =
    kind === "word"
      ? project.words.map((w) => ({ id: w.id, start: w.start, end: w.end, text: w.w }))
      : kind === "overlay"
        ? project.overlays.map((o) => ({ id: o.id, start: o.start, end: o.end, text: `${OVERLAY_LABELS[o.type]}${o.title ? " · " + o.title : ""}` }))
        : project.phrases.map((p) => ({ id: p.id, start: p.start, end: p.end, text: p.text }));

  const beginDrag = (e: RPointerEvent, id: string, start: number, end: number, mode: DragMode) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    onSelect({ kind, id });
    const x0 = e.clientX;
    let moved = false;
    const move = (ev: PointerEvent) => {
      const dt = (ev.clientX - x0) / zoom;
      if (!moved) {
        if (Math.abs(ev.clientX - x0) < 3) return;
        moved = true;
        onDragStart();
      }
      const minLen = kind === "word" ? 0.05 : 0.3;
      let s = start;
      let en = end;
      if (mode === "move") {
        s = Math.max(0, round(start + dt));
        en = s + (end - start);
      } else if (mode === "start") {
        s = Math.min(Math.max(0, round(start + dt)), end - minLen);
      } else {
        en = Math.max(round(end + dt), start + minLen);
      }
      onRetime(kind, id, +s.toFixed(3), +en.toFixed(3));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (!moved && mode === "move") onSeek(start);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <>
      {list.map((it) => {
        const sel = selection?.kind === kind && selection.id === it.id;
        const w = Math.max(4, (it.end - it.start) * zoom);
        return (
          <div
            key={it.id}
            className={`tl-item ${kind} ${sel ? "selected" : ""}`}
            style={{ left: it.start * zoom, width: w, ["--c" as string]: color }}
            title={`${it.text}  (${it.start.toFixed(2)} → ${it.end.toFixed(2)})`}
            onPointerDown={(e) => beginDrag(e, it.id, it.start, it.end, "move")}
          >
            <div className="tl-handle start" onPointerDown={(e) => beginDrag(e, it.id, it.start, it.end, "start")} />
            <span className="tl-text" dir="rtl">{w > 18 ? it.text : ""}</span>
            <div className="tl-handle end" onPointerDown={(e) => beginDrag(e, it.id, it.start, it.end, "end")} />
          </div>
        );
      })}
    </>
  );
}

function Playhead({ zoom, scrollRef, playing }: { zoom: number; scrollRef: React.RefObject<HTMLDivElement | null>; playing: boolean }) {
  const t = useTime();
  const x = LABEL_W + t * zoom;
  // التمرير التلقائي ليبقى المؤشر ظاهراً أثناء التشغيل
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !playing) return;
    const view = el.clientWidth;
    if (x > el.scrollLeft + view - 60 || x < el.scrollLeft + LABEL_W) el.scrollLeft = x - LABEL_W - 40;
  }, [x, playing, scrollRef]);
  return (
    <div className="tl-playhead" style={{ left: x }}>
      <div className="tl-playhead-cap" />
    </div>
  );
}


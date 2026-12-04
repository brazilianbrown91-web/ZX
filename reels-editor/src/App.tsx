import { useCallback, useEffect, useRef, useState } from "react";
import { normalizeOverlay, normalizeProject, uid, type Overlay, type OverlayType, type Phrase, type Selection, type TrackKind, type Transcript } from "../shared/types";
import { api, waitJob, type Check, type Job } from "./lib/api";
import { clock } from "./lib/clock";
import { useProject } from "./lib/useProject";
import { Player } from "./components/Player";
import { Timeline } from "./components/Timeline";
import { SidePanel, newOverlay } from "./components/SidePanel";

type Busy = { kind: Job["kind"]; job?: Job; text: string } | null;

export default function App() {
  const { project, update, checkpoint, undo, redo, save, saveState, hasVideo, setHasVideo } = useProject();
  const [selection, setSelection] = useState<Selection | null>(null);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [toast, setToast] = useState<{ text: string; kind?: "error" | "ok"; link?: string } | null>(null);
  const [videoVersion, setVideoVersion] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [showChecks, setShowChecks] = useState(false);
  const refreshChecks = useCallback(() => api.doctor().then(setChecks).catch(() => {}), []);
  useEffect(() => {
    refreshChecks();
  }, [refreshChecks]);
  const problem = (id: string) => checks?.find((c) => c.id === id && !c.ok);
  const problems = (checks ?? []).filter((c) => !c.ok && c.id !== "video");

  const duration = project?.video.duration || videoRef.current?.duration || 0;

  // ---------- التشغيل ----------
  const seek = useCallback(
    (t: number) => {
      const tt = Math.max(0, Math.min(t, duration || t));
      clock.set(tt);
      if (videoRef.current) videoRef.current.currentTime = tt;
    },
    [duration],
  );

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v || !hasVideo) return;
    if (v.paused) {
      if (v.ended || clock.get() >= (duration || v.duration) - 0.05) v.currentTime = 0;
      v.play();
    } else v.pause();
  }, [hasVideo, duration]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    let raf = 0;
    const tick = () => {
      clock.set(v.currentTime);
      raf = requestAnimationFrame(tick);
    };
    const onPlay = () => {
      setPlaying(true);
      raf = requestAnimationFrame(tick);
    };
    const onPause = () => {
      setPlaying(false);
      cancelAnimationFrame(raf);
      clock.set(v.currentTime);
    };
    const onMeta = () => {
      if (project && !project.video.duration && v.duration)
        update((p) => ({ ...p, video: { ...p.video, duration: v.duration } }), false);
    };
    v.addEventListener("play", onPlay);
    v.addEventListener("pause", onPause);
    v.addEventListener("ended", onPause);
    v.addEventListener("loadedmetadata", onMeta);
    return () => {
      cancelAnimationFrame(raf);
      v.removeEventListener("play", onPlay);
      v.removeEventListener("pause", onPause);
      v.removeEventListener("ended", onPause);
      v.removeEventListener("loadedmetadata", onMeta);
    };
  }, [project?.video.src, videoVersion, hasVideo]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- عمليات التحرير ----------
  const addElement = useCallback(
    (kind: "overlay" | "phrase", at: number, type: OverlayType = "list") => {
      if (kind === "overlay") {
        const o = newOverlay(type, at);
        update((p) => ({ ...p, overlays: [...p.overlays, o].sort((a, b) => a.start - b.start) }));
        setSelection({ kind: "overlay", id: o.id });
      } else {
        const ph: Phrase = { id: uid("ph"), start: +at.toFixed(2), end: +(at + 2.5).toFixed(2), text: "عبارة قوية هنا", highlight: "قوية" };
        update((p) => ({ ...p, phrases: [...p.phrases, ph].sort((a, b) => a.start - b.start) }));
        setSelection({ kind: "phrase", id: ph.id });
      }
    },
    [update],
  );

  const retime = useCallback(
    (kind: TrackKind, id: string, start: number, end: number) => {
      update((p) => {
        if (kind === "word") return { ...p, words: p.words.map((w) => (w.id === id ? { ...w, start, end } : w)).sort((a, b) => a.start - b.start) };
        if (kind === "phrase") return { ...p, phrases: p.phrases.map((x) => (x.id === id ? { ...x, start, end } : x)) };
        return {
          ...p,
          overlays: p.overlays.map((o) => {
            if (o.id !== id) return o;
            // عند تحريك الرسمة كاملة تتحرك أوقات عناصرها معها
            const moved = Math.abs(end - start - (o.end - o.start)) < 1e-6;
            const shift = start - o.start;
            return {
              ...o,
              start,
              end,
              items: o.items.map((it) => ({ ...it, at: +Math.min(Math.max(moved ? it.at + shift : it.at, start), end - 0.1).toFixed(3) })),
            };
          }),
        };
      }, false);
    },
    [update],
  );

  const deleteSelection = useCallback(() => {
    if (!selection) return;
    const key = selection.kind === "word" ? "words" : selection.kind === "overlay" ? "overlays" : "phrases";
    update((p) => ({ ...p, [key]: (p[key] as { id: string }[]).filter((x) => x.id !== selection.id) }));
    setSelection(null);
  }, [selection, update]);

  // ---------- اختصارات لوحة المفاتيح ----------
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const mod = e.ctrlKey || e.metaKey;
      if (e.code === "Space") { e.preventDefault(); togglePlay(); }
      else if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); }
      else if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); save(); }
      else if (e.key === "Delete" || e.key === "Backspace") deleteSelection();
      else if (e.key === "ArrowRight") seek(clock.get() + (e.shiftKey ? 1 : 0.1));
      else if (e.key === "ArrowLeft") seek(clock.get() - (e.shiftKey ? 1 : 0.1));
      else if (e.key === ".") seek(clock.get() + 1 / (project?.fps ?? 30));
      else if (e.key === ",") seek(clock.get() - 1 / (project?.fps ?? 30));
      else if (e.key === "Escape") setSelection(null);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [togglePlay, undo, redo, save, deleteSelection, seek, project?.fps]);

  // ---------- الوظائف على الخادم ----------
  async function runJob<R>(kind: Job["kind"], text: string, start: () => Promise<Job<R>>): Promise<Job<R> | null> {
    setBusy({ kind, text });
    try {
      const first = await start();
      const done = await waitJob<R>(first, (j) => setBusy({ kind, text, job: j as Job }));
      if (done.status === "error") throw new Error(done.error);
      if (done.status === "cancelled") {
        setToast({ text: "أُلغيت العملية" });
        return null;
      }
      return done;
    } catch (e) {
      setToast({ text: (e as Error).message, kind: "error" });
      return null;
    } finally {
      setBusy(null);
    }
  }

  const doTranscribe = async () => {
    if (!project) return;
    const w = problem("whisper");
    if (w) return setToast({ text: `التفريغ غير جاهز: ${w.detail}\n← ${w.fix ?? ""}`, kind: "error" });
    if (project.words.length && !confirm("سيتم استبدال الترجمة الحالية بتفريغ جديد. متابعة؟")) return;
    const done = await runJob<Transcript>("transcribe", "تفريغ الكلام (Whisper)…", () => api.transcribe(project.video.src, project.language));
    if (!done?.result) return;
    const t = done.result;
    update((p) => ({ ...p, language: t.language || p.language, words: t.words.map((w) => ({ ...w, id: uid("w") })) }));
    setToast({ text: `تم التفريغ: ${t.words.length} كلمة`, kind: "ok" });
  };

  const doSuggest = async () => {
    if (!project) return;
    if (!project.words.length) return setToast({ text: "فرّغ الفيديو أولاً", kind: "error" });
    const c = problem("claude");
    if (c) return setToast({ text: `Claude غير مهيّأ: ${c.detail}\n← ${c.fix ?? ""}`, kind: "error" });
    if ((project.overlays.length || project.phrases.length) && !confirm("سيتم استبدال الرسومات والعبارات الحالية باقتراحات Claude. متابعة؟")) return;
    const done = await runJob<{ overlays: Overlay[]; phrases: Phrase[] }>("suggest", "Claude يقرأ الكلام ويقترح الرسومات…", () =>
      api.suggest(project.words, project.language),
    );
    if (!done?.result) return;
    const { overlays, phrases } = done.result;
    update((p) => ({ ...p, overlays: overlays.map(normalizeOverlay), phrases: normalizeProject({ phrases }).phrases }));
    setToast({ text: `اقترح Claude ${overlays.length} رسمة و${phrases.length} عبارة`, kind: "ok" });
  };

  const doImport = async () => {
    const [t, o, ph] = await Promise.all([
      api.file<Transcript>("transcript").catch(() => null),
      api.file<Overlay[]>("overlays").catch(() => null),
      api.file<Phrase[]>("phrases").catch(() => null),
    ]);
    if (!t && !o && !ph) return setToast({ text: "لا توجد ملفات transcript.json / overlays.json في مجلد العمل", kind: "error" });
    const parts = [t && "الترجمة", o && "الرسومات", ph && "العبارات"].filter(Boolean).join("، ");
    if (!confirm(`استيراد ${parts} من الملفات واستبدال الموجود؟`)) return;
    update((p) => ({
      ...p,
      ...(t ? { words: t.words.map((w) => ({ ...w, id: uid("w") })), language: t.language || p.language } : {}),
      ...(o ? { overlays: o.map(normalizeOverlay) } : {}),
      ...(ph ? { phrases: normalizeProject({ phrases: ph }).phrases } : {}),
    }));
  };

  const doExport = async () => {
    if (!project) return;
    videoRef.current?.pause();
    await save();
    const done = await runJob<{ output: string; url: string }>("export", "تصدير MP4 ‏1080×1920…", () => api.export(project));
    if (done?.result) setToast({ text: `تم التصدير: ${done.result.output}`, kind: "ok", link: done.result.url });
  };

  const onUpload = async (file: File) => {
    setBusy({ kind: "transcribe", text: "رفع الفيديو…" });
    try {
      const r = await api.upload(file);
      update((p) => ({ ...p, video: { src: r.src, width: r.width, height: r.height, duration: r.duration } }));
      setHasVideo(true);
      setVideoVersion((v) => v + 1);
      seek(0);
      setToast({ text: "تم رفع الفيديو. اضغط \"تفريغ\" لاستخراج الكلمات.", kind: "ok" });
    } catch (e) {
      setToast({ text: (e as Error).message, kind: "error" });
    } finally {
      setBusy(null);
    }
  };

  if (!project) return <div className="loading">جاري التحميل…</div>;

  const videoUrl = `/media/${project.video.src}?v=${videoVersion}`;
  const saveLabel = { saved: "✓ محفوظ", dirty: "● تعديلات", saving: "… يحفظ", error: "✕ فشل الحفظ" }[saveState];

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">🎬 محرر الريلز</div>
        <button className="btn" onClick={() => fileRef.current?.click()}>⬆ فيديو</button>
        <input ref={fileRef} type="file" accept="video/*" hidden onChange={(e) => e.target.files?.[0] && onUpload(e.target.files[0])} />
        <button className="btn" disabled={!hasVideo || !!busy} onClick={doTranscribe}>🎙 تفريغ</button>
        <button className="btn accent" disabled={!project.words.length || !!busy} onClick={doSuggest}>✨ اقتراح الرسومات (Claude)</button>
        <button className="btn ghost" disabled={!!busy} onClick={doImport} title="استيراد transcript.json / overlays.json / phrases.json من مجلد العمل">📥 استيراد</button>
        <span className="spacer" />
        <button
          className={`btn ghost doctor-btn ${problems.some((c) => c.required) ? "bad" : problems.length ? "warn" : "good"}`}
          onClick={() => { refreshChecks(); setShowChecks(true); }}
          title="حالة الأدوات"
        >
          🩺{problems.length ? ` ${problems.length}` : ""}
        </button>
        <button className="btn ghost" onClick={undo} title="تراجع (Ctrl+Z)">↶</button>
        <button className="btn ghost" onClick={redo} title="إعادة (Ctrl+Shift+Z)">↷</button>
        <span className={`save-state ${saveState}`} onClick={save} title="حفظ (Ctrl+S) — project.json">{saveLabel}</span>
        <button className="btn primary" disabled={!hasVideo || !!busy} onClick={doExport}>⬇ تصدير MP4</button>
      </header>

      <main className="workspace">
        <SidePanel project={project} selection={selection} update={update} onSelect={setSelection} onSeek={seek} onAdd={addElement} />
        <section className="preview">
          {hasVideo ? (
            <Player
              project={project}
              videoRef={videoRef}
              videoUrl={videoUrl}
              duration={duration}
              playing={playing}
              onTogglePlay={togglePlay}
              onSeek={seek}
              onToggleCaptions={() => update((p) => ({ ...p, captionsEnabled: !p.captionsEnabled }))}
            />
          ) : (
            <div
              className="dropzone"
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files[0];
                if (f) onUpload(f);
              }}
            >
              <div className="dz-icon">📱</div>
              <div>اسحب مقطع 9:16 هنا أو اضغط للاختيار</div>
              <div className="muted small">أو ضع الملف باسم reel.mp4 داخل مجلد workspace</div>
            </div>
          )}
        </section>
      </main>

      <Timeline
        project={project}
        duration={duration}
        selection={selection}
        playing={playing}
        onSelect={setSelection}
        onSeek={seek}
        onRetime={retime}
        onDragStart={checkpoint}
        onAdd={(k, at) => addElement(k, at)}
      />

      {busy && (
        <div className="busy">
          <div className="busy-card">
            <div className="spinner" />
            <div className="busy-title">{busy.text}</div>
            {busy.job?.progress && busy.job.progress.total > 0 && (
              <div className="progress">
                <div style={{ width: `${(100 * busy.job.progress.frame) / busy.job.progress.total}%` }} />
              </div>
            )}
            <div className="busy-log" dir="auto">
              {busy.job?.progress?.message ?? busy.job?.log.slice(-1)[0] ?? ""}
            </div>
            {busy.job && busy.kind === "export" && (
              <button className="btn danger" onClick={() => api.cancel(busy.job!.id)}>إلغاء</button>
            )}
          </div>
        </div>
      )}

      {showChecks && (
        <div className="busy" onClick={() => setShowChecks(false)}>
          <div className="busy-card checks-card" onClick={(e) => e.stopPropagation()}>
            <div className="busy-title">🩺 حالة الأدوات</div>
            {!checks && <div className="spinner" />}
            {checks?.map((c) => (
              <div key={c.id} className={`check-row ${c.ok ? "ok" : c.required ? "bad" : "warn"}`}>
                <span>{c.ok ? "✅" : c.required ? "❌" : "⚠️"}</span>
                <div>
                  <b>{c.label}</b>
                  <div className="muted small" dir="auto">{c.detail}</div>
                  {!c.ok && c.fix && <code dir="ltr">{c.fix}</code>}
                </div>
              </div>
            ))}
            <div className="row">
              <button className="btn" onClick={refreshChecks}>إعادة الفحص</button>
              <button className="btn primary" onClick={() => setShowChecks(false)}>إغلاق</button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className={`toast ${toast.kind ?? ""}`} onClick={() => setToast(null)}>
          <span dir="auto">{toast.text}</span>
          {toast.link && (
            <a href={toast.link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>فتح الفيديو</a>
          )}
          <button className="mini">✕</button>
        </div>
      )}
    </div>
  );
}

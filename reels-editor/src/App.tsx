import { useCallback, useEffect, useRef, useState } from "react";
import {
  normalizeOverlay, normalizeProject, uid,
  type Overlay, type OverlayType, type Phrase, type Project, type Selection, type TrackKind, type Transcript,
} from "../shared/types";
import { clock } from "./lib/clock";
import { useProject } from "./lib/useProject";
import { downloadBlob, pickFile } from "./lib/store";
import { DEFAULT_WHISPER, WHISPER_MODELS, transcribe } from "./lib/transcribe";
import { claudeKey } from "./lib/key";
import { Player } from "./components/Player";
import { Timeline } from "./components/Timeline";
import { SidePanel, newOverlay } from "./components/SidePanel";

type Busy = { text: string; progress?: number; message?: string; cancel?: () => void } | null;
const MODEL_KEY = "reels-editor.whisper-model";
const mb = (n: number) => `${(n / 1e6).toFixed(0)}MB`;

/** مدة ومقاس الفيديو من المتصفح */
function probeVideo(url: string): Promise<{ duration: number; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => resolve({ duration: v.duration || 0, width: v.videoWidth, height: v.videoHeight });
    v.onerror = () => reject(new Error("المتصفح ما يقدر يقرأ هذا الفيديو — جرّب MP4 (H.264)"));
    v.src = url;
  });
}

export default function App() {
  const { project, loadError, video, setVideo, update, replace, checkpoint, undo, redo, save, saveState } = useProject();
  const [selection, setSelection] = useState<Selection | null>(null);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [toast, setToast] = useState<{ text: string; kind?: "error" | "ok"; link?: { url: string; label: string } } | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [whisperModel, setWhisperModel] = useState(() => localStorage.getItem(MODEL_KEY) ?? DEFAULT_WHISPER);
  const [apiKey, setApiKey] = useState(() => claudeKey.get());
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const duration = project?.video.duration || videoRef.current?.duration || 0;
  const fail = (e: unknown) => {
    const m = (e as Error).message;
    if (m !== "__cancelled__") setToast({ text: m, kind: "error" });
    else setToast({ text: "أُلغيت العملية" });
  };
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
    if (!v || !video) return;
    if (v.paused) {
      if (v.ended || clock.get() >= (duration || v.duration) - 0.05) v.currentTime = 0;
      v.play();
    } else v.pause();
  }, [video, duration]);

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
  }, [video?.url]); // eslint-disable-line react-hooks/exhaustive-deps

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

  // ---------- العمليات (كلها داخل المتصفح) ----------
  const onUpload = async (file: File) => {
    if (!file.type.startsWith("video/") && !/\.(mp4|mov|webm|m4v|mkv)$/i.test(file.name))
      return setToast({ text: "اختر ملف فيديو", kind: "error" });
    setBusy({ text: "تجهيز الفيديو…" });
    try {
      const url = URL.createObjectURL(file);
      const meta = await probeVideo(url).finally(() => URL.revokeObjectURL(url));
      await setVideo(file, file.name);
      update((p) => ({ ...p, video: { src: file.name, ...meta } }));
      seek(0);
      setToast({ text: "تم تحميل الفيديو. اضغط \"تفريغ\" لاستخراج الكلمات.", kind: "ok" });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const doTranscribe = async () => {
    if (!project || !video) return;
    if (project.words.length && !confirm("سيتم استبدال الترجمة الحالية بتفريغ جديد. متابعة؟")) return;
    const title = "تفريغ الكلام (Whisper) داخل المتصفح…";
    setBusy({ text: title });
    try {
      const t = await transcribe(video.blob, { model: whisperModel, language: project.language }, (p) => {
        if (p.stage === "audio") setBusy({ text: title, message: "قراءة الصوت…" });
        else if (p.stage === "download")
          setBusy({ text: title, progress: p.progress / 100, message: `تنزيل النموذج (مرة وحدة فقط) ${mb(p.loaded)} / ${mb(p.total)}` });
        else if (p.stage === "ready") setBusy({ text: title, message: `النموذج جاهز (${p.device}) — جاري التفريغ…` });
        else setBusy({ text: title, message: "جاري التفريغ… قد يأخذ دقيقة أو أكثر حسب طول المقطع" });
      });
      if (!t.words.length) throw new Error("ما طلع أي كلام من الفيديو. تأكد إن فيه صوت واضح، أو جرّب نموذج أدق من ⚙️ الإعدادات.");
      update((p) => ({ ...p, words: t.words.map((w) => ({ ...w, id: uid("w") })) }));
      setToast({ text: `تم التفريغ: ${t.words.length} كلمة`, kind: "ok" });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const doSuggest = async () => {
    if (!project) return;
    if (!project.words.length) return setToast({ text: "فرّغ الفيديو أولاً", kind: "error" });
    if (!claudeKey.get()) {
      setShowSettings(true);
      return setToast({ text: "أضف مفتاح Claude API أولاً", kind: "error" });
    }
    if ((project.overlays.length || project.phrases.length) && !confirm("سيتم استبدال الرسومات والعبارات الحالية باقتراحات Claude. متابعة؟")) return;
    setBusy({ text: "Claude يقرأ الكلام ويقترح الرسومات…", message: "قد يأخذ حتى دقيقة" });
    try {
      const { suggestOverlays } = await import("./lib/claude");
      const { overlays, phrases } = await suggestOverlays({ language: project.language, words: project.words });
      update((p) => ({ ...p, overlays: overlays.map(normalizeOverlay), phrases: normalizeProject({ phrases }).phrases }));
      setToast({ text: `اقترح Claude ${overlays.length} رسمة و${phrases.length} عبارة`, kind: "ok" });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const doExport = async () => {
    if (!project || !video) return;
    const { canExport, exportMp4 } = await import("./lib/export");
    if (!canExport()) return setToast({ text: "التصدير يحتاج Chrome أو Edge (نسخة حديثة) على الكمبيوتر.", kind: "error" });
    videoRef.current?.pause();
    await save();
    const signal = { cancelled: false };
    const title = "تصدير MP4 ‏1080×1920…";
    setBusy({ text: title, cancel: () => (signal.cancelled = true) });
    try {
      const blob = await exportMp4(
        project,
        video.blob,
        (p) => setBusy({ text: title, progress: p.total ? p.frame / p.total : undefined, message: p.message, cancel: () => (signal.cancelled = true) }),
        signal,
      );
      const name = `reel-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.mp4`;
      downloadBlob(blob, name);
      setToast({ text: `تم التصدير (${mb(blob.size)}) — نزل الملف ${name}`, kind: "ok", link: { url: URL.createObjectURL(blob), label: "فتح الفيديو" } });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  /** فتح project.json (أو transcript.json / overlays.json / phrases.json) */
  const doOpenJson = async () => {
    const f = await pickFile(".json,application/json");
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (Array.isArray(data)) {
        if (data.length && "text" in data[0]) update((p) => ({ ...p, phrases: normalizeProject({ phrases: data as Phrase[] }).phrases }));
        else update((p) => ({ ...p, overlays: (data as Partial<Overlay>[]).map(normalizeOverlay) }));
      } else if (data && Array.isArray(data.words) && !("captionStyle" in data)) {
        const t = data as Transcript;
        update((p) => ({ ...p, language: t.language || p.language, words: t.words.map((w) => ({ ...w, id: uid("w") })) }));
      } else {
        replace(normalizeProject(data as Project));
      }
      setToast({ text: `تم فتح ${f.name}`, kind: "ok" });
    } catch {
      setToast({ text: "الملف ليس JSON صالحاً", kind: "error" });
    }
  };

  const saveJson = (name: string, data: unknown) =>
    downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }), name);

  const doSample = async () => {
    if (project && (project.words.length || project.overlays.length) && !confirm("سيتم استبدال المشروع الحالي بمثال تجريبي. متابعة؟")) return;
    setBusy({ text: "تحميل المثال…" });
    try {
      const get = (f: string) => fetch(`./sample/${f}`).then((r) => (r.ok ? r : Promise.reject(new Error(`تعذّر تحميل ${f}`))));
      const [blob, t, ov, ph] = await Promise.all([
        get("reel.mp4").then((r) => r.blob()),
        get("transcript.json").then((r) => r.json() as Promise<Transcript>),
        get("overlays.json").then((r) => r.json() as Promise<Partial<Overlay>[]>),
        get("phrases.json").then((r) => r.json() as Promise<Phrase[]>),
      ]);
      const url = URL.createObjectURL(blob);
      const meta = await probeVideo(url).finally(() => URL.revokeObjectURL(url));
      await setVideo(blob, "sample.mp4");
      replace(
        normalizeProject({
          ...project,
          video: { src: "sample.mp4", ...meta },
          language: t.language,
          words: t.words.map((w) => ({ ...w, id: uid("w") })),
          overlays: ov.map(normalizeOverlay),
          phrases: ph,
        }),
      );
      seek(0);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  if (!project) return <div className="loading"><div className="spinner" /><div>جاري التحميل…</div></div>;

  const saveLabel = { saved: "✓ محفوظ على جهازك", dirty: "● تعديلات", saving: "… يحفظ", error: "✕ فشل الحفظ" }[saveState];

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">🎬 محرر الريلز</div>
        <button className="btn" disabled={!!busy} onClick={() => fileRef.current?.click()}>⬆ فيديو</button>
        <input ref={fileRef} type="file" accept="video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onUpload(f); }} />
        <button className="btn" disabled={!video || !!busy} onClick={doTranscribe}>🎙 تفريغ</button>
        <button className="btn accent" disabled={!project.words.length || !!busy} onClick={doSuggest}>✨ اقتراح الرسومات (Claude)</button>
        <button className="btn ghost" disabled={!!busy} onClick={doOpenJson} title="فتح project.json أو transcript.json أو overlays.json">📂 فتح</button>
        <button className="btn ghost" disabled={!!busy} onClick={() => saveJson("project.json", project)} title="تنزيل المشروع كامل لتكمل عليه لاحقاً أو على جهاز ثاني">💾 project.json</button>
        <span className="spacer" />
        <button className="btn ghost" onClick={undo} title="تراجع (Ctrl+Z)">↶</button>
        <button className="btn ghost" onClick={redo} title="إعادة (Ctrl+Shift+Z)">↷</button>
        <span className={`save-state ${saveState}`} onClick={save} title="يُحفظ تلقائياً في متصفحك (Ctrl+S)">{saveLabel}</span>
        <button className="btn ghost" onClick={() => setShowSettings(true)} title="الإعدادات: مفتاح Claude ونموذج التفريغ">⚙️</button>
        <button className="btn primary" disabled={!video || !!busy} onClick={doExport}>⬇ تصدير MP4</button>
      </header>
      {loadError && <div className="banner">⚠️ التخزين في المتصفح غير متاح ({loadError}) — تعديلاتك ما راح تنحفظ. نزّل project.json قبل ما تسكّر.</div>}

      <main className="workspace">
        <SidePanel project={project} selection={selection} update={update} onSelect={setSelection} onSeek={seek} onAdd={addElement} />
        <section className="preview">
          {video ? (
            <Player
              project={project}
              videoRef={videoRef}
              videoUrl={video.url}
              duration={duration}
              playing={playing}
              onTogglePlay={togglePlay}
              onSeek={seek}
              onToggleCaptions={() => update((p) => ({ ...p, captionsEnabled: !p.captionsEnabled }))}
            />
          ) : (
            <div className="dropzone-wrap">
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
                <div className="muted small">الفيديو يبقى على جهازك — ما يُرفع لأي خادم</div>
              </div>
              <button className="btn" onClick={doSample}>🧪 جرّب بمثال جاهز</button>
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

      {showSettings && (
        <div className="busy" onClick={() => setShowSettings(false)}>
          <div className="busy-card settings-card" onClick={(e) => e.stopPropagation()}>
            <div className="busy-title">⚙️ الإعدادات</div>
            <label className="field">
              <span className="field-label">مفتاح Claude API (لاقتراح الرسومات)</span>
              <input type="password" dir="ltr" placeholder="sk-ant-..." value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
              <span className="field-hint">
                يُحفظ في متصفحك فقط ويُرسل مباشرة إلى api.anthropic.com. تجيبه من console.anthropic.com ← API Keys. لا تستخدم المحرر على جهاز مشترك.
              </span>
            </label>
            <label className="field">
              <span className="field-label">نموذج التفريغ (Whisper)</span>
              <select value={whisperModel} onChange={(e) => setWhisperModel(e.target.value)}>
                {WHISPER_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
              <span className="field-hint">يتنزّل مرة وحدة ويُحفظ في المتصفح. الأدق أبطأ وأكبر.</span>
            </label>
            <label className="field">
              <span className="field-label">لغة الكلام</span>
              <select value={project.language} onChange={(e) => update((p) => ({ ...p, language: e.target.value }))}>
                <option value="ar">العربية</option>
                <option value="en">English</option>
                <option value="auto">تلقائي</option>
              </select>
            </label>
            <div className="field">
              <span className="field-label">تنزيل الملفات</span>
              <div className="row">
                <button className="mini" onClick={() => saveJson("transcript.json", { language: project.language, words: project.words.map(({ w, start, end }) => ({ w, start, end })) })}>transcript.json</button>
                <button className="mini" onClick={() => saveJson("overlays.json", project.overlays.map(({ id: _id, ...o }) => o))}>overlays.json</button>
                <button className="mini" onClick={() => saveJson("phrases.json", project.phrases.map(({ id: _id, ...p }) => p))}>phrases.json</button>
              </div>
            </div>
            <div className="row">
              <button className="btn primary" onClick={() => {
                claudeKey.set(apiKey);
                localStorage.setItem(MODEL_KEY, whisperModel);
                setShowSettings(false);
              }}>حفظ</button>
              <button className="btn" onClick={() => setShowSettings(false)}>إلغاء</button>
            </div>
          </div>
        </div>
      )}

      {busy && (
        <div className="busy">
          <div className="busy-card">
            <div className="spinner" />
            <div className="busy-title">{busy.text}</div>
            {busy.progress !== undefined && (
              <div className="progress">
                <div style={{ width: `${Math.round(busy.progress * 100)}%` }} />
              </div>
            )}
            <div className="busy-log" dir="auto">{busy.message ?? ""}</div>
            {busy.cancel && <button className="btn danger" onClick={busy.cancel}>إلغاء</button>}
          </div>
        </div>
      )}

      {toast && (
        <div className={`toast ${toast.kind ?? ""}`} onClick={() => setToast(null)}>
          <span dir="auto">{toast.text}</span>
          {toast.link && (
            <a href={toast.link.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>{toast.link.label}</a>
          )}
          <button className="mini">✕</button>
        </div>
      )}
    </div>
  );
}

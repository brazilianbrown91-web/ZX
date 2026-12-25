import { useCallback, useEffect, useRef, useState } from "react";
import { normalizeProject, type Project } from "../../shared/types";
import { requestPersistence, store } from "./store";

export type SaveState = "saved" | "dirty" | "saving" | "error";

/** حالة المشروع + تراجع/إعادة + حفظ تلقائي على الجهاز (IndexedDB) */
export function useProject() {
  const [project, setProjectState] = useState<Project | null>(null);
  const [video, setVideoState] = useState<{ blob: Blob; url: string; name: string } | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [loadError, setLoadError] = useState<string | null>(null);
  const past = useRef<Project[]>([]);
  const future = useRef<Project[]>([]);
  const ref = useRef<Project | null>(null);
  const loaded = useRef(false);
  ref.current = project;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [p, v] = await Promise.all([store.loadProject(), store.loadVideo()]);
        if (cancelled) return;
        setProjectState(normalizeProject(p));
        if (v) setVideoState({ ...v, url: URL.createObjectURL(v.blob) });
        loaded.current = true;
        requestPersistence();
      } catch (e) {
        // التخزين غير متاح (مثلاً وضع التصفح الخاص) — نكمل بمشروع جديد بدون حفظ
        if (cancelled) return;
        setLoadError((e as Error).message || "التخزين غير متاح");
        setProjectState(normalizeProject(null));
        loaded.current = true;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /** تحديث المشروع. history=false للتحديثات المتتالية (سحب) بعد أخذ لقطة واحدة بـ checkpoint() */
  const update = useCallback((fn: (p: Project) => Project, history = true) => {
    const cur = ref.current;
    if (!cur) return;
    if (history) {
      past.current.push(cur);
      if (past.current.length > 150) past.current.shift();
      future.current = [];
    }
    const next = fn(cur);
    ref.current = next;
    setProjectState(next);
    setSaveState("dirty");
  }, []);

  /** استبدال المشروع كاملاً (فتح project.json) */
  const replace = useCallback((p: Project) => {
    if (ref.current) past.current.push(ref.current);
    future.current = [];
    ref.current = p;
    setProjectState(p);
    setSaveState("dirty");
  }, []);

  const checkpoint = useCallback(() => {
    if (!ref.current) return;
    past.current.push(ref.current);
    future.current = [];
  }, []);

  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev || !ref.current) return;
    future.current.push(ref.current);
    setProjectState(prev);
    setSaveState("dirty");
  }, []);
  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next || !ref.current) return;
    past.current.push(ref.current);
    setProjectState(next);
    setSaveState("dirty");
  }, []);

  const save = useCallback(async () => {
    if (!ref.current) return;
    setSaveState("saving");
    try {
      await store.saveProject(ref.current);
      setSaveState((s) => (s === "saving" ? "saved" : s));
    } catch {
      setSaveState("error");
    }
  }, []);

  const setVideo = useCallback(async (blob: Blob, name: string) => {
    setVideoState((old) => {
      if (old) URL.revokeObjectURL(old.url);
      return { blob, name, url: URL.createObjectURL(blob) };
    });
    await store.saveVideo(blob, name);
  }, []);

  // حفظ تلقائي بعد توقف التعديل (وإعادة المحاولة بعد الفشل)
  useEffect(() => {
    if (!loaded.current || (saveState !== "dirty" && saveState !== "error")) return;
    const id = setTimeout(save, saveState === "error" ? 3000 : 700);
    return () => clearTimeout(id);
  }, [project, saveState, save]);

  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (saveState !== "saved") e.preventDefault();
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [saveState]);

  return { project, loadError, video, setVideo, update, replace, checkpoint, undo, redo, save, saveState };
}

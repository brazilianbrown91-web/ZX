import { useCallback, useEffect, useRef, useState } from "react";
import { normalizeProject, type Project } from "../../shared/types";
import { api } from "./api";

export type SaveState = "saved" | "dirty" | "saving" | "error";

/** حالة المشروع + تراجع/إعادة + حفظ تلقائي في project.json */
export function useProject() {
  const [project, setProjectState] = useState<Project | null>(null);
  const [hasVideo, setHasVideo] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const past = useRef<Project[]>([]);
  const future = useRef<Project[]>([]);
  const ref = useRef<Project | null>(null);
  const loaded = useRef(false);
  ref.current = project;

  useEffect(() => {
    api.getProject().then((r) => {
      const p = normalizeProject(r.project);
      setProjectState(p);
      setHasVideo(r.hasVideo);
      loaded.current = true;
      // مشروع جديد: يُنشأ project.json فوراً (حتى تعمل أوامر CLI مثل npm run export)
      if (!r.saved) {
        setSaveState("saving");
        api.saveProject(p).then(() => setSaveState((s) => (s === "saving" ? "saved" : s)), () => setSaveState("error"));
      }
    });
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
      await api.saveProject(ref.current);
      setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  }, []);

  // حفظ تلقائي بعد توقف التعديل
  useEffect(() => {
    if (!loaded.current || (saveState !== "dirty" && saveState !== "error")) return;
    // بعد فشل (مثلاً الخادم يعيد التشغيل) نعيد المحاولة تلقائياً
    const id = setTimeout(save, saveState === "error" ? 3000 : 900);
    return () => clearTimeout(id);
  }, [project, saveState, save]);

  // تحذير قبل الإغلاق إن لم يُحفظ
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (saveState !== "saved") e.preventDefault();
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [saveState]);

  return { project, update, checkpoint, undo, redo, save, saveState, hasVideo, setHasVideo };
}

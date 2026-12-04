import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { normalizeProject, type Project } from "../shared/types";
import { api } from "./lib/api";
import { Composition } from "./components/Composition";

declare global {
  interface Window {
    __renderReady?: boolean;
    __setFramesUrl?: (url: string) => void;
    __renderFrame?: (i: number) => Promise<void>;
  }
}

const nextPaint = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

/**
 * صفحة التصدير (?render=1): يتحكم بها Puppeteer.
 * كل إطار: صورة الإطار الأصلي من ffmpeg + نفس Composition المستخدم في المعاينة عند t = i / fps.
 */
export default function RenderView() {
  const [project, setProject] = useState<Project | null>(null);
  const [frame, setFrame] = useState<{ t: number; src: string }>({ t: 0, src: "" });
  const imgRef = useRef<HTMLImageElement>(null);
  const framesUrl = useRef("");

  useEffect(() => {
    document.body.classList.add("render-mode");
    // جذر LTR حتى تتطابق إحداثيات لقطة الشاشة مع الإطار (الإطار نفسه يبقى RTL)
    document.documentElement.dir = "ltr";
    api.getProject().then(async (r) => {
      const p = normalizeProject(r.project);
      // تحميل كل الخطوط المستخدمة مسبقاً
      const fams = new Set([p.captionStyle.fontFamily, p.layout.graphicFontFamily]);
      await Promise.all(
        [...fams].flatMap((f) => [400, 700, 800, 900].map((w) => document.fonts.load(`${w} 64px "${f}"`, "أبجد 123").catch(() => null))),
      );
      await document.fonts.ready;
      setProject(p);
    });
  }, []);

  useEffect(() => {
    if (!project) return;
    window.__setFramesUrl = (u) => (framesUrl.current = u);
    window.__renderFrame = async (i: number) => {
      const src = `${framesUrl.current}${String(i + 1).padStart(6, "0")}.jpg`;
      flushSync(() => setFrame({ t: i / project.fps, src }));
      const img = imgRef.current;
      if (img) {
        if (!img.complete || img.naturalWidth === 0) {
          await new Promise<void>((res) => {
            img.onload = () => res();
            img.onerror = () => res();
          });
        }
        await img.decode().catch(() => {});
      }
      await nextPaint();
    };
    window.__renderReady = true;
  }, [project]);

  if (!project) return null;
  return (
    <Composition
      project={project}
      t={frame.t}
      media={frame.src ? <img ref={imgRef} src={frame.src} className="media-fill" alt="" /> : <div className="media-fill" />}
    />
  );
}

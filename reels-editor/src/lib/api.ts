import type { Overlay, Phrase, Project, Transcript, Word } from "../../shared/types";

export interface Job<R = unknown> {
  id: string;
  kind: "transcribe" | "suggest" | "export";
  status: "running" | "done" | "error" | "cancelled";
  log: string[];
  progress?: { stage: string; frame: number; total: number; message: string };
  result?: R;
  error?: string;
}

async function j<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? res.statusText);
  return data as T;
}
const post = <T,>(url: string, body?: unknown) =>
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) }).then(j<T>);

export interface Check {
  id: string;
  label: string;
  ok: boolean;
  required: boolean;
  detail: string;
  fix?: string;
}

export const api = {
  doctor: () => fetch("/api/doctor").then(j<Check[]>),
  getProject: () => fetch("/api/project").then(j<{ project: Project; hasVideo: boolean; saved: boolean }>),
  saveProject: (p: Project) =>
    fetch("/api/project", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p) }).then(j),
  upload: (file: File) =>
    fetch(`/api/upload?name=${encodeURIComponent(file.name)}`, { method: "POST", body: file }).then(
      j<{ src: string; width: number; height: number; duration: number }>,
    ),
  file: <T,>(name: "transcript" | "overlays" | "phrases") => fetch(`/api/files/${name}`).then(j<T>),
  transcribe: (src: string, language: string) => post<Job<Transcript>>("/api/transcribe", { src, language }),
  suggest: (words: Word[], language: string) =>
    post<Job<{ overlays: Overlay[]; phrases: Phrase[] }>>("/api/suggest", { words, language }),
  export: (project: Project) => post<Job<{ output: string; url: string }>>("/api/export", { project }),
  job: <R,>(id: string) => fetch(`/api/jobs/${id}`).then(j<Job<R>>),
  cancel: (id: string) => post(`/api/jobs/${id}/cancel`),
};

/** ينتظر انتهاء وظيفة على الخادم مع تحديثات دورية */
export async function waitJob<R>(job: Job<R>, onUpdate: (j: Job<R>) => void): Promise<Job<R>> {
  let cur = job;
  onUpdate(cur);
  while (cur.status === "running") {
    await new Promise((r) => setTimeout(r, 700));
    cur = await api.job<R>(cur.id);
    onUpdate(cur);
  }
  return cur;
}

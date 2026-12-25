// التخزين على جهاز المستخدم (IndexedDB): المشروع + ملف الفيديو — بدون أي خادم
import type { Project } from "../../shared/types";

const DB = "reels-editor";
const STORE = "kv";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => {
      db.close();
      resolve(req.result);
    };
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error ?? new Error("تعذّر الحفظ (قد تكون مساحة المتصفح ممتلئة)"));
  });
}

export const store = {
  loadProject: () => tx<Project | undefined>("readonly", (s) => s.get("project")),
  saveProject: (p: Project) => tx("readwrite", (s) => s.put({ ...p, updatedAt: new Date().toISOString() }, "project")),
  loadVideo: () => tx<{ blob: Blob; name: string } | undefined>("readonly", (s) => s.get("video")),
  saveVideo: (blob: Blob, name: string) => tx("readwrite", (s) => s.put({ blob, name }, "video")),
};

/** يطلب من المتصفح عدم حذف البيانات تلقائياً عند امتلاء المساحة */
export function requestPersistence() {
  navigator.storage?.persist?.().catch(() => {});
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

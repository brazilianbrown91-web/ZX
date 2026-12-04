import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const WORKSPACE = path.resolve(process.env.WORKSPACE ?? path.join(ROOT, "workspace"));
export const PROJECT_FILE = path.join(WORKSPACE, "project.json");
export const TRANSCRIPT_FILE = path.join(WORKSPACE, "transcript.json");
export const OVERLAYS_FILE = path.join(WORKSPACE, "overlays.json");
export const PHRASES_FILE = path.join(WORKSPACE, "phrases.json");
export const FRAMES_DIR = path.join(WORKSPACE, "_frames");
export const EXPORT_DIR = path.join(WORKSPACE, "exports");
export const API_PORT = Number(process.env.API_PORT ?? 5174);

fs.mkdirSync(WORKSPACE, { recursive: true });

/** مسار ملف داخل مجلد العمل مع منع الخروج منه */
export function inWorkspace(rel: string): string {
  const p = path.resolve(WORKSPACE, rel);
  if (!p.startsWith(WORKSPACE + path.sep)) throw new Error(`مسار غير مسموح: ${rel}`);
  return p;
}

export function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

export function writeJson(file: string, data: unknown) {
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n");
  fs.renameSync(tmp, file);
}

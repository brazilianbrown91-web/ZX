import { spawn, type SpawnOptions } from "node:child_process";

/** يشغّل أمراً ويعيد stdout؛ يرمي خطأ مع stderr عند الفشل */
export function run(
  cmd: string,
  args: string[],
  opts: SpawnOptions & { onStderr?: (s: string) => void } = {},
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { ...opts, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout!.on("data", (d) => (out += d));
    child.stderr!.on("data", (d) => {
      const s = String(d);
      err += s;
      if (err.length > 20000) err = err.slice(-20000);
      opts.onStderr?.(s);
    });
    child.on("error", (e) =>
      reject(new Error(`تعذّر تشغيل ${cmd}: ${(e as NodeJS.ErrnoException).code === "ENOENT" ? "غير مثبّت أو غير موجود في PATH" : e.message}`)),
    );
    child.on("close", (code) => {
      if (code === 0) resolve(out);
      else reject(new Error(`${cmd} فشل (code ${code}):\n${err.slice(-3000)}`));
    });
  });
}

export async function probeVideo(file: string) {
  const out = await run("ffprobe", [
    "-v", "error",
    "-select_streams", "v:0",
    "-show_entries", "stream=width,height,r_frame_rate:format=duration",
    "-of", "json",
    file,
  ]);
  const j = JSON.parse(out);
  const s = j.streams?.[0] ?? {};
  return {
    width: Number(s.width) || 1080,
    height: Number(s.height) || 1920,
    duration: Number(j.format?.duration) || 0,
  };
}

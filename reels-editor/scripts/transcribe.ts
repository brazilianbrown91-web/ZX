// npm run transcribe -- [video=workspace/reel.mp4] [--lang ar] [--model small]
import path from "node:path";
import { transcribe } from "../server/lib/transcribe.ts";
import { TRANSCRIPT_FILE, WORKSPACE } from "../server/lib/paths.ts";

const args = process.argv.slice(2);
const flag = (n: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args.splice(i, 2)[1] : undefined;
};
const language = flag("lang");
const model = flag("model");
const out = flag("out") ?? TRANSCRIPT_FILE;
const input = path.resolve(args[0] ?? path.join(WORKSPACE, "reel.mp4"));

transcribe(input, out, { language, model, onLog: (s) => process.stderr.write(s + "\n") }).catch((e) => {
  console.error("✖", e.message);
  process.exit(1);
});

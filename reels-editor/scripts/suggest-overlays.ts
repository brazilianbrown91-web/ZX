// npm run suggest -- [transcript=workspace/transcript.json]
// يكتب workspace/overlays.json و workspace/phrases.json
import path from "node:path";
import { suggestOverlays } from "../server/lib/suggest.ts";
import { OVERLAYS_FILE, PHRASES_FILE, TRANSCRIPT_FILE, readJson, writeJson } from "../server/lib/paths.ts";
import type { Transcript } from "../shared/types.ts";

const file = path.resolve(process.argv[2] ?? TRANSCRIPT_FILE);
const t = readJson<Transcript>(file);
if (!t) {
  console.error(`✖ لا يوجد تفريغ في ${file} — شغّل: npm run transcribe`);
  process.exit(1);
}
try {
  const s = await suggestOverlays(t, (m) => console.error(m));
  writeJson(OVERLAYS_FILE, s.overlays);
  writeJson(PHRASES_FILE, s.phrases);
  console.log(`✔ ${s.overlays.length} رسمة → ${OVERLAYS_FILE}`);
  console.log(`✔ ${s.phrases.length} عبارة → ${PHRASES_FILE}`);
} catch (e) {
  console.error("✖", (e as Error).message);
  process.exit(1);
}

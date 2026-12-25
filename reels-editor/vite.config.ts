import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// ملف onnxruntime ‏(.wasm ‏~27MB) يُحمَّل وقت التشغيل من jsdelivr تلقائياً (transformers.js)،
// فلا داعي لنسخه داخل الموقع.
const dropOrtWasm = (): Plugin => ({
  name: "drop-ort-wasm",
  generateBundle(_opts, bundle) {
    for (const f of Object.keys(bundle)) if (/ort-wasm.*\.wasm$/.test(f)) delete bundle[f];
  },
});

// موقع ثابت بالكامل (بدون خادم): يشتغل من أي مجلد، مثل GitHub Pages ‎/ZX/reels/
export default defineConfig({
  base: "./",
  plugins: [react(), dropOrtWasm()],
  worker: { format: "es", plugins: () => [dropOrtWasm()] },
  optimizeDeps: { exclude: ["@huggingface/transformers"] },
  build: { chunkSizeWarningLimit: 1500 },
  server: { port: 5173, open: !process.env.NO_OPEN },
});

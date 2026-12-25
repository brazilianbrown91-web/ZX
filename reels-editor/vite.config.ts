import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// 127.0.0.1 بدل localhost: على ويندوز localhost قد يُحل إلى IPv6 (::1) فلا يصل للخادم → Bad Gateway
const API = `http://127.0.0.1:${Number(process.env.API_PORT ?? 5174)}`; // Number() يشيل المسافة اللي يضيفها cmd في set X=1 && ...

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: "127.0.0.1",
    strictPort: true,
    open: !process.env.NO_OPEN,
    proxy: { "/api": API, "/media": API },
  },
});

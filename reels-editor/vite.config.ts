import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const API = `http://localhost:${process.env.API_PORT ?? 5174}`;

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    open: !process.env.NO_OPEN,
    proxy: { "/api": API, "/media": API },
  },
});

import tailwind from "@tailwindcss/vite";
import https from "@vitejs/plugin-basic-ssl";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ command }) => ({
  root: "src/web",
  // Con HTTPS también en desarrollo: sin él, el navegador rechaza la cookie de sesión.
  plugins: [react(), tailwind(), ...(command === "serve" ? [https()] : [])],
  build: { outDir: "../../dist", emptyOutDir: true },
  server: { proxy: { "/api": `http://127.0.0.1:${process.env.PUERTO ?? 3000}` } },
}));

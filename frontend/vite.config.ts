import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const target = env.VITE_API_PROXY_TARGET || "http://localhost:8000";

  return {
    plugins: [react(), tailwindcss()],
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            "vendor-three": ["three"],
            "vendor-motion": ["gsap", "lenis"],
            "vendor-react": [
              "react",
              "react-dom",
              "react-router-dom",
              "@tanstack/react-query",
            ],
          },
        },
      },
    },
    server: {
      proxy: {
        "/v1": { target, changeOrigin: true },
        "/healthz": { target, changeOrigin: true },
        "/readyz": { target, changeOrigin: true },
        "/metrics": { target, changeOrigin: true },
      },
    },
  };
});

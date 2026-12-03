import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Módulos nativos ficam fora do bundle e são carregados direto do node_modules.
  serverExternalPackages: ["better-sqlite3", "sharp"],
  // Permite abrir o servidor de DESENVOLVIMENTO (npm run dev) pelo túnel do ngrok.
  // Em produção (npm run build && npm start) isso não é necessário.
  allowedDevOrigins: ["*.ngrok-free.dev", "*.ngrok-free.app", "*.ngrok.app"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

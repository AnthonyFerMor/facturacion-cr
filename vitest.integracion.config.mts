import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Las pruebas de integración hablan con Supabase local: necesitan `npm run setup`,
// que deja la dirección y las llaves en .env.local.
process.loadEnvFile(".env.local");

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["integracion/**/*.test.ts"],
    // Comparten una sola base: de a un archivo por vez.
    fileParallelism: false,
  },
});

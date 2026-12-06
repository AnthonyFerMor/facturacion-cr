// Hace de cron en local: llama al procesador de trabajos cada pocos segundos, como
// hace pg_cron cada minuto en la nube. La base local corre dentro de Docker y no
// llega a la app, que corre afuera.
// Uso: npm run trabajos [dirección de la app]

import { existsSync } from "node:fs";

const DIRECCION_POR_DEFECTO = "http://localhost:3000";
const PAUSA_MS = 5_000;
const ARCHIVO_ENV = ".env.local";

// Sin el archivo, process.loadEnvFile lanza ENOENT y Node muestra su traza.
if (!existsSync(ARCHIVO_ENV)) {
  console.error(`Falta ${ARCHIVO_ENV}. Lo escribe "npm run setup".`);
  process.exit(1);
}
process.loadEnvFile(ARCHIVO_ENV);
const secreto = process.env.SECRETO_TRABAJOS;
if (!secreto) {
  console.error(
    'Falta SECRETO_TRABAJOS en .env.local. Lo escribe "npm run setup".',
  );
  process.exit(1);
}

const direccion = `${process.argv[2] ?? DIRECCION_POR_DEFECTO}/api/trabajos/procesar`;

async function llamar() {
  try {
    const respuesta = await fetch(direccion, {
      method: "POST",
      headers: { Authorization: `Bearer ${secreto}` },
    });
    if (!respuesta.ok) {
      console.error(`El procesador respondió ${respuesta.status}.`);
      return;
    }
    const { hechos, reprogramados, fallidos } = await respuesta.json();
    // Una cola vacía no se anuncia: llenaría la terminal de líneas iguales.
    if (hechos + reprogramados + fallidos > 0) {
      console.log(
        `${new Date().toLocaleTimeString()}  hechos: ${hechos}, reprogramados: ${reprogramados}, fallidos: ${fallidos}`,
      );
    }
  } catch {
    console.error(`No se pudo llamar a ${direccion}. ¿Está corriendo la app?`);
  }
}

console.log(
  `Llamando a ${direccion} cada ${PAUSA_MS / 1000} segundos. Ctrl+C para salir.`,
);
for (;;) {
  await llamar();
  await new Promise((resolver) => setTimeout(resolver, PAUSA_MS));
}

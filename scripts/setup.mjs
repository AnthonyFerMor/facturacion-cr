// Deja el entorno local listo: levanta Supabase, aplica las migraciones pendientes
// y escribe en .env.local las variables que salen de la instancia local.
// Uso: npm run setup

import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const ARCHIVO_ENV = ".env.local";

// La salida normal de la CLI trae las llaves de la instancia local, así que no se
// muestra: ni en la terminal ni en el registro de la integración continua.
// El avance y los errores salen por stderr y sí se ven.
function supabase(argumentos) {
  try {
    return execFileSync("npx", ["supabase", ...argumentos], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
    });
  } catch {
    // La CLI ya explicó la falla por stderr; la traza de Node no agrega nada.
    console.error(
      `\nNo se pudo dejar listo el entorno: falló "supabase ${argumentos.join(" ")}".`,
    );
    process.exit(1);
  }
}

/** Cambia o agrega cada variable y deja igual el resto del archivo. */
function escribirVariables(variables) {
  const lineas = existsSync(ARCHIVO_ENV)
    ? readFileSync(ARCHIVO_ENV, "utf8").split("\n")
    : [];
  for (const [nombre, valor] of Object.entries(variables)) {
    const linea = `${nombre}=${valor}`;
    const posicion = lineas.findIndex((l) => l.startsWith(`${nombre}=`));
    if (posicion === -1) {
      lineas.push(linea);
    } else {
      lineas[posicion] = linea;
    }
  }
  writeFileSync(ARCHIVO_ENV, `${lineas.join("\n").trimEnd()}\n`);
}

/** El valor que ya tiene una variable en .env.local, si está. */
function variableGuardada(nombre) {
  if (!existsSync(ARCHIVO_ENV)) {
    return undefined;
  }
  const linea = readFileSync(ARCHIVO_ENV, "utf8")
    .split("\n")
    .find((l) => l.startsWith(`${nombre}=`));
  return linea?.slice(nombre.length + 1) || undefined;
}

supabase(["start"]);
supabase(["migration", "up"]);

const estado = JSON.parse(supabase(["status", "--output", "json"]));
escribirVariables({
  NEXT_PUBLIC_SUPABASE_URL: estado.API_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: estado.PUBLISHABLE_KEY,
  SUPABASE_SECRET_KEY: estado.SECRET_KEY,
  // El secreto del procesador de trabajos se inventa una vez y se conserva.
  SECRETO_TRABAJOS:
    variableGuardada("SECRETO_TRABAJOS") ?? randomBytes(32).toString("hex"),
  // La llave maestra del cifrado de credenciales, también una sola vez: si cambiara en
  // cada setup, lo que ya está cifrado en la base local dejaría de descifrarse.
  LLAVE_MAESTRA_V1:
    variableGuardada("LLAVE_MAESTRA_V1") ?? randomBytes(32).toString("base64"),
  LLAVE_MAESTRA_ACTUAL: variableGuardada("LLAVE_MAESTRA_ACTUAL") ?? "1",
});

console.log(`
Listo. Variables escritas en ${ARCHIVO_ENV}.
  App:     npm run dev
  Cola:    npm run trabajos (procesa los trabajos pendientes mientras corre)
  Entrar:  mariana@ejemplo.test (persona de ejemplo)
  Correos: ${estado.MAILPIT_URL}
  Base:    ${estado.STUDIO_URL}
`);

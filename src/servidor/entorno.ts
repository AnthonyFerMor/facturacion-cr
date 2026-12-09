// Variables de entorno que la app necesita para arrancar. Si falta una, este módulo
// falla al cargarse y el mensaje dice cuál es.

function requerida(nombre: string, valor: string | undefined): string {
  if (!valor) {
    throw new Error(
      `Falta la variable de entorno ${nombre}. En local la escribe "npm run setup"; la lista está en .env.example.`,
    );
  }
  return valor;
}

export const SUPABASE_URL = requerida(
  "NEXT_PUBLIC_SUPABASE_URL",
  process.env.NEXT_PUBLIC_SUPABASE_URL,
);

export const SUPABASE_LLAVE_PUBLICA = requerida(
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
);

// Las dos que siguen solo las usa el procesador de trabajos. Se leen al usarlas y no
// al cargar el módulo, para que el resto de la app arranque aunque falten.

/** La llave de servicio de Supabase. Salta las políticas RLS, así que nunca sale del servidor. */
export function llaveDeServicio(): string {
  return requerida("SUPABASE_SECRET_KEY", process.env.SUPABASE_SECRET_KEY);
}

/** El secreto que tiene que mandar quien llama al procesador de trabajos. */
export function secretoDeTrabajos(): string {
  return requerida("SECRETO_TRABAJOS", process.env.SECRETO_TRABAJOS);
}

// Las llaves maestras del cifrado de credenciales (decisión 0005). Hay una variable
// por versión (LLAVE_MAESTRA_V1, LLAVE_MAESTRA_V2...) con 32 bytes en base64, y
// LLAVE_MAESTRA_ACTUAL dice con cuál se cifra lo nuevo. Una versión vieja se queda
// mientras haya datos cifrados con ella. Los mensajes nombran la variable, nunca su valor.

const BYTES_DE_LLAVE_MAESTRA = 32;
const NUMERO_DE_VERSION = /^[1-9]\d*$/;

/** La versión de la llave maestra con la que se cifra lo nuevo. */
export function versionDeLlaveActual(): number {
  const nombre = "LLAVE_MAESTRA_ACTUAL";
  const valor = requerida(nombre, process.env[nombre]);
  if (!NUMERO_DE_VERSION.test(valor)) {
    throw new Error(
      `La variable de entorno ${nombre} tiene que ser un número de versión, como 1.`,
    );
  }
  return Number(valor);
}

/** La llave maestra de una versión, o undefined si esa versión no tiene variable. */
export function llaveMaestra(version: number): Buffer | undefined {
  const nombre = `LLAVE_MAESTRA_V${version}`;
  const valor = process.env[nombre];
  if (!valor) {
    return undefined;
  }
  const llave = Buffer.from(valor, "base64");
  // Node ignora los caracteres que no son base64: volver a codificarla descarta un
  // valor pegado con espacios o cortado.
  if (
    llave.length !== BYTES_DE_LLAVE_MAESTRA ||
    llave.toString("base64") !== valor
  ) {
    throw new Error(
      `La variable de entorno ${nombre} tiene que tener ${BYTES_DE_LLAVE_MAESTRA} bytes en base64, como los que da "openssl rand -base64 32".`,
    );
  }
  return llave;
}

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
